/**
 * NOVA — SynthEngine.js  v3.0
 * FM Synthesis: OSC2 modula la frequenza di OSC1 (carrier)
 *   fmAmount (0-100) : profondità FM — β = fmAmount/100 × 2 (freq-indipendente)
 *   fmRatio  (0.5-8) : freq OSC2 = freq_carrier × fmRatio
 *   fmEnvelope (0-100): FM decade nel tempo (alto → attacco brillante poi si ammorbidisce)
 *   fmFeedback (0-100): OSC2 si auto-modula (suoni metallici/glitch)
 * Quando fmAmount = 0, OSC2 si comporta come prima (additive).
 */
import { waveType } from "./SynthPresets.js";
import { OscFX } from "./SynthEffects.js";
import { getGlobalA4 } from "./tuningState.js";

// ─── Definizioni armoniche per PeriodicWave ───────────────────────────────────
// Ogni entry: { real: Float32Array(64), imag: Float32Array(64) }
// real[n]=coseno, imag[n]=seno dell'n-esima armonica; indice 0=DC (sempre 0)
const _mkWT = (pairs) => {
  const real = new Float32Array(64), imag = new Float32Array(64);
  pairs.forEach(([n, a]) => { imag[n] = a; });
  return { real, imag };
};

const WAVETABLE_DEFS = {
  // Hammond B3: armoniche 1,2,3,4,6,8,9,10 (drawbar model)
  Organ: _mkWT([[1,1.0],[2,0.7],[3,0.85],[4,0.4],[6,0.5],[8,0.3],[9,0.2],[10,0.12]]),

  // Clavinet: attacco percussivo, armoniche pari prominenti
  Clavinet: _mkWT([[1,1.0],[2,0.8],[3,0.3],[4,0.55],[5,0.1],[6,0.3],[8,0.2]]),

  // Brass: formante in crescendo poi calo (spettro centrato sulla 3a-4a armonica)
  Brass: _mkWT([[1,0.5],[2,0.85],[3,1.0],[4,0.85],[5,0.65],[6,0.45],[7,0.28],[8,0.15]]),

  // Vocale /a/: F1~800Hz, F2~1200Hz simulati con armoniche 2,3,6
  Vocal_Aah: _mkWT([[1,0.5],[2,1.0],[3,0.75],[4,0.25],[5,0.15],[6,0.35],[7,0.1]]),

  // Vocale /u/: F1~300Hz (sotto fondamentale), F2~800Hz — sound chiuso/profondo
  Vocal_Ooh: _mkWT([[1,1.0],[2,0.4],[3,0.07],[4,0.03]]),

  // Campana: parziali inarmoniche approssimate con armoniche dispari
  Bell: _mkWT([[1,0.5],[3,0.275],[5,0.15],[9,0.075],[11,0.035]]),

  // PWM: quadra al 25% di duty cycle (Fourier: imag[n] = (2/nπ)·sin(n·π·0.25))
  PWM: (() => {
    const real = new Float32Array(64), imag = new Float32Array(64);
    for (let n = 1; n < 64; n++)
      imag[n] = (2 / (n * Math.PI)) * Math.sin(n * Math.PI * 0.25);
    return { real, imag };
  })(),

  // DigitalSaw: sega con roll-off lento (1/√n invece di 1/n) — più brillante/aliasing
  DigitalSaw: (() => {
    const real = new Float32Array(64), imag = new Float32Array(64);
    for (let n = 1; n < 64; n++)
      imag[n] = Math.pow(-1, n + 1) / Math.sqrt(n);
    return { real, imag };
  })(),

  // SoftSine: sine con 2a e 3a armonica leggera — calore analogico
  SoftSine: _mkWT([[1,1.0],[2,0.10],[3,0.05]]),
};

const MAX_VOICES = 64;
// Dimensione MASSIMA del pool di voci (top della gamma PRO 32-64): più voci
// di così non servono nemmeno su un desktop — oltre sarebbe solo RAM sprecata
// in nodi sempre accesi mai usati.
const MAX_POOL_SIZE = 64;
// Dimensione di default del pool per un'istanza creata senza setPoolSize()
// (uso diretto fuori da AudioEngine): coerente con il vecchio POOL_SIZE=16.
// AudioEngine la sovrascrive sempre dal livello PERFORMANCE (ECO 16 /
// STANDARD 24 / PRO 64) PRIMA di warmUp().
const DEFAULT_POOL_SIZE = 16;

// Slot del pool di voci: _maxActiveVoices possono essere "active" insieme, gli
// slot extra ospitano le code di release ("releasing") senza consumare
// polifonia. La dimensione del pool è DINAMICA (setPoolSize, guidata dal
// Performance Mode): più slot = più code di release che finiscono il loro
// release naturale prima che una nuova nota debba rubare una voce udibile.

// ── Micro-fade anti-click (voice stealing / componenti mutati) ───────────────
// PRE_RAMP_MAX: durata massima della pre-rampa d'envelope quando una voce
// viene RUBATA (progEnv). Range richiesto 5-10ms → 8ms; resta comunque
// limitato a metà attacco (`att * 0.5`) perché una pre-rampa >= attacco
// collide con la rampa d'attacco sullo stesso istante (click, v. commento in
// progEnv). Su una voce live rubata a sustain pieno l'effetto udibile è un
// fade-in di 5-10ms invece del taglio secco.
const PRE_RAMP_MAX = 0.008;
// MUTE_FADE: fade di azzeramento dei componenti mutati nella nota nuova
// (oscillatore a mix 0, noise spento). Era 3ms — troppo corto su device lenti
// con polifonia satura: il taglio di un componente a livello udibile produceva
// un micro-pop. 6ms è dentro il range 5-10ms richiesto e inudibile come ritardo.
const MUTE_FADE = 0.006;
// Zero esatto a fade concluso (rampa verso 0.0001, poi setValueAtTime(0)).
// Usato anche come baseline del gate-off (scheduleGateOff): il disconnect
// dell'arco env→dest avviene SOLO a fade concluso, mai prima.
const MUTE_ZERO = MUTE_FADE + 0.001;

// Ancoraggio della rampa successiva quando l'inviluppo ha ESAURITO i suoi
// eventi di automazione.
//
// linearRampToValueAtTime NON interpola da "adesso": interpola dall'evento di
// automazione precedente. Su una nota tenuta a lungo quell'evento è la fine
// dell'inviluppo, anche molti secondi nel passato — la rampa di rilascio
// risulta quindi calcolata su [fineInviluppo → now+rel] invece che su
// [now → now+rel], e all'istante del rilascio il gain SALTA di colpo al punto
// già interpolato di quella retta. È il "tic" udibile al rilascio, tanto più
// forte quanto più a lungo la nota è stata tenuta (salto = livello × H/(H+rel));
// sulle note brevi è impercettibile perché H è piccolo, e sui preset percussivi
// con sustain 0 non esiste affatto perché il livello di partenza è già zero.
//
// Si ancora al livello di assestamento memorizzato al noteOn e NON a
// param.value: quest'ultimo legge il valore a ctx.currentTime, che è quello
// sbagliato quando `now` è schedulato in anticipo dal lookahead del Sequencer.
// Se l'inviluppo è ancora in corso non si tocca nulla: lì cancelAndHoldAtTime
// ha eventi futuri da cancellare e fa già il suo lavoro correttamente.
//
// Il marcatore viene CONSUMATO (azzerato) dopo l'uso: una volta programmato il
// rilascio, l'automazione della voce non è più quella dell'inviluppo, e
// riancorare al livello di sustain la farebbe risalire di colpo — sarebbe un
// click al posto di quello tolto. Per lo stesso motivo l'ancoraggio NON va
// applicato in progEnv, dove la voce riusata può trovarsi a metà rilascio.
function anchorIfSettled(envNode, t) {
  const settleAt = envNode?._novaSettleAt;
  if (settleAt === undefined || t < settleAt) return;
  try { envNode.gain.setValueAtTime(envNode._novaSettleLvl ?? 0, t); } catch (e) {}
  envNode._novaSettleAt = undefined;
}

export class SynthEngine {
  constructor(ctx, dest) {
    this.ctx  = ctx;
    this.dest = dest;

    // Cache PeriodicWave — creata una volta per istanza, non ad ogni nota
    this._periodicWaves = {};
    for (const [name, { real, imag }] of Object.entries(WAVETABLE_DEFS)) {
      this._periodicWaves[name] = ctx.createPeriodicWave(real, imag, { disableNormalization: false });
    }

    // Buffer di rumore (bianco + rosa) — generati una sola volta per istanza,
    // stesso principio di DrumEngine._makeNoiseBuf, invece di rigenerarli ad
    // ogni noteOn. Le due serie condividono lo stesso draw casuale per campione
    // (esattamente come l'IIR pink originale), così il blend noiseColor in
    // noteOn (white*(1-c) + pink*c) resta identico riproducendolo via due
    // BufferSource sommati con gain invece che pre-miscelato nel buffer.
    this._buildNoiseBuffers();

    // Pitch Bend
    this.pitchBendSrc = ctx.createConstantSource();
    this.pitchBendSrc.offset.value = 0;
    this.pitchBendSrc.start();

    // LFO
    this.lfoOsc    = ctx.createOscillator(); this.lfoOsc.frequency.value = 0.5;
    this.lfoFiltG  = ctx.createGain(); this.lfoFiltG.gain.value  = 0;
    this.lfoPitchG = ctx.createGain(); this.lfoPitchG.gain.value = 0;
    // Sample & Hold: sorgente alternativa al sine, un ConstantSourceNode il cui
    // offset viene "scattato" a intervalli regolari (setInterval + setValueAtTime,
    // stesso principio già usato per il Pitch Shifter in SynthEffects.js) —
    // niente rampa, un salto netto, a differenza dell'oscillazione fluida del sine.
    this.lfoSHSrc  = ctx.createConstantSource(); this.lfoSHSrc.offset.value = 0;
    // Selettore sorgente: gate a gain 0/1 SEMPRE collegati (mai connect/disconnect
    // dinamici in _applyLFO) — evita qualunque rischio di collegamento perso o
    // fallito silenziosamente. Solo il gain dei gate cambia, mai la topologia.
    this.lfoSineGate = ctx.createGain(); this.lfoSineGate.gain.value = 1; // default: Sine attivo
    this.lfoSHGate   = ctx.createGain(); this.lfoSHGate.gain.value   = 0;
    this.lfoOsc.connect(this.lfoSineGate);
    this.lfoSHSrc.connect(this.lfoSHGate);
    this.lfoSineGate.connect(this.lfoFiltG);
    this.lfoSineGate.connect(this.lfoPitchG);
    this.lfoSHGate.connect(this.lfoFiltG);
    this.lfoSHGate.connect(this.lfoPitchG);
    this._lfoSHRate = null;
    this._shTimer   = null;
    this.lfoOsc.start();
    this.lfoSHSrc.start();

    // Per-oscillator stereo panners — persistent, aggiornabili in real-time
    this.osc1Panner = ctx.createStereoPanner(); this.osc1Panner.pan.value = -0.2; this.osc1Panner.connect(dest);
    this.osc2Panner = ctx.createStereoPanner(); this.osc2Panner.pan.value =  0.0; this.osc2Panner.connect(dest);
    this.osc3Panner = ctx.createStereoPanner(); this.osc3Panner.pan.value =  0.2; this.osc3Panner.connect(dest);

    // Per-oscillator mini-FX chain: env → OscFX → panner → dest
    this.osc1FX = new OscFX(ctx, this.osc1Panner);
    this.osc2FX = new OscFX(ctx, this.osc2Panner);
    this.osc3FX = new OscFX(ctx, this.osc3Panner);

    this._voices      = [];
    this._activeNotes = {};
    this._heldNotes   = {};
    this._holdEnabled = false;
    this._lastMidi    = null;
    this._releasingVoices = []; // voci in release naturale, per il cut monofonico (vedi noteOn)
    // Tetto di polifonia effettivo, regolabile a runtime via setMaxVoices()
    // (Performance Mode) — mai oltre MAX_VOICES, di default non ristretto.
    this._maxActiveVoices = MAX_VOICES;

    for (let i = 0; i < MAX_VOICES; i++) {
      this._voices.push({ index:i, midiNote:null, active:false, startTime:0, envs:[], oscs:[], releaseTimeout:null });
    }

    // Pool di voci pooled: la costruzione è SINCRONA e COMPLETA, ma parte solo
    // da warmUp() (mai dal constructor): un synth appena creato che non suona
    // non alloca ~21 nodi × poolSize inutilmente (es. le 4 tracce del
    // sequencer restano a costo zero finché non suonano). warmUp() è chiamato
    // da AudioEngine subito dopo la creazione (synth live all'init, traccia
    // alla prima nota in _ensureTrackSynth), quindi quando la PRIMA nota
    // arriva il pool è già interamente costruito: il noteOn riprogramma solo
    // AudioParam su nodi esistenti, zero createOscillator/createGain nel
    // percorso caldo.
    this._pooledVoices   = [];
    this._poolSize       = DEFAULT_POOL_SIZE; // ridimensionato da setPoolSize
    this._poolStarted    = false;

    // Keep-alive silenzioso: UN oscillatore per istanza, sempre acceso,
    // diretto sull'uscita fisica (ctx.destination: a valle di tutto, non
    // tocca la catena synth/FX né il master del preset). Lo stream audio
    // non diventa mai silenzio digitale nei vuoti tra le note: misurato via
    // [AUDIOTIMING], il primo noteOn dopo ~10s di silenzio pagava un drift
    // di scheduling ~8× (media 4.27ms vs 0.53ms, picco 10.67ms) — throttling
    // CPU/pipeline audio del device a stream fermo. Sine 20Hz a gain 0.0001
    // (≈ -80dB): sotto la banda riproducibile dagli speaker del telefono e
    // sotto il noise floor — fisicamente inudibile.
    this._keepAliveOsc = ctx.createOscillator();
    this._keepAliveOsc.type = "sine";
    this._keepAliveOsc.frequency.value = 20;
    this._keepAliveGain = ctx.createGain();
    this._keepAliveGain.gain.value = 0.0001;
    this._keepAliveOsc.connect(this._keepAliveGain);
    this._keepAliveGain.connect(ctx.destination);
    this._keepAliveOsc.start();
  }

