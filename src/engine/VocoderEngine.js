/**
 * NOVA — VocoderEngine.js
 * Vocoder classico a banco di filtri (analisi/risintesi in banda), stesso
 * principio dei vocoder hardware anni '70-'80: N coppie di bandpass identiche
 * su MODULATORE e CARRIER; l'inviluppo di ampiezza estratto da ogni banda del
 * modulatore pilota il gain della banda corrispondente del carrier; la somma
 * delle bande pesate ricostruisce il carrier "parlato" dal modulatore.
 *
 * ── Punti di aggancio (da NOVA_SYNTH_TECH_REFERENCE.md) ─────────────────────
 * MODULATORE = ingresso microfono già esistente, stesso segnale della traccia
 *   VOCE di RecorderPanel: `MultiTrackRecorder._voiceFxChain.inputGain`
 *   (src → inputGain, guadagno unitario, PRIMA di dry/delay/reverb della voice
 *   FX chain — l'inviluppo va estratto dalla voce pulita, non dalla coda di
 *   riverbero). Arriva in ritardo (richiede permesso microfono): si attacca
 *   con `setModulatorSource()` quando diventa disponibile, non al costruttore.
 * CARRIER = uscita corrente del synth "prima della master chain": la chain
 *   fissa di SynthEffects è `input → filter → EQ → preFX →` (FX in parallelo,
 *   ognuno confluisce nel wet) `→ masterGain → leslieTrem/Vib → masterGain →
 *   LeslieEngine (Phasing) → analyser → destination`. `masterGain` è l'UNICO
 *   nodo che somma dry+tutti gli FX (i send si collegano tutti direttamente a
 *   lui) — è quindi il solo punto che rappresenta realmente "l'uscita
 *   corrente del synth" già completa. È "prima della master chain" nel senso
 *   che precede lo stadio condiviso a valle (Leslie "Phasing" + analyser +
 *   destination, che nel synth reale mixa anche i drum) — hook point:
 *   `SynthEffects.masterGain`.
 *
 * Il tap di carrier/modulatore e l'uscita verso la destinazione esterna sono
 * connessioni ESPLICITE gestite da questa classe (mai dal chiamante): in
 * questo modo setVocoderEnabled(true/false) può collegare/scollegare in modo
 * idempotente, senza mai creare connessioni duplicate se chiamato più volte
 * di fila con lo stesso valore (un rischio concreto in Web Audio: chiamare
 * `.connect()` due volte tra due stessi nodi crea DUE connessioni parallele,
 * raddoppiando il segnale ad ogni toggle — qui non può succedere).
 *
 * Nessuna UI/knob in questo step — solo motore, testabile da console con
 * setVocoderEnabled(bool) e setVocoderMix(0-1).
 */

const NUM_BANDS_DEFAULT = 10;   // banco filtri classico: 8-12 bande
const FREQ_MIN = 100;           // Hz, limite basso banda vocale
const FREQ_MAX = 8000;          // Hz, limite alto (sibilanti/intelligibilità)
const BAND_Q = 5;               // Q costante su bande log-spaziate ≈ banda proporzionale costante
const ENVELOPE_LOWPASS_HZ = 25; // inviluppo: rectifier + lowpass ~20-30Hz (da spec)
const ENVELOPE_MAKEUP_GAIN = 20; // guadagno di recupero dopo raddrizzamento+lowpass (voce tipica è debole: banda BP Q=5 → |x| → LP 25Hz arriva a ~0.03-0.06, ×20 porta il bandGain verso l'unity)
const MIX_SMOOTH_TC = 0.02;     // time-constant per setTargetAtTime sul crossfade dry/wet

// Curva WaveShaper per il raddrizzatore a onda intera dell'inviluppo: y = |x|.
// Generata una sola volta e condivisa da tutte le bande (sola lettura, mai mutata).
function makeRectifierCurve() {
  const N = 1024;
  const curve = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const x = (i / (N - 1)) * 2 - 1; // -1..1
    curve[i] = Math.abs(x);
  }
  return curve;
}
const RECTIFIER_CURVE = makeRectifierCurve();

