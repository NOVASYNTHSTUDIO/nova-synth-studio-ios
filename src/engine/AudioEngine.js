/**
 * NOVA — AudioEngine.js  v2.3
 * FIX punto 5: chain FX separata per drum e synth
 *
 * PRIMA:  DrumEngine → stessa SynthEffects del synth → master
 * DOPO:   SynthEngine → SynthEffects (synth) ─┐
 *         DrumEngine  → DrumFX (drum) ─────────┴→ analyser → destination
 *
 * Il cambio preset synth non tocca più la batteria.
 * I drum hanno parametri FX propri: drumReverb, drumDelay, drumMasterVol.
 */
import { SynthEngine  } from "./SynthEngine.js";
import { SynthEffects, makeBitCrushCurve, makeDistCurve, makeWavefoldCurve } from "./SynthEffects.js";
import { TrackBusFx } from "./TrackBusFx.js";
import { LeslieEngine } from "./LeslieEngine.js";
import { Arpeggiator  } from "./Arpeggiator.js";
import { VocoderEngine } from "./VocoderEngine.js";
import { setupIOSAudioSession } from "./iosAudio.js";
import { getActivePerformanceLevel, PERFORMANCE_LEVELS, savePerformanceLevel, getEffectiveLimits } from "./PerformanceMode.js";
import { getSavedBufferMode, saveBufferMode, getBufferLatencyHint, ECO_BUFFER_MODE, ECO_BUFFER_HINT } from "./latencyMode.js";

// ── Brickwall finale del bus master (safety net anti-clipping) ───────────────
// Curva WaveShaper del limiter hard-ceiling post-DynamicsCompressor:
//   - identità sotto SOFT → trasparente nell'uso normale (il compressore
//     tiene il mix sotto la soglia, la curva non tocca il segnale);
//   - rampa lineare SOFT→1 (pendenza < 1) → compressione dolce degli
//     overshoot transitori che sfuggono all'attacco del compressore;
//   - clamp duro a CEIL sopra 1.0 → NESSUN campione supera ~-0.13 dBFS,
//     quindi il DAC non può mai andare in distorsione impulsiva.
// È una funzione pura così il test headless verifica i valori reali.
export function makeMasterClipCurve(soft = 0.94, ceil = 0.985, n = 4097) {
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;   // -1..+1
    const ax = Math.abs(x);
    let y;
    if (ax <= soft) {
      y = x;                                        // trasparente
    } else if (ax <= 1) {
      const t = (ax - soft) / (1 - soft);           // 0..1
      y = Math.sign(x) * (soft + (ceil - soft) * t); // pendenza = (ceil-soft)/(1-soft) < 1
    } else {
      y = Math.sign(x) * ceil;                      // tetto duro
    }
    curve[i] = y;
  }
  return curve;
}

export class AudioEngine {
  constructor() {
    this._ctx     = null;
    this._synth   = null;
    this._fx      = null;      // FX chain synth
    this._drumFx  = null;      // FX chain drum (separata)
    this._leslie  = null;
    this._analyser = null;
    this._ready   = false;
    this._arp     = null;
    this._lastState = {};
    this._heldMidiSet = new Set(); // note MIDI attualmente tenute — gate per filterEnvAmount in polifonia
    this._lastAppliedLeslieMode = undefined; // ultimo leslieMode applicato da applyState (fix Leslie-live, vedi applyState)
    this._lastAppliedLeslieDepth = undefined; // ultimo leslieDepth applicato da applyState (stesso fix, vedi applyState)
    this._performanceLevel = getActivePerformanceLevel();

    // Per-track mixer (4 tracce melodiche)
    this._trackSynths = [];
    this._trackFilter = [];   // BiquadFilter per-traccia (fix LFO→Filter sequencer, BACKLOG_ANALYSIS.md punto 1)
    this._trackGain   = [];
    this._trackPan    = [];
    this._trackBitSend  = []; // Bit Crusher per-traccia (primo insert migrato fuori dal bus condiviso)
    this._trackBitNode  = [];
    this._trackBitWet   = [];
    this._trackBitDepth = []; // cache ultimo bitDepth applicato: la curva si ricostruisce solo se cambia
    this._trackDistSend  = []; // Distortion per-traccia
    this._trackDistIn    = [];
    this._trackDistNode  = [];
    this._trackDistWet   = [];
    this._trackDistDrive = []; // cache ultimo drive applicato (rebuild curva solo se cambia)
    this._trackWfSend = []; // Wavefolder per-traccia
    this._trackWfIn   = [];
    this._trackWfNode = [];
    this._trackWfWet  = [];
    this._trackWfAmt  = []; // cache ultimo amount applicato (rebuild curva solo se cambia)
    this._trackRingSend    = []; // Ring Modulator per-traccia (carrier dedicato: ringFreq è per-traccia)
    this._trackRingWet     = [];
    this._trackRingCarrier = [];
    this._trackRingMod     = [];
    this._trackFlSend  = []; // Flanger per-traccia (LFO dedicato: flangerRate è per-traccia)
    this._trackFlDelay = [];
    this._trackFlLFO   = [];
    this._trackFlLFOG  = [];
    this._trackFlFB    = [];
    this._trackFlWet   = [];
    this._trackStSend  = []; // Stereo Widener per-traccia (Mid-Side via Haas delay)
    this._trackStDelay = [];
    this._trackStPanL  = [];
    this._trackStPanR  = [];
    this._trackStWet   = [];
    this._trackCombSend  = []; // Comb Filter per-traccia
    this._trackCombDelay = [];
    this._trackCombFB    = [];
    this._trackCombWet   = [];
    // Pitch/Auto-Pan/FreqShift per-traccia: un oggetto per traccia invece di
    // array paralleli (22 nodi/traccia su 3 effetti — meno error-prone).
    this._trackPitch   = []; // {send,dly1,dly2,g1,g2,wet,animSemi,timer}
    this._trackAutoPan = []; // {send,node,wet,lfo,depth}
    this._trackFs      = []; // {send,wet,mulI,mulQ,qSign,carSin,carCos}
    this._trackEcho    = []; // {send,delay,fb,wet}
    this._trackMultiTap = []; // {send,wet,taps:[delay...],tapGains:[gain...]}
    this._trackFxGate  = []; // stato bypass fisico per effetto (v. _gateTrackFx)
    this._trackBusFx   = []; // bus FX per-traccia (EQ + 6 bus isolati dal live), lazy come i synth di traccia
    this._trackFxState    = [{}, {}, {}, {}];         // base merge bus: ultimo state di traccia visto da trackNoteOn
    this._trackFxOverride = [null, null, null, null]; // override live per-traccia (updateTrackFxLive): vince sul preset finché non azzerato
    this._trackLastStateRef = [null, null, null, null]; // ultimo riferimento state applicato per traccia (skip ri-applicazione a stato invariato)

  }
 