  // Limita la polifonia attiva a runtime (Performance Mode ECO/STANDARD/PRO) —
  // non ridimensiona il pool, riduce solo quanti slot _claimVoice() può tenere
  // in stato "active". Se il limite scende mentre note sono attive oltre la
  // nuova soglia, non vengono tagliate: finiscono il loro release naturale,
  // evitando click. Il tetto assoluto è MAX_VOICES (64).
  setMaxVoices(n) {
    this._maxActiveVoices = Math.max(1, Math.min(MAX_VOICES, n | 0));
  }

  // Ridimensiona il pool di voci a runtime (Performance Mode ECO/STANDARD/PRO):
  //   ECO → 16 slot, STANDARD → 24, PRO → 64 (vedi PERFORMANCE_LEVELS.poolSize).
  // Crescita: costruisce SUBITO gli slot mancanti (sincrono, una tantum) così
  // il livello PRO è operativo con tutte le sue voci appena attivato.
  // Decrescita: gli slot già costruiti oltre il nuovo limite restano dormienti
  // e ignoti a _claimVoice — NESSUN nodo viene distrutto (zero GC, zero rischio
  // di click): le voci che stanno ancora suonando (active/releasing) finiscono
  // il loro ciclo naturale e da lì in poi non vengono più riusate.
  setPoolSize(n) {
    const size = Math.max(1, Math.min(MAX_POOL_SIZE, n | 0));
    if (size === this._poolSize) return;
    this._poolSize = size;
    if (!this._poolStarted) return; // warmUp() userà la nuova dimensione
    for (let i = 0; i < this._poolSize; i++) {
      if (!this._pooledVoices[i]) this._buildPooledVoice(i);
    }
  }

  getPoolSize() { return this._poolSize; }

  // Riscaldamento proattivo del pool: costruisce TUTTE le voci in anticipo,
  // prima che l'utente suoni. Chiamato da AudioEngine.init() per il synth
  // principale e da _ensureTrackSynth per le tracce — così la PRIMA nota a
  // freddo trova il pool interamente costruito.
  //
  // La costruzione è SINCRONA E COMPLETA in un solo burst: niente più
  // setTimeout(0) che spalmavano l'allocazione (~84 nodi a giro) nei primi
  // secondi di playback — è quell'allocazione differita che, su device lenti,
  // faceva scattare la GC mentre le prime note erano in attacco (il crepitio
  // 1.5-2.5s segnalato). Il costo (~21 nodi × poolSize) è pagato UNA volta al
  // momento della creazione del synth, mai mentre si suona.
  warmUp() {
    if (this._poolStarted) return;
    this._poolStarted = true;
    for (let i = 0; i < this._poolSize; i++) {
      if (!this._pooledVoices[i]) this._buildPooledVoice(i);
    }
  }


  _buildNoiseBuffers() {
    const A = this.ctx;
    const bufSize   = A.sampleRate * 2;
    const bufWhite  = A.createBuffer(1, bufSize, A.sampleRate);
    const bufPink   = A.createBuffer(1, bufSize, A.sampleRate);
    const dataWhite = bufWhite.getChannelData(0);
    const dataPink  = bufPink.getChannelData(0);
    let b0=0,b1=0,b2=0,b3=0,b4=0,b5=0,b6=0;
    for (let i = 0; i < bufSize; i++) {
      const white = Math.random() * 2 - 1;
      // Pink noise (Paul Kellett algorithm)
      b0 = 0.99886*b0 + white*0.0555179; b1 = 0.99332*b1 + white*0.0750759;
      b2 = 0.96900*b2 + white*0.1538520; b3 = 0.86650*b3 + white*0.3104856;
      b4 = 0.55000*b4 + white*0.5329522; b5 = -0.7616*b5 - white*0.0168980;
      const pink = (b0+b1+b2+b3+b4+b5+b6+white*0.5362) * 0.11;
      b6 = white * 0.115926;
      dataWhite[i] = white;
      dataPink[i]  = pink;
    }
    this._noiseBufWhite = bufWhite;
    this._noiseBufPink  = bufPink;
  }

  _getFreeVoice() {
    const limit = Math.min(this._voices.length, this._maxActiveVoices);
    for (let i = 0; i < limit; i++) if (!this._voices[i].active) return this._voices[i];
    let oldest = null;
    for (let i = 0; i < limit; i++) {
      const v = this._voices[i];
      if (!oldest || v.startTime < oldest.startTime) oldest = v;
    }
    return oldest;
  }

  _silenceVoice(v) {
    if (v.releaseTimeout) { clearTimeout(v.releaseTimeout); v.releaseTimeout = null; }
    v.envs.forEach(e => {
      try { e.node.gain.cancelScheduledValues(this.ctx.currentTime); e.node.gain.setValueAtTime(0, this.ctx.currentTime); } catch(err) {}
    });
    this._killOscs(v);
    v.active = false; v.midiNote = null; v.envs = []; v.oscs = [];
  }

  // v.oscs contiene sia OscillatorNode che GainNode ausiliari (FM).
  // I try-catch assorbono le chiamate non valide su GainNode.
  _killOscs(v) {
    v.oscs.forEach(o => {
      try { this.pitchBendSrc.disconnect(o.detune); } catch(e) {}
      try { this.lfoPitchG.disconnect(o.detune);    } catch(e) {}
      try { o.stop();       } catch(e) {}
      try { o.disconnect(); } catch(e) {}
    });
    v.envs.forEach(e => { try { e.node.disconnect(); } catch(err) {} });
  }