export class VocoderEngine {
  /**
   * @param {AudioContext} ctx
   * @param {Object}   [opts]
   * @param {AudioNode} [opts.carrierInput]   nodo esterno da cui tappare il carrier (es. SynthEffects.masterGain)
   * @param {AudioNode} [opts.modulatorInput] nodo esterno da cui tappare il modulatore (es. voice inputGain) — può arrivare dopo via setModulatorSource()
   * @param {AudioNode} [opts.destination]    nodo esterno a cui inviare l'uscita del vocoder quando enabled
   * @param {number}    [opts.numBands=10]    numero di bande del banco filtri (8-12)
   */
  constructor(ctx, opts = {}) {
    this.ctx = ctx;
    this._numBands = Math.max(1, (opts.numBands ?? NUM_BANDS_DEFAULT) | 0);

    // Nodi esterni "produttori"/"consumatori" — riferimenti soltanto, il
    // collegamento vero avviene in _connect*/_disconnect* sotto controllo di enabled.
    this._carrierSource   = opts.carrierInput   ?? null;
    this._modulatorSource = opts.modulatorInput ?? null;
    this._destination     = opts.destination    ?? null;

    this._enabled = false;
    this._mix     = 1; // 0 = solo passthrough carrier (dry interno), 1 = solo segnale vocoded

    // Stato di collegamento reale — garantisce idempotenza di enable/disable
    // e di eventuali cambi di sorgente/destinazione a runtime.
    this._connectedCarrier   = false;
    this._connectedModulator = false;
    this._connectedOutput    = false;
    this._dryRouted          = false; // true quando l'arco diretto carrier→destination è sostituito da carrier→_dryDuck→destination

    this._buildGraph();
  }

  // ─────────────────────────────────────────────────────────────────────────
  //  COSTRUZIONE GRAFO (rete interna permanente — mai ricostruita)
  // ─────────────────────────────────────────────────────────────────────────
  _buildGraph() {
    const A = this.ctx;

    // Ingressi interni permanenti: i produttori esterni si (dis)collegano qui,
    // mai direttamente sui nodi del banco filtri.
    this.carrierIn   = A.createGain(); this.carrierIn.gain.value   = 1;
    this.modulatorIn = A.createGain(); this.modulatorIn.gain.value = 1;

    // ── Banco filtri: N coppie bandpass log-spaziate, Q costante ─────────────
    this._bands  = [];
    this._sumBus = A.createGain(); this._sumBus.gain.value = 1; // somma delle bande = segnale vocoded

    const N = this._numBands;
    for (let i = 0; i < N; i++) {
      const t    = N === 1 ? 0 : i / (N - 1);
      const freq = FREQ_MIN * Math.pow(FREQ_MAX / FREQ_MIN, t); // spaziatura logaritmica

      // ── Ramo modulatore: bandpass → raddrizzatore → lowpass (inviluppo) → makeup
      const modBP = A.createBiquadFilter();
      modBP.type = "bandpass"; modBP.frequency.value = freq; modBP.Q.value = BAND_Q;

      const rectifier = A.createWaveShaper();
      rectifier.curve = RECTIFIER_CURVE;

      const envLP = A.createBiquadFilter();
      envLP.type = "lowpass"; envLP.frequency.value = ENVELOPE_LOWPASS_HZ; envLP.Q.value = 0.7071;

      const envMakeup = A.createGain();
      envMakeup.gain.value = ENVELOPE_MAKEUP_GAIN;

      this.modulatorIn.connect(modBP);
      modBP.connect(rectifier);
      rectifier.connect(envLP);
      envLP.connect(envMakeup);

      // ── Ramo carrier: bandpass → gain (modulato in ampiezza dall'inviluppo) → sumBus
      const carBP = A.createBiquadFilter();
      carBP.type = "bandpass"; carBP.frequency.value = freq; carBP.Q.value = BAND_Q;

      const bandGain = A.createGain();
      bandGain.gain.value = 0; // valore base 0: il gain reale arriva SOLO dall'inviluppo (AudioParam a-rate)

      this.carrierIn.connect(carBP);
      carBP.connect(bandGain);
      envMakeup.connect(bandGain.gain);   // inviluppo → AudioParam (connessione audio-rate su .gain)
      bandGain.connect(this._sumBus);

      this._bands.push({ freq, modBP, rectifier, envLP, envMakeup, carBP, bandGain });
    }

    // ── Livello WET (somma bande), scalato da mix ─────────────────────────────
    // NOTA: nessun pass-through "dry" interno qui. Il carrier (this._carrierSource,
    // tipicamente SynthEffects.masterGain) raggiunge già la destinazione finale
    // per la propria via diretta, indipendente dal vocoder (send in parallelo,
    // come ogni altro FX di SynthEffects). Se questo output ri-sommasse anche una
    // copia dry, a mix=0 il dry arriverebbe DUE volte a destinazione (raddoppio
    // di ampiezza) invece di restare invariato/trasparente. Qui trasportiamo
    // quindi solo il contributo aggiuntivo del vocoder (bande sommate × mix).
    this._wetGain = A.createGain();
    this._sumBus.connect(this._wetGain);

    this.outputGain = A.createGain(); this.outputGain.gain.value = 1;
    this._wetGain.connect(this.outputGain);

    // Duck del dry: quando enabled, l'arco diretto carrierSource→destination
    // (es. masterGain→leslie, creato da SynthEffects) viene sostituito da
    // carrierSource→_dryDuck→destination con gain 1−mix: a mix alto il synth
    // diretto si abbassa invece di seppellire il segnale vocoded. NON si può
    // duckare masterGain.gain: è pilotato da applyState (volume/tremolo).
    this._dryDuck = A.createGain(); this._dryDuck.gain.value = 1;

    this._applyMix();
  }