  init() {
    if (this._ready) return;
    try {
      // Modalità buffer scelta in Settings (o dal probe automatico al primo
      // avvio): "live" = buffer corto aggressivo, "stabile" (default) = 60ms.
      // Su ECO/Android il probe NON viene ascoltato: anche se il test (che
      // gira senza UI in movimento) raccomandasse "live", il device va in
      // underrun appena il main thread lavora — vedi getBufferLatencyHint.
      // Un utente che ha scelto esplicitamente live/stabile in Settings ha
      // la precedenza; un dispositivo ECO non ha mai quella scelta (il probe
      // automatico NON salva su ECO), quindi qui si forza sempre "eco".
      const activeLevel = this._performanceLevel;
      const saved = getSavedBufferMode();
      let latencyHint = getBufferLatencyHint();
      // ROLLBACK hardening (regressione low-end): hint ECO NUMERICO robusto
      // (ECO_BUFFER_HINT = 0.15) invece della stringa "playback" che alcune
      // WebView Android di chip economici interpretavano male. ECO applica il
      // buffer alto a meno di una scelta esplicita live/stabile dell'utente;
      // STANDARD/PRO restano sui loro valori (un salvataggio "eco" residuo su
      // un device non-ECO viene riportato a "stabile").
      if (activeLevel === "ECO") {
        if (saved !== "live" && saved !== "stabile") latencyHint = ECO_BUFFER_HINT;
      } else if (saved === "eco") {
        latencyHint = 0.06;
      }
      // LEVA SAMPLE RATE ECO: richiedi 22.05kHz = metà del lavoro del render
      // thread rispetto ai 44.1/48kHz. PERFORMANCE_LEVELS.ECO dichiara già
      // sampleRate:22050 ma non veniva mai applicato. La WebView Android può
      // onorare la richiesta o ignorarla (il sistema impone la propria
      // frequenza): try/catch con fallback alla creazione standard, così il
      // rischio è zero — se la richiesta fallisce si riparte col solo hint.
      if (activeLevel === "ECO") {
        try {
          this._ctx = new (window.AudioContext || window.webkitAudioContext)({
            latencyHint,
            sampleRate: PERFORMANCE_LEVELS.ECO.sampleRate || 22050,
          });
        } catch (e) {
          this._ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint });
        }
      } else {
        this._ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint });
      }



      // ── AnalyserNode per waveform ───────────────────────────────────────
      this._analyser = this._ctx.createAnalyser();
      this._analyser.fftSize = 1024;
      this._analyser.smoothingTimeConstant = 0.7;
 
      // ── Leslie → analyser → finalLimiter → destination ───────────────────
      this._leslie = new LeslieEngine(this._ctx);
      this._leslie.outputNode.connect(this._analyser);

      // Limiter finale di protezione sul bus master, subito prima dell'output —
      // non tocca masterGain/Leslie/limiter locali (Shimmer/Granular/Reverb).
      this._finalLimiter = this._ctx.createDynamicsCompressor();
      this._finalLimiter.threshold.value = -1;
      // Ginocchio morbido (era 0 = duro). Con knee 0 la curva di riduzione ha
      // uno spigolo netto sulla soglia: un segnale che le oscilla attorno fa
      // commutare il compressore fra "comprime" e "non comprime" ad ogni
      // blocco, ed è una sorgente nota di crepitio. È anche l'unico stadio il
      // cui comportamento dipende dal LIVELLO ASSOLUTO, cioè esattamente ciò
      // che cambia muovendo il knob VOL — coerente col fatto che il crepitio
      // residuo peggiora agli estremi della corsa. 6 dB smussano lo spigolo
      // senza toccare soglia, ratio o tempi: test isolato, unica variabile.
      this._finalLimiter.knee.value      = 6;
      this._finalLimiter.ratio.value     = 20;
      this._finalLimiter.attack.value    = 0.003;
      this._finalLimiter.release.value   = 0.1;

      // Brickwall finale di SICUREZZA dopo il DynamicsCompressor: un
      // compressore con attack 3ms lascia passare i primi ms di un picco
      // prima del gain reduction — quel residuo può ancora sfiorare lo zero
      // digitale e il DAC di un device economico va in distorsione impulsiva
      // (click secchi che sembrano crepitii). La WaveShaper sotto è trasparente
      // sotto ~0.94 (il compressore tiene il mix lì) e clampa dolcemente sopra,
      // garantendo che NESSUN campione superi ~0.985 (-0.13 dBFS).
      this._finalClip = this._ctx.createWaveShaper();
      this._finalClip.oversample = "2x";
      this._finalClip.curve = makeMasterClipCurve();

      this._analyser.connect(this._finalLimiter);
      this._finalLimiter.connect(this._finalClip);
      this._finalClip.connect(this._ctx.destination);
      this._ctx.resume();   // sblocca il contesto se partito suspended (policy autoplay)
      setupIOSAudioSession(this._ctx);   // iOS: suona anche con switch silenzioso, riprende dopo interruzioni

      // ── FX SYNTH → Leslie ───────────────────────────────────────────────
      // Questa chain riceve SOLO il synth e viene aggiornata dai preset
      this._fx = new SynthEffects(this._ctx, this._leslie.inputNode);

      // ── Vocoder (motore, nessuna UI ancora) ──────────────────────────────
      // Carrier = SynthEffects.masterGain: l'unico nodo che somma dry+tutti
      // gli FX del synth (i send si collegano tutti lì) — è "l'uscita
      // corrente del synth", presa prima dello stadio condiviso a valle
      // (Leslie "Phasing" + analyser + destination, che mixa anche i drum).
      // Uscita del vocoder instradata sullo stesso punto in cui masterGain
      // si immette normalmente (this._leslie.inputNode) — stesso principio
      // "send in parallelo" di ogni altro FX in SynthEffects: quando enabled,
      // si somma al segnale esistente, non lo sostituisce.
      // Modulatore (microfono) non è disponibile qui — arriva più tardi via
      // attachVocoderModulator(), vedi RecorderPanel → App.jsx.
      this._vocoder = new VocoderEngine(this._ctx, {
        carrierInput: this._fx.masterGain,
        destination:  this._leslie.inputNode,
      });
      if (typeof window !== "undefined") window.__novaVocoder = this._vocoder; // solo per test da console

      // ── FX DRUM — chain semplice e indipendente ─────────────────────────
      // I drum hanno: masterGain + reverb leggero fisso
      // NON viene mai toccata da loadPreset/applyState del synth
      this._drumFx = this._buildDrumFx(this._ctx, this._leslie.inputNode);
 
      // ── SynthEngine → FX synth ──────────────────────────────────────────
      this._synth = new SynthEngine(this._ctx, this._fx.inputNode);
      // Limiti di polifonia/pool applicati dal livello attivo. La riduzione
      // 50% ECO avviene qui tramite getEffectiveLimits (ESCLUSIVA di ECO);
      // STANDARD e PRO ricevono i loro valori verbatim.
      const limits = getEffectiveLimits(this._performanceLevel);
      this._synth.setMaxVoices(limits.maxVoices);
      this._synth.setPoolSize(limits.poolSize);
      // Warm-up del pool di voci SUBITO all'avvio, SINCRONO E COMPLETO: il
      // synth principale è sempre creato e sempre suonato, quindi il suo pool
      // (12/24/64 voci secondo il livello) deve essere già interamente
      // costruito quando l'utente preme i tasti. La vecchia build spalmata su
      // setTimeout(0) lasciava l'allocazione in sospeso: su device lenti i
      // tick scattavano nei PRIMI secondi di playback, esattamente durante
      // l'attacco delle prime note — il crepitio 1.5-2.5s segnalato. Ora il
      // costo (~21 nodi × poolSize) è pagato una sola volta qui, mai mentre
      // si suona, e noteOn non crea più alcun nodo.
      this._synth.warmUp();

      // Come per maxVoices qui sopra: i bypass FX del livello salvato vanno
      // applicati subito all'avvio, non solo quando l'utente ritocca il
      // selettore ECO/STD/PRO (era uno dei fix del commit revertito 24250c7).
      this._applyEffectBypasses(PERFORMANCE_LEVELS[this._performanceLevel]);

      // ── Arpeggiator ─────────────────────────────────────────────────────
      // Le note generate dall'arpeggio devono passare per lo STESSO percorso
      // delle note suonate live (_triggerVoice/_releaseVoice), altrimenti
      // saltano il trigger/release del filter envelope (bug: filter envelope
      // e velocity ignorati durante l'arpeggio perché il vecchio callback
      // chiamava this._synth.noteOn/noteOff direttamente, bypassando la
      // logica di AudioEngine.noteOn/noteOff che applica anche l'inviluppo
      // del filtro).
      this._arp = new Arpeggiator(
        (midi, vel, when)   => this._triggerVoice(midi, vel, when),
        (midi, force, when) => this._releaseVoice(midi, force, when)
      );
      // Time source per l'arpeggiatore: schedula le note sul clock audio
      // (ctx.currentTime) come il Sequencer, non su setTimeout puro.
      this._arp.setTimeSource(() => this._ctx?.currentTime ?? 0);


      // LFO filter
      this._synth.getLFOFilterNode().connect(this._fx.filterNode.frequency);

      // ── Vibrato Leslie → detuner oscillatori ────────────────────────────
      this._synth.leslieVibratoGain = this._leslie.vibratoDepthGain;

      // ── 4 tracce melodiche: GainNode + StereoPannerNode sempre pronti;
      // il SynthEngine di ogni traccia è costruito lazy alla prima nota (vedi
      // _ensureTrackSynth) — evita 4 SynthEngine (24 oscillatori always-on)
      // per chi non apre mai il tab SEQ.
      // Routing: SynthEngine[t] → trackFilter[t] → trackGain[t] → trackPan[t] → TrackBusFx[t]
      // (bus per-traccia: EQ 3 bande + chorus/reverb/shimmer/phaser/granular/
      // formant fisicamente indipendenti dal live, costruito lazy alla prima
      // nota in _ensureTrackBusFx — l'arco pan→busFx nasce lì)
      this._trackFilter = [];
      this._trackGain   = [];
      this._trackPan    = [];
      this._trackSynths = [null, null, null, null];
      this._trackBusFx  = [null, null, null, null];
      // PeriodicWave del carrier coseno del freq shifter (immutabile,
      // condivisa fra le 4 tracce — stessa wave dell'istanza live).
      const fsCosWave = this._ctx.createPeriodicWave(new Float32Array([0, 1]), new Float32Array([0, 0]));
      for (let i = 0; i < 4; i++) {
        // Filtro per-traccia: cutoff/reso/type del preset di traccia + LFO→Filter
        // della traccia agiscono qui, non sul filterNode globale condiviso (che
        // resta al synth live). Default neutro/aperto: finché trackNoteOn non
        // applica lo state di traccia, il suono è identico a prima del fix.
        const filter = this._ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.value = 20000;
        filter.Q.value = 0;
        const gain = this._ctx.createGain();
        gain.gain.value = 1.0;
        const pan = this._ctx.createStereoPanner();
        pan.pan.value = 0;
        filter.connect(gain);
        gain.connect(pan);
        // pan → TrackBusFx[i].inputNode: collegato in _ensureTrackBusFx (lazy)
        // Bit Crusher per-traccia: ramo parallelo additivo come l'istanza
        // live (dry sempre intero, crushed sommato sopra con gain = bitMix
        // del preset di traccia). Init 0: suono invariato finché bitMix è 0.
        // NB: l'arco d'uscita wet→trackGain di TUTTI i rami insert qui sotto
        // NON viene creato qui — lo crea/rimuove _gateTrackFx in base all'uso
        // (bypass fisico: un ramo senza uscita non viene renderizzato).
        const bitSend = this._ctx.createGain(); bitSend.gain.value = 0;
        const bitWet  = this._ctx.createGain(); bitWet.gain.value  = 0;
        const bitNode = this._ctx.createWaveShaper(); bitNode.oversample = "none";
        filter.connect(bitSend);
        bitSend.connect(bitNode);
        bitNode.connect(bitWet);
        // Distortion per-traccia: stessa topologia dell'istanza live
        // (send → pre-gain → shaper → wet), init 0.
        const distSend = this._ctx.createGain(); distSend.gain.value = 0;
        const distIn   = this._ctx.createGain(); distIn.gain.value   = 3;
        const distNode = this._ctx.createWaveShaper(); distNode.oversample = "4x";
        const distWet  = this._ctx.createGain(); distWet.gain.value  = 0;
        filter.connect(distSend);
        distSend.connect(distIn);
        distIn.connect(distNode);
        distNode.connect(distWet);
        // Wavefolder per-traccia (send → in-gain → shaper a V → wet), init 0.
        const wfSend = this._ctx.createGain(); wfSend.gain.value = 0;
        const wfIn   = this._ctx.createGain(); wfIn.gain.value   = 1;
        const wfNode = this._ctx.createWaveShaper(); wfNode.oversample = "4x";
        const wfWet  = this._ctx.createGain(); wfWet.gain.value  = 0;
        filter.connect(wfSend);
        wfSend.connect(wfIn);
        wfIn.connect(wfNode);
        wfNode.connect(wfWet);
        // Ring Modulator per-traccia: carrier sine dedicato che modula il
        // gain del send (AM, come il live) — dedicato perché ringFreq è
        // parametro del preset di traccia. Init 0.
        const ringSend    = this._ctx.createGain(); ringSend.gain.value = 0;
        const ringWet     = this._ctx.createGain(); ringWet.gain.value  = 0;
        const ringCarrier = this._ctx.createOscillator();
        ringCarrier.type = "sine"; ringCarrier.frequency.value = 440;
        const ringMod = this._ctx.createGain(); ringMod.gain.value = 0;
        ringCarrier.connect(ringMod);
        ringMod.connect(ringSend.gain);
        ringCarrier.start();
        filter.connect(ringSend);
        ringSend.connect(ringWet);
        // Flanger per-traccia: LFO dedicato sul delayTime + loop di feedback
        // via DelayNode (legale, come il live). Init 0.
        const flSend  = this._ctx.createGain(); flSend.gain.value = 0;
        const flDelay = this._ctx.createDelay(0.025); flDelay.delayTime.value = 0.005;
        const flLFO   = this._ctx.createOscillator(); flLFO.frequency.value = 0.5;
        const flLFOG  = this._ctx.createGain(); flLFOG.gain.value = 0;
        const flFB    = this._ctx.createGain(); flFB.gain.value = 0;
        const flWet   = this._ctx.createGain(); flWet.gain.value = 0;
        flLFO.connect(flLFOG);
        flLFOG.connect(flDelay.delayTime);
        flLFO.start();
        flFB.connect(flDelay);
        flDelay.connect(flFB);
        filter.connect(flSend);
        flSend.connect(flDelay);
        flDelay.connect(flWet);
        // Stereo Widener per-traccia: Mid diretto pannato L, Side ritardato
        // 0.02ms pannato R (Haas). Init 0, pan a centro.
        const stSend  = this._ctx.createGain(); stSend.gain.value = 0;
        const stDelay = this._ctx.createDelay(0.02); stDelay.delayTime.value = 0.00002;
        const stPanL  = this._ctx.createStereoPanner(); stPanL.pan.value = 0;
        const stPanR  = this._ctx.createStereoPanner(); stPanR.pan.value = 0;
        const stWet   = this._ctx.createGain(); stWet.gain.value = 0;
        filter.connect(stSend);
        stSend.connect(stPanL);
        stSend.connect(stDelay);
        stDelay.connect(stPanR);
        stPanL.connect(stWet);
        stPanR.connect(stWet);
        // Comb Filter per-traccia: delay brevissimo con feedback. Init 0.
        const combSend  = this._ctx.createGain(); combSend.gain.value = 0;
        const combDelay = this._ctx.createDelay(0.05); combDelay.delayTime.value = 1/220;
        const combFB    = this._ctx.createGain(); combFB.gain.value = 0;
        const combWet   = this._ctx.createGain(); combWet.gain.value = 0;
        combDelay.connect(combFB);
        combFB.connect(combDelay);
        filter.connect(combSend);
        combSend.connect(combDelay);
        combDelay.connect(combWet);
        // Pitch Shifter per-traccia: dual delay + crossfade triangolare,
        // animato dal timer JS per-traccia (v. _startTrackPitchShifter).
        const ptSend = this._ctx.createGain(); ptSend.gain.value = 0;
        const ptWet  = this._ctx.createGain(); ptWet.gain.value  = 0;
        const ptDly1 = this._ctx.createDelay(0.5); ptDly1.delayTime.value = 0.1;
        const ptDly2 = this._ctx.createDelay(0.5); ptDly2.delayTime.value = 0.1;
        const ptG1   = this._ctx.createGain(); ptG1.gain.value = 0.5;
        const ptG2   = this._ctx.createGain(); ptG2.gain.value = 0.5;
        filter.connect(ptSend);
        ptSend.connect(ptDly1); ptSend.connect(ptDly2);
        ptDly1.connect(ptG1);   ptDly2.connect(ptG2);
        ptG1.connect(ptWet);    ptG2.connect(ptWet);
        // Auto-Pan per-traccia: LFO dedicato (rate/depth sono per-traccia).
        const apSend  = this._ctx.createGain(); apSend.gain.value = 0;
        const apNode  = this._ctx.createStereoPanner(); apNode.pan.value = 0;
        const apWet   = this._ctx.createGain(); apWet.gain.value = 0;
        const apLFO   = this._ctx.createOscillator(); apLFO.frequency.value = 1;
        const apDepth = this._ctx.createGain(); apDepth.gain.value = 0;
        apLFO.connect(apDepth); apDepth.connect(apNode.pan); apLFO.start();
        filter.connect(apSend);
        apSend.connect(apNode); apNode.connect(apWet);
        // Frequency Shifter per-traccia: SSB come il live — ramo I diretto
        // moltiplicato per cos, ramo Q (4 allpass pseudo-Hilbert) per sin,
        // segno invertibile. Carrier dedicati: freqShiftAmount è per-traccia.
        const fsSend = this._ctx.createGain(); fsSend.gain.value = 0;
        const fsWet  = this._ctx.createGain(); fsWet.gain.value  = 0;
        filter.connect(fsSend);
        const fsCarSin = this._ctx.createOscillator(); fsCarSin.type = "sine"; fsCarSin.frequency.value = 0;
        const fsCarCos = this._ctx.createOscillator(); fsCarCos.setPeriodicWave(fsCosWave); fsCarCos.frequency.value = 0;
        fsCarSin.start(); fsCarCos.start();
        let fsChain = fsSend;
        [261, 850, 2500, 7300].forEach(f => {
          const ap = this._ctx.createBiquadFilter();
          ap.type = "allpass"; ap.frequency.value = f; ap.Q.value = 0.7;
          fsChain.connect(ap); fsChain = ap;
        });
        const fsMulI = this._ctx.createGain(); fsMulI.gain.value = 0;
        fsCarCos.connect(fsMulI.gain);
        fsSend.connect(fsMulI);
        const fsQSign = this._ctx.createGain(); fsQSign.gain.value = -1;
        const fsMulQ  = this._ctx.createGain(); fsMulQ.gain.value = 0;
        fsCarSin.connect(fsMulQ.gain);
        fsChain.connect(fsMulQ);
        fsMulQ.connect(fsQSign);
        fsMulI.connect(fsWet); fsQSign.connect(fsWet);
        // Echo per-traccia: delay singolo con loop di feedback, come il live.
        const ecSend = this._ctx.createGain(); ecSend.gain.value = 0;
        const ecDelay = this._ctx.createDelay(2.5); ecDelay.delayTime.value = 0.35;
        const ecFB = this._ctx.createGain(); ecFB.gain.value = 0.35;
        const ecWet = this._ctx.createGain(); ecWet.gain.value = 0;
        ecDelay.connect(ecFB); ecFB.connect(ecDelay);
        ecDelay.connect(ecWet);
        filter.connect(ecSend);
        ecSend.connect(ecDelay);
        // MultiTap per-traccia: 4 delay paralleli con gain decrescente, come
        // il live (0.65^i, tap attivi = multiTapTaps).
        const mtSend = this._ctx.createGain(); mtSend.gain.value = 0;
        const mtWet  = this._ctx.createGain(); mtWet.gain.value  = 0;
        const mtTaps = [], mtTapGains = [];
        for (let ti = 0; ti < 4; ti++) {
          const d = this._ctx.createDelay(3.0); d.delayTime.value = 0.25 * (ti + 1);
          const g = this._ctx.createGain(); g.gain.value = Math.pow(0.65, ti);
          mtSend.connect(d); d.connect(g); g.connect(mtWet);
          mtTaps.push(d); mtTapGains.push(g);
        }
        filter.connect(mtSend);
        this._trackFilter.push(filter);
        this._trackGain.push(gain);
        this._trackPan.push(pan);
        this._trackBitSend.push(bitSend);
        this._trackBitNode.push(bitNode);
        this._trackBitWet.push(bitWet);
        this._trackBitDepth.push(null);
        this._trackDistSend.push(distSend);
        this._trackDistIn.push(distIn);
        this._trackDistNode.push(distNode);
        this._trackDistWet.push(distWet);
        this._trackDistDrive.push(null);
        this._trackWfSend.push(wfSend);
        this._trackWfIn.push(wfIn);
        this._trackWfNode.push(wfNode);
        this._trackWfWet.push(wfWet);
        this._trackWfAmt.push(null);
        this._trackRingSend.push(ringSend);
        this._trackRingWet.push(ringWet);
        this._trackRingCarrier.push(ringCarrier);
        this._trackRingMod.push(ringMod);
        this._trackFlSend.push(flSend);
        this._trackFlDelay.push(flDelay);
        this._trackFlLFO.push(flLFO);
        this._trackFlLFOG.push(flLFOG);
        this._trackFlFB.push(flFB);
        this._trackFlWet.push(flWet);
        this._trackStSend.push(stSend);
        this._trackStDelay.push(stDelay);
        this._trackStPanL.push(stPanL);
        this._trackStPanR.push(stPanR);
        this._trackStWet.push(stWet);
        this._trackCombSend.push(combSend);
        this._trackCombDelay.push(combDelay);
        this._trackCombFB.push(combFB);
        this._trackCombWet.push(combWet);
        this._trackPitch.push({ send: ptSend, dly1: ptDly1, dly2: ptDly2, g1: ptG1, g2: ptG2, wet: ptWet, animSemi: 0, timer: null });
        this._trackAutoPan.push({ send: apSend, node: apNode, wet: apWet, lfo: apLFO, depth: apDepth });
        this._trackFs.push({ send: fsSend, wet: fsWet, mulI: fsMulI, mulQ: fsMulQ, qSign: fsQSign, carSin: fsCarSin, carCos: fsCarCos });
        this._trackEcho.push({ send: ecSend, delay: ecDelay, fb: ecFB, wet: ecWet });
        this._trackMultiTap.push({ send: mtSend, wet: mtWet, taps: mtTaps, tapGains: mtTapGains });
        this._trackFxGate.push({});
      }

      this._ready = true;
    } catch(e) {
      console.error("[AudioEngine] init failed:", e);
    }
  }
 
  // ── Chain FX semplice per i drum ──────────────────────────────────────────
  // Separata dalla chain synth: preset synth non la tocca mai
  _buildDrumFx(ctx, destination) {
    // Master volume drum
    const masterGain = ctx.createGain();
    masterGain.gain.value = 0.85;
 
    // Reverb leggero fisso per i drum (plate semplice)
    const reverbSend = ctx.createGain(); reverbSend.gain.value = 0.18;
    const reverbWet  = ctx.createGain(); reverbWet.gain.value  = 0.18;
    const preDly     = ctx.createDelay(0.5); preDly.delayTime.value = 0.01;
    const combTimes  = [0.0297, 0.0371, 0.0411, 0.0437];
    const combMix    = ctx.createGain(); combMix.gain.value = 0.25;
    combTimes.forEach(t => {
      const d  = ctx.createDelay(0.5); d.delayTime.value = t;
      const fb = ctx.createGain(); fb.gain.value = 0.45; // decay breve per drum
      d.connect(fb); fb.connect(d);
      preDly.connect(d); d.connect(combMix);
    });
    const ap = ctx.createBiquadFilter(); ap.type = "allpass"; ap.frequency.value = 2400; ap.Q.value = 1;
    combMix.connect(ap); ap.connect(reverbWet);
 
    // Routing: masterGain → destination (dry) + reverb send
    masterGain.connect(destination);
    masterGain.connect(reverbSend);
    reverbSend.connect(preDly);
    reverbWet.connect(destination);
 
    return {
      inputNode: masterGain,   // DrumEngine si collega qui
      masterGain,
      reverbSend,
      reverbWet,
      // Metodo per aggiornare parametri drum FX dall'esterno
      applyDrumState(state) {
        const now = ctx.currentTime;
        if (state.drumMasterVol !== undefined)
          masterGain.gain.setTargetAtTime(state.drumMasterVol, now, 0.02);
        if (state.drumReverb !== undefined) {
          reverbSend.gain.setTargetAtTime(state.drumReverb * 0.35, now, 0.02);
          reverbWet.gain.setTargetAtTime(state.drumReverb * 0.35, now, 0.02);
        }
      }
    };
  }
 
  async wake() {
    if (!this._ready) this.init();
    if (this._ctx?.state === "suspended") await this._ctx.resume();
  }

  noteOn(midi, state, velocity = 0.8) {
    this.wake();
    this._lastState = state ?? {};
    const safeVelocity = (typeof velocity === 'number' && isFinite(velocity) && velocity > 0) ? velocity : 0.8;
    if (this._arp?.enabled) {
      this._arp.noteOn(midi, safeVelocity);
    } else {
      this._triggerVoice(midi, safeVelocity);
    }
  }

  noteOff(midi, state) {
    if (state !== undefined) this._lastState = state;
    if (this._arp?.enabled) {
      this._arp.noteOff(midi);
    } else {
      this._releaseVoice(midi);
    }
  }

  // Trigger effettivo di una voce (synth + filter envelope). Usato sia dalle
  // note live (noteOn sopra) sia dal callback dell'Arpeggiator, così le note
  // arpeggiate ricevono la STESSA velocity e lo STESSO filter envelope delle
  // note suonate a mano invece di bypassarli.
  // `when` (opzionale): tempo audio assoluto su cui schedulare la nota (look-
  // ahead dell'Arpeggiator). Null/undefined = "adesso" (ctx.currentTime).
  _triggerVoice(midi, velocity = 0.8, when) {
    const state = this._lastState;
    const t = when ?? this._ctx?.currentTime;
    this._synth?.noteOn(midi, state, velocity, t);

    // Filter envelope: filterNode è un nodo GLOBALE condiviso da tutte le voci
    // (non uno per voce, v. commento SynthEngine.js riga ~409), quindi l'attacco
    // deve scattare SOLO sulla prima nota di un accordo (0→1) — altrimenti ogni
    // nuova nota "strapperebbe indietro" l'inviluppo delle note già suonanti.
    const wasHeld = this._heldMidiSet.has(midi);
    this._heldMidiSet.add(midi);
    const isFirstNote = !wasHeld && this._heldMidiSet.size === 1;

    const envAmt = state?.filterEnvAmount ?? 0;
    if (isFirstNote && envAmt > 0 && this._fx) {
      // Stessa mappatura di SynthEffects.js (`30 * pow(700, cut)`, 30Hz→~21kHz):
      // filterNode è UN SOLO nodo condiviso, scritto sia da applyState sia da
      // qui. Con due formule diverse sullo stesso filterCutoff il filtro
      // saltava di ~3x ad ogni note-on (0.75 → 4083Hz per applyState, 12034Hz
      // qui), il picco finiva oltre Nyquist (37kHz, clampato dal biquad) e il
      // rilascio riportava il cutoff al valore sbagliato: l'inviluppo lavorava
      // tutto sopra i 12kHz, cioè inudibile. Il clamp a 20kHz è lo stesso di
      // SynthEffects.
      const cutToHz = c => Math.min(30 * Math.pow(700, Math.max(0, Math.min(1, c))), 20000);
      const base = state.filterCutoff ?? 1.0;
      const baseHz = cutToHz(base);
      const peakHz = cutToHz(Math.min(1, base + envAmt * 0.4));
      const susHz  = cutToHz(Math.min(1, base + envAmt * 0.4 * (state.filterEnvSustain ?? 0.3)));
      const envAtk = Math.max(0.003, state.filterEnvAttack ?? state.attack ?? 0.05);
      const envDec = Math.max(0.003, state.filterEnvDecay  ?? state.decay  ?? 0.3);
      const now = t ?? this._ctx?.currentTime ?? 0;
      const fp  = this._fx.filterNode.frequency;
      fp.cancelScheduledValues(now);
      fp.setValueAtTime(baseHz, now);
      fp.linearRampToValueAtTime(peakHz, now + envAtk);
      fp.linearRampToValueAtTime(susHz,  now + envAtk + envDec);
    }
  }


  // Rilascio effettivo di una voce (synth + ripristino filter envelope).
  // Usato sia dalle note live (noteOff sopra) sia dal callback dell'Arpeggiator.
  // `when` (opzionale): tempo audio assoluto su cui schedulare il rilascio
  // (look-ahead dell'Arpeggiator). Null/undefined = "adesso" (ctx.currentTime).
  _releaseVoice(midi, force = false, when) {
    const state = this._lastState;
    const t = when ?? this._ctx?.currentTime;
    this._synth?.noteOff(midi, state, t, force);

    // Rimuove la nota dal set indipendentemente da `force`: anche un noteOff

    // "forzato" (tick interno dell'Arpeggiator) libera concettualmente la nota
    // agli occhi del contatore, che traccia "tasti logicamente giù", non lo
    // stato interno di Hold del synth.
    this._heldMidiSet.delete(midi);
    const isLastNote = this._heldMidiSet.size === 0;

    const envAmt = state?.filterEnvAmount ?? 0;
    if (isLastNote && envAmt > 0 && this._fx && this._ctx) {
      // Stessa mappatura di SynthEffects.js (`30 * pow(700, cut)`, 30Hz→~21kHz):
      // filterNode è UN SOLO nodo condiviso, scritto sia da applyState sia da
      // qui. Con due formule diverse sullo stesso filterCutoff il filtro
      // saltava di ~3x ad ogni note-on (0.75 → 4083Hz per applyState, 12034Hz
      // qui), il picco finiva oltre Nyquist (37kHz, clampato dal biquad) e il
      // rilascio riportava il cutoff al valore sbagliato: l'inviluppo lavorava
      // tutto sopra i 12kHz, cioè inudibile. Il clamp a 20kHz è lo stesso di
      // SynthEffects.
      const cutToHz = c => Math.min(30 * Math.pow(700, Math.max(0, Math.min(1, c))), 20000);
      const baseHz = cutToHz(state?.filterCutoff ?? 1.0);
      const rel = Math.max(0.02, state?.release ?? 0.35);
      this._fx.filterNode.frequency.cancelAndHoldAtTime(t);
      this._fx.filterNode.frequency.setTargetAtTime(baseHz, t, rel / 3);
    }
  }


  // ── Generatore procedurale (GeneratorPanel) ────────────────────────────────
  // Percorso dedicato: usa le STESSE voci e la stessa catena FX del synth live
  // (quindi eredita oscillatori, filtri ed effetti del preset corrente), ma
  // NON tocca _lastState, NON tocca _heldMidiSet e NON passa dall'Arpeggiator.
  // Motivo: le note generate hanno un proprio inviluppo ADSR (override locale,
  // v. GeneratorPanel) e non devono alterare né i parametri con cui suonano le
  // note della tastiera, né il filter envelope globale condiviso, né gli step
  // dell'arpeggio. Il tetto di voci del generatore è gestito dal pannello.
  generatorNoteOn(midi, state, velocity = 0.8) {
    this.wake();
    this._synth?.noteOn(midi, state ?? this._lastState ?? {}, velocity);
  }

  // force=true come i tick interni dell'Arpeggiator: la nota generata si
  // rilascia sempre, anche con Hold attivo — altrimenti il Generatore
  // riempirebbe il pool di voci sostenute che nessuno rilascia più.
  generatorNoteOff(midi, state) {
    this._synth?.noteOff(midi, state ?? this._lastState ?? {}, undefined, true);
  }

  setArpParam(key, value) {
    this._arp?.setParam(key, value);
    if (key === "bpm") this._arp?.setBPM(value);
  }
 
  setHold(enabled, state) {
    this._synth?.setHold(enabled, state);
    this._arp?.setHold(enabled);
  }
 
  setPitchBend(normalizedValue, rangeInSemitones = 2) {
    this._synth?.setPitchBend(normalizedValue * rangeInSemitones);
  }

  // Controllo LIVE del Leslie (0=OFF,1=SLOW,2=FAST): guida entrambi i sistemi
  // (tremolo/vibrato in SynthEffects + "Phasing" in LeslieEngine) senza toccare
  // lo stato del preset — leslieMode salvato resta invariato.
  setLiveLeslieMode(mode) {
    const m = Math.max(0, Math.min(2, Math.round(mode)));
    this._fx?.setLeslie(m);
    this._leslie?.setMode(m);
  }

  // applyState aggiorna SOLO la chain synth — la drum chain non viene toccata
  applyState(state) {
    // Tiene _lastState allineato ad ogni knob, non solo al noteOn: altrimenti
    // le note ri-triggerate dall'Arpeggiator durante Hold (_triggerVoice/
    // _releaseVoice leggono _lastState) restano ancorate ai parametri del
    // momento in cui la nota è stata premuta la prima volta.
    this._lastState = { ...this._lastState, ...(state ?? {}) };
    this._synth?.applyState(state);
    this._fx?.applyState(state);
    if (this._leslie) {
      // Diff-based: riapplica leslieMode solo se cambiato rispetto all'ultimo
      // applyState, altrimenti ogni knob riporterebbe il Leslie al modo del
      // preset e spegnerebbe il controllo LIVE (setLiveLeslieMode/setLeslie,
      // che restano invariati e non passano da qui).
      if (state.leslieMode !== undefined && state.leslieMode !== this._lastAppliedLeslieMode) {
        this._leslie.setMode(state.leslieMode);
        this._lastAppliedLeslieMode = state.leslieMode;
      }
      if (state.leslieDepth !== undefined && state.leslieDepth !== this._lastAppliedLeslieDepth) {
        this._leslie.setDepth(state.leslieDepth);
        this._lastAppliedLeslieDepth = state.leslieDepth;
      }
    }
  }
 
  // Metodo separato per aggiornare i parametri FX dei drum
  // Chiamato solo dalla DrumPanel, mai da loadPreset
  applyDrumState(state) {
    this._drumFx?.applyDrumState(state);
  }

  loadDrumKit(name) { this._drum?.loadKit(name); }

  setPerformanceMode(level) {
    if (!PERFORMANCE_LEVELS[level]) return;
    this._performanceLevel = level;
    savePerformanceLevel(level);
    const config = PERFORMANCE_LEVELS[level];
    // Oltre al tetto di polifonia, il cambio di livello ridimensiona anche il
    // POOL di voci (setPoolSize): PRO allarga il pool (64 slot) e costruisce
    // subito gli slot mancanti; ECO/STANDARD lo restringono senza distruggere
    // nulla (le voci oltre il limite restano dormienti). Il noteOn successivo
    // trova quindi il pool già adeguato, senza allocazioni nel percorso caldo.
    // getEffectiveLimits applica la riduzione 50% SOLO per ECO — STANDARD e
    // PRO ricevono i valori verbatim, nessuna perdita di risorse su device
    // potenti.
    const limits = getEffectiveLimits(level);
    this._synth?.setMaxVoices?.(limits.maxVoices);
    this._synth?.setPoolSize?.(limits.poolSize);
    this._trackSynths.forEach(s => s?.setMaxVoices?.(limits.maxVoices));
    this._trackSynths.forEach(s => s?.setPoolSize?.(limits.poolSize));
    this._applyEffectBypasses(config);
  }

  // Bypass reali (gain-only crossfade in SynthEffects, mai connect/disconnect)
  // pilotati da disableEffects del livello attivo — chiamato sia da init()
  // (livello salvato all'avvio) sia da setPerformanceMode() (cambio a runtime),
  // così i due percorsi restano sempre coerenti (BACKLOG_ANALYSIS.md punto 5).
  _applyEffectBypasses(config) {
    const off = config?.disableEffects ?? [];
    this._fx?.setPhaserBypassed?.(off.includes("phaser"));
    this._fx?.setShimmerBypassed?.(off.includes("shimmer"));
    this._fx?.setGranularBypassed?.(off.includes("granular"));
    this._fx?.setReverbBypassed?.(off.includes("reverb"));
  }

  getPerformanceMode() { return this._performanceLevel; }
 
  setLeslie(mode)  { this._leslie?.setMode(mode); }
  setVolume(v)     { this._fx?.setVolume(v); }

  // ── Vocoder (motore, nessuna UI ancora — test da console) ────────────────
  getVocoder()               { return this._vocoder ?? null; }
  setVocoderEnabled(enabled) { this._vocoder?.setVocoderEnabled(enabled); }
  setVocoderMix(value)       { this._vocoder?.setVocoderMix(value); }
  // Chiamato quando il microfono della traccia VOCE diventa disponibile
  // (RecorderPanel → App.jsx, dopo initVoiceTrack()) — non prima, il nodo non esiste ancora.
  attachVocoderModulator(node) { this._vocoder?.setModulatorSource(node ?? null); }
  detachVocoderModulator()     { this._vocoder?.setModulatorSource(null); }
 
  getActiveNotes()  { return this._synth?.getActiveNotes() ?? []; }
  getPolyCount()    { return this._synth?.getPolyCount()   ?? 0;  }
  getContext()      { return this._ctx; }
  isReady()         { return this._ready; }
  getAnalyser()     { return this._analyser; }
  getLeslie()       { return this._leslie; }

  // getFxInput ora restituisce l'input della chain DRUM (separata dal synth)
  getFxInput()      { return this._drumFx?.inputNode ?? null; }
 
  // ── Bytebeat Lab: bus dedicato ─────────────────────────────────────────────
  // Entra dove entra la chain drum (leslie.inputNode) e prosegue su
  // analyser → finalLimiter → destination: quindi il bytebeat viene catturato
  // da getMediaStream() (registrazione REC ed export) esattamente come synth e
  // drum, che è il motivo per cui non usa un AudioContext proprio come il
  // prototipo. Bus separato: non passa per SynthEffects, quindi nessun preset
  // del synth lo altera e nessuna chain esistente viene modificata.
  //
  // Il confronto sul context ricrea il bus dopo switchBufferMode(), che fa
  // destroy()+init() e lascerebbe qui un nodo appeso al contesto chiuso.
  getBytebeatBus() {
    if (!this._ctx || !this._leslie) return null;
    if (this._bytebeatBus && this._bytebeatBus.context !== this._ctx) this._bytebeatBus = null;
    if (!this._bytebeatBus) {
      this._bytebeatBus = this._ctx.createGain();
      this._bytebeatBus.gain.value = 1;
      this._bytebeatBus.connect(this._leslie.inputNode);
    }
    return this._bytebeatBus;
  }

  getMediaStream() {
    if (!this._ctx) return null;
    if (!this._mediaStreamDest) {
      this._mediaStreamDest = this._ctx.createMediaStreamDestination();
      this._analyser?.connect(this._mediaStreamDest);
    }
    return this._mediaStreamDest.stream;
  }
 
  // ── Per-track API (4 tracce melodiche del sequencer) ─────────────────────────

  // Valori correnti memorizzati per applicarli ad ogni noteOn
  _trackVolumes = [1, 1, 1, 1];
  _trackPans    = [0, 0, 0, 0];

  // Costruisce il SynthEngine della traccia trackIdx alla prima nota (lazy) —
  // vedi commento in init(). Chiamata sincrona: la nota che la innesca non va
  // mai persa, il synth esiste già quando si arriva a .noteOn() più sotto.
  _ensureTrackSynth(trackIdx) {
    let synth = this._trackSynths[trackIdx];
    if (!synth) {
      synth = new SynthEngine(this._ctx, this._trackFilter[trackIdx]);
      synth.leslieVibratoGain = this._leslie?.vibratoDepthGain;
      // Stessi limiti effettivi del synth live (riduzione 50% solo ECO).
      const limits = getEffectiveLimits(this._performanceLevel);
      synth.setMaxVoices(limits.maxVoices);
      synth.setPoolSize(limits.poolSize);
      // Warm-up del pool di voci SUBITO alla creazione (prima nota): la build
      // è sincrona e completa (v. warmUp), così il primo accordo della traccia
      // trova TUTTE le voci già pronte e il noteOn non costruisce nulla in
      // linea. Una tantum, pagata qui e non nelle note successive.
      synth.warmUp();
      // LFO→Filtro: la traccia modula SOLO il proprio trackFilter, mai il
      // filterNode globale condiviso — prima tutti gli LFO (live + 4 tracce)
      // si sommavano sullo stesso AudioParam, con modulazioni incrociate tra
      // live e sequencer (BACKLOG_ANALYSIS.md punto 1).
      synth.getLFOFilterNode().connect(this._trackFilter[trackIdx].frequency);
      this._trackSynths[trackIdx] = synth;
    }
    return synth;
  }

  // Costruisce il TrackBusFx della traccia alla prima nota (lazy, come
  // _ensureTrackSynth — stessa finestra, nessun periodo muto): EQ 3 bande +
  // 6 bus (chorus/reverb/shimmer/phaser/granular/formant) fisicamente
  // indipendenti dal live e dalle altre tracce, pilotati SOLO dallo state
  // di traccia. Dry → softSatInG e wet → masterGain: stessi punti di somma
  // delle istanze live, così gli stadi master (softSat, Leslie, volume)
  // restano condivisi come prima.
  _ensureTrackBusFx(trackIdx) {
    let bus = this._trackBusFx[trackIdx];
    if (!bus) {
      bus = new TrackBusFx(this._ctx, {
        dryDest: this._fx.softSatInG,
        wetDest: this._fx.masterGain,
      });
      this._trackPan[trackIdx].connect(bus.inputNode);
      this._trackBusFx[trackIdx] = bus;
    }
    return bus;
  }

  // Aggiornamento LIVE dei bus FX di una traccia (EQ + chorus/reverb/shimmer/
  // phaser/granular/formant), indipendente dalle note: base per il controllo
  // in tempo reale (Motion Pad) mentre il Song suona. Il partial viene fuso
  // in un layer di override persistente che vince sullo state di traccia ad
  // ogni nota successiva, finché non azzerato — senza il layer, ogni nota
  // del sequencer ristamperebbe il preset sopra il tweak live (flicker).
  //   updateTrackFxLive(t, { reverbMix: 0.6 })  → cambia solo quella chiave
  //   updateTrackFxLive(t, { reverbMix: null }) → rimuove il singolo override
  //   updateTrackFxLive(t, null)                → azzera tutto, torna al preset
  // Traccia non ancora inizializzata (bus lazy assente): l'override viene
  // comunque memorizzato e arriva con la prima nota — nessuna creazione di
  // nodi da un gesto UI su una traccia senza segnale.
  // `when` (opzionale): timestamp audio-clock a cui applicare il valore —
  // default "adesso" per il gesto live dal Motion Pad. Il Sequencer lo passa
  // esplicito durante la riproduzione dell'automazione Song (_fireStep),
  // schedulata in anticipo come le note (stesso principio di trackNoteOn).
  updateTrackFxLive(trackIdx, partialState, when) {
    if (trackIdx < 0 || trackIdx > 3) return;
    const now = when ?? this._ctx?.currentTime;
    if (partialState == null) {
      if (!this._trackFxOverride[trackIdx]) return;
      this._trackFxOverride[trackIdx] = null;
      const bus = this._trackBusFx[trackIdx];
      if (bus && now != null) bus.applyState(this._trackFxState[trackIdx] ?? {}, now);
      return;
    }
    // Merge nel layer di override: una chiave a null/undefined RIMUOVE il
    // singolo override invece di propagarsi (spread di undefined sopra lo
    // state base farebbe applicare a TrackBusFx il default, non il preset).
    const ov = { ...(this._trackFxOverride[trackIdx] ?? {}) };
    let changed = false;
    for (const [k, v] of Object.entries(partialState)) {
      if (v == null) {
        if (k in ov) { delete ov[k]; changed = true; }
      } else if (ov[k] !== v) {
        ov[k] = v; changed = true;
      }
    }
    if (!changed) return; // no-op (stream ripetitivi dal pad/automazione): non ri-ancorare le rampe
    this._trackFxOverride[trackIdx] = Object.keys(ov).length ? ov : null;
    const bus = this._trackBusFx[trackIdx];
    if (!bus || now == null) return; // override memorizzato: applicato alla prima nota
    bus.applyState({ ...(this._trackFxState[trackIdx] ?? {}), ...ov }, now);
  }

  trackNoteOn(note, state, trackIdx, startTime) {
    this.wake();
    // Applica gain e pan correnti immediatamente prima del noteOn,
    // così ogni nota parte con i valori del mixer aggiornati
    const g = this._trackGain[trackIdx];
    const p = this._trackPan[trackIdx];
    const now = startTime ?? this._ctx?.currentTime ?? 0;
    if (g) {
      g.gain.cancelScheduledValues(now);
      g.gain.setValueAtTime(this._trackVolumes[trackIdx] ?? 1, now);
    }
    if (p) {
      p.pan.cancelScheduledValues(now);
      p.pan.setValueAtTime(this._trackPans[trackIdx] ?? 0, now);
    }
    const synth = this._ensureTrackSynth(trackIdx);
    const busFx = this._ensureTrackBusFx(trackIdx);
    // Cache stato per-traccia: nel sequencer tutte le note di uno step della
    // stessa traccia condividono lo STESSO riferimento di stato (il preset di
    // traccia è un oggetto stabile finché non cambia davvero), quindi il blocco
    // di sincronizzazione sotto basta applicarlo UNA volta per tick invece che
    // per ogni nota. Prima ogni nota faceva ~15 setTargetAtTime + merge bus +
    // curve WaveShaper: su un accordo di 4-6 note (e 32 step × 4 tracce) era
    // lavoro inutile che rallentava il main thread proprio dove è più sotto
    // pressione (device ECO, buffer alto). Il confronto per riferimento è
    // sicuro: chi cambia lo stato crea un oggetto nuovo (mai mutazioni in
    // place), quindi un reference diverso ⇒ stato davvero diverso. Gli override
    // live (updateTrackFxLive) NON passano da qui: applicano già al bus con
    // le proprie rampe quando vengono settati/azzerati.

    if (state !== this._trackLastStateRef[trackIdx]) {
      this._trackLastStateRef[trackIdx] = state;
      synth.applyState(state ?? {});
      this._applyTrackFilterState(trackIdx, state, now);
      this._applyTrackBitCrushState(trackIdx, state, now);
      this._applyTrackDistState(trackIdx, state, now);
      this._applyTrackWavefoldState(trackIdx, state, now);
      this._applyTrackRingState(trackIdx, state, now);
      this._applyTrackFlangerState(trackIdx, state, now);
      this._applyTrackStereoState(trackIdx, state, now);
      this._applyTrackCombState(trackIdx, state, now);
      this._applyTrackPitchState(trackIdx, state, now);
      this._applyTrackAutoPanState(trackIdx, state, now);
      this._applyTrackFreqShiftState(trackIdx, state, now);
      this._applyTrackEchoState(trackIdx, state, now);
      this._applyTrackMultiTapState(trackIdx, state, now);
      // Bus per-traccia (EQ + 6 bus): stesse chiavi di stato del live, gating
      // interno alla classe (DRAIN a note per le code corte, a tempo per
      // reverb/granular) — v. TrackBusFx.applyState. Lo state della nota fa da
      // base per updateTrackFxLive; gli override live vincono sul preset
      // finché non azzerati (senza override: percorso identico a prima).
      this._trackFxState[trackIdx] = state ?? {};
      const busOv = this._trackFxOverride[trackIdx];
      busFx.applyState(busOv ? { ...(state ?? {}), ...busOv } : (state ?? {}), now);
    }
    synth.noteOn(note, state, undefined, now);

  }

  // Applica delayMix/delayTime/delayFeedback dello state di traccia — come
  // il live (SynthEffects.applyState): send=wet=mix, feedback clamp 0-0.92.
  _applyTrackEchoState(trackIdx, state, when) {
    const ec = this._trackEcho[trackIdx];
    if (!ec) return;
    const st = state ?? {};
    const mix = Math.max(0, Math.min(1, st.delayMix ?? 0));
    ec.send.gain.setTargetAtTime(mix, when, 0.02);
    ec.wet.gain.setTargetAtTime(mix, when, 0.02);
    ec.delay.delayTime.setTargetAtTime(st.delayTime ?? 0.35, when, 0.05);
    ec.fb.gain.setTargetAtTime(Math.min(st.delayFeedback ?? 0.35, 0.92), when, 0.02);
    this._gateTrackFx(trackIdx, "echo", ec.wet, mix > 0);
  }

  // Applica multiTapMix/BPM/Taps dello state di traccia — come il live:
  // wet = mix*0.5 (asimmetria voluta), beat = 60/max(bpm,20), tap i attivo
  // solo se i < active (round di multiTapTaps), gain 0.65^i altrimenti 0.
  _applyTrackMultiTapState(trackIdx, state, when) {
    const mt = this._trackMultiTap[trackIdx];
    if (!mt) return;
    const st = state ?? {};
    const mix    = Math.max(0, Math.min(1, st.multiTapMix ?? 0));
    const bpm    = Math.max(st.multiTapBPM ?? 120, 20);
    const beat   = 60 / bpm;
    const active = Math.round(st.multiTapTaps ?? 3);
    mt.send.gain.setTargetAtTime(mix, when, 0.02);
    mt.wet.gain.setTargetAtTime(mix * 0.5, when, 0.02);
    mt.taps.forEach((d, i) => {
      d.delayTime.setTargetAtTime(beat * (i + 1), when, 0.05);
      mt.tapGains[i].gain.setTargetAtTime(i < active ? Math.pow(0.65, i) : 0, when, 0.02);
    });
    this._gateTrackFx(trackIdx, "multitap", mt.wet, mix > 0);
  }

  // Applica pitchMix/pitchShift dello state di traccia — come il live
  // (SynthEffects.applyState): mix su send+wet, semitoni interi. A differenza
  // del live, il timer di animazione gira SOLO se l'effetto è udibile
  // (mix>0 && semi≠0): a mix 0 sarebbe lavoro JS a vuoto, e con tracce su
  // GLOBAL seguiva il SEMI live anche a effetto spento.
  _applyTrackPitchState(trackIdx, state, when) {
    const pt = this._trackPitch[trackIdx];
    if (!pt) return;
    const st = state ?? {};
    const mix = Math.max(0, Math.min(1, st.pitchMix ?? 0));
    pt.send.gain.setTargetAtTime(mix, when, 0.02);
    pt.wet.gain.setTargetAtTime(mix, when, 0.02);
    const semi = Math.round(st.pitchShift ?? 0);
    const animOn = mix > 0 && semi !== 0;
    if (animOn) {
      if (!pt.timer || pt.animSemi !== semi) {
        pt.animSemi = semi;
        this._startTrackPitchShifter(trackIdx, semi);
      }
    } else if (pt.timer || pt.animSemi !== 0) {
      pt.animSemi = 0;
      this._startTrackPitchShifter(trackIdx, 0); // ferma il timer, delay statici
    }
    this._gateTrackFx(trackIdx, "pitch", pt.wet, mix > 0);
  }

  // Replica per-traccia di SynthEffects._startPitchShifter: timer JS 16ms
  // che anima i delay time con crossfade triangolare (finestra 200ms).
  // Come il live, il timer gira anche nei silenzi finché i semitoni sono ≠0.
  _startTrackPitchShifter(trackIdx, semitones) {
    const pt = this._trackPitch[trackIdx];
    if (!pt) return;
    if (pt.timer) { clearInterval(pt.timer); pt.timer = null; }
    if (semitones === 0) {
      pt.dly1.delayTime.value = 0.1;
      pt.dly2.delayTime.value = 0.1;
      return;
    }
    const ratio  = Math.pow(2, semitones / 12);
    const bufLen = 0.2; // finestra 200ms
    const speed  = (ratio - 1); // velocità scorrimento relativa
    let phase = 0;
    pt.timer = setInterval(() => {
      phase = (phase + 0.016 * Math.abs(speed)) % 1;
      const phase2 = (phase + 0.5) % 1;
      const w1 = phase  < 0.5 ? phase  * 2 : 2 - phase  * 2; // triangolo
      const w2 = phase2 < 0.5 ? phase2 * 2 : 2 - phase2 * 2;
      pt.dly1.delayTime.value = Math.max(0.001, bufLen * phase);
      pt.dly2.delayTime.value = Math.max(0.001, bufLen * phase2);
      pt.g1.gain.value = w1 * 0.5;
      pt.g2.gain.value = w2 * 0.5;
    }, 16);
  }

  // Applica autoPanMix/Rate/Depth dello state di traccia — formule live:
  // rate clamp 0.01-20 (TC 0.05 come il live), depth default 0.8.
  _applyTrackAutoPanState(trackIdx, state, when) {
    const ap = this._trackAutoPan[trackIdx];
    if (!ap) return;
    const st = state ?? {};
    const mix   = Math.max(0, Math.min(1, st.autoPanMix ?? 0));
    const rate  = Math.max(0.01, Math.min(20, st.autoPanRate ?? 1));
    const depth = Math.max(0, Math.min(1, st.autoPanDepth ?? 0.8));
    ap.send.gain.setTargetAtTime(mix, when, 0.02);
    ap.wet.gain.setTargetAtTime(mix, when, 0.02);
    ap.lfo.frequency.setTargetAtTime(rate, when, 0.05);
    ap.depth.gain.setTargetAtTime(depth, when, 0.02);
    this._gateTrackFx(trackIdx, "autopan", ap.wet, mix > 0);
  }

  // Applica freqShiftMix/Amount/Fine dello state di traccia — come il live:
  // shift = coarse (±1000) + fine (±10), carrier a |shift| Hz, direzione via
  // fsQSign (-1 = shift su). freqShiftMixCycle è live-only, qui ignorato.
  _applyTrackFreqShiftState(trackIdx, state, when) {
    const fs = this._trackFs[trackIdx];
    if (!fs) return;
    const st = state ?? {};
    const mix    = Math.max(0, Math.min(1, st.freqShiftMix ?? 0));
    const coarse = Math.max(-1000, Math.min(1000, st.freqShiftAmount ?? 0));
    const fine   = Math.max(-10, Math.min(10, st.freqShiftFine ?? 0));
    const amt = coarse + fine;
    fs.send.gain.setTargetAtTime(mix, when, 0.02);
    fs.wet.gain.setTargetAtTime(mix, when, 0.02);
    fs.carSin.frequency.setTargetAtTime(Math.abs(amt), when, 0.02);
    fs.carCos.frequency.setTargetAtTime(Math.abs(amt), when, 0.02);
    fs.qSign.gain.setTargetAtTime(amt >= 0 ? -1 : 1, when, 0.02);
    this._gateTrackFx(trackIdx, "fs", fs.wet, mix > 0);
  }

  // Applica flangerMix/Rate/Depth dello state di traccia — formule del live
  // (SynthEffects.applyState): fb = mix*0.65 è un'asimmetria voluta, LFOG =
  // depth*0.004. Il live setta la freq LFO con .value diretto (quirk storico);
  // qui setTargetAtTime come da convenzione — udibilmente equivalente.
  _applyTrackFlangerState(trackIdx, state, when) {
    const send = this._trackFlSend[trackIdx];
    const lfo  = this._trackFlLFO[trackIdx];
    const lfoG = this._trackFlLFOG[trackIdx];
    const fb   = this._trackFlFB[trackIdx];
    const wet  = this._trackFlWet[trackIdx];
    if (!send || !lfo || !lfoG || !fb || !wet) return;
    const st = state ?? {};
    const mix   = Math.max(0, Math.min(1, st.flangerMix ?? 0));
    const rate  = st.flangerRate ?? 0.5;
    const depth = st.flangerDepth ?? 0.5;
    send.gain.setTargetAtTime(mix, when, 0.02);
    wet.gain.setTargetAtTime(mix, when, 0.02);
    fb.gain.setTargetAtTime(mix * 0.65, when, 0.02);
    lfo.frequency.setTargetAtTime(rate, when, 0.02);
    lfoG.gain.setTargetAtTime(depth * 0.004, when, 0.02);
    this._gateTrackFx(trackIdx, "flanger", wet, mix > 0);
  }

  // Applica stereoWidth dello state di traccia — come il live: send/wet = w,
  // pan Mid a -w e Side a +w. widenerMixCycle è live-only, qui ignorato.
  _applyTrackStereoState(trackIdx, state, when) {
    const send = this._trackStSend[trackIdx];
    const panL = this._trackStPanL[trackIdx];
    const panR = this._trackStPanR[trackIdx];
    const wet  = this._trackStWet[trackIdx];
    if (!send || !panL || !panR || !wet) return;
    const w = Math.max(0, Math.min(1, (state ?? {}).stereoWidth ?? 0));
    send.gain.setTargetAtTime(w, when, 0.02);
    wet.gain.setTargetAtTime(w, when, 0.02);
    panL.pan.setTargetAtTime(-w, when, 0.02);
    panR.pan.setTargetAtTime(w, when, 0.02);
    this._gateTrackFx(trackIdx, "stereo", wet, w > 0);
  }

  // Applica combMix/Freq/Feedback dello state di traccia — come il live:
  // delayTime = 1/freq (clamp 20-2000, il floor evita 1/0 e sta nel max
  // 0.05s del DelayNode), feedback clamp 0-0.98. combFreqCycle è live-only.
  _applyTrackCombState(trackIdx, state, when) {
    const send  = this._trackCombSend[trackIdx];
    const delay = this._trackCombDelay[trackIdx];
    const fb    = this._trackCombFB[trackIdx];
    const wet   = this._trackCombWet[trackIdx];
    if (!send || !delay || !fb || !wet) return;
    const st = state ?? {};
    const mix  = Math.max(0, Math.min(1, st.combMix ?? 0));
    const freq = Math.max(20, Math.min(2000, st.combFreq ?? 220));
    const fbV  = Math.max(0, Math.min(0.98, st.combFeedback ?? 0.7));
    send.gain.setTargetAtTime(mix, when, 0.02);
    wet.gain.setTargetAtTime(mix, when, 0.02);
    delay.delayTime.setTargetAtTime(1 / freq, when, 0.02);
    fb.gain.setTargetAtTime(fbV, when, 0.02);
    this._gateTrackFx(trackIdx, "comb", wet, mix > 0);
  }

  // Applica distortionMix/distortionDrive dello state di traccia — stesse
  // formule dell'istanza live (SynthEffects.applyState): wet = mix*0.7 è
  // un'asimmetria voluta, inGain = 1+drive*8. Curva ricostruita solo se
  // drive cambia (cache per-traccia, gira a ogni nota).
  _applyTrackDistState(trackIdx, state, when) {
    const send = this._trackDistSend[trackIdx];
    const inG  = this._trackDistIn[trackIdx];
    const node = this._trackDistNode[trackIdx];
    const wet  = this._trackDistWet[trackIdx];
    if (!send || !inG || !node || !wet) return;
    const st = state ?? {};
    const mix   = Math.max(0, Math.min(1, st.distortionMix ?? 0));
    const drive = Math.max(0, Math.min(1, st.distortionDrive ?? 0.5));
    send.gain.setTargetAtTime(mix, when, 0.02);
    wet.gain.setTargetAtTime(mix * 0.7, when, 0.02);
    inG.gain.setTargetAtTime(1 + drive * 8, when, 0.02);
    if (drive !== this._trackDistDrive[trackIdx]) {
      this._trackDistDrive[trackIdx] = drive;
      node.curve = makeDistCurve(drive);
    }
    this._gateTrackFx(trackIdx, "dist", wet, mix > 0);
  }

  // Applica wavefoldMix/wavefoldAmount dello state di traccia — formule del
  // live: inGain = 1+amount*3. I cycle key (wavefolderMixCycle/FoldCycle)
  // sono automazione live-only e qui vengono ignorati: la traccia usa i
  // valori statici del preset. Curva ricostruita solo se amount cambia.
  _applyTrackWavefoldState(trackIdx, state, when) {
    const send = this._trackWfSend[trackIdx];
    const inG  = this._trackWfIn[trackIdx];
    const node = this._trackWfNode[trackIdx];
    const wet  = this._trackWfWet[trackIdx];
    if (!send || !inG || !node || !wet) return;
    const st = state ?? {};
    const mix = Math.max(0, Math.min(1, st.wavefoldMix ?? 0));
    const amt = Math.max(0, Math.min(1, st.wavefoldAmount ?? 0.5));
    send.gain.setTargetAtTime(mix, when, 0.02);
    wet.gain.setTargetAtTime(mix, when, 0.02);
    inG.gain.setTargetAtTime(1 + amt * 3, when, 0.02);
    if (amt !== this._trackWfAmt[trackIdx]) {
      this._trackWfAmt[trackIdx] = amt;
      node.curve = makeWavefoldCurve(amt);
    }
    this._gateTrackFx(trackIdx, "wf", wet, mix > 0);
  }

  // Applica ringMix/ringFreq dello state di traccia — come il live: il
  // carrier modula il gain del send (AM), mix va su send+wet+profondità
  // di modulazione, freq clamp 1-2000 Hz. Nessuna curva, nessuna cache.
  _applyTrackRingState(trackIdx, state, when) {
    const send    = this._trackRingSend[trackIdx];
    const wet     = this._trackRingWet[trackIdx];
    const carrier = this._trackRingCarrier[trackIdx];
    const mod     = this._trackRingMod[trackIdx];
    if (!send || !wet || !carrier || !mod) return;
    const st = state ?? {};
    const mix  = Math.max(0, Math.min(1, st.ringMix ?? 0));
    const freq = Math.max(1, Math.min(2000, st.ringFreq ?? 440));
    send.gain.setTargetAtTime(mix, when, 0.02);
    wet.gain.setTargetAtTime(mix, when, 0.02);
    mod.gain.setTargetAtTime(mix, when, 0.02);
    carrier.frequency.setTargetAtTime(freq, when, 0.02);
    this._gateTrackFx(trackIdx, "ring", wet, mix > 0);
  }

  // Bypass fisico dei rami insert per-traccia. L'arco d'uscita wet→trackGain
  // viene creato/rimosso in base all'uso: nel pull model di Web Audio un ramo
  // senza percorso verso una destinazione non viene renderizzato affatto —
  // oscillatori, loop di feedback e modulazioni audio-rate inclusi. A
  // differenza del bypass gain-only, il costo CPU a riposo è zero.
  // Stati: 0=OFF (scollegato, default alla costruzione), 1=ON (mix>0),
  // 2=DRAIN (primo mix==0 dopo ON: resta collegato una nota in più, così le
  // code di comb/flanger decadono con wet già rampato a 0 — niente click).
  _gateTrackFx(trackIdx, key, wet, active) {
    const gates = this._trackFxGate[trackIdx];
    if (!gates || !wet) return;
    const cur = gates[key] ?? 0;
    if (active) {
      if (cur === 0) wet.connect(this._trackGain[trackIdx]);
      gates[key] = 1;
    } else if (cur === 1) {
      gates[key] = 2;
    } else if (cur === 2) {
      wet.disconnect(this._trackGain[trackIdx]);
      gates[key] = 0;
    }
  }

  // Applica bitMix/bitDepth dello state di traccia al crusher per-traccia —
  // stessa semantica additiva dell'istanza live (SynthEffects.applyState).
  // La curva (Float32Array 1024 punti) si ricostruisce solo se bitDepth
  // cambia: qui gira a ogni nota, non a ogni giro di knob come nel live.
  _applyTrackBitCrushState(trackIdx, state, when) {
    const send = this._trackBitSend[trackIdx];
    const wet  = this._trackBitWet[trackIdx];
    const node = this._trackBitNode[trackIdx];
    if (!send || !wet || !node) return;
    const st = state ?? {};
    const mix   = Math.max(0, Math.min(1, st.bitMix ?? 0));
    const depth = Math.max(1, Math.min(16, Math.round(st.bitDepth ?? 8)));
    send.gain.setTargetAtTime(mix, when, 0.02);
    wet.gain.setTargetAtTime(mix, when, 0.02);
    if (depth !== this._trackBitDepth[trackIdx]) {
      this._trackBitDepth[trackIdx] = depth;
      node.curve = makeBitCrushCurve(depth);
    }
    this._gateTrackFx(trackIdx, "bit", wet, mix > 0);
  }

  // Applica cutoff/reso/type dello state di traccia al filtro per-traccia —
  // stessa formula del filtro globale in SynthEffects.applyState, così il
  // knob FILTER di un preset suona uguale su tastiera live e su traccia
  // sequenziata (prima lo state di traccia non raggiungeva nessun filtro).
  _applyTrackFilterState(trackIdx, state, when) {
    const f = this._trackFilter[trackIdx];
    if (!f) return;
    const st = state ?? {};
    const filterType = st.filterType ?? "lowpass";
    f.type = filterType;
    const cut = Math.max(st.filterCutoff ?? 1.0, 0.001);
    const res = st.filterResonance ?? 0;
    const cutFreq = 30 * Math.pow(700, cut);   // 30Hz (cut=0) → ~21kHz (cut=1)
    f.frequency.setTargetAtTime(Math.min(cutFreq, 20000), when, 0.02);
    // Bandpass/Notch: Q=0 non ha un corrispettivo musicale sensato — stesso
    // rimappo 0.3-20 usato dal filtro globale (vedi SynthEffects.applyState).
    const q = (filterType === "bandpass" || filterType === "notch")
      ? 0.3 + res * 19.7
      : res * 22;
    f.Q.setTargetAtTime(q, when, 0.02);
  }

  trackNoteOff(note, state, trackIdx, stopTime) {
    this._trackSynths[trackIdx]?.noteOff(note, state, stopTime);
  }

  setTrackVolume(trackIdx, vol) {
    const g = this._trackGain[trackIdx];
    if (!g || !this._ctx) return;
    const v = Math.max(0, Math.min(1.5, vol));
    this._trackVolumes[trackIdx] = v;
    // setValueAtTime per applicazione immediata (evita lag TC=0.02 che causa
    // la prima nota a partire col valore vecchio)
    const now = this._ctx.currentTime;
    g.gain.cancelScheduledValues(now);
    g.gain.setValueAtTime(v, now);
  }

  setTrackPan(trackIdx, pan) {
    const p = this._trackPan[trackIdx];
    if (!p || !this._ctx) return;
    const v = Math.max(-1, Math.min(1, pan));
    this._trackPans[trackIdx] = v;
    const now = this._ctx.currentTime;
    p.pan.cancelScheduledValues(now);
    p.pan.setValueAtTime(v, now);
  }

  static async renderOffline(sampleRate, durationSec, renderFn) {
    const offlineCtx = new OfflineAudioContext(2, Math.ceil(sampleRate * durationSec), sampleRate);
    await renderFn(offlineCtx, offlineCtx.destination);
    return offlineCtx.startRendering();
  }

  // ── Probe modalità latenza ("Performance Live" 0.02 vs "Stabile" 0.06) ──────
  // Misura su un AudioContext TEMPORANEO e completamente separato (mai
  // this._ctx: zero contatti con synth/FX/Leslie live) se il device regge un
  // latencyHint aggressivo. Con buffer corto un device al limite salta render
  // quantum: ctx.currentTime resta indietro rispetto al tempo reale trascorso,
  // lo stesso drift che in esercizio diventa crackle. L'oscillatore a gain
  // 0.0001 (≈ -80dB, inudibile — stesso principio del keep-alive di
  // SynthEngine) tiene il render thread davvero al lavoro durante la misura:
  // un contesto senza sorgenti può essere ottimizzato dal browser e
  // falserebbe il test.
  // Soglia 3.5ms: la granularità di ctx.currentTime è il render quantum
  // (128 campioni ≈ 2.67ms a 48kHz, 2.9ms a 44.1kHz), quindi un drift medio
  // fino a ~1 quantum è rumore di quantizzazione fisiologico; una media oltre
  // 3.5ms significa quanti saltati con costanza → meglio "stabile" (0.06).
  // Da chiamare dentro un user gesture (policy autoplay). Il chiamante decide
  // cosa fare del risultato — nessun collegamento a init() né alla UI.
  static probeLatencyMode() {
    return new Promise((resolve) => {
      let ctx = null;
      const done = (recommended, driftMs) => {
        try { ctx?.close(); } catch (e) {}   // chiude SOLO il contesto temporaneo
        resolve({ recommended, driftMs });
      };
      try {
        ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 0.02 });
        ctx.resume();
        const osc = ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.value = 20;
        const g = ctx.createGain();
        g.gain.value = 0.0001;
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start();

        const SETTLE_MS    = 300;   // scarta l'assestamento iniziale del contesto
        const DURATION_MS  = 1500;
        const STEP_MS      = 100;
        const THRESHOLD_MS = 3.5;

        const tStart = performance.now();
        // Baseline presa alla prima lettura con contesto "running" e oltre il
        // settle: presa alla creazione conteggerebbe il tempo di avvio del
        // contesto come drift sistematico su tutti i campioni.
        let t0Perf = null, t0Ctx = null;
        const samples = [];

        const timer = setInterval(() => {
          const nowPerf = performance.now();
          if (t0Perf === null) {
            if (ctx.state === "running" && nowPerf - tStart >= SETTLE_MS) {
              t0Perf = nowPerf;
              t0Ctx  = ctx.currentTime;
            }
          } else {
            // atteso: il clock audio avanza quanto il clock JS; il residuo è drift
            const expectedS = (nowPerf - t0Perf) / 1000;
            const actualS   = ctx.currentTime - t0Ctx;
            samples.push(Math.abs(expectedS - actualS) * 1000);
          }
          if (nowPerf - tStart >= DURATION_MS) {
            clearInterval(timer);
            try { osc.stop(); } catch (e) {}
            if (!samples.length) { done("stabile", -1); return; } // contesto mai partito: fallback prudente
            const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
            done(mean <= THRESHOLD_MS ? "live" : "stabile", Math.round(mean * 100) / 100);
          }
        }, STEP_MS);
      } catch (e) {
        done("stabile", -1);   // AudioContext non disponibile: fallback prudente
      }
    });
  }
 
  // Ricostruisce l'AudioContext con il latencyHint della nuova modalità
  // buffer ("live" 0.02 / "stabile" 0.06). Sequenza: fade-out delle voci
  // udibili (synth live + 4 track synth) → close() del contesto → destroy()
  // (il close interno diventa no-op) → init() da capo. NON tocca
  // Sequencer/DrumEngine/MultiTrackRecorder: sono oggetti esterni con il
  // vecchio ctx catturato — la ricostruzione è responsabilità del chiamante
  // (App.jsx, handleSwitchBufferMode), che deve anche fermare il sequencer
  // PRIMA di chiamare questo metodo e riapplicare preset/hold/arp DOPO.
  // Guardia di rientranza: due switch concorrenti (doppio tap) si
  // interromperebbero a vicenda a metà della sequenza close→destroy→init.
  async switchBufferMode(mode) {
    if (this._switching) return;
    this._switching = true;
    saveBufferMode(mode);
    try {
      if (!this._ready) return; // mai inizializzato: si applicherà al primo init()
      const fades = [this._synth, ...this._trackSynths].filter(Boolean)
        .map(s => s.fadeOutAllVoices(25));
      await Promise.all(fades);
      if (this._ctx) {
        try { await this._ctx.close(); } catch (e) {} // chiusura reale PRIMA di smontare i nodi JS
      }
      this.destroy();
      this.init();
    } finally {
      this._switching = false;
    }
  }

  destroy() {
    this._arp?.destroy();
    this._synth?.destroy();
    this._trackSynths.forEach(s => s?.destroy());
    this._trackBusFx.forEach(b => b?.destroy()); // cancella anche i timer DRAIN pendenti
    this._trackBusFx = [];
    this._fx?.destroy();
    this._vocoder?.destroy();
    this._leslie?.destroy();
    try { this._ctx?.close(); } catch(e) {}
    this._ready = false;
  }
}
 
let _instance = null;
export function getAudioEngine() {
  if (!_instance) _instance = new AudioEngine();
  return _instance;
}

export default AudioEngine;
 