  // ─────────────────────────────────────────────────────────────────────────────
  //  VOICE POOLING — percorso ATTIVO: noteOn/noteOff passano da qui.
  //  (_noteOnLegacy/_release/_getFreeVoice restano nel file senza chiamanti,
  //  solo per il test A/B — pulizia dopo la verifica)
  // ─────────────────────────────────────────────────────────────────────────────
  // Costruisce UNA voce pooled a topologia superset: tutti gli oscillatori
  // (OSC1/2/3/SUB) e le sorgenti noise sono creati una volta, avviati subito
  // e MAI fermati (OscillatorNode/BufferSource sono one-shot: dopo stop()
  // non ripartono). Il riuso per nota avviene in _programVoice riprogrammando
  // frequenze/waveform/gain/envelope — zero allocazioni per nota.
  //
  // La voce nasce in stato "free" con gli archi d'uscita env→destinazione
  // NON collegati (elencati in `outs`): per il pull model l'intero
  // sottografo — oscillatori inclusi — non viene renderizzato finché
  // _claimVoice non collega le uscite (gate ON; _freePooledVoice le
  // scollega di nuovo). Stesso principio del bypass
  // fisico degli insert per-traccia in AudioEngine (_gateTrackFx).
  //
  // FM: osc2 fa da modulante (osc2 → fmDepth → osc1.frequency, pre-cablato
  // a gain 0 — non è un ciclo). Il feedback FM invece NON viene pre-cablato:
  // l'arco fmFeed → osc2.frequency chiuderebbe un ciclo senza DelayNode su
  // OGNI voce del pool (la spec muta i cicli delay-free, v. commento Phaser
  // in SynthEffects) — viene collegato on-demand da _programVoice
  // solo quando fmFeedback > 0.
  _buildPooledVoice(idx) {
    const A = this.ctx;

    // Un oscillatore sempre acceso con VCA (amp) + envelope, entrambi a 0.
    const mkPooledOsc = () => {
      const osc = A.createOscillator();
      osc.type = "sawtooth";            // placeholder: riprogrammato per nota
      osc.frequency.value = 440;
      const amp = A.createGain(); amp.gain.value = 0; // ampMul × mix per nota
      const env = A.createGain(); env.gain.value = 0; // inviluppo ADSR per nota
      osc.connect(amp); amp.connect(env);
      // Pitch bend + LFO pitch cablati UNA volta (oggi: 2 connect per nota,
      // più i disconnect simmetrici in _killOscs)
      this.pitchBendSrc.connect(osc.detune);
      this.lfoPitchG.connect(osc.detune);
      osc.start();
      return { osc, amp, env };
    };

    const o1  = mkPooledOsc();
    const o2  = mkPooledOsc();
    const o3  = mkPooledOsc();
    const sub = mkPooledOsc();
    sub.osc.type = "sine"; // il SUB è sempre sinusoide

    // FM pre-cablata (inerte a gain 0): osc2 modula la frequenza di osc1.
    const fmDepth = A.createGain(); fmDepth.gain.value = 0;
    o2.osc.connect(fmDepth);
    fmDepth.connect(o1.osc.frequency);
    // Feedback FM: solo il nodo + il suo ingresso; l'arco verso
    // osc2.frequency è on-demand (v. commento in testa). Un gain senza
    // uscita non viene renderizzato.
    const fmFeed = A.createGain(); fmFeed.gain.value = 0;
    o2.osc.connect(fmFeed);

    // Noise: due sorgenti loopate sempre attive + blend white/pink +
    // bandpass + livello — stessa topologia del percorso attuale in noteOn.
    const noiseW = A.createBufferSource(); noiseW.buffer = this._noiseBufWhite; noiseW.loop = true;
    const noiseP = A.createBufferSource(); noiseP.buffer = this._noiseBufPink;  noiseP.loop = true;
    const noiseGW = A.createGain(); noiseGW.gain.value = 0;
    const noiseGP = A.createGain(); noiseGP.gain.value = 0;
    const noiseBP = A.createBiquadFilter(); noiseBP.type = "bandpass"; noiseBP.frequency.value = 440; noiseBP.Q.value = 0.8;
    const noiseLvl = A.createGain(); noiseLvl.gain.value = 0;
    const noiseEnv = A.createGain(); noiseEnv.gain.value = 0;
    noiseW.connect(noiseGW); noiseGW.connect(noiseBP);
    noiseP.connect(noiseGP); noiseGP.connect(noiseBP);
    noiseBP.connect(noiseLvl); noiseLvl.connect(noiseEnv);
    noiseW.start(); noiseP.start();

    const voice = {
      index: idx,
      state: "free",          // "free" | "active" | "releasing"
      midiNote: null,
      startTime: 0,
      releaseTimeout: null,
      fmFeedConnected: false, // arco fmFeed→osc2.frequency attivo (on-demand)
      fmActive: false,        // voce partita in FM mode — congelato da _programVoice
      o1, o2, o3, sub,
      fmDepth, fmFeed,
      noise: { srcW: noiseW, srcP: noiseP, gW: noiseGW, gP: noiseGP, bp: noiseBP, lvl: noiseLvl, env: noiseEnv },
      // Archi d'uscita del gate fisico: creati da _claimVoice (gate ON),
      // rimossi da _freePooledVoice (gate OFF).
      // Da "free" NESSUNO è collegato → voce non renderizzata, costo zero.
      outs: [
        { node: o1.env,   dest: this.osc1FX.inputNode },
        { node: o2.env,   dest: this.osc2FX.inputNode },
        { node: o3.env,   dest: this.osc3FX.inputNode },
        { node: sub.env,  dest: this.dest },
        { node: noiseEnv, dest: this.dest },
      ],
      // Gate CPU per-oscillatore (sottoinsieme di `outs`, v. _programVoice):
      // timer del disconnect programmato dopo il fade quando l'oscillatore
      // è a mix 0 in questa nota. Azzerati in testa a _programVoice ad ogni
      // riprogrammazione così un timer della nota precedente non stacca per
      // errore un oscillatore che la nota nuova vuole acceso.
      oscMuteTimers: { o1: null, o2: null, o3: null, sub: null, noise: null },
    };

    if (!this._pooledVoices) this._pooledVoices = [];
    this._pooledVoices[idx] = voice;
    return voice;
  }

  // Sceglie dal pool la voce da usare per la prossima nota e la porta in
  // stato "active" con il gate d'uscita ON. Priorità:
  //   1. una voce "free" (non renderizzata, costo zero: la migliore);
  //   2. nessuna free → tra le "releasing", quella col release più vicino
  //      alla fine (releaseEnd minore): tagliarla è il furto meno udibile;
  //   3. tetto di polifonia raggiunto (o pool esaurito) → ruba la "active"
  //      più vecchia (startTime minore, stesso oldest-first di _getFreeVoice).
  // Le "active" sono limitate a _maxActiveVoices (Performance Mode,
  // setMaxVoices — stesso ruolo del limite in _getFreeVoice): le code di
  // release non consumano polifonia, occupano solo slot del pool.
  // Il giro è limitato a _poolSize (setPoolSize): le voci costruite oltre il
  // limite del livello attivo restano dormienti e non vengono MAI riusate.
  // Solo connect sugli archi `outs` (idempotente per spec Web Audio: un arco
  // già presente viene ignorato, mai duplicato) — zero creazione/distruzione
  // di nodi. Programmare frequenze/envelope/midiNote spetta a _programVoice.
  _claimVoice() {
    const pool = this._pooledVoices;
    if (!pool || pool.length === 0) return null;
    const limit = Math.min(pool.length, this._poolSize);

    let activeCount = 0, oldestActive = null;
    for (let i = 0; i < limit; i++) {
      const v = pool[i];
      if (!v || v.state !== "active") continue;
      activeCount++;
      if (!oldestActive || v.startTime < oldestActive.startTime) oldestActive = v;
    }

    let chosen = null;
    if (activeCount < this._maxActiveVoices) {
      for (let i = 0; i < limit; i++) {
        const v = pool[i];
        if (v && v.state === "free") { chosen = v; break; }
      }
      if (!chosen) {
        for (let i = 0; i < limit; i++) {
          const v = pool[i];
          if (v && v.state === "releasing" &&
              (!chosen || (v.releaseEnd ?? 0) < (chosen.releaseEnd ?? 0))) chosen = v;
        }
      }
    }
    if (!chosen) chosen = oldestActive;
    if (!chosen) return null;

    // Un timeout di release pendente porterebbe la voce a "free" (gate OFF)
    // mentre sta già suonando la nuova nota: va disarmato subito.
    if (chosen.releaseTimeout) { clearTimeout(chosen.releaseTimeout); chosen.releaseTimeout = null; }

    // Furto di una voce non-free: micro-rampa di sicurezza (24ms) dal valore
    // corrente verso zero su tutti gli env, così la riprogrammazione riparte
    // da ~zero invece che da sustain pieno. Il valore precedente (4ms) era
    // troppo corto per un device lento: con note in rapida successione la
    // voce rubata veniva tagliata quasi di scatto → click udibile. 24ms è
    // ancora impercettibile come ritardo ma abbastanza lungo da non sentire
    // il taglio. Con note schedulate in anticipo (sequencer, lookahead 25ms)
    // la rampa è già conclusa a startTime; per note live il cancelAndHoldAtTime
    // di progEnv/fadeZero in _programVoice subentra comunque con la propria
    // rampa equivalente.
    if (chosen.state !== "free") {
      const t = this.ctx.currentTime;
      for (const e of (chosen.envs ?? [])) {
        try {
          e.node.gain.cancelAndHoldAtTime(t);
          e.node.gain.linearRampToValueAtTime(0.0001, t + 0.024);
        } catch (err) {}
      }
    }


    // Gate ON: collega gli archi env→destinazione. Se la voce era "releasing"
    // o "active" sono già presenti e il connect è un no-op.
    for (const { node, dest } of chosen.outs) {
      try { node.connect(dest); } catch (e) {}
    }
    chosen.state = "active";
    // Invalida la cache diff degli update live (v. _updateLiveOscParams): la
    // riprogrammazione che segue riscrive mix/detune/noise con setP e progFreq,
    // e una cache sopravvissuta alla nota precedente farebbe saltare il primo
    // update live utile lasciando il parametro al valore vecchio. Stessa
    // trappola del _paramCache di SynthEffects sul filterNode, che ha un
    // secondo writer in AudioEngine.
    chosen._liveCache = null;
    return chosen;
  }