  _applyMix() {
    const now = this.ctx.currentTime;
    this._wetGain.gain.setTargetAtTime(this._mix, now, MIX_SMOOTH_TC);
    this._dryDuck.gain.setTargetAtTime(1 - this._mix, now, MIX_SMOOTH_TC);
  }

  // ─────────────────────────────────────────────────────────────────────────
  //  API pubblica (per test da console — nessuna UI in questo step)
  // ─────────────────────────────────────────────────────────────────────────

  /** 0 = solo passthrough del carrier (dry interno), 1 = solo segnale vocoded */
  setVocoderMix(value) {
    this._mix = Math.max(0, Math.min(1, value));
    this._applyMix();
  }
  getVocoderMix() { return this._mix; }

  /** Collega/scollega l'intero grafo esterno (carrier+modulatore+uscita) — idempotente. */
  setVocoderEnabled(enabled) {
    const on = !!enabled;
    if (on === this._enabled) return; // già in quello stato: nessuna connessione duplicata
    this._enabled = on;
    if (on) {
      this._connectCarrier();
      this._connectModulator();
      this._connectOutput();
      this._routeDry();
    } else {
      this._unrouteDry();
      this._disconnectCarrier();
      this._disconnectModulator();
      this._disconnectOutput();
    }
  }
  isVocoderEnabled() { return this._enabled; }

  /** Cambia la sorgente carrier a runtime, ricollegando se già enabled. */
  setCarrierSource(node) {
    this._unrouteDry();
    this._disconnectCarrier();
    this._carrierSource = node ?? null;
    if (this._enabled) { this._connectCarrier(); this._routeDry(); }
  }

  /** Attacca/sostituisce la sorgente modulatore (mic) — tipicamente disponibile
   *  in ritardo rispetto al costruttore, una volta ottenuto il permesso microfono. */
  setModulatorSource(node) {
    this._disconnectModulator();
    this._modulatorSource = node ?? null;
    if (this._enabled) this._connectModulator();
  }

  /** Cambia la destinazione dell'uscita a runtime, ricollegando se già enabled. */
  setDestination(node) {
    this._unrouteDry();
    this._disconnectOutput();
    this._destination = node ?? null;
    if (this._enabled) { this._connectOutput(); this._routeDry(); }
  }