  // Programma una voce pooled (già scelta e gated da _claimVoice) per suonare
  // la nota `midi`: è il corpo di noteOn riscritto come RIPROGRAMMAZIONE di
  // parametri su nodi esistenti — zero createOscillator/createGain per nota.
  // Riferimento 1:1 con _noteOnLegacy (tenuto per il test A/B); differenze
  // deliberate:
  //   - niente ctx.resume(), cut monofonico, _activeNotes/_lastMidi: sono
  //     responsabilità del wrapper noteOn (coinvolgono altre
  //     voci e mappe d'istanza, non la singola voce da programmare);
  //   - filter cutoff/resonance/filterEnv NON compaiono qui né in noteOn:
  //     vivono sul filtro globale di SynthEffects, triggerati da
  //     AudioEngine.noteOn — il percorso pooled li eredita senza modifiche;
  //   - il fallback "nessun osc attivo" esce da o1 (→ osc1FX), non da dest
  //     diretto come oggi: la voce pooled non ha un arco di riserva verso
  //     dest e non se ne creano di nuovi.
  // Ogni AudioParam riusato viene prima congelato con cancelAndHoldAtTime:
  // le rampe della nota precedente non devono sopravvivere al retrigger, e
  // gli env scendono con una rampa-lampo (3ms) invece che di scatto —
  // una voce rubata arriva qui con gain ancora a livello udibile.
  _programVoice(voice, midi, st, velocity = 0.8, startTime = this.ctx?.currentTime) {
    if (!voice || !this.ctx) return;
    const A   = this.ctx;
    const now = startTime ?? A.currentTime;

    // Azzera eventuali gate-off pendenti dalla nota precedente: _claimVoice
    // ha già ricollegato tutti gli archi outs, quindi questa riprogrammazione
    // riparte da una baseline pulita — un timer vecchio non deve scollegare
    // più tardi un oscillatore che la nota nuova vuole acceso.
    for (const k of Object.keys(voice.oscMuteTimers)) {
      if (voice.oscMuteTimers[k]) { clearTimeout(voice.oscMuteTimers[k]); voice.oscMuteTimers[k] = null; }
    }

    const a4   = getGlobalA4();
    const freq = a4 * Math.pow(2, (midi - 69) / 12);
    const portamento = st.portamento ?? 0;
    const freqPrev = (portamento > 0.001 && this._lastMidi != null)
      ? a4 * Math.pow(2, (this._lastMidi - 69) / 12)
      : null;
    const safeVelocity = (typeof velocity === 'number' && isFinite(velocity) && velocity > 0) ? velocity : 0.8;
    const vol  = (st.volume ?? 0.85) * safeVelocity;

    // ── Vibrato "swell" (identico a noteOn: LFO condiviso, riarmato per nota) ──
    const lfoDelay = Math.max(st.lfoDelay ?? 0, 0);
    const lfoFade  = Math.max(st.lfoFadeTime ?? 0, 0);
    if (lfoDelay > 0.001 || lfoFade > 0.001) {
      const lfoTgt = st.lfoTarget ?? "Off";
      if (lfoTgt === "Pitch" || lfoTgt === "Filter") {
        const gainNode  = lfoTgt === "Pitch" ? this.lfoPitchG : this.lfoFiltG;
        const targetVal = (st.lfoDepth ?? 0) * (lfoTgt === "Pitch" ? 600 : 3000);
        // Questa scrittura scavalca la guardia diff di _applyLFO: invalidarla,
        // altrimenti il prossimo applyState crederebbe il gain gia' al valore
        // giusto e non lo riporterebbe piu' su dopo lo swell.
        this._lfoCache = null;
        gainNode.gain.cancelScheduledValues(now);
        gainNode.gain.setValueAtTime(0, now);
        if (lfoFade > 0.001) {
          gainNode.gain.setValueAtTime(0, now + lfoDelay);
          gainNode.gain.linearRampToValueAtTime(targetVal, now + lfoDelay + lfoFade);
        } else {
          gainNode.gain.setValueAtTime(targetVal, now + lfoDelay);
        }
      }
    }

    // ── Parametri FM (stessa semantica di noteOn) ─────────────────────────────
    const fmAmount  = st.fmAmount   ?? 0;    // 0-100
    const fmRatio   = st.fmRatio    ?? 1.0;  // 0.5-8
    const fmEnvAmt  = st.fmEnvelope ?? 0;    // 0-100
    const fmFeedAmt = st.fmFeedback ?? 0;    // 0-100
    // Congelato sulla voce per gli update live (v. _updateLiveOscParams):
    // il detune non va applicato a un carrier/modulante partito in FM
    voice.fmActive = fmAmount > 0.001;

    // ── Helpers di programmazione (specchio di mkEnv/mkOsc, senza create*) ────
    // setP: congela lo scheduling residuo (cancelAndHoldAtTime: niente ritorno
    // al valore pre-rampa come con cancelScheduledValues) e fissa il valore
    const setP = (param, v) => {
      param.cancelAndHoldAtTime(now);
      param.setValueAtTime(v, now);
    };


    const progWave = (osc, waveName) => {
      const pw = this._periodicWaves[waveName];
      if (pw) { osc.setPeriodicWave(pw); } else { osc.type = waveType(waveName); }
    };

    // Stessa logica frequenza/portamento di mkOsc: rampa esponenziale dalla
    // nota precedente se il portamento è attivo (per il modulante FM la
    // proporzione fFrom = f × freqPrev/freq equivale a freqPrev × fmRatio).
    const progFreq = (osc, f) => {
      const p = osc.frequency;
      p.cancelScheduledValues(now);
      if (freqPrev !== null) {
        const fFrom = f * (freqPrev / freq);
        p.setValueAtTime(Math.max(fFrom, 0.001), now);
        p.exponentialRampToValueAtTime(Math.max(f, 0.001), now + portamento);
      } else {
        // Micro-rampa 3ms: elimina il click di salto istantaneo sul carrier
        // (stesso pattern già applicato al modulatore FM sopra, invariato il ramo portamento).
        p.setValueAtTime(p.value, now);
        p.linearRampToValueAtTime(Math.max(f, 0.001), now + 0.003);
      }
    };

    // Stessi tempi/livelli di mkEnv, ma programmati sull'env gain esistente.
    // Parte da 0.001 a `now` come oggi (nota nuova = env da zero).
    const progEnv = (envNode, atkK, hldK, decK, susK, dc2K, su2K, relK) => {
      const att  = Math.max(st[atkK] ?? st.attack  ?? 0.03,  0.003);
      const hld  = Math.max(st[hldK] ?? 0,                   0);
      const dec  = Math.max(st[decK] ?? st.decay   ?? 0.12,  0.003);
      const sus  =          st[susK] ?? st.sustain ?? 0.80;
      const dec2 = Math.max(st[dc2K] ?? 0,                   0) * 5; // 0-1 → 0-5s
      const sus2 =          st[su2K] ?? sus;
      const rel  = Math.max(st[relK] ?? st.release ?? 0.35,  0.02);
      const g = envNode.gain;
      // Retrigger click-free su nodo riusato: congela l'eventuale rampa in
      // corso (stesso pattern di _releasePooled) e scendi a 0.001 con una
      // rampa-lampo invece del salto secco di setValueAtTime.
      // Su voce free (gain già 0) la differenza è solo il ritardo del pre-ramp.
      //
      // La durata del pre-ramp deve restare STRETTAMENTE minore dell'attacco.
      // Il tetto è PRE_RAMP_MAX (8ms, range 5-10ms richiesto per il soft-fade
      // delle voci rubate), ma con `att * 0.5` come guardia: se l'attacco è
      // 3ms il pre-ramp scende a 1.5ms. Il motivo: `att` ha un clamp minimo di
      // 3ms e ogni preset con attacco <= 3ms (51 dei 221) faceva cadere il
      // pre-ramp e la rampa d'attacco sullo STESSO istante. Due eventi di
      // automazione allo stesso tempo non si fondono: il valore arriva a 0.001
      // e poi salta a `vol` in un singolo campione — un click a banda larga ad
      // ogni nota (su GRAND PIANO i quattro inviluppi saltavano insieme, per
      // un totale di ~1.14 su scala 0-1). Con att >= 16ms il pre-ramp arriva
      // al tetto di 8ms (soft-fade pieno); con att tra 6 e 16ms resta tra
      // 3 e 8ms, sempre dentro il range anti-pop.
      const preRamp = Math.min(PRE_RAMP_MAX, att * 0.5);
      g.cancelAndHoldAtTime(now);
      g.linearRampToValueAtTime(0.001, now + preRamp);
      const t1 = now + att + hld;
      const t2 = t1 + dec;
      g.linearRampToValueAtTime(vol, now + att);
      if (hld > 0.001) g.linearRampToValueAtTime(vol, t1);
      g.linearRampToValueAtTime(vol * sus, t2);
      if (dec2 > 0.001) g.linearRampToValueAtTime(vol * sus2, t2 + dec2);
      // Istante e livello in cui l'inviluppo smette di avere eventi schedulati:
      // da lì in poi il gain è costante. Serve ad ancorare le rampe successive
      // (rilascio, retrigger) — v. anchorIfSettled.
      envNode._novaSettleAt  = (dec2 > 0.001) ? t2 + dec2 : t2;
      envNode._novaSettleLvl = vol * ((dec2 > 0.001) ? sus2 : sus);
      return { node: envNode, rel };
    };

    // Azzeramento click-free di un gain potenzialmente vivo (componente
    // udibile nella nota rubata ma spento nella nuova): discesa in MUTE_FADE
    // (6ms, dentro il range 5-10ms richiesto) invece del salto secco, poi
    // zero esatto a MUTE_ZERO. Un taglio più breve (3ms) su device lenti con
    // polifonia satura produceva un micro-pop: la rampa è ancora impercettibile
    // come ritardo ma abbastanza lunga da non sentire il taglio.
    const fadeZero = (param) => {
      param.cancelAndHoldAtTime(now);
      param.linearRampToValueAtTime(0.0001, now + MUTE_FADE);
      param.setValueAtTime(0, now + MUTE_ZERO);
    };

    // Gate CPU: scollega l'arco env→dest di un oscillatore muto DOPO che il
    // fade (fadeZero/muteOsc) è concluso — l'oscillatore stesso non si ferma
    // mai (one-shot), esce solo dal grafo renderizzato (pull model, costo
    // zero). Il delay è calcolato da A.currentTime e non da `now` perché
    // `now` può essere schedulato fino a 100ms nel futuro (lookahead
    // Sequencer, v. SCHEDULE_AHEAD in Sequencer.js): un setTimeout fisso a
    // MUTE_ZERO scatterebbe troppo presto e taglierebbe la coda della nota
    // precedente prima che il fade audio-clock sia anche solo iniziato.
    // Il disconnect avviene a fade CONCLUSO (MUTE_ZERO): staccare l'arco prima
    // troncherebbe il segnale a metà rampa → click.
    const scheduleGateOff = (key, node, dest) => {
      const delayMs = Math.max(0, (now - A.currentTime) + MUTE_ZERO) * 1000;
      voice.oscMuteTimers[key] = setTimeout(() => {
        try { node.disconnect(dest); } catch (e) {}
        voice.oscMuteTimers[key] = null;
      }, delayMs);
    };

    // Oscillatore non attivo in questa nota: env in fade e amp a zero solo a
    // fade concluso (azzerare l'amp subito taglierebbe di scatto il segnale,
    // vanificando la rampa dell'env). L'osc continua a girare — one-shot,
    // mai fermato — ma non contribuisce al mix.
    const muteOsc = (po) => {
      fadeZero(po.env.gain);
      po.amp.gain.cancelAndHoldAtTime(now);
      po.amp.gain.setValueAtTime(0, now + MUTE_ZERO);
    };

    const envs = [];

    // ── OSC 1 — portante (carrier) ────────────────────────────────────────────
    const osc1On = st.osc1Active !== false && (st.osc1Mix ?? 0.85) > 0.001;
    if (osc1On) {
      // In FM mode il carrier resta alla frequenza esatta della nota:
      // osc1Detune ignorato, coerente con osc2Detune ignorato dal modulante
      const f1 = fmAmount > 0.001 ? freq : freq * Math.pow(2, (st.osc1Detune ?? 0) * 50 / 1200);
      progWave(voice.o1.osc, st.osc1Wave ?? "Saw");
      progFreq(voice.o1.osc, f1);
      setP(voice.o1.amp.gain, st.osc1Mix ?? 0.85);
      envs.push(progEnv(voice.o1.env, "osc1Attack","osc1Hold","osc1Decay","osc1Sustain","osc1Decay2","osc1Sustain2","osc1Release"));
    } else {
      muteOsc(voice.o1);
      scheduleGateOff("o1", voice.o1.env, this.osc1FX.inputNode);
    }

    // ── OSC 2 — modulante FM (fmAmount > 0) o additive normale ───────────────
    if (fmAmount > 0.001) {
      // FM mode: come in noteOn il modulante usa solo i tipi base (waveType),
      // mai le PeriodicWave, e ignora osc2Detune.
      const fmFreq = freq * fmRatio;
      voice.o2.osc.type = waveType(st.osc2Wave ?? "Sine");
      {
        const p = voice.o2.osc.frequency;
        p.cancelScheduledValues(now);
        if (freqPrev !== null) {
          const fFrom = fmFreq * (freqPrev / freq);
          p.setValueAtTime(Math.max(fFrom, 0.001), now);
          p.exponentialRampToValueAtTime(Math.max(fmFreq, 0.001), now + portamento);
        } else {
          // Micro-rampa 3ms: elimina il click di fase istantaneo sul modulatore FM,
          // impercettibile come variazione di pitch (invariato il ramo portamento).
          p.setValueAtTime(p.value, now);
          p.linearRampToValueAtTime(Math.max(fmFreq, 0.001), now + 0.003);
        }
      }

      // Feedback: arco fmFeed → osc2.frequency SOLO on-demand (pre-cablarlo
      // chiuderebbe un ciclo delay-free che la spec muta — v. _buildPooledVoice).
      if (fmFeedAmt > 0.001) {
        setP(voice.fmFeed.gain, (fmFeedAmt / 100) * fmFreq * 0.5);
        if (!voice.fmFeedConnected) {
          voice.fmFeed.connect(voice.o2.osc.frequency);
          voice.fmFeedConnected = true;
        }
      } else {
        setP(voice.fmFeed.gain, 0);
        if (voice.fmFeedConnected) {
          try { voice.fmFeed.disconnect(voice.o2.osc.frequency); } catch (e) {}
          voice.fmFeedConnected = false;
        }
      }

      // FM depth + envelope: β = fmAmount/100 × 2 → deviazione di picco β×fmFreq
      //
      // fmVel (0-100) — quanto la VELOCITY apre l'indice FM, cioè quante
      // armoniche nascono a seconda della forza del tocco.
      //
      // Perché qui e non sul filtro: il filtro è un nodo GLOBALE condiviso da
      // tutte le voci (v. AudioEngine._triggerVoice), quindi non può rispondere
      // alla singola nota; l'indice FM invece è per-voce. È anche il parametro
      // fisicamente giusto: su uno strumento a corda percossa un colpo più
      // forte non alza solo il volume, genera più parziali acute. Senza questo,
      // la velocity qui era un semplice moltiplicatore di volume.
      //
      // A fmVel = 0 il fattore vale 1 e il comportamento resta identico a
      // prima: nessuno dei preset esistenti cambia di un capello. Alla velocity
      // massima il fattore vale 1 qualunque sia fmVel, così il timbro scritto
      // dall'autore è quello che si sente colpendo forte.
      const fmVel = st.fmVel ?? 0;
      const velFactor = fmVel > 0.001
        ? 1 - (fmVel / 100) * (1 - Math.min(1, safeVelocity))
        : 1;
      const fmDepthVal = (fmAmount / 100) * freq * fmRatio * 2 * velFactor;
      const dg = voice.fmDepth.gain;
      dg.cancelScheduledValues(now);
      dg.setValueAtTime(fmDepthVal, now);
      if (fmEnvAmt > 0.001) {
        const tc = 0.02 + (1.0 - fmEnvAmt / 100) * 1.5; // 0.02s–1.52s
        dg.setTargetAtTime(0.0001, now, tc);
      }

      // OSC2 udibile anche in FM mode se osc2Mix > 0 (amp è a valle dell'osc,
      // la modulazione passa da osc → fmDepth e non ne è toccata)
      if (st.osc2Active !== false && (st.osc2Mix ?? 0) > 0.001) {
        setP(voice.o2.amp.gain, st.osc2Mix ?? 0);
        envs.push(progEnv(voice.o2.env, "osc2Attack","osc2Hold","osc2Decay","osc2Sustain","osc2Decay2","osc2Sustain2","osc2Release"));
      } else {
        muteOsc(voice.o2); // solo amp/env: la modulazione osc→fmDepth non passa di qui
        scheduleGateOff("o2", voice.o2.env, this.osc2FX.inputNode); // idem: gate solo sull'arco udibile
      }

    } else {
      // Additive: FM inerte — depth a 0 (cancella anche l'eventuale
      // setTargetAtTime della nota FM precedente) e feedback scollegato
      setP(voice.fmDepth.gain, 0);
      setP(voice.fmFeed.gain, 0);
      if (voice.fmFeedConnected) {
        try { voice.fmFeed.disconnect(voice.o2.osc.frequency); } catch (e) {}
        voice.fmFeedConnected = false;
      }
      if (st.osc2Active !== false && (st.osc2Mix ?? 0) > 0.001) {
        const f2 = freq * Math.pow(2, (st.osc2Detune ?? 0) * 50 / 1200);
        progWave(voice.o2.osc, st.osc2Wave ?? "Saw");
        progFreq(voice.o2.osc, f2);
        setP(voice.o2.amp.gain, st.osc2Mix ?? 0);
        envs.push(progEnv(voice.o2.env, "osc2Attack","osc2Hold","osc2Decay","osc2Sustain","osc2Decay2","osc2Sustain2","osc2Release"));
      } else {
        muteOsc(voice.o2);
        scheduleGateOff("o2", voice.o2.env, this.osc2FX.inputNode);
      }
    }

    // ── OSC 3 ─────────────────────────────────────────────────────────────────
    if (st.osc3Active !== false && (st.osc3Mix ?? 0) > 0.001) {
      const f3 = freq * Math.pow(2, (st.osc3Detune ?? 0) * 50 / 1200);
      progWave(voice.o3.osc, st.osc3Wave ?? "Sine");
      progFreq(voice.o3.osc, f3);
      setP(voice.o3.amp.gain, st.osc3Mix ?? 0);
      envs.push(progEnv(voice.o3.env, "osc3Attack","osc3Hold","osc3Decay","osc3Sustain","osc3Decay2","osc3Sustain2","osc3Release"));
    } else {
      muteOsc(voice.o3);
      scheduleGateOff("o3", voice.o3.env, this.osc3FX.inputNode);
    }

    // ── SUB (sempre sine, tipo fissato in _buildPooledVoice) ─────────────────
    if (st.subActive !== false && (st.subMix ?? 0) > 0.001) {
      progFreq(voice.sub.osc, freq * 0.5);
      setP(voice.sub.amp.gain, st.subMix ?? 0);
      envs.push(progEnv(voice.sub.env, "subAttack","hold","subDecay","subSustain","decay2","sustain2","subRelease"));
    } else {
      muteOsc(voice.sub);
      scheduleGateOff("sub", voice.sub.env, this.dest);
    }

    // ── NOISE ─────────────────────────────────────────────────────────────────
    // Sorgenti loopate sempre attive: la fase non riparte da zero ad ogni nota
    // come oggi, differenza inudibile su rumore. Blend white/pink, bandpass e
    // livello identici al percorso attuale.
    const noiseMix = st.noiseMix ?? 0;
    const n = voice.noise;
    if (noiseMix > 0.001) {
      const noiseColor = st.noiseColor ?? 0; // 0=white, 1=pink
      setP(n.gW.gain, 1 - noiseColor);
      setP(n.gP.gain, noiseColor);
      setP(n.bp.frequency, freq * (1 + (st.noiseTune ?? 0)));
      setP(n.bp.Q, st.noiseQ ?? 0.8);
      setP(n.lvl.gain, noiseMix * 0.4);
      envs.push(progEnv(n.env, "attack","hold","decay","sustain","decay2","sustain2","release"));
    } else {
      fadeZero(n.env.gain);
      // lvl a zero solo a fade concluso (stesso principio dell'amp in muteOsc)
      n.lvl.gain.cancelAndHoldAtTime(now);
      n.lvl.gain.setValueAtTime(0, now + MUTE_ZERO);
      scheduleGateOff("noise", n.env, this.dest);
    }

    // ── Fallback: almeno una sorgente udibile (come in noteOn) ───────────────
    if (envs.length === 0) {
      progWave(voice.o1.osc, "Saw");
      progFreq(voice.o1.osc, freq);
      setP(voice.o1.amp.gain, 0.85);
      envs.push(progEnv(voice.o1.env, "attack","hold","decay","sustain","decay2","sustain2","release"));
    }

    // ── Bookkeeping per steal/release futuri (solo campi della voce) ─────────
    voice.midiNote  = midi;
    voice.startTime = now;
    voice.velocity  = safeVelocity;
    voice.envs      = envs; // [{ node, rel }] — stesso shape usato da _release
  }

  // (La costruzione del pool ora è SINCRONA in warmUp()/setPoolSize(): non
  // esiste più il percorso differito a setTimeout(0) che spargeva allocazioni
  // nei primi secondi di playback — v. warmUp per la motivazione completa.)

  // Gate OFF: scollega gli archi d'uscita (la voce esce dal grafo renderizzato
  // — pull model, costo zero) e torna "free". Nessun nodo viene distrutto:
  // tutto resta vivo e pronto per il prossimo _claimVoice.
  _freePooledVoice(v) {
    if (!v) return;
    if (v.releaseTimeout) { clearTimeout(v.releaseTimeout); v.releaseTimeout = null; }
    for (const { node, dest } of v.outs) {
      try { node.disconnect(dest); } catch (e) {}
    }
    v.state = "free";
    v.midiNote = null;
    v.releaseEnd = 0;
  }

  // Silenzio istantaneo (equivalente pooled di _silenceVoice): envelope a
  // zero secco + gate OFF. Usato dal retrigger della stessa nota in noteOn.
  _silencePooledVoice(v) {
    const now = this.ctx.currentTime;
    (v.envs ?? []).forEach(e => {
      try { e.node.gain.cancelScheduledValues(now); e.node.gain.setValueAtTime(0, now); } catch (err) {}
    });
    this._freePooledVoice(v);
  }

  // Release pooled (equivalente di _release): stesse rampe di rilascio, ma la
  // voce NON viene distrutta — passa a "releasing" e il timeout la riporta
  // "free" (gate OFF) a coda esaurita. Niente più _releasingVoices: il cut
  // monofonico in noteOn scandisce direttamente il pool.
  _releasePooled(midi, state, stopTime = this.ctx?.currentTime) {
    const idx = this._activeNotes[midi];
    if (idx === undefined) return;
    const v = this._pooledVoices?.[idx];
    delete this._activeNotes[midi]; delete this._heldNotes[midi];
    // midiNote può divergere da `midi` se la voce è stata rubata nel
    // frattempo: il noteOff della vecchia nota non deve toccare la nuova
    // (la mappatura stantia è comunque appena stata rimossa).
    if (!v || v.state !== "active" || v.midiNote !== midi) return;
    const now = stopTime ?? this.ctx.currentTime;
    let maxRel = 0.1;
    (v.envs ?? []).forEach(e => {
      const rel = e.rel ?? Math.max(state?.release ?? 0.35, 0.02);
      if (rel > maxRel) maxRel = rel;
      e.node.gain.cancelAndHoldAtTime(now);
      // Senza questo ancoraggio la rampa di rilascio parte dall'ultimo evento
      // dell'inviluppo invece che da `now`: su ogni nota tenuta il gain salta
      // di colpo e si sente un "tic". V. anchorIfSettled in cima al file.
      anchorIfSettled(e.node, now);
      e.node.gain.linearRampToValueAtTime(0.0001, now + rel);
      e.node.gain.setValueAtTime(0, now + rel + 0.01);
    });
    v.state = "releasing";
    v.releaseEnd = now + maxRel;
    if (v.releaseTimeout) clearTimeout(v.releaseTimeout);
    // setTimeout è tempo reale, `now` (stopTime) può essere schedulato in
    // anticipo dal sequencer (lookahead) anche di diversi secondi: il delay va
    // misurato da adesso fino a "fine rilascio", non da adesso per la sola
    // durata del rilascio, altrimenti la voce viene disconnessa (gate OFF) ben
    // prima che la rampa schedulata su `now` sia anche solo iniziata — tutte
    // le note più lunghe del solo release sarebbero tagliate alla stessa soglia
    // fissa indipendentemente da lengthInSteps.
    const freeDelayMs = Math.max(0, (now - this.ctx.currentTime) + maxRel + 0.15) * 1000;
    v.releaseTimeout = setTimeout(() => this._freePooledVoice(v), freeDelayMs);
  }