  getNumBands()      { return this._numBands; }
  getCarrierSource()   { return this._carrierSource; }
  getModulatorSource() { return this._modulatorSource; }

  // ─────────────────────────────────────────────────────────────────────────
  //  Connessioni esterne — sempre guardate da un flag di stato, mai "a occhio":
  //  ogni connect ha l'esatto disconnect simmetrico sullo stesso nodo target.
  // ─────────────────────────────────────────────────────────────────────────
  _connectCarrier() {
    if (this._connectedCarrier || !this._carrierSource) return;
    this._carrierSource.connect(this.carrierIn);
    this._connectedCarrier = true;
  }
  _disconnectCarrier() {
    if (!this._connectedCarrier || !this._carrierSource) return;
    try { this._carrierSource.disconnect(this.carrierIn); } catch (e) { /* già scollegato altrove */ }
    this._connectedCarrier = false;
  }

  _connectModulator() {
    if (this._connectedModulator || !this._modulatorSource) return;
    this._modulatorSource.connect(this.modulatorIn);
    this._connectedModulator = true;
  }
  _disconnectModulator() {
    if (!this._connectedModulator || !this._modulatorSource) return;
    try { this._modulatorSource.disconnect(this.modulatorIn); } catch (e) { /* già scollegato altrove */ }
    this._connectedModulator = false;
  }

  _connectOutput() {
    if (this._connectedOutput || !this._destination) return;
    this.outputGain.connect(this._destination);
    this._connectedOutput = true;
  }
  _disconnectOutput() {
    if (!this._connectedOutput || !this._destination) return;
    try { this.outputGain.disconnect(this._destination); } catch (e) { /* già scollegato altrove */ }
    this._connectedOutput = false;
  }

  // ── Duck del dry: sostituzione reversibile dell'arco carrier→destination ──
  _routeDry() {
    if (this._dryRouted || !this._carrierSource || !this._destination) return;
    try {
      // Se l'arco diretto non esiste, disconnect lancia: in quel caso NON
      // inseriamo il duck (creeremmo un percorso dry che prima non c'era).
      this._carrierSource.disconnect(this._destination);
    } catch (e) { return; }
    this._carrierSource.connect(this._dryDuck);
    this._dryDuck.connect(this._destination);
    this._dryDuck.gain.setTargetAtTime(1 - this._mix, this.ctx.currentTime, MIX_SMOOTH_TC);
    this._dryRouted = true;
  }
  _unrouteDry() {
    if (!this._dryRouted) return;
    try { this._carrierSource.disconnect(this._dryDuck); } catch (e) {}
    try { this._dryDuck.disconnect(this._destination);   } catch (e) {}
    this._carrierSource.connect(this._destination); // ripristina l'arco originale
    this._dryRouted = false;
  }

  // ─────────────────────────────────────────────────────────────────────────
  //  Teardown completo — scollega prima l'esterno (idempotente), poi la rete
  //  interna (nessun oscillatore da fermare: solo filtri/gain passivi).
  // ─────────────────────────────────────────────────────────────────────────
  destroy() {
    this.setVocoderEnabled(false); // passa da _unrouteDry: l'arco diretto viene ripristinato
    try { this.outputGain.disconnect(); } catch (e) {}
    try { this._dryDuck.disconnect();   } catch (e) {}
    try { this._wetGain.disconnect();   } catch (e) {}
    try { this._sumBus.disconnect();    } catch (e) {}
    try { this.carrierIn.disconnect();  } catch (e) {}
    try { this.modulatorIn.disconnect();} catch (e) {}
    for (const b of this._bands) {
      try { b.modBP.disconnect();     } catch (e) {}
      try { b.rectifier.disconnect(); } catch (e) {}
      try { b.envLP.disconnect();     } catch (e) {}
      try { b.envMakeup.disconnect(); } catch (e) {}
      try { b.carBP.disconnect();     } catch (e) {}
      try { b.bandGain.disconnect();  } catch (e) {}
    }
    this._bands = [];
  }
}

export default VocoderEngine;