  // Silenzia dolcemente le voci udibili (active o releasing) invece del
  // taglio secco di destroy() — usato da AudioEngine.switchBufferMode()
  // prima di chiudere il contesto. Attende REALMENTE i ms (non solo
  // schedula la rampa): chiudere il ctx a metà rampa la troncherebbe.
  fadeOutAllVoices(ms = 25) {
    if (!this.ctx) return Promise.resolve();
    const now = this.ctx.currentTime;
    const sec = ms / 1000;
    for (const v of (this._pooledVoices ?? [])) {
      if (!v || (v.state !== "active" && v.state !== "releasing")) continue;
      for (const e of (v.envs ?? [])) {
        try {
          e.node.gain.cancelAndHoldAtTime(now);
          e.node.gain.linearRampToValueAtTime(0.0001, now + sec);
        } catch (err) {}
      }
      if (v.releaseTimeout) { clearTimeout(v.releaseTimeout); v.releaseTimeout = null; }
    }
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  // noteOn pooled: stesso contratto e stesso wrapper di prima (resume,
  // retrigger, cut monofonico, _activeNotes/_lastMidi), ma la voce viene
  // PRESA dal pool (dormiente) e riprogrammata invece che costruita e poi
  // distrutta.
  //
  // QUESTO METODO NON ISTANZIA MAI AudioNode: il pool è costruito
  // integralmente da warmUp() (chiamato da AudioEngine alla creazione di
  // ogni SynthEngine, live e tracce), quindi qui si sveglia solo una voce
  // dormiente (_claimVoice) e si riscrivono i suoi AudioParam (_programVoice:
  // frequency.setValueAtTime, rampe d'inviluppo, gain). Zero
  // createOscillator/createGain per nota = zero picchi di allocazione = zero
  // GC sul thread audio durante l'attacco.
  noteOn(midi, st, velocity = 0.8, startTime = this.ctx?.currentTime) {
    if (!this.ctx) return;
    if (this.ctx.state === "suspended") this.ctx.resume();
    // Pool non ancora costruito (istanza usata senza warmUp, fuori dai percorsi
    // AudioEngine): non costruiamo nulla qui — sarebbe l'allocazione in linea
    // nel percorso caldo che questo refactor deve eliminare. La nota non suona
    // e l'errore d'uso è segnalato una sola volta.
    if (!this._poolStarted) {
      if (!this._warnedNoPool) {
        this._warnedNoPool = true;
        console.warn("[SynthEngine] noteOn su pool non costruito: chiamare warmUp() alla creazione (AudioEngine lo fa sempre)");
      }
      return;
    }

    const now = startTime ?? this.ctx.currentTime;

    // Retrigger della stessa nota: silenzio istantaneo della voce che la suona
    if (this._activeNotes[midi] !== undefined) {
      const old = this._pooledVoices[this._activeNotes[midi]];
      if (old) this._silencePooledVoice(old);
      delete this._activeNotes[midi];
    }

    const v = this._claimVoice();
    if (!v) return;
    // Voce rubata mentre suonava un'altra nota: senza questa pulizia il
    // noteOff (o il retrigger) della vecchia nota colpirebbe la nuova.
    if (v.midiNote !== null && this._activeNotes[v.midiNote] === v.index) {
      delete this._activeNotes[v.midiNote];
    }

    // ── Monofonico/legato: port 1:1 del blocco legacy su _releasingVoices —
    // le code di release ancora udibili si chiudono in 60ms, solo se
    // monophonic:true; un release lungo isolato resta invariato. La voce
    // appena claimata è già "active" e non viene toccata dal giro.
    if (st.monophonic === true) {
      const FADE = 0.06; // 60ms, dentro il range 50-80ms richiesto
      for (const rv of this._pooledVoices) {
        if (!rv || rv.state !== "releasing") continue;
        if (now >= (rv.releaseEnd ?? 0)) continue; // già a zero, il suo timeout la libererà
        (rv.envs ?? []).forEach(e => {
          try {
            e.node.gain.cancelAndHoldAtTime(now);
            e.node.gain.linearRampToValueAtTime(0.0001, now + FADE);
            e.node.gain.setValueAtTime(0, now + FADE + 0.01);
          } catch (err) {}
        });
        rv.releaseEnd = now + FADE;
        if (rv.releaseTimeout) clearTimeout(rv.releaseTimeout);
        rv.releaseTimeout = setTimeout(() => this._freePooledVoice(rv), (FADE + 0.1) * 1000);
      }
    }

    this._programVoice(v, midi, st, velocity, now);

    this._activeNotes[midi] = v.index;
    this._lastMidi = midi;
  }

  // ── Percorso legacy pre-pooling: NESSUN chiamante (noteOn/noteOff passano
  // dal pool). Tenuto nel file solo per il test A/B; pulizia dopo la verifica.
  _noteOnLegacy(midi, st, velocity = 0.8, startTime = this.ctx?.currentTime) {
    if (!this.ctx) return;
    if (this.ctx.state === "suspended") this.ctx.resume();
    if (this._activeNotes[midi] !== undefined) {
      const old = this._voices[this._activeNotes[midi]];
      if (old) this._silenceVoice(old);
      delete this._activeNotes[midi];
    }
    const v = this._getFreeVoice();
    if (v.active) this._silenceVoice(v);

    const A   = this.ctx;
    const now = startTime ?? A.currentTime;

    // ── Monofonico/legato: se la nota precedente sta ancora nel suo release
    // naturale quando arriva questa nuova nota, chiudila con un fade rapido
    // invece di lasciarla scendere con il release lungo — solo se monophonic:true.
    // Release lungo/isolato (nessuna nota successiva sovrapposta) resta invariato:
    // se non c'è nulla in _releasingVoices non si tocca niente.
    if (st.monophonic === true && this._releasingVoices.length > 0) {
      const FADE = 0.06; // 60ms, dentro il range 50-80ms richiesto
      for (const rv of this._releasingVoices.slice()) {
        if (now >= rv.releaseEnd) continue; // già a zero, il suo timeout la ripulirà da solo
        rv.envs.forEach(e => {
          try {
            e.node.gain.cancelAndHoldAtTime(now);
            e.node.gain.linearRampToValueAtTime(0.0001, now + FADE);
            e.node.gain.setValueAtTime(0, now + FADE + 0.01);
          } catch (err) {}
        });
        clearTimeout(rv.timeoutId);
        rv.timeoutId = setTimeout(() => {
          this._killOscs({ envs: rv.envs, oscs: rv.oscs });
          const i = this._releasingVoices.indexOf(rv);
          if (i !== -1) this._releasingVoices.splice(i, 1);
        }, (FADE + 0.1) * 1000);
      }
    }

    const a4   = getGlobalA4();
    const freq = a4 * Math.pow(2, (midi - 69) / 12);
    const portamento = st.portamento ?? 0;
    const freqPrev = (portamento > 0.001 && this._lastMidi != null)
      ? a4 * Math.pow(2, (this._lastMidi - 69) / 12)
      : null;
    const safeVelocity = (typeof velocity === 'number' && isFinite(velocity) && velocity > 0) ? velocity : 0.8;
    const vol  = (st.volume ?? 0.85) * safeVelocity;

    // ── Vibrato "swell": delay + fade-in del LFO, ritriggerato ad ogni nota ────
    // Il LFO è unico per istanza SynthEngine (non per-voce): ogni noteOn riarma
    // la rampa, comportamento monofonico coerente con strumenti orchestrali reali.
    // Se lfoDelay/lfoFadeTime sono 0 (default), non si tocca nulla: _applyLFO()
    // (chiamato da applyState) resta l'unico punto che imposta il gain, invariato
    // per tutti i preset esistenti.
    const lfoDelay = Math.max(st.lfoDelay ?? 0, 0);
    const lfoFade  = Math.max(st.lfoFadeTime ?? 0, 0);
    if (lfoDelay > 0.001 || lfoFade > 0.001) {
      const lfoTgt = st.lfoTarget ?? "Off";
      if (lfoTgt === "Pitch" || lfoTgt === "Filter") {
        const gainNode  = lfoTgt === "Pitch" ? this.lfoPitchG : this.lfoFiltG;
        const targetVal = (st.lfoDepth ?? 0) * (lfoTgt === "Pitch" ? 600 : 3000);
        // Questa scrittura scavalca la guardia diff di _applyLFO: invalidarla,
        // altrimenti il prossimo applyState crederebbe il gain gia' al valore
        // giusto e non lo riporterebbe piu' su dopo lo swell.
        this._lfoCache = null;
        gainNode.gain.cancelScheduledValues(now);
        gainNode.gain.setValueAtTime(0, now);
        if (lfoFade > 0.001) {
          gainNode.gain.setValueAtTime(0, now + lfoDelay);
          gainNode.gain.linearRampToValueAtTime(targetVal, now + lfoDelay + lfoFade);
        } else {
          gainNode.gain.setValueAtTime(targetVal, now + lfoDelay);
        }
      }
    }

    // ── Parametri FM ──────────────────────────────────────────────────────────
    const fmAmount  = st.fmAmount   ?? 0;    // 0-100
    const fmRatio   = st.fmRatio    ?? 1.0;  // 0.5-8
    const fmEnvAmt  = st.fmEnvelope ?? 0;    // 0-100
    const fmFeed    = st.fmFeedback ?? 0;    // 0-100

    // ── Helpers ───────────────────────────────────────────────────────────────
    // hldK/dc2K/su2K = chiave per hold, decay2, sustain2 (per-OSC o globale)
    const mkEnv = (atkK, hldK, decK, susK, dc2K, su2K, relK, destNode = this.dest) => {
      const att  = Math.max(st[atkK] ?? st.attack  ?? 0.03,  0.003);
      const hld  = Math.max(st[hldK] ?? 0,                   0);
      const dec  = Math.max(st[decK] ?? st.decay   ?? 0.12,  0.003);
      const sus  =          st[susK] ?? st.sustain ?? 0.80;
      const dec2 = Math.max(st[dc2K] ?? 0,                   0) * 5; // 0-1 → 0-5s
      const sus2 =          st[su2K] ?? sus;  // per-OSC: fallback al sus level; globale: sustain2 dal preset
      const rel  = Math.max(st[relK] ?? st.release ?? 0.35,  0.02);
      const env  = A.createGain();
      env.gain.setValueAtTime(0.001, now);
      const t1 = now + att + hld;
      const t2 = t1 + dec;
      env.gain.linearRampToValueAtTime(vol, now + att);
      if (hld > 0.001) env.gain.linearRampToValueAtTime(vol, t1);
      env.gain.linearRampToValueAtTime(vol * sus, t2);
      if (dec2 > 0.001) env.gain.linearRampToValueAtTime(vol * sus2, t2 + dec2);
      env.connect(destNode);
      return { node: env, rel };
    };

    const mkOsc = (f, waveName, ampMul, envNode) => {
      const o = A.createOscillator();
      const pw = this._periodicWaves[waveName];
      if (pw) { o.setPeriodicWave(pw); } else { o.type = waveType(waveName); }
      if (freqPrev !== null) {
        const fFrom = f * (freqPrev / freq);
        o.frequency.setValueAtTime(Math.max(fFrom, 0.001), now);
        o.frequency.exponentialRampToValueAtTime(Math.max(f, 0.001), now + portamento);
      } else {
        o.frequency.value = f;
      }
      try { this.pitchBendSrc.connect(o.detune); } catch(e) {}
      try { this.lfoPitchG.connect(o.detune);    } catch(e) {}
      const g = A.createGain(); g.gain.value = ampMul;
      o.connect(g); g.connect(envNode);
      o.start(now);
      return o;
    };

    const envs = [], oscs = [];

    // ── OSC 1 — portante (carrier) ────────────────────────────────────────────
    let carrierOsc = null;
    if (st.osc1Active !== false && (st.osc1Mix ?? 0.85) > 0.001) {
      // In FM mode il carrier resta alla frequenza esatta della nota:
      // osc1Detune ignorato, coerente con osc2Detune ignorato dal modulante
      const f1 = fmAmount > 0.001 ? freq : freq * Math.pow(2, (st.osc1Detune ?? 0) * 50 / 1200);
      const e = mkEnv("osc1Attack","osc1Hold","osc1Decay","osc1Sustain","osc1Decay2","osc1Sustain2","osc1Release", this.osc1FX.inputNode);
      carrierOsc = mkOsc(f1, st.osc1Wave ?? "Saw", st.osc1Mix ?? 0.85, e.node);
      oscs.push(carrierOsc);
      envs.push(e);
    }

    // ── OSC 2 — modulante FM (fmAmount > 0) o additive normale ───────────────
    if (fmAmount > 0.001) {
      // FM mode: OSC2 modula la frequenza di OSC1
      const fmFreq = freq * fmRatio;

      const modOsc = A.createOscillator();
      modOsc.type  = waveType(st.osc2Wave ?? "Sine");
      if (freqPrev !== null) {
        modOsc.frequency.setValueAtTime(Math.max(freqPrev * fmRatio, 0.001), now);
        modOsc.frequency.exponentialRampToValueAtTime(Math.max(fmFreq, 0.001), now + portamento);
      } else {
        modOsc.frequency.value = fmFreq;
      }
      try { this.pitchBendSrc.connect(modOsc.detune); } catch(e) {}
      try { this.lfoPitchG.connect(modOsc.detune);    } catch(e) {}
      modOsc.start(now);
      oscs.push(modOsc);

      // Feedback: modOsc → feedGain → modOsc.frequency (suoni metallici/glitch)
      if (fmFeed > 0.001) {
        const feedGain = A.createGain();
        // Gain proporzionale alla frequenza del modulante: 0-50% di fmFreq
        feedGain.gain.value = (fmFeed / 100) * fmFreq * 0.5;
        modOsc.connect(feedGain);
        feedGain.connect(modOsc.frequency);
        oscs.push(feedGain);
      }

      // FM depth: β = fmAmount/100 × 2 (indipendente da frequenza e ratio)
      // peak deviation = β × fmFreq = (fmAmount/100 × 2) × (freq × fmRatio)
      // fmVel: stessa formula del percorso pooled (v. commento esteso lì).
      // Questo ramo non ha chiamanti — resta per il confronto A/B — ma va
      // tenuto allineato, altrimenti il confronto direbbe il falso.
      const fmVelLegacy = st.fmVel ?? 0;
      const velFactorLegacy = fmVelLegacy > 0.001
        ? 1 - (fmVelLegacy / 100) * (1 - Math.min(1, safeVelocity))
        : 1;
      const fmDepthVal  = (fmAmount / 100) * freq * fmRatio * 2 * velFactorLegacy;
      const fmDepthGain = A.createGain();
      fmDepthGain.gain.value = fmDepthVal;
      oscs.push(fmDepthGain);

      // FM envelope: la profondità decade nel tempo
      // tc basso = decay veloce (suoni a campana, DX7 piano)
      // tc alto  = decay lento (FM sostenuto con leggero ammorbidimento)
      // fmEnvAmt=100 → tc=0.02s (campana viva), fmEnvAmt=0 → nessun decay
      if (fmEnvAmt > 0.001) {
        const tc = 0.02 + (1.0 - fmEnvAmt / 100) * 1.5; // 0.02s–1.52s
        fmDepthGain.gain.setValueAtTime(fmDepthVal, now);
        fmDepthGain.gain.setTargetAtTime(0.0001, now, tc);
      }

      // Routing FM: modOsc → fmDepthGain → carrierOsc.frequency
      modOsc.connect(fmDepthGain);
      if (carrierOsc) fmDepthGain.connect(carrierOsc.frequency);

      // OSC2 può anche uscire in audio (se osc2Mix > 0): suono del modulante udibile
      if (st.osc2Active !== false && (st.osc2Mix ?? 0) > 0.001) {
        const e2 = mkEnv("osc2Attack","osc2Hold","osc2Decay","osc2Sustain","osc2Decay2","osc2Sustain2","osc2Release", this.osc2FX.inputNode);
        const g2 = A.createGain();
        g2.gain.value = st.osc2Mix ?? 0;
        modOsc.connect(g2);
        g2.connect(e2.node);
        oscs.push(g2);
        envs.push(e2);
      }

    } else {
      // Additive normale (comportamento originale)
      if (st.osc2Active !== false && (st.osc2Mix ?? 0) > 0.001) {
        const f2 = freq * Math.pow(2, (st.osc2Detune ?? 0) * 50 / 1200);
        const e  = mkEnv("osc2Attack","osc2Hold","osc2Decay","osc2Sustain","osc2Decay2","osc2Sustain2","osc2Release", this.osc2FX.inputNode);
        oscs.push(mkOsc(f2, st.osc2Wave ?? "Saw", st.osc2Mix ?? 0, e.node));
        envs.push(e);
      }
    }

    // ── OSC 3 ─────────────────────────────────────────────────────────────────
    if (st.osc3Active !== false && (st.osc3Mix ?? 0) > 0.001) {
      const f3 = freq * Math.pow(2, (st.osc3Detune ?? 0) * 50 / 1200);
      const e  = mkEnv("osc3Attack","osc3Hold","osc3Decay","osc3Sustain","osc3Decay2","osc3Sustain2","osc3Release", this.osc3FX.inputNode);
      oscs.push(mkOsc(f3, st.osc3Wave ?? "Sine", st.osc3Mix ?? 0, e.node));
      envs.push(e);
    }

    // ── SUB ───────────────────────────────────────────────────────────────────
    if (st.subActive !== false && (st.subMix ?? 0) > 0.001) {
      const e = mkEnv("subAttack","hold","subDecay","subSustain","decay2","sustain2","subRelease");
      oscs.push(mkOsc(freq * 0.5, "Sine", st.subMix ?? 0, e.node));
      envs.push(e);
    }

    // ── NOISE OSCILLATOR ─────────────────────────────────────────────────────
    // Rumore bianco filtrato (passa-banda) mixabile con gli oscillatori.
    // Aggiunge "aria", respiro e realismo agli strumenti acustici emulati.
    // noiseMix=0 → silenzioso (default). noiseMix>0 → udibile.
    const noiseMix = st.noiseMix ?? 0;
    if (noiseMix > 0.001) {
      const noiseColor = st.noiseColor ?? 0; // 0=white, 1=pink
      // Blend white/pink riprodotto sommando le due sorgenti cached con gain
      // (1-noiseColor)/noiseColor — matematicamente identico al pre-mix per
      // campione dell'implementazione precedente, senza rigenerare il buffer.
      const noiseSourceW = A.createBufferSource();
      noiseSourceW.buffer = this._noiseBufWhite;
      noiseSourceW.loop = true;
      const noiseSourceP = A.createBufferSource();
      noiseSourceP.buffer = this._noiseBufPink;
      noiseSourceP.loop = true;
      const noiseGainW = A.createGain(); noiseGainW.gain.value = 1 - noiseColor;
      const noiseGainP = A.createGain(); noiseGainP.gain.value = noiseColor;
      // Filtro passa-banda per dare carattere al rumore
      const noiseBP = A.createBiquadFilter();
      noiseBP.type = "bandpass";
      noiseBP.frequency.value = freq * (1 + (st.noiseTune ?? 0));
      noiseBP.Q.value = st.noiseQ ?? 0.8;
      const noiseEnv = mkEnv("attack","hold","decay","sustain","decay2","sustain2","release");
      const noiseGain = A.createGain(); noiseGain.gain.value = noiseMix * 0.4;
      noiseSourceW.connect(noiseGainW); noiseGainW.connect(noiseBP);
      noiseSourceP.connect(noiseGainP); noiseGainP.connect(noiseBP);
      noiseBP.connect(noiseGain);
      noiseGain.connect(noiseEnv.node);
      noiseSourceW.start(now);
      noiseSourceP.start(now);
      oscs.push(noiseSourceW, noiseSourceP);
      envs.push(noiseEnv);
    }

    // Fallback: almeno un oscillatore attivo
    if (envs.length === 0) {
      const e = mkEnv("attack","hold","decay","sustain","decay2","sustain2","release");
      oscs.push(mkOsc(freq, "Saw", 0.85, e.node));
      envs.push(e);
    }

    v.midiNote = midi; v.active = true; v.startTime = now;
    v.envs = envs; v.oscs = oscs; v.releaseTimeout = null;
    this._activeNotes[midi] = v.index;
    this._lastMidi = midi;
  }

  noteOff(midi, state, stopTime = this.ctx?.currentTime, force = false) {
    // force=true: noteOff interno dei tick dell'Arpeggiator — deve rilasciare
    // la voce anche con Hold attivo, altrimenti gli step dell'arpeggio non si
    // alternano mai e suonano come una nota fissa. Hold blocca solo i noteOff
    // "reali" da rilascio tasto utente.
    if (this._holdEnabled && !force) { this._heldNotes[midi] = true; return; }
    this._releasePooled(midi, state, stopTime);
  }

  _release(midi, state, stopTime = this.ctx?.currentTime) {
    const idx = this._activeNotes[midi];
    if (idx === undefined) return;
    const v = this._voices[idx];
    if (!v || !v.active) return;
    v.active = false; v.midiNote = null;
    delete this._activeNotes[midi]; delete this._heldNotes[midi];
    const now = stopTime ?? this.ctx.currentTime;
    let maxRel = 0.1;
    v.envs.forEach(e => {
      const rel = e.rel ?? Math.max(state?.release ?? 0.35, 0.02);
      if (rel > maxRel) maxRel = rel;
      e.node.gain.cancelAndHoldAtTime(now);
      e.node.gain.linearRampToValueAtTime(0.0001, now + rel);
      e.node.gain.setValueAtTime(0, now + rel + 0.01);
    });
    const envs = v.envs, oscs = v.oscs;
    v.envs = []; v.oscs = [];
    // Tracciata in _releasingVoices finché il release naturale non finisce, per
    // permettere al cut monofonico in noteOn() di intercettarla e chiuderla prima.
    const releasing = { envs, oscs, releaseEnd: now + maxRel, timeoutId: null };
    releasing.timeoutId = setTimeout(() => {
      this._killOscs({ envs, oscs });
      const i = this._releasingVoices.indexOf(releasing);
      if (i !== -1) this._releasingVoices.splice(i, 1);
    }, (maxRel + 0.15) * 1000);
    this._releasingVoices.push(releasing);
    v.releaseTimeout = releasing.timeoutId;
  }

  setHold(enabled, state) {
    this._holdEnabled = enabled;
    if (!enabled) {
      for (const midi of Object.keys(this._heldNotes)) this._releasePooled(Number(midi), state);
      this._heldNotes = {};
    }
  }

  setPitchBend(semitones) { this.pitchBendSrc.offset.value = semitones * 100; }

  applyState(state) {
    this._applyLFO(state);
    const now = this.ctx.currentTime;
    // Guardia diff anche qui: writer unico di questi tre pan, nessun rischio di
    // cache stale (motivazione completa in _updateLiveOscParams).
    const panCache = (this._panCache ??= {});
    const setPan = (key, param, val) => {
      if (panCache[key] === val) return;
      panCache[key] = val;
      param.setTargetAtTime(val, now, 0.045);
    };
    if (state.osc1Pan !== undefined) setPan("p1", this.osc1Panner.pan, state.osc1Pan);
    if (state.osc2Pan !== undefined) setPan("p2", this.osc2Panner.pan, state.osc2Pan);
    if (state.osc3Pan !== undefined) setPan("p3", this.osc3Panner.pan, state.osc3Pan);
    this._updateLiveOscParams(state);
    // Passa parametri FX per-oscillatore
    const fxMap = [
      [this.osc1FX, "osc1"],
      [this.osc2FX, "osc2"],
      [this.osc3FX, "osc3"],
    ];
    for (const [fx, pfx] of fxMap) {
      if (!fx) continue;
      if (state[`${pfx}FilterFreq`]   !== undefined) fx.setParam("filterFreq",   state[`${pfx}FilterFreq`]);
      if (state[`${pfx}FilterType`]   !== undefined) fx.setParam("filterType",   state[`${pfx}FilterType`]);
      if (state[`${pfx}Drive`]         !== undefined) fx.setParam("drive",         state[`${pfx}Drive`]);
      if (state[`${pfx}ChorusDepth`]   !== undefined) fx.setParam("chorusDepth",   state[`${pfx}ChorusDepth`]);
      if (state[`${pfx}ChorusRate`]    !== undefined) fx.setParam("chorusRate",    state[`${pfx}ChorusRate`]);
    }
  }

  // Aggiornamento live di mix/detune (OSC1-3), subMix e noise (mix/color/
  // Q/tune) sulle voci attive del pool: ritocca i
  // nodi già programmati da _programVoice con setTargetAtTime (TC 0.045s, come
  // filter/chorus/pan). Voci "releasing" escluse: l'envelope sta scendendo a
  // zero e toccarne la frequenza darebbe solo artefatti in coda; "free" non
  // producono output. Un osc muto al noteOn (env congelato a 0 da muteOsc)
  // resta muto: il MIX live non lo fa entrare a metà nota, per scelta.
  // Durante un glide di portamento la rampa exp già schedulata sulla
  // frequenza vince sull'update (setTargetAtTime inserito prima del suo
  // termine): il nuovo detune prende effetto a glide concluso.
  _updateLiveOscParams(state) {
    const pool = this._pooledVoices;
    if (!pool || pool.length === 0) return;
    const now = this.ctx.currentTime;
    const a4  = getGlobalA4();
    const TC  = 0.045;

    for (const v of pool) {
      if (!v || v.state !== "active" || v.midiNote == null) continue;

      const freq = a4 * Math.pow(2, (v.midiNote - 69) / 12);

      // Guardia diff per-voce — stesso principio e stessa giustificazione del
      // _paramCache di SynthEffects.ramp: setTargetAtTime e' memoryless, quindi
      // riemettere lo stesso target o non riemetterlo affatto producono la
      // stessa identica traiettoria.
      // Senza, OGNI movimento di QUALSIASI controllo dell'app riscriveva fino a
      // 13 parametri per voce attiva: con 8 voci sono 104 eventi di automazione
      // per singolo evento UI, ~5000/s durante un drag, quasi tutti a valore
      // invariato. Ognuno e' una chiamata che prende il lock sulla timeline del
      // parametro mentre il thread audio sta renderizzando. Il costo scalava
      // con le voci che suonano — nullo in silenzio, massimo in polifonia:
      // esattamente la condizione in cui si sentiva il crepitio.
      // Azzerata in _claimVoice ad ogni nota nuova.
      const cache = (v._liveCache ??= {});
      const set = (key, param, val) => {
        if (cache[key] === val) return;
        cache[key] = val;
        param.setTargetAtTime(val, now, TC);
      };

      if (state.osc1Mix !== undefined) set("o1Mix", v.o1.amp.gain, state.osc1Mix);
      // Detune ignorato sulle voci partite in FM (fmActive congelato al
      // noteOn, coerente col depth FM che non si aggiorna live): il carrier
      // resta alla frequenza esatta, il modulante a freq × fmRatio
      if (state.osc1Detune !== undefined && !v.fmActive) {
        set("o1Freq", v.o1.osc.frequency, freq * Math.pow(2, state.osc1Detune * 50 / 1200));
      }

      if (state.osc2Mix !== undefined) set("o2Mix", v.o2.amp.gain, state.osc2Mix);
      if (state.osc2Detune !== undefined && !v.fmActive) {
        set("o2Freq", v.o2.osc.frequency, freq * Math.pow(2, state.osc2Detune * 50 / 1200));
      }

      if (state.osc3Mix !== undefined) set("o3Mix", v.o3.amp.gain, state.osc3Mix);
      if (state.osc3Detune !== undefined) {
        set("o3Freq", v.o3.osc.frequency, freq * Math.pow(2, state.osc3Detune * 50 / 1200));
      }

      // SUB: solo il mix — frequenza sempre freq*0.5 (nessun detune, v.
      // _programVoice) e tipo fisso sine. Un sub muto al noteOn resta muto
      // (env congelato a 0 da muteOsc), come per gli osc.
      if (state.subMix !== undefined) set("subMix", v.sub.amp.gain, state.subMix);

      // NOISE: ritocca gain e bandpass programmati da _programVoice
      // (lvl = mix*0.4, gW/gP = blend white/pink). Muto al noteOn resta
      // muto (env a zero). Nessuna esclusione FM: il percorso noise non
      // entra nella catena carrier/modulante.
      const n = v.noise;
      if (state.noiseMix !== undefined) set("nMix", n.lvl.gain, state.noiseMix * 0.4);
      if (state.noiseColor !== undefined) {
        set("nWhite", n.gW.gain, 1 - state.noiseColor);
        set("nPink",  n.gP.gain, state.noiseColor);
      }
      if (state.noiseQ !== undefined) set("nQ", n.bp.Q, state.noiseQ);
      if (state.noiseTune !== undefined) set("nTune", n.bp.frequency, freq * (1 + state.noiseTune));
    }
  }

  _applyLFO(state) {
    const rate  = state.lfoRate  ?? 0.5;
    const depth = state.lfoDepth ?? 0;
    const tgt   = state.lfoTarget ?? "Off";
    const wave  = state.lfoWave  ?? "Sine";
    const now   = this.ctx.currentTime;
    // TC portato da 0.012 a 0.045, allineato al resto del progetto: a 12ms la
    // rampa copriva l'87% della corsa entro i 25ms del throttle del Motion Pad,
    // cioe' arrivava a destinazione prima del comando successivo e produceva
    // una scala di gradini invece di una curva continua su LFO RATE e LFO DEPTH
    // (entrambi target assegnabili al pad). A 45ms copre il 43% e non arriva
    // mai, come sul percorso SynthEffects.
    // Guardia diff: questi 6 parametri venivano riscritti ad OGNI applyState,
    // cioe' ad ogni movimento di qualunque controllo, anche a LFO fermo.
    // Invalidata dal blocco vibrato-swell di _programPooledVoice, che scrive
    // lfoPitchG/lfoFiltG direttamente scavalcando questa cache.
    const lfoCache = (this._lfoCache ??= {});
    const ramp  = (key, p, v) => {
      if (lfoCache[key] === v) return;
      lfoCache[key] = v;
      p.setTargetAtTime(v, now, 0.045);
    };
    ramp("rate", this.lfoOsc.frequency, rate);

    // Selettore sorgente: solo il gain dei due gate cambia (nessun connect/
    // disconnect dinamico — topologia fissa, niente stato fragile da sincronizzare)
    const isSH = wave === "S&H";
    ramp("sineGate", this.lfoSineGate.gain, isSH ? 0 : 1);
    ramp("shGate",   this.lfoSHGate.gain,   isSH ? 1 : 0);
    if (isSH) {
      if (rate !== this._lfoSHRate) this._startSampleHold(rate);
    } else if (this._shTimer) {
      clearInterval(this._shTimer); this._shTimer = null; this._lfoSHRate = null;
    }

    if (tgt === "Pitch")        { ramp("pitchG", this.lfoPitchG.gain, depth * 600); ramp("filtG", this.lfoFiltG.gain, 0); }
    else if (tgt === "Filter")  { ramp("pitchG", this.lfoPitchG.gain, 0); ramp("filtG", this.lfoFiltG.gain, depth * 3000); }
    else                        { ramp("pitchG", this.lfoPitchG.gain, 0); ramp("filtG", this.lfoFiltG.gain, 0); }
  }

  // Genera un nuovo valore casuale in [-1,+1] ad ogni ciclo di "rate" Hz e lo
  // mantiene fisso (setValueAtTime, nessuna rampa) fino allo scatto successivo —
  // stessa ampiezza del sine così depth/target si comportano identicamente.
  _startSampleHold(rate) {
    this._lfoSHRate = rate;
    if (this._shTimer) { clearInterval(this._shTimer); this._shTimer = null; }
    const periodMs = Math.max(8, 1000 / Math.max(0.01, rate));
    this._shTimer = setInterval(() => {
      const v = Math.random() * 2 - 1;
      this.lfoSHSrc.offset.setValueAtTime(v, this.ctx.currentTime);
    }, periodMs);
  }

  getLFOFilterNode() { return this.lfoFiltG; }
  getActiveNotes()   { return Object.keys(this._activeNotes).map(Number); }
  getPolyCount()     {
    // Percorso pooled: contano le voci "active" del pool; il fallback legacy
    // resta per un'istanza che non ha ancora suonato (pool non costruito).
    return this._pooledVoices
      ? this._pooledVoices.filter(v => v && v.state === "active").length
      : this._voices.filter(v => v.active).length;
  }

  destroy() {
    for (const v of this._voices) this._silenceVoice(v);
    // Teardown del pool: ferma i release timeout pendenti e le sorgenti
    // always-on — un source avviato e mai stoppato non è collectabile.
    for (const v of (this._pooledVoices ?? [])) {
      if (!v) continue;
      if (v.releaseTimeout) clearTimeout(v.releaseTimeout);
      for (const po of [v.o1, v.o2, v.o3, v.sub]) {
        try { this.pitchBendSrc.disconnect(po.osc.detune); } catch (e) {}
        try { this.lfoPitchG.disconnect(po.osc.detune);    } catch (e) {}
        try { po.osc.stop();       } catch (e) {}
        try { po.osc.disconnect(); } catch (e) {}
        try { po.amp.disconnect(); } catch (e) {}
        try { po.env.disconnect(); } catch (e) {}
      }
      try { v.fmDepth.disconnect(); } catch (e) {}
      try { v.fmFeed.disconnect();  } catch (e) {}
      const n = v.noise;
      try { n.srcW.stop(); } catch (e) {}
      try { n.srcP.stop(); } catch (e) {}
      for (const nd of [n.srcW, n.srcP, n.gW, n.gP, n.bp, n.lvl, n.env]) {
        try { nd.disconnect(); } catch (e) {}
      }
    }
    this._pooledVoices = [];
    if (this._shTimer) clearInterval(this._shTimer);
    try { this._keepAliveOsc.stop(); this._keepAliveOsc.disconnect(); } catch(e) {}
    try { this._keepAliveGain.disconnect(); } catch(e) {}
    try { this.pitchBendSrc.stop(); this.pitchBendSrc.disconnect(); } catch(e) {}
    try { this.lfoOsc.stop();       this.lfoOsc.disconnect();       } catch(e) {}
    try { this.lfoSHSrc.stop();     this.lfoSHSrc.disconnect();     } catch(e) {}
    try { this.lfoSineGate.disconnect(); } catch(e) {}
    try { this.lfoSHGate.disconnect();   } catch(e) {}
    try { this.osc1Panner.disconnect(); } catch(e) {}
    try { this.osc2Panner.disconnect(); } catch(e) {}
    try { this.osc3Panner.disconnect(); } catch(e) {}
    this.osc1FX?.destroy();
    this.osc2FX?.destroy();
    this.osc3FX?.destroy();
  }
}

export default SynthEngine;
