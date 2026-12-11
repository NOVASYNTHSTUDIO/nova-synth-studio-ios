/**
 * ============================================================
 *  NOVA  —  SynthEffects.js
 *  Port da SynthEffects.luau  +  FX nuovi
 *
 *  Chain audio:
 *    SynthEngine.dest  ←  è l'input di questo modulo
 *
 *    INPUT → filter (BiquadFilter lowpass) 
 *          → eq3 (Low/Mid/High BiquadFilters)
 *          → preFX  (dry gain)
 *          ↓
 *    ┌─── chorus send    → chorusDelay  → chorusWet  ─┐
 *    ├─── distortion send → waveshaper   → distWet   ─┤
 *    ├─── delay send      → echoDelay    → delayWet  ─┤ → masterGain → ctx.dest
 *    ├─── multiTap send   → tap[0..3]    → multiWet  ─┤
 *    ├─── reverb send     → plate/bigplate → reverbWet─┤
 *    └─── flanger send    → flangerDelay → flangerWet─┘
 *          + dry (diretto al masterGain)
 *
 *    Leslie (Tremolo) → TremoloGain sul masterGain
 *
 *  Dipende da: SynthPresets.js (knobToDb)
 * ============================================================
 */

import { knobToDb } from "./SynthPresets.js";

// ─────────────────────────────────────────────────────────────────────────────
//  HEADROOM DEL SOFT SATURATOR  (Fase 1 del fix distorsione su accordi)
// ─────────────────────────────────────────────────────────────────────────────
// softSatNode è un WaveShaper SEMPRE attivo nel dry path: per spec Web Audio la
// curva è definita solo su input [-1,+1] e TUTTO ciò che eccede viene clampato
// al primo/ultimo campione della curva — cioè hard clipping.
//
// Misurato sui preset reali: 151/221 superavano ±1 con UNA SOLA nota, 220/221
// con tre (picco mediano 3.46×, punta 10.55× su THUNDER). Il softSat stava
// quindi facendo da limiter di fatto per l'intero synth: 1 nota e 3 note
// uscivano allo stesso livello (+0.1 dB), e l'IMD su un accordo era del 44%.
//
// Il trim divide il segnale prima dello shaper e lo ri-moltiplica dopo: il
// guadagno a piccolo segnale resta ESATTAMENTE invariato (la pendenza della
// curva all'origine è k/tanh(k) in entrambi i casi), ma il punto di clamp si
// sposta da ±1 a ±6, cioè +15.6 dB di headroom. Il controllo dei picchi passa
// al limiter finale già presente in AudioEngine (-1 dB, ratio 20), che agisce
// con riduzione di guadagno graduale invece che con un troncamento netto.
//
// DOVE va applicato. Metterlo su softSatInG copriva solo il DRY: i 19 send
// degli FX partono da preFX e i loro ritorni wet vanno diritti a masterGain,
// senza mai passare dal saturatore. Restavano quindi fuori scala i WaveShaper
// non protetti dei percorsi wet — wavefolder (in = mix × (1+amount×3)),
// distorsione (in = mix × (1+drive×8), fino a 9×) e bitcrusher — spinti da 1×
// a 16.8× oltre il dominio su 51 preset (ABSYNTH PAD: wavefolder a 2.46×).
// Peggio: dry a 0.2 e wet a 1.0 sbilanciava la chain di 5× verso il wet.
//
// Il trim sta quindi su preFX, che alimenta dry E tutti i send, e sul suo
// gemello per le tracce sequencer (TrackBusFx.postEq). Shimmer, granular e
// reverb hanno già un DynamicsCompressor dedicato e non erano implicati.
export const SOFTSAT_HEADROOM = 6;

// Guadagno di recupero in uscita dal saturatore. NON è l'inverso di
// SOFTSAT_HEADROOM: sono due manopole distinte e vanno tenute separate.
//
// Compensando esattamente (×6) il livello tornava identico a prima *dentro* la
// catena, ma il clipping non spariva: si spostava soltanto più a valle. Il
// clamp del softSat era di fatto ciò che teneva l'uscita entro il fondo scala,
// e rimuovendolo senza abbassare il livello il troncamento si è ripresentato su
// ctx.destination (hard clip a ±1) — che il finalLimiter, con 3 ms di attack,
// non riesce a intercettare sui transienti. Misurato su 884 combinazioni
// (221 preset × 1-4 note): 93% oltre il fondo scala con ×6.
//
// Sceso a ×0.8 dopo il test su device: a ×1.2 i preset che sommano molti FX
// restavano fuori scala perché a masterGain confluiscono dry E tutti i ritorni
// wet, e i send sono ADDITIVI (reverbMix 0.55 non attenua il dry, ci si somma
// sopra). ABSYNTH PAD, con sei effetti attivi, totalizzava 1.56 a masterGain e
// 1.46 alla DAC pur avendo ogni singolo ramo dentro il proprio limite: nessuna
// delle analisi precedenti aveva sommato i rami fra loro.
//
// A ×1.2 restava il 5%, gestibili dal finalLimiter. Il prezzo del ×0.8 qui
// adottato è −17.5 dB di livello d'uscita rispetto a prima (il fattore totale
// verso la DAC è 1/6 × 0.8 = 0.133; a ×1.2 sarebbe stato −14 dB): è il costo
// reale di avere i preset 3-10× troppo caldi alla sorgente. La soluzione
// definitiva è normalizzare il livello dei preset (oggi il picco va da 0.25 a
// 3.52, 23 dB di dispersione); finché non si fa, questo è il compromesso che
// tiene la catena pulita.
//
// Sta su un nodo DEDICATO dopo masterGain, non su masterGain stesso: quello è
// scritto in tre punti (costruttore, applyState, setVolume) ed è modulato in
// somma dal tremolo (tremDepth → masterGain.gain), quindi ospitare lì un
// fattore costante significherebbe doverlo replicare su ognuno — la stessa
// trappola che ha richiesto tre patch su softSatOutG.
const SOFTSAT_MAKEUP = 0.8;

// ── Compensazione anti-sfondamento dei send additivi ────────────────────────
// masterGain somma 19 rami: UN dry (leslieVibDelay) e DICIOTTO ritorni wet,
// ciascuno scalato dal proprio mix. Non esiste alcun nodo che attenui il dry:
// il segnale asciutto passa sempre a guadagno unitario e i wet si AGGIUNGONO
// sopra. Con N ritorni a 1.0 il guadagno complessivo diventa
// (1 + N) x masterGain(0.85) x SOFTSAT_MAKEUP(0.8) = (1 + N) x 0.68: basta un
// solo effetto tutto aperto per superare il fondo scala, e il Motion Pad ne
// muove DUE con un dito (misurato sul device il 23/08/2026: picco 1.035,
// limiter a -0.32 dB, 7 campioni in saturazione).
//
// Attenuare il SOLO dry non basterebbe: e' l'"1" della somma, la parte
// piccola. Con due ritorni a 1.0 restano 2.0 anche portando il dry a zero. Si
// compensa quindi la somma intera, su outputMakeup — l'unico nodo dove dry e
// wet sono gia' sommati insieme. Cosi' il rapporto dry/wet di ogni preset
// resta INTATTO: cambia solo il livello, e solo quando starebbe per sfondare.
//
// I ritorni si sommano in POTENZA, non in ampiezza: sono decorrelati
// (riverbero, delay e chorus non picchiano nello stesso istante) e sommarne i
// picchi linearmente sarebbe il caso peggiore teorico, che porterebbe ad
// attenuare molto piu' del necessario.
//
// MAKEUP_SOGLIA e' il punto in cui 0.85 x 0.8 x totale raggiunge 1.0. Sotto
// quella soglia comp vale ESATTAMENTE 1 e il suono e' identico a prima:
//   nessun FX         -> sqrt(1)    = 1.00 -> comp 1.00  invariato
//   un mix a 0.5      -> sqrt(1.25) = 1.12 -> comp 1.00  invariato
//   un mix a 1.0      -> sqrt(2)    = 1.41 -> comp 1.00  invariato
//   due mix a 1.0     -> sqrt(3)    = 1.73 -> comp 0.85  -1.4 dB
//   quattro mix a 1.0 -> sqrt(5)    = 2.24 -> comp 0.66  -3.6 dB
// Ogni preset con al piu' un effetto tutto aperto resta identico: la
// compensazione entra solo quando gli effetti si impilano.
const MAKEUP_SOGLIA = 1.47;

// Curva di quantizzazione del Bit Crusher (WaveShaper): 1024 punti,
// steps = 2^bits (clamp 1-16, valori bassi = più degradazione).
// Funzione pura esportata: usata sia dall'istanza live (qui sotto) sia
// dai crusher per-traccia in AudioEngine — unica fonte di verità.
export function makeBitCrushCurve(bits) {
  const n = 1024;
  const curve = new Float32Array(n);
  const steps = Math.pow(2, Math.max(1, Math.min(16, bits)));
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = Math.round(x * steps) / steps;
  }
  return curve;
}

// Curva distorsione (WaveShaper): drive 0 = soft vintage | 1 = hard digital
// clip. Stessa doppia pendenza dell'istanza live: sotto 0.5 overdrive morbido,
// sopra clip duro. Pura ed esportata per i crusher/dist per-traccia.
export function makeDistCurve(drive) {
  const n = 256;
  const curve = new Float32Array(n);
  const k = drive < 0.5
    ? 2 + drive * 200   // soft overdrive
    : 100 + (drive - 0.5) * 1000; // hard clip
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = (Math.PI + k) * x / (Math.PI + k * Math.abs(x));
  }
  return curve;
}

// Curva wavefolder (WaveShaper a V ripetuta): amount 0 = lineare | 1 = fold
// massimo (da 1 a 6 pieghe). Pura ed esportata per i wavefolder per-traccia.
export function makeWavefoldCurve(amount) {
  const n = 1024;
  const curve = new Float32Array(n);
  const folds = 1 + amount * 5;
  for (let i = 0; i < n; i++) {
    let x = (i * 2) / n - 1;
    x = x * folds;
    // triangolo ripetuto: piega il segnale
    x = x - 2 * Math.floor((x + 1) / 2);
    curve[i] = Math.abs(x) * 2 - 1;
  }
  return curve;
}

// Profili di riverbero per reverbType — scalano i tempi dei comb filter e le
// frequenze dei 2 allpass della stessa rete _buildPlateReverb (nessun nodo
// nuovo): "plate"/"bigplate" restano metallici/densi, "hall" allunga i tempi
// e abbassa le frequenze di diffusione per un carattere più ampio/scuro,
// "room" li stringe per un ambiente piccolo e chiuso.
// dampHz = lowpass sulla coda (bright→dark, il vero tratto distintivo timbrico
// tra i tipi); fbBoost = offset di feedback sommato al decay (a parità di
// DECAY, hall/bigplate durano oggettivamente di più di plate/room).
export const REVERB_TYPE_PROFILES = {
  plate:    { combScale: 1.0,  apFreq: [2400, 5800], dampHz: 9000, fbBoost:  0.00 },
  bigplate: { combScale: 1.6,  apFreq: [1400, 3400], dampHz: 5000, fbBoost:  0.06 },
  hall:     { combScale: 2.4,  apFreq: [900,  2200], dampHz: 3200, fbBoost:  0.10 },
  room:     { combScale: 0.55, apFreq: [3400, 7500], dampHz: 11000,fbBoost: -0.06 },
};

export class SynthEffects {
  /**
   * @param {AudioContext} ctx
   * @param {AudioNode}    destination  — solitamente ctx.destination
   */
  constructor(ctx, destination) {
    this.ctx  = ctx;
    this._built = false;
    this._destination = destination;
    this._lastAppliedLeslieMode = undefined; // ultimo leslieMode applicato da applyState (fix Leslie-live, vedi applyState)
    // Cache della guardia diff in applyState (v. commento lì).
    this._paramCache  = new Map();   // AudioParam -> ultimo valore scritto da ramp()
    this._directCache = {};          // chiave -> ultimo valore delle scritture secche
    this._lastCycleSig = undefined;
    this._forceApply = true;         // la prima applyState scrive tutto
    this._buildChain();
  }

  // ─────────────────────────────────────────────────────────────────────────────
  //  COSTRUZIONE CHAIN
  // ─────────────────────────────────────────────────────────────────────────────
  _buildChain() {
    const A = this.ctx;

    // ── Master gain + Leslie tremolo ──────────────────────────────────────────
    this.masterGain = A.createGain();
    this.masterGain.gain.value = 0.85;
    // Makeup finale: unico punto in cui dry e TUTTI i ritorni wet sono già
    // sommati, quindi l'unico dove un fattore costante li riscala insieme.
    this.outputMakeup = A.createGain();
    this.outputMakeup.gain.value = SOFTSAT_MAKEUP;
    this.masterGain.connect(this.outputMakeup);
    this.outputMakeup.connect(this._destination);

    // Leslie tremolo: moduliamo il gain del master tramite LFO
    this.leslieTremGain  = A.createGain(); this.leslieTremGain.gain.value = 1;
    this.leslieTremLFO   = A.createOscillator(); this.leslieTremLFO.frequency.value = 0;
    this.leslieTremDepth = A.createGain(); this.leslieTremDepth.gain.value = 0;
    this.leslieTremLFO.connect(this.leslieTremDepth);
    this.leslieTremDepth.connect(this.leslieTremGain.gain);
    this.leslieTremLFO.start();

    // Leslie vibrato (Doppler delay)
    this.leslieVibDelay = A.createDelay(0.06); this.leslieVibDelay.delayTime.value = 0.02;
    this.leslieVibLFO   = A.createOscillator(); this.leslieVibLFO.frequency.value = 0;
    this.leslieVibDepth = A.createGain(); this.leslieVibDepth.gain.value = 0;
    this.leslieVibLFO.connect(this.leslieVibDepth);
    this.leslieVibDepth.connect(this.leslieVibDelay.delayTime);
    this.leslieVibLFO.start();

    // ── Input → filter → eq → preFX ──────────────────────────────────────────
    this.inputGain = A.createGain(); this.inputGain.gain.value = 1;  // ← SynthEngine si collega qui

    this.filterNode = A.createBiquadFilter();
    this.filterNode.type = "lowpass";
    this.filterNode.frequency.value = 18000;
    this.filterNode.Q.value = 0.1;

    this.eqLow  = A.createBiquadFilter(); this.eqLow.type  = "lowshelf";  this.eqLow.frequency.value  = 250;
    this.eqMid  = A.createBiquadFilter(); this.eqMid.type  = "peaking";   this.eqMid.frequency.value  = 1000; this.eqMid.Q.value = 1;
    this.eqHigh = A.createBiquadFilter(); this.eqHigh.type = "highshelf"; this.eqHigh.frequency.value = 4000;
    this.eqLow.gain.value  = 0;
    this.eqMid.gain.value  = 0;
    this.eqHigh.gain.value = 0;

    // Trim di headroom: preFX alimenta il dry (→softSatInG) E i 19 send degli
    // FX, quindi qui l'intera catena scende insieme e il rapporto dry/wet resta
    // quello del preset. Il makeup lo recupera in fondo (outputMakeup).
    this.preFX = A.createGain(); this.preFX.gain.value = 1 / SOFTSAT_HEADROOM; // punto di send per tutti gli FX

    // chain: input → filter → eqLow → eqMid → eqHigh → preFX
    this.inputGain.connect(this.filterNode);
    this.filterNode.connect(this.eqLow);
    this.eqLow.connect(this.eqMid);
    this.eqMid.connect(this.eqHigh);
    this.eqHigh.connect(this.preFX);

    // ── Soft Saturation (sempre attiva nel dry path) ──────────────────────────
    // Soft clipper analogico: aggiunge armonici pari come un trasformatore.
    // Intensità controllata da softSatAmount (0=trasparente, 1=saturo).
    // Inserita tra preFX e Leslie per colorare tutto il segnale.
    this.softSatNode  = A.createWaveShaper();
    this.softSatNode.oversample = "4x";
    // Neutri: trim e makeup vivono ora su preFX e outputMakeup. softSatInG
    // resta il punto di somma del dry live + dry delle tracce sequencer.
    this.softSatInG   = A.createGain(); this.softSatInG.gain.value  = 1.0;
    this.softSatOutG  = A.createGain(); this.softSatOutG.gain.value = 1.0;
    this._setSoftSatCurve(0.1); // default: leggerissima colorazione
    // dry path: preFX → softSatInG → softSatNode → softSatOutG → leslieTremGain → leslieVibDelay → masterGain
    this.preFX.connect(this.softSatInG);
    this.softSatInG.connect(this.softSatNode);
    this.softSatNode.connect(this.softSatOutG);
    this.softSatOutG.connect(this.leslieTremGain);
    this.leslieTremGain.connect(this.leslieVibDelay);
    this.leslieVibDelay.connect(this.masterGain);

    // ── Chorus ───────────────────────────────────────────────────────────────
    this.chorusDelay = A.createDelay(0.05); this.chorusDelay.delayTime.value = 0.003;
    this.chorusLFO   = A.createOscillator(); this.chorusLFO.frequency.value = 0.5;
    this.chorusLFOG  = A.createGain(); this.chorusLFOG.gain.value = 0.002;
    this.chorusSend  = A.createGain(); this.chorusSend.gain.value = 0;
    this.chorusWet   = A.createGain(); this.chorusWet.gain.value  = 0;
    this.chorusLFO.connect(this.chorusLFOG); this.chorusLFOG.connect(this.chorusDelay.delayTime); this.chorusLFO.start();
    this.preFX.connect(this.chorusSend);
    this.chorusSend.connect(this.chorusDelay);
    this.chorusDelay.connect(this.chorusWet);
    this.chorusWet.connect(this.masterGain);

    // ── Distortion (doppio WaveShaper A/B con crossfade sul DRIVE) ───────────
    // Assegnare .curve a un WaveShaper che sta processando segnale è uno
    // scatto istantaneo della funzione di trasferimento (click a nota
    // suonante): il DRIVE scrive quindi la curva nuova sul nodo INATTIVO e
    // incrocia i due fade (~18ms, vedi _setDistCurve). Fade complementari con
    // stesso TC sommano esattamente a 1 in ogni istante: nessun bump.
    this.distShapers = [A.createWaveShaper(), A.createWaveShaper()];
    this.distFades   = [A.createGain(), A.createGain()];
    this._distActive = 0;
    this._distDrive  = 0.5;
    this.distSend    = A.createGain(); this.distSend.gain.value = 0;
    this.distWet     = A.createGain(); this.distWet.gain.value  = 0;
    this.distInGain  = A.createGain(); this.distInGain.gain.value = 3;  // pre-gain
    const distCurve0 = makeDistCurve(this._distDrive);
    for (let i = 0; i < 2; i++) {
      this.distShapers[i].oversample = "4x";
      this.distShapers[i].curve = distCurve0;
      this.distFades[i].gain.value = i === this._distActive ? 1 : 0;
      this.distInGain.connect(this.distShapers[i]);
      this.distShapers[i].connect(this.distFades[i]);
      this.distFades[i].connect(this.distWet);
    }
    this.preFX.connect(this.distSend);
    this.distSend.connect(this.distInGain);
    this.distWet.connect(this.masterGain);

    // ── Delay / Echo (singolo) ────────────────────────────────────────────────
    this.echoDelay  = A.createDelay(2.5); this.echoDelay.delayTime.value = 0.35;
    this.echoFB     = A.createGain(); this.echoFB.gain.value = 0.35;
    this.echoSend   = A.createGain(); this.echoSend.gain.value = 0;
    this.echoWet    = A.createGain(); this.echoWet.gain.value  = 0;
    this.echoDelay.connect(this.echoFB);
    this.echoFB.connect(this.echoDelay);
    this.echoDelay.connect(this.echoWet);
    this.preFX.connect(this.echoSend);
    this.echoSend.connect(this.echoDelay);
    this.echoWet.connect(this.masterGain);

    // ── Multi-Tap Delay (4 tap) ───────────────────────────────────────────────
    this.taps     = [];
    this.tapGains = [];
    this.multiSend = A.createGain(); this.multiSend.gain.value = 0;
    this.multiWet  = A.createGain(); this.multiWet.gain.value  = 0;
    for (let i = 0; i < 4; i++) {
      const d = A.createDelay(3.0); d.delayTime.value = 0.25 * (i + 1);
      const g = A.createGain(); g.gain.value = Math.pow(0.65, i);
      this.multiSend.connect(d); d.connect(g); g.connect(this.multiWet);
      this.taps.push(d); this.tapGains.push(g);
    }
    this.preFX.connect(this.multiSend);
    this.multiWet.connect(this.masterGain);

    // ── Plate Reverb (Schroeder FDN semplificata) ─────────────────────────────
    this._buildPlateReverb(A);

    // ── Flanger ───────────────────────────────────────────────────────────────
    this.flangerDelay = A.createDelay(0.025); this.flangerDelay.delayTime.value = 0.005;
    this.flangerLFO   = A.createOscillator(); this.flangerLFO.frequency.value = 0.5;
    this.flangerLFOG  = A.createGain(); this.flangerLFOG.gain.value = 0.003;
    this.flangerFB    = A.createGain(); this.flangerFB.gain.value = 0.6;
    this.flangerSend  = A.createGain(); this.flangerSend.gain.value = 0;
    this.flangerWet   = A.createGain(); this.flangerWet.gain.value  = 0;
    this.flangerLFO.connect(this.flangerLFOG); this.flangerLFOG.connect(this.flangerDelay.delayTime);
    this.flangerFB.connect(this.flangerDelay); this.flangerDelay.connect(this.flangerFB);
    this.flangerLFO.start();
    this.preFX.connect(this.flangerSend);
    this.flangerSend.connect(this.flangerDelay);
    this.flangerDelay.connect(this.flangerWet);
    this.flangerWet.connect(this.masterGain);

    // ── Stereo Widener (Mid-Side via Haas delay) ──────────────────────────────
    // Mid = direct signal panned L, Side = 0.02ms delayed signal panned R.
    // width=0 → entrambi a centro, send=0; width=1 → pan ±1, send=1.
    this.stereoSend  = A.createGain();        this.stereoSend.gain.value  = 0;
    this.stereoWet   = A.createGain();        this.stereoWet.gain.value   = 0;
    this.stereoDelay = A.createDelay(0.02);   this.stereoDelay.delayTime.value = 0.00002; // 0.02ms
    this.stereoPanL  = A.createStereoPanner(); this.stereoPanL.pan.value  = 0;
    this.stereoPanR  = A.createStereoPanner(); this.stereoPanR.pan.value  = 0;

    this.preFX.connect(this.stereoSend);
    this.stereoSend.connect(this.stereoPanL);          // percorso Mid (diretto)
    this.stereoSend.connect(this.stereoDelay);
    this.stereoDelay.connect(this.stereoPanR);         // percorso Side (ritardato)
    this.stereoPanL.connect(this.stereoWet);
    this.stereoPanR.connect(this.stereoWet);
    this.stereoWet.connect(this.masterGain);

    // ── Shimmer Reverb — NO feedback loop, tre delay paralleli in avanti ────────
    this.shimmerSend = A.createGain();
    this.shimmerSend.gain.value = 0;
    this.shimmerWet  = A.createGain();
    this.shimmerWet.gain.value  = 0;

    this.shimmerDly1 = A.createDelay(2.0);  this.shimmerDly1.delayTime.value = 0.08;
    this.shimmerDly2 = A.createDelay(2.0);  this.shimmerDly2.delayTime.value = 0.13;
    this.shimmerDly3 = A.createDelay(2.0);  this.shimmerDly3.delayTime.value = 0.21;

    this.shimmerFilter = A.createBiquadFilter();
    this.shimmerFilter.type            = "lowpass";
    this.shimmerFilter.frequency.value = 3500;

    this.shimmerLimiter = A.createDynamicsCompressor();
    this.shimmerLimiter.threshold.value = -12;
    this.shimmerLimiter.knee.value      = 6;
    this.shimmerLimiter.ratio.value     = 10;
    this.shimmerLimiter.attack.value    = 0.003;
    this.shimmerLimiter.release.value   = 0.15;

    this.preFX.connect(this.shimmerSend);
    this.shimmerSend.connect(this.shimmerDly1);
    this.shimmerSend.connect(this.shimmerDly2);
    this.shimmerSend.connect(this.shimmerDly3);
    this.shimmerDly1.connect(this.shimmerFilter);
    this.shimmerDly2.connect(this.shimmerFilter);
    this.shimmerDly3.connect(this.shimmerFilter);
    this.shimmerFilter.connect(this.shimmerWet);
    this.shimmerWet.connect(this.shimmerLimiter);
    this.shimmerLimiter.connect(this.masterGain);

    // ── Ring Modulator ────────────────────────────────────────────────────────
    // Moltiplica il segnale per un oscillatore sinusoidale (carrier).
    // Produce suoni metallici, campane, dissonanze aliene.
    // Parametri: ringFreq (1-2000 Hz) + ringMix (0-1)
    this.ringSend    = A.createGain();        this.ringSend.gain.value    = 0;
    this.ringWet     = A.createGain();        this.ringWet.gain.value     = 0;
    this.ringCarrier = A.createOscillator();  this.ringCarrier.frequency.value = 440;
    this.ringCarrier.type = "sine";
    this.ringMod     = A.createGain();        this.ringMod.gain.value     = 0;
    // Il carrier modula il gain del ringSend → effetto moltiplicazione
    this.ringCarrier.connect(this.ringMod);
    this.ringMod.connect(this.ringSend.gain);
    this.ringCarrier.start();
    this.preFX.connect(this.ringSend);
    this.ringSend.connect(this.ringWet);
    this.ringWet.connect(this.masterGain);

    // ── Wavefolder ────────────────────────────────────────────────────────────
    // Piega la forma d'onda su se stessa usando un WaveShaper con curva a V.
    // Aggiunge armonici in modo organico, diverso dalla distorsione classica.
    this.wfSend   = A.createGain();       this.wfSend.gain.value  = 0;
    this.wfWet    = A.createGain();       this.wfWet.gain.value   = 0;
    this.wfInGain = A.createGain();       this.wfInGain.gain.value = 1;
    this.wfNode   = A.createWaveShaper(); this.wfNode.oversample  = "4x";
    this._setWavefoldCurve(0.5);
    this.preFX.connect(this.wfSend);
    this.wfSend.connect(this.wfInGain);
    this.wfInGain.connect(this.wfNode);
    this.wfNode.connect(this.wfWet);
    this.wfWet.connect(this.masterGain);

    // ── Granular Freeze ───────────────────────────────────────────────────────
    // Congela il segnale in 4 loop di delay sfasati che si sovrappongono.
    // Crea texture infinite e pad eterei stile Absynth.
    // FB abbassato a 0.55 e lowpass a 2500Hz per evitare larsen.
    // Limiter in uscita come protezione finale.
    this.granSend  = A.createGain();  this.granSend.gain.value  = 0;
    this.granWet   = A.createGain();  this.granWet.gain.value   = 0;
    this.granLimiter = A.createDynamicsCompressor();
    this.granLimiter.threshold.value = -6;
    this.granLimiter.knee.value      = 3;
    this.granLimiter.ratio.value     = 20;
    this.granLimiter.attack.value    = 0.001;
    this.granLimiter.release.value   = 0.1;
    this._granLoops = [];
    const granTimes = [0.08, 0.13, 0.19, 0.27]; // 4 loop sfasati
    for (let i = 0; i < 4; i++) {
      const d  = A.createDelay(2.0);  d.delayTime.value = granTimes[i];
      const fb = A.createGain();      fb.gain.value     = 0.55;  // era 0.85
      const g  = A.createGain();      g.gain.value      = 0.7;   // tap wet: con granWet=mix*0.5 → ~-9dB vs dry a MIX=1 (era 0.18, inudibile a -21dB)
      const lp = A.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 2500; // era 6000
      this.granSend.connect(d);
      d.connect(lp); lp.connect(fb); fb.connect(d); // loop feedback
      d.connect(g);  g.connect(this.granWet);
      this._granLoops.push({ d, fb, g, lp });
    }
    this.preFX.connect(this.granSend);
    this.granWet.connect(this.granLimiter);
    this.granLimiter.connect(this.masterGain);

    // ── Comb Filter ───────────────────────────────────────────────────────────
    // Delay brevissimo con feedback → risonanza tubolare / corda pizzicata.
    // Parametri: freq (nota fondamentale) + feedback (0-0.98).
    this.combSend  = A.createGain();       this.combSend.gain.value  = 0;
    this.combWet   = A.createGain();       this.combWet.gain.value   = 0;
    this.combDelay = A.createDelay(0.05);  this.combDelay.delayTime.value = 1/220;
    this.combFB    = A.createGain();       this.combFB.gain.value    = 0.7;
    this.combDelay.connect(this.combFB);
    this.combFB.connect(this.combDelay);
    this.preFX.connect(this.combSend);
    this.combSend.connect(this.combDelay);
    this.combDelay.connect(this.combWet);
    this.combWet.connect(this.masterGain);

    // ── Pitch Shifter (±12 semitoni via dual delay + crossfade) ──────────────
    // Due buffer in lettura sfasata di 180° con crossfade triangolare.
    // Non perfetto come i DSP hardware ma funzionale per effetti creativi.
    this.pitchSend  = A.createGain();      this.pitchSend.gain.value  = 0;
    this.pitchWet   = A.createGain();      this.pitchWet.gain.value   = 0;
    this.pitchDly1  = A.createDelay(0.5);  this.pitchDly1.delayTime.value = 0.1;
    this.pitchDly2  = A.createDelay(0.5);  this.pitchDly2.delayTime.value = 0.1;
    this.pitchGain1 = A.createGain();      this.pitchGain1.gain.value = 0.5;
    this.pitchGain2 = A.createGain();      this.pitchGain2.gain.value = 0.5;
    this.preFX.connect(this.pitchSend);
    this.pitchSend.connect(this.pitchDly1);
    this.pitchSend.connect(this.pitchDly2);
    this.pitchDly1.connect(this.pitchGain1);
    this.pitchDly2.connect(this.pitchGain2);
    this.pitchGain1.connect(this.pitchWet);
    this.pitchGain2.connect(this.pitchWet);
    this.pitchWet.connect(this.masterGain);
    this._pitchShift = 0; // semitoni correnti
    this._pitchPhase = 0; // fase interna per l'animazione
    this._pitchTimer = null;

    // ── Bit Crusher ───────────────────────────────────────────────────────────
    // Riduce bit depth e sample rate via WaveShaper + decimazione.
    // Texture lo-fi, robotiche, digitali degradate.
    this.bitSend  = A.createGain();       this.bitSend.gain.value  = 0;
    this.bitWet   = A.createGain();       this.bitWet.gain.value   = 0;
    this.bitNode  = A.createWaveShaper(); this.bitNode.oversample  = "none";
    this._setBitCrushCurve(8); // default 8 bit
    this.preFX.connect(this.bitSend);
    this.bitSend.connect(this.bitNode);
    this.bitNode.connect(this.bitWet);
    this.bitWet.connect(this.masterGain);

    // ── Auto-Pan ──────────────────────────────────────────────────────────────
    // LFO sinusoidale sul pan stereo. Crea rotazione del suono nello spazio.
    // Parametri: rate (Hz) + depth (0-1).
    this.autoPanNode  = A.createStereoPanner(); this.autoPanNode.pan.value = 0;
    this.autoPanSend  = A.createGain();         this.autoPanSend.gain.value = 0;
    this.autoPanWet   = A.createGain();         this.autoPanWet.gain.value  = 0;
    this.autoPanLFO   = A.createOscillator();   this.autoPanLFO.frequency.value = 1;
    this.autoPanDepth = A.createGain();         this.autoPanDepth.gain.value    = 0;
    this.autoPanLFO.connect(this.autoPanDepth);
    this.autoPanDepth.connect(this.autoPanNode.pan);
    this.autoPanLFO.start();
    this.preFX.connect(this.autoPanSend);
    this.autoPanSend.connect(this.autoPanNode);
    this.autoPanNode.connect(this.autoPanWet);
    this.autoPanWet.connect(this.masterGain);

    // ── Formant Filter (5 vocali A/E/I/O/U) ──────────────────────────────────
    // Tre bandpass in parallelo accordati sulle formanti vocali.
    // Crea suoni parlanti e organici stile vocoder semplificato.
    this.formantSend = A.createGain(); this.formantSend.gain.value = 0;
    this.formantWet  = A.createGain(); this.formantWet.gain.value  = 0;
    // 3 bandpass per le prime 3 formanti (F1, F2, F3)
    this._formants = [];
    for (let i = 0; i < 3; i++) {
      const bp = A.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = [800, 1200, 2500][i]; // default vocale "A"
      bp.Q.value = 8;
      const g = A.createGain(); g.gain.value = [1, 0.7, 0.4][i];
      this.formantSend.connect(bp);
      bp.connect(g);
      g.connect(this.formantWet);
      this._formants.push({ bp, g });
    }
    this.preFX.connect(this.formantSend);
    this.formantWet.connect(this.masterGain);

    // ── Frequency Shifter (SSB approssimato: carrier in quadratura + rete allpass) ──
    // Diverso dal Pitch Shifter: sposta tutte le componenti spettrali dello stesso
    // valore assoluto in Hz (non in rapporto), rompendo la relazione armonica —
    // dà il caratteristico suono metallico/dissonante stile Absynth.
    this.freqShiftSend = A.createGain(); this.freqShiftSend.gain.value = 0;
    this.freqShiftWet  = A.createGain(); this.freqShiftWet.gain.value  = 0;
    this.preFX.connect(this.freqShiftSend);

    // Carrier in quadratura: stessa fase iniziale a t=0 → sempre sfasati di 90°
    // per costruzione, qualunque sia la frequenza (niente drift nel tempo).
    this.fsCarrierSin = A.createOscillator(); this.fsCarrierSin.type = "sine"; this.fsCarrierSin.frequency.value = 0;
    this.fsCarrierCos = A.createOscillator();
    this.fsCarrierCos.setPeriodicWave(A.createPeriodicWave(new Float32Array([0, 1]), new Float32Array([0, 0])));
    this.fsCarrierCos.frequency.value = 0;
    this.fsCarrierSin.start(); this.fsCarrierCos.start();

    // Rete di allpass in cascata: approssima uno sfasamento a banda larga (pseudo-Hilbert)
    this._fsAllpass = [];
    let fsNode = this.freqShiftSend;
    [261, 850, 2500, 7300].forEach(f => {
      const ap = A.createBiquadFilter(); ap.type = "allpass"; ap.frequency.value = f; ap.Q.value = 0.7;
      fsNode.connect(ap);
      fsNode = ap;
      this._fsAllpass.push(ap);
    });
    this.fsQuadNode = fsNode; // percorso "Q" (in quadratura, approssimato)

    // I·cos(ωt)  — moltiplicazione audio-rate via modulazione del gain (come Ring Mod)
    this.fsMulI = A.createGain(); this.fsMulI.gain.value = 0;
    this.fsCarrierCos.connect(this.fsMulI.gain);
    this.freqShiftSend.connect(this.fsMulI);

    // Q·sin(ωt), con segno invertibile per scegliere la direzione dello shift
    this.fsQSign = A.createGain(); this.fsQSign.gain.value = -1; // default: shift verso l'alto
    this.fsMulQ  = A.createGain(); this.fsMulQ.gain.value = 0;
    this.fsCarrierSin.connect(this.fsMulQ.gain);
    this.fsQuadNode.connect(this.fsMulQ);
    this.fsMulQ.connect(this.fsQSign);

    this.fsMulI.connect(this.freqShiftWet);
    this.fsQSign.connect(this.freqShiftWet);
    this.freqShiftWet.connect(this.masterGain);

    // ── Phaser (allpass in cascata modulati da un LFO condiviso) ──────────────
    // Diverso dal Flanger (delay modulato): i notch spettrali mobili creati dagli
    // allpass danno un movimento fluido "psichedelico" invece che metallico.
    this.phaserSend  = A.createGain(); this.phaserSend.gain.value = 0;
    this.phaserWet   = A.createGain(); this.phaserWet.gain.value  = 0;
    this.phaserFB    = A.createGain(); this.phaserFB.gain.value   = 0;
    this.phaserInput = A.createGain(); this.phaserInput.gain.value = 1; // somma send + feedback
    // Delay minimo nel loop di feedback — OBBLIGATORIO, non un effetto: la
    // spec Web Audio MUTA per intero qualsiasi ciclo del grafo privo di
    // DelayNode (conta la topologia, non il gain: anche con feedback a 0 il
    // ciclo phaserInput→allpass→phaserFB→phaserInput veniva silenziato — il
    // Phaser non ha mai suonato per questo). Il loop del Flanger è legale
    // perché contiene già flangerDelay; qui serviva un delay esplicito.
    // 3ms è impercettibile come ritardo ma sblocca il ciclo.
    this.phaserFBDelay = A.createDelay(0.01); this.phaserFBDelay.delayTime.value = 0.003;
    this.phaserLFO   = A.createOscillator(); this.phaserLFO.frequency.value = 0.5;
    this.phaserLFOG  = A.createGain(); this.phaserLFOG.gain.value = 0;

    this._phaserStages = [];
    let phNode = this.phaserInput;
    [300, 550, 900, 1400, 2100, 3200].forEach(f => {
      const ap = A.createBiquadFilter(); ap.type = "allpass"; ap.frequency.value = f; ap.Q.value = 0.7;
      this.phaserLFOG.connect(ap.frequency); // stesso LFO modula tutti gli stadi (offset base diverso per stadio)
      phNode.connect(ap);
      phNode = ap;
      this._phaserStages.push(ap);
    });
    this.phaserLFO.connect(this.phaserLFOG);
    this.phaserLFO.start();

    this.preFX.connect(this.phaserSend);
    this.phaserSend.connect(this.phaserInput);
    phNode.connect(this.phaserWet);
    phNode.connect(this.phaserFB);
    this.phaserFB.connect(this.phaserFBDelay);      // loop di feedback indipendente dal mix —
    this.phaserFBDelay.connect(this.phaserInput);   // via delay 3ms (v. commento sopra: ciclo delay-free = muto)
    this.phaserWet.connect(this.masterGain);

    // ── Tremolo (AM sul masterGain finale) ────────────────────────────────────
    // Diverso dall'Auto-Pan (che modula il pan, non il volume). Modula in serie
    // il masterGain così l'effetto agisce sull'intero mix (dry + tutti gli FX).
    this.tremLFO   = A.createOscillator(); this.tremLFO.type = "sine"; this.tremLFO.frequency.value = 5;
    this.tremDepth = A.createGain(); this.tremDepth.gain.value = 0;
    this.tremLFO.connect(this.tremDepth);
    this.tremDepth.connect(this.masterGain.gain);
    this.tremLFO.start();

    // ── Automazione ciclica (8 parametri, ticker JS condiviso) ────────────────
    // Ogni entry: cycleKey = param DEFAULTS con la durata del ciclo in secondi
    // (0 = OFF), ceilKey = il knob principale esistente (il "tetto" del
    // triangolo 0→tetto→0), floor = minimo del triangolo (0 per tutti tranne
    // combFreq, che usa il minimo Hz documentato per evitare 1/0), apply(v) =
    // riusa esattamente le stesse righe già presenti in applyState() per quel
    // parametro — nessuna logica interna degli effetti riscritta.
    this._cycleDefs = [
      { cycleKey:"softSatMixCycle", ceilKey:"softSatAmount", ceilDefault:0.1, floor:0,
        apply:(v)=>{ this._setSoftSatCurve(v); this.softSatOutG.gain.setTargetAtTime(1.0 - v*0.15, this.ctx.currentTime, 0.045); } },
      { cycleKey:"widenerMixCycle", ceilKey:"stereoWidth", ceilDefault:0, floor:0,
        apply:(v)=>{ const now=this.ctx.currentTime;
          this.stereoSend.gain.setTargetAtTime(v, now, 0.045);
          this.stereoWet.gain.setTargetAtTime(v, now, 0.045);
          this.stereoPanL.pan.setTargetAtTime(-v, now, 0.045);
          this.stereoPanR.pan.setTargetAtTime(v, now, 0.045); } },
      { cycleKey:"freqShiftMixCycle", ceilKey:"freqShiftMix", ceilDefault:0, floor:0,
        apply:(v)=>{ const now=this.ctx.currentTime;
          this.freqShiftSend.gain.setTargetAtTime(v, now, 0.045);
          this.freqShiftWet.gain.setTargetAtTime(v, now, 0.045); } },
      { cycleKey:"phaserMixCycle", ceilKey:"phaserMix", ceilDefault:0, floor:0,
        apply:(v)=>{ if (this._phaserBypassed) return; const now=this.ctx.currentTime;
          this.phaserSend.gain.setTargetAtTime(v, now, 0.045);
          this.phaserWet.gain.setTargetAtTime(v, now, 0.045); } },
      { cycleKey:"phaserRateCycle", ceilKey:"phaserRate", ceilDefault:0.5, floor:0,
        apply:(v)=>{ this.phaserLFO.frequency.setTargetAtTime(v, this.ctx.currentTime, 0.05); } },
      { cycleKey:"combFreqCycle", ceilKey:"combFreq", ceilDefault:220, floor:20,
        apply:(v)=>{ this.combDelay.delayTime.setTargetAtTime(1 / Math.max(20, v), this.ctx.currentTime, 0.05); } },
      { cycleKey:"wavefolderMixCycle", ceilKey:"wavefoldMix", ceilDefault:0, floor:0,
        apply:(v)=>{ const now=this.ctx.currentTime;
          this.wfSend.gain.setTargetAtTime(v, now, 0.045);
          this.wfWet.gain.setTargetAtTime(v, now, 0.045); } },
      { cycleKey:"wavefolderFoldCycle", ceilKey:"wavefoldAmount", ceilDefault:0.5, floor:0,
        apply:(v)=>{ this.wfInGain.gain.setTargetAtTime(1 + v*3, this.ctx.currentTime, 0.045); this._setWavefoldCurve(v); } },
    ];
    this._lastState  = {};
    // Il timer parte/si ferma da applyState() solo quando almeno un *Cycle è
    // attivo, invece di girare ogni 30ms per tutta la vita dell'istanza.
    this._cycleTimer = null;

    // Bypass Phaser (Performance Mode) — solo gain crossfade, mai
    // connect/disconnect fisico. Vedi setPhaserBypassed() più sotto.
    this._phaserBypassed = false;
    this._shimmerBypassed  = false;
    this._granularBypassed = false;
    this._reverbBypassed = false;

    // Bus tracce sequencer: RIMOSSO — ogni traccia ha ora il proprio
    // TrackBusFx (EQ 3 bande + chorus/reverb/shimmer/phaser/granular/formant
    // fisicamente indipendenti, v. TrackBusFx.js e AudioEngine._ensureTrackBusFx).
    // Le tracce si sommano al live solo negli stadi master condivisi:
    // softSatInG (dry) e masterGain (wet).

    this._built = true;
  }

  // ── Plate Reverb (2 Allpass + 2 Comb con feedback) ───────────────────────────
  _buildPlateReverb(A) {
    this.reverbSend    = A.createGain(); this.reverbSend.gain.value = 0;
    this.reverbWet     = A.createGain(); this.reverbWet.gain.value  = 0;
    this.reverbPreDly  = A.createDelay(0.5); this.reverbPreDly.delayTime.value = 0.02;

    // 4 comb filter (lunghezze prime per evitare clustering)
    const combTimes  = [0.0297, 0.0371, 0.0411, 0.0437];
    const combDecays = [0.50,   0.50,   0.50,   0.50  ];
    const combMix    = A.createGain(); combMix.gain.value = 0.35;
    this._combFBs     = [];
    this._combDelays  = [];
    this._combBaseTimes = combTimes;
    for (let i = 0; i < 4; i++) {
      const d = A.createDelay(0.5); d.delayTime.value = combTimes[i];
      const fb = A.createGain(); fb.gain.value = combDecays[i];
      d.connect(fb); fb.connect(d);
      this.reverbPreDly.connect(d);
      d.connect(combMix);
      this._combDelays.push(d);
      this._combFBs.push(fb);
    }

    // 2 allpass per diffusione
    const ap1 = A.createBiquadFilter(); ap1.type = "allpass"; ap1.frequency.value = 2400; ap1.Q.value = 1;
    const ap2 = A.createBiquadFilter(); ap2.type = "allpass"; ap2.frequency.value = 5800; ap2.Q.value = 1;

    // Damping: lowpass sulla coda — vero tratto timbrico che distingue i tipi
    // (bright/plate vs dark/hall), ritonato per reverbType in applyState.
    this.reverbDamp = A.createBiquadFilter();
    this.reverbDamp.type = "lowpass";
    this.reverbDamp.frequency.value = 9000;

    combMix.connect(ap1); ap1.connect(ap2); ap2.connect(this.reverbDamp);
    this.reverbDamp.connect(this.reverbWet);

    // Limiter di protezione anti-larsen sull'uscita del reverb
    this.reverbLimiter = A.createDynamicsCompressor();
    this.reverbLimiter.threshold.value = -12;
    this.reverbLimiter.knee.value      = 6;
    this.reverbLimiter.ratio.value     = 15;
    this.reverbLimiter.attack.value    = 0.001;
    this.reverbLimiter.release.value   = 0.1;

    this.preFX.connect(this.reverbSend);
    this.reverbSend.connect(this.reverbPreDly);
    this.reverbWet.connect(this.reverbLimiter);
    this.reverbLimiter.connect(this.masterGain);
    this._reverbCombMix = combMix;
    this._allpass       = [ap1, ap2];
  }

  _setSoftSatCurve(amount) {
    // Guardia identica a _setDistCurve: applyState gira ad OGNI movimento di
    // knob, e riassegnare .curve su un WaveShaper in funzione è una
    // discontinuità del segnale — un click. softSatNode sta sempre nel dry
    // path, quindi lo produceva su qualunque preset. In più ogni chiamata
    // allocava 512 float: con 8 voci in PRO la pressione sul GC diventava
    // crepitio udibile. Amount invariato = nessuna riallocazione.
    if (amount === this._softSatAmount) return;
    this._softSatAmount = amount;
    // amount: 0=lineare (bypass), 1=saturazione massima morbida
    // Curva tanh scalata: suono caldo analogico senza aliasing aggressivo
    const n = 512;
    const curve = new Float32Array(n);
    const k = 1 + amount * 4; // da 1 (lineare) a 5 (saturo)
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = Math.tanh(k * x) / Math.tanh(k); // normalizzato a ±1
    }
    this.softSatNode.curve = curve;
  }

  _setWavefoldCurve(amount) {
    if (amount === this._wavefoldAmount) return;   // v. nota in _setSoftSatCurve
    this._wavefoldAmount = amount;
    this.wfNode.curve = makeWavefoldCurve(amount); // 1024 float per chiamata
  }

  _setBitCrushCurve(bits) {
    if (bits === this._bitDepth) return;           // v. nota in _setSoftSatCurve
    this._bitDepth = bits;
    this.bitNode.curve = makeBitCrushCurve(bits);  // 1024 float per chiamata
  }

  _startPitchShifter(semitones) {
    // Anima i delay time per creare pitch shift via variazione continua.
    // I parametri vengono sempre animati con setTargetAtTime (mai .value= su
    // nodi vivi, stesso pattern del fix zipper noise LFO/filtro del 6 luglio):
    // così anche il wrap di fase a fine finestra diventa una rampa rapida ma
    // continua invece di un salto brusco, eliminando il click periodico.
    if (this._pitchTimer) { clearInterval(this._pitchTimer); this._pitchTimer = null; }
    if (semitones === 0) {
      const now = this.ctx.currentTime;
      this.pitchDly1.delayTime.setTargetAtTime(0.1, now, 0.008);
      this.pitchDly2.delayTime.setTargetAtTime(0.1, now, 0.008);
      return;
    }
    const ratio  = Math.pow(2, semitones / 12);
    const bufLen = 0.2; // finestra 200ms
    const speed  = (ratio - 1); // velocità scorrimento relativa
    let phase = 0;
    this._pitchTimer = setInterval(() => {
      phase = (phase + 0.016 * Math.abs(speed)) % 1;
      const phase2 = (phase + 0.5) % 1;
      const w1 = phase  < 0.5 ? phase  * 2 : 2 - phase  * 2; // triangolo
      const w2 = phase2 < 0.5 ? phase2 * 2 : 2 - phase2 * 2;
      const t1 = bufLen * phase;
      const t2 = bufLen * phase2;
      const now = this.ctx.currentTime;
      this.pitchDly1.delayTime.setTargetAtTime(Math.max(0.001, t1), now, 0.008);
      this.pitchDly2.delayTime.setTargetAtTime(Math.max(0.001, t2), now, 0.008);
      this.pitchGain1.gain.setTargetAtTime(w1 * 0.5, now, 0.008);
      this.pitchGain2.gain.setTargetAtTime(w2 * 0.5, now, 0.008);
    }, 16);
  }

  // ── Curva distorsione WaveShaper ─────────────────────────────────────────────
  // Cambio DRIVE senza scatto: curva nuova sul nodo inattivo (gain≈0) e
  // crossfade esponenziale tra i due (TC 6ms ≈ 95% in 18ms). Drive invariato
  // = no-op: niente riallocazione curva ad ogni applyState come prima.
  _setDistCurve(drive) {
    if (drive === this._distDrive) return;
    this._distDrive = drive;
    const cur  = this._distActive;
    const next = 1 - cur;
    this.distShapers[next].curve = makeDistCurve(drive);
    const now = this.ctx.currentTime;
    this.distFades[next].gain.setTargetAtTime(1, now, 0.006);
    this.distFades[cur].gain.setTargetAtTime(0, now, 0.006);
    this._distActive = next;
  }

  // ─────────────────────────────────────────────────────────────────────────────
  //  INPUT NODE (SynthEngine si collega qui)
  // ─────────────────────────────────────────────────────────────────────────────
  get inputNode() { return this.inputGain; }

  // ─────────────────────────────────────────────────────────────────────────────
  //  APPLY STATE  —  chiamato ogni volta che un parametro cambia
  // ─────────────────────────────────────────────────────────────────────────────
  applyState(state) {
    if (!this._built) return;
    this._lastState = state; // il ticker dell'automazione ciclica legge sempre lo stato più recente

    // ── Automazione ciclica: timer attivo solo se almeno un *Cycle è > 0 ─────
    const anyCycleActive = this._cycleDefs.some(def => (state[def.cycleKey] ?? 0) > 0);
    if (anyCycleActive && !this._cycleTimer) {
      this._cycleTimer = setInterval(() => this._tickCycles(), 30);
    } else if (!anyCycleActive && this._cycleTimer) {
      clearInterval(this._cycleTimer);
      this._cycleTimer = null;
    }

    const now = this.ctx.currentTime;

    // ── Guardia diff ──────────────────────────────────────────────────────────
    // applyState gira ad OGNI movimento di knob e riscriveva tutti e 77 i
    // parametri anche quando ne era cambiato uno solo: durante un trascinamento
    // (60-120 eventi/s) sono ~9.000 eventi di automazione al secondo, carico
    // inutile su device deboli. Qui un parametro viene riscritto solo se il
    // valore è DIVERSO dall'ultimo scritto.
    //
    // Perché è audio-neutro: setTargetAtTime è un decadimento esponenziale, che
    // è memoryless — riemetterlo verso lo stesso target dal valore corrente
    // produce esattamente la stessa traiettoria che si otterrebbe lasciando
    // proseguire quella già in corso. Riscrivere lo stesso valore o non
    // riscriverlo affatto danno quindi risultati identici.
    //
    // Tre casi in cui la cache NON vale e si riscrive tutto (`force`):
    //  1. prima applicazione dopo la costruzione;
    //  2. un parametro è stato scritto da FUORI applyState (setVolume, i tre
    //     set*Bypassed) — la cache non lo saprebbe e resterebbe disallineata;
    //  3. una chiave *Cycle è cambiata: mentre un ciclo è attivo i suoi blocchi
    //     qui sono saltati e il ticker muove i parametri per conto suo, quindi
    //     allo spegnimento vanno riportati al valore base a prescindere dalla
    //     cache (altrimenti resterebbero congelati a metà corsa).
    const cycleSig = this._cycleDefs.map(def => state[def.cycleKey] ?? 0).join(",");
    const force = this._forceApply || cycleSig !== this._lastCycleSig;
    this._lastCycleSig = cycleSig;
    this._forceApply = false;

    const ramp = (param, val, t = 0.045) => {
      if (!force && this._paramCache.get(param) === val) return;
      this._paramCache.set(param, val);
      param.setTargetAtTime(val, now, t);
    };
    // Scrittura secca (non rampata) con la stessa guardia: conserva la semantica
    // originale — istantanea quando il valore cambia — ma elimina la riscrittura
    // ridondante. Vale per .type dei nodi e per i .value= diretti sugli LFO.
    const setIfChanged = (key, val, apply) => {
      if (!force && this._directCache[key] === val) return;
      this._directCache[key] = val;
      apply(val);
    };

    // ── Volume master + Tremolo (AM sul masterGain finale) ───────────────────
    // Tremolo modula in serie il centro del masterGain: a tremoloMix=0 il centro
    // resta esattamente state.volume — bypass identico al comportamento originale.
    const vol   = state.volume ?? 0.85;
    const trMix = Math.max(0, Math.min(1, state.tremoloMix ?? 0));
    ramp(this.masterGain.gain, vol * (1 - trMix / 2));
    const trWaveMap = ["sine", "triangle", "square"];
    setIfChanged("tremLFOType", trWaveMap[Math.round(state.tremoloWave ?? 0)] ?? "sine",
      v => { this.tremLFO.type = v; });
    ramp(this.tremLFO.frequency, Math.max(0.01, Math.min(20, state.tremoloRate ?? 5)), 0.05);
    ramp(this.tremDepth.gain, vol * trMix / 2);

    // ── Soft Saturation ───────────────────────────────────────────────────────
    if (!(state.softSatMixCycle > 0)) {
      const satAmt = Math.max(0, Math.min(1, state.softSatAmount ?? 0.1));
      this._setSoftSatCurve(satAmt);
      // Compensazione volume: più saturazione = meno guadagno percepito
      ramp(this.softSatOutG.gain, 1.0 - satAmt * 0.15);
    }

    // ── Filter ───────────────────────────────────────────────────────────────
    // filterType: "lowpass" (default, invariato) | "highpass" | "bandpass" | "notch"
    const filterType = state.filterType ?? "lowpass";
    setIfChanged("filterNodeType", filterType, v => { this.filterNode.type = v; });
    const cut = Math.max(state.filterCutoff ?? 1.0, 0.001);
    const res = state.filterResonance ?? 0;
    const cutFreq = 30 * Math.pow(700, cut);   // 30Hz (cut=0) → ~21kHz (cut=1)
    ramp(this.filterNode.frequency, Math.min(cutFreq, 20000));
    // Bandpass/Notch: Q=0 non ha un corrispettivo musicale sensato (banda/notch
    // infinitamente larghi, rischio di artefatti numerici sul biquad) — a
    // differenza di lowpass/highpass dove Q=0 è un valido "nessuna risonanza".
    // Rimappiamo su un range 0.3-20 sempre utile, mantenendo lo stesso sweep
    // percepito del knob RESO su tutti e 4 i tipi.
    const q = (filterType === "bandpass" || filterType === "notch")
      ? 0.3 + res * 19.7
      : res * 22;
    ramp(this.filterNode.Q, q);

    // ── EQ ───────────────────────────────────────────────────────────────────
    // Solo l'istanza live: l'EQ delle tracce vive in TrackBusFx e segue lo
    // state di traccia, non più i knob del pannello.
    ramp(this.eqLow.gain,  knobToDb(state.eqLow  ?? 0.5));
    ramp(this.eqMid.gain,  knobToDb(state.eqMid  ?? 0.5));
    ramp(this.eqHigh.gain, knobToDb(state.eqHigh ?? 0.5));

    // ── Chorus ───────────────────────────────────────────────────────────────
    const chMix = state.chorus ?? 0;
    ramp(this.chorusSend.gain, chMix);
    ramp(this.chorusWet.gain,  chMix);
    setIfChanged("chorusRate", state.chorusRate ?? 0.5, v => { this.chorusLFO.frequency.value = v; });
    ramp(this.chorusLFOG.gain, (state.chorusDepth ?? 0) * 0.005);

    // ── Distortion ───────────────────────────────────────────────────────────
    const dMix = state.distortionMix ?? 0;
    ramp(this.distSend.gain, dMix);
    ramp(this.distWet.gain,  dMix * 0.7);
    const drive = state.distortionDrive ?? 0.5;
    ramp(this.distInGain.gain, 1 + drive * 8);
    this._setDistCurve(drive);

    // ── Delay / Echo ─────────────────────────────────────────────────────────
    const dlyMix = state.delayMix ?? 0;
    ramp(this.echoSend.gain, dlyMix);
    ramp(this.echoWet.gain,  dlyMix);
    ramp(this.echoDelay.delayTime, state.delayTime ?? 0.35, 0.05);
    ramp(this.echoFB.gain, Math.min(state.delayFeedback ?? 0.35, 0.92));

    // ── Multi-tap Delay ───────────────────────────────────────────────────────
    const mtMix  = state.multiTapMix ?? 0;
    const mtBPM  = Math.max(state.multiTapBPM ?? 120, 20);
    const beat   = 60 / mtBPM;
    const active = Math.round(state.multiTapTaps ?? 3);
    ramp(this.multiSend.gain, mtMix);
    ramp(this.multiWet.gain,  mtMix * 0.5);
    this.taps.forEach((d, i) => {
      ramp(d.delayTime, beat * (i + 1), 0.05);
      ramp(this.tapGains[i].gain, i < active ? Math.pow(0.65, i) : 0);
    });

    // ── Reverb (Plate / Big Plate) ────────────────────────────────────────────
    // Bypass Performance Mode (setReverbBypassed): stessa logica di phaser/
    // shimmer/granular — send/wet restano a 0, i nodi restano collegati e il
    // tail residuo si esaurisce da solo (gain di loop < 1). Il reverb è il
    // percorso wet più costoso della catena (4 comb + 2 allpass + limiter):
    // in ECO va spento davvero, non solo in configurazione.
    if (!this._reverbBypassed) {
      const rvMix   = state.reverbMix ?? 0;
      const rvDecay = state.reverbDecay ?? 0.6;
      const rvType  = state.reverbType ?? "plate";
      ramp(this.reverbSend.gain, rvMix);
      ramp(this.reverbWet.gain,  rvMix * 0.9);
      ramp(this.reverbPreDly.delayTime, state.reverbPreDelay ?? 0.02, 0.05);

      const rvProfile = REVERB_TYPE_PROFILES[rvType] ?? REVERB_TYPE_PROFILES.plate;
      const combFB = Math.max(0.15, Math.min(0.94,
        0.3 + Math.min(rvDecay, 2) * 0.5 + rvProfile.fbBoost));
      this._combFBs.forEach(fb => ramp(fb.gain, combFB, 0.05));

      this._combDelays.forEach((d, i) =>
        ramp(d.delayTime, this._combBaseTimes[i] * rvProfile.combScale, 0.05));
      ramp(this._allpass[0].frequency, rvProfile.apFreq[0], 0.05);
      ramp(this._allpass[1].frequency, rvProfile.apFreq[1], 0.05);
      ramp(this.reverbDamp.frequency, rvProfile.dampHz, 0.05);
    }

    // ── Flanger ───────────────────────────────────────────────────────────────
    const flMix = state.flangerMix ?? 0;
    ramp(this.flangerSend.gain, flMix);
    ramp(this.flangerWet.gain,  flMix);
    setIfChanged("flangerRate", state.flangerRate ?? 0.5, v => { this.flangerLFO.frequency.value = v; });
    ramp(this.flangerLFOG.gain, (state.flangerDepth ?? 0.5) * 0.004);
    ramp(this.flangerFB.gain,   flMix * 0.65);

    // ── Leslie ────────────────────────────────────────────────────────────────
    // Diff-based: riapplica solo se leslieMode è cambiato rispetto all'ultimo
    // applyState, altrimenti ogni knob riporterebbe tremolo/vibrato al modo
    // del preset e spegnerebbe il controllo LIVE (setLeslie/_applyLeslie
    // restano invariati e vengono chiamati direttamente dai pulsanti LIVE,
    // non da qui).
    const leslieModeState = state.leslieMode ?? 0;
    if (leslieModeState !== this._lastAppliedLeslieMode) {
      this._applyLeslie(leslieModeState);
      this._lastAppliedLeslieMode = leslieModeState;
    }

    // ── Wavefolder ────────────────────────────────────────────────────────────
    if (!(state.wavefolderMixCycle > 0)) {
      const wfMix = Math.max(0, Math.min(1, state.wavefoldMix ?? 0));
      ramp(this.wfSend.gain, wfMix);
      ramp(this.wfWet.gain,  wfMix);
    }
    if (!(state.wavefolderFoldCycle > 0)) {
      const wfAmt = Math.max(0, Math.min(1, state.wavefoldAmount ?? 0.5));
      ramp(this.wfInGain.gain, 1 + wfAmt * 3);
      this._setWavefoldCurve(wfAmt);
    }

    // ── Granular Freeze ───────────────────────────────────────────────────────
    if (!this._granularBypassed) {
      const granMix = Math.max(0, Math.min(1, state.granularMix ?? 0));
      const granRaw = Math.max(0, Math.min(1, state.granularFreeze ?? 0.85));
      // Range feedback 0.30-0.785 (knob UI arriva a 0.97; tetto assoluto 0.80).
      // A 0.86 il suono si rigonfiava progressivamente (larsen lento, stesso
      // sintomo storico con FB 0.85): 0.78-0.80 è il compromesso tra coda
      // percepibile e stabilità. Anti-larsen: lowpass 2500Hz in-loop + granLimiter.
      const granFB  = 0.30 + granRaw * 0.50;  // max ~0.785, tetto assoluto 0.80
      ramp(this.granSend.gain, granMix);
      ramp(this.granWet.gain,  granMix * 0.5);
      this._granLoops.forEach(l => ramp(l.fb.gain, granFB));
    }

    // ── Comb Filter ───────────────────────────────────────────────────────────
    const combMixV = Math.max(0, Math.min(1, state.combMix ?? 0));
    const combFBV  = Math.max(0, Math.min(0.98, state.combFeedback ?? 0.7));
    ramp(this.combSend.gain, combMixV);
    ramp(this.combWet.gain,  combMixV);
    if (!(state.combFreqCycle > 0)) {
      const combFreq = Math.max(20, Math.min(2000, state.combFreq ?? 220));
      ramp(this.combDelay.delayTime, 1 / combFreq, 0.05);
    }
    ramp(this.combFB.gain, combFBV);

    // ── Pitch Shifter ─────────────────────────────────────────────────────────
    const pitchMix = Math.max(0, Math.min(1, state.pitchMix ?? 0));
    const pitchSt  = Math.round(state.pitchShift ?? 0); // semitoni interi
    ramp(this.pitchSend.gain, pitchMix);
    ramp(this.pitchWet.gain,  pitchMix);
    if (pitchSt !== this._pitchShift) {
      this._pitchShift = pitchSt;
      this._startPitchShifter(pitchSt);
    }

    // ── Bit Crusher ───────────────────────────────────────────────────────────
    const bitMixV = Math.max(0, Math.min(1, state.bitMix ?? 0));
    const bitDepth = Math.max(1, Math.min(16, Math.round(state.bitDepth ?? 8)));
    ramp(this.bitSend.gain, bitMixV);
    ramp(this.bitWet.gain,  bitMixV);
    this._setBitCrushCurve(bitDepth);

    // ── Auto-Pan ──────────────────────────────────────────────────────────────
    const apMix   = Math.max(0, Math.min(1, state.autoPanMix ?? 0));
    const apRate  = Math.max(0.01, Math.min(20, state.autoPanRate ?? 1));
    const apDepth = Math.max(0, Math.min(1, state.autoPanDepth ?? 0.8));
    ramp(this.autoPanSend.gain,  apMix);
    ramp(this.autoPanWet.gain,   apMix);
    ramp(this.autoPanLFO.frequency, apRate, 0.05);
    ramp(this.autoPanDepth.gain, apDepth);

    // ── Formant Filter ────────────────────────────────────────────────────────
    // Vocali: A=0, E=1, I=2, O=3, U=4
    const fmMix   = Math.max(0, Math.min(1, state.formantMix ?? 0));
    const fmVowel = Math.round(state.formantVowel ?? 0);
    ramp(this.formantSend.gain, fmMix);
    ramp(this.formantWet.gain,  fmMix * 0.8);
    // Frequenze F1/F2/F3 per ogni vocale [A, E, I, O, U]
    const formantTable = [
      [800,  1200, 2500], // A
      [400,  2300, 2700], // E
      [300,  2700, 3200], // I
      [500,   700, 2500], // O
      [300,   800, 2300], // U
    ];
    const freqs = formantTable[Math.min(4, fmVowel)] ?? formantTable[0];
    this._formants.forEach((f, i) => {
      ramp(f.bp.frequency, freqs[i], 0.05);
    });

    // ── Ring Modulator ────────────────────────────────────────────────────────
    const rmMix  = Math.max(0, Math.min(1, state.ringMix ?? 0));
    const rmFreq = Math.max(1, Math.min(2000, state.ringFreq ?? 440));
    ramp(this.ringSend.gain, rmMix);
    ramp(this.ringWet.gain,  rmMix);
    ramp(this.ringMod.gain,  rmMix);
    ramp(this.ringCarrier.frequency, rmFreq, 0.045);

    // ── Stereo Widener ────────────────────────────────────────────────────────
    if (!(state.widenerMixCycle > 0)) {
      const w = Math.max(0, Math.min(1, state.stereoWidth ?? 0));
      ramp(this.stereoSend.gain,  w);
      ramp(this.stereoWet.gain,   w);
      ramp(this.stereoPanL.pan,  -w);
      ramp(this.stereoPanR.pan,   w);
    }

    // ── Shimmer Reverb ────────────────────────────────────────────────────────
    if (!this._shimmerBypassed) {
      const sh = Math.max(0, Math.min(0.6, state.shimmerAmount ?? 0));
      ramp(this.shimmerSend.gain, sh);
      ramp(this.shimmerWet.gain,  sh * 0.4);
    }

    // ── Frequency Shifter ─────────────────────────────────────────────────────
    const fsCoarse = Math.max(-1000, Math.min(1000, state.freqShiftAmount ?? 0));
    const fsFine   = Math.max(-10, Math.min(10, state.freqShiftFine ?? 0));
    const fsAmt   = fsCoarse + fsFine; // shift finale = coarse + fine
    if (!(state.freqShiftMixCycle > 0)) {
      const fsMixV = Math.max(0, Math.min(1, state.freqShiftMix ?? 0));
      ramp(this.freqShiftSend.gain, fsMixV);
      ramp(this.freqShiftWet.gain,  fsMixV);
    }
    const fsHz = Math.abs(fsAmt);
    ramp(this.fsCarrierSin.frequency, fsHz, 0.045);
    ramp(this.fsCarrierCos.frequency, fsHz, 0.045);
    ramp(this.fsQSign.gain, fsAmt >= 0 ? -1 : 1);

    // ── Phaser ────────────────────────────────────────────────────────────────
    const phDepth = Math.max(0, Math.min(1, state.phaserDepth ?? 0.5));
    const phFB    = Math.max(0, Math.min(1, state.phaserFeedback ?? 0));
    // Mentre bypassato (Performance Mode, v. setPhaserBypassed): non toccare
    // send/wet/feedback, restano a 0 finché non si esce dal bypass — altrimenti
    // un cambio knob qui sopra li riaccenderebbe per errore.
    if (!this._phaserBypassed) {
      if (!(state.phaserMixCycle > 0)) {
        const phMix = Math.max(0, Math.min(1, state.phaserMix ?? 0));
        ramp(this.phaserSend.gain, phMix);
        ramp(this.phaserWet.gain,  phMix);
      }
      ramp(this.phaserFB.gain, phFB * 0.7);
    }
    if (!(state.phaserRateCycle > 0)) {
      const phRate = Math.max(0.01, Math.min(10, state.phaserRate ?? 0.5));
      ramp(this.phaserLFO.frequency, phRate, 0.05);
    }
    ramp(this.phaserLFOG.gain, phDepth * 400);

    // Va per ULTIMA: a questo punto _paramCache contiene gia' i valori
    // obiettivo di tutti i ritorni wet appena scritti da ramp().
    this._aggiornaMakeup(now);
  }

  // I 18 ritorni wet sommati su masterGain, raccolti al primo uso e non nel
  // costruttore: vengono creati in punti sparsi del build, e un elenco
  // ancorato all'ordine di costruzione sarebbe piu' fragile. Si prendono
  // shimmerWet/granWet/reverbWet e non i rispettivi limiter, che sono
  // DynamicsCompressorNode e non hanno .gain.
  _ramiWet() {
    if (!this._wetRami) {
      this._wetRami = [
        this.chorusWet, this.distWet, this.echoWet, this.multiWet,
        this.flangerWet, this.stereoWet, this.shimmerWet, this.ringWet,
        this.wfWet, this.granWet, this.combWet, this.pitchWet, this.bitWet,
        this.autoPanWet, this.formantWet, this.freqShiftWet, this.phaserWet,
        this.reverbWet,
      ].filter(Boolean);
    }
    return this._wetRami;
  }

  // Riscala outputMakeup in funzione di quanta energia wet e' accesa.
  // I valori NON si rileggono da gain.value: quello insegue il target con la
  // costante di tempo di ramp() e sarebbe sempre indietro di qualche decina di
  // millisecondi — con il Motion Pad, che scrive ogni 25 ms, la compensazione
  // resterebbe cronicamente sotto. Si legge invece _paramCache, che ramp()
  // aggiorna con il valore OBIETTIVO, gia' comprensivo dei fattori di scala
  // per-ramo (distorsione x0.7, multiTap x0.5, granular x0.5, formant x0.8,
  // shimmer x0.4, reverb x0.9).
  _aggiornaMakeup(now) {
    let potenza = 1; // il dry: guadagno unitario, non ha un nodo proprio
    for (const n of this._ramiWet()) {
      const w = this._paramCache.get(n.gain) ?? n.gain.value ?? 0;
      potenza += w * w;
    }
    const comp = Math.min(1, MAKEUP_SOGLIA / Math.sqrt(potenza));
    const valore = SOFTSAT_MAKEUP * comp;
    // Guardia diff come ovunque qui: senza, uno stream ravvicinato di
    // applyState ri-ancorerebbe la rampa ad ogni evento e il makeup non
    // arriverebbe mai a destinazione.
    if (this._makeupCache != null && Math.abs(this._makeupCache - valore) < 0.001) return;
    this._makeupCache = valore;
    // TC piu' lenta di quella di ramp(): la compensazione deve seguire il
    // gesto senza diventare essa stessa una modulazione udibile.
    this.outputMakeup.gain.setTargetAtTime(valore, now, 0.08);
  }

  // ── Automazione ciclica: ticker condiviso, calcola e applica gli 8 parametri
  //    attivi (cycleKey > 0) come triangolo 0→tetto→0 derivato da ctx.currentTime
  //    (nessuno stato di fase da tracciare — niente drift, niente reset necessari)
  _tickCycles() {
    if (!this._built) return;
    const st = this._lastState;
    const t  = this.ctx.currentTime;
    for (const def of this._cycleDefs) {
      const cyc = st[def.cycleKey] ?? 0;
      if (!(cyc > 0)) continue; // OFF: la riga corrispondente in applyState() resta attiva/invariata
      const ceil  = Math.max(0, st[def.ceilKey] ?? def.ceilDefault);
      const floor = def.floor ?? 0;
      const phase = (t % cyc) / cyc;
      const tri   = phase < 0.5 ? phase * 2 : 2 - phase * 2; // 0→1→0
      const value = floor + tri * Math.max(0, ceil - floor);
      def.apply(value);
    }
  }

  // ── Leslie (Tremolo + Vibrato) ────────────────────────────────────────────────
  _applyLeslie(mode) {
    const now = this.ctx.currentTime;
    //  0 = OFF  |  1 = SLOW (chorale ~0.85 Hz)  |  2 = FAST (tremolo ~6 Hz)
    const targetRate  = [0, 0.85, 6.0][mode] ?? 0;
    const targetDepth = [0, 0.18, 0.28][mode] ?? 0;
    const rampTC      = mode === 2 ? 1.2 : 1.8;  // velocità accelerazione/decelerazione (1-2s, stesso principio di LeslieEngine)

    this.leslieTremLFO.frequency.setTargetAtTime(targetRate,       now, rampTC);
    this.leslieVibLFO.frequency.setTargetAtTime(targetRate * 1.03, now, rampTC);

    const depthTC = 0.4;
    this.leslieTremDepth.gain.setTargetAtTime(targetDepth,  now, depthTC);
    // Pitch/vibrato calibrato per 3 cents esatti di picco a FAST (depth 0.28, f_vib≈6.18Hz):
    // k = (0.03·ln2)/(12·0.28·2π·6.18) = 0.0001594 → arrotondato a 0.00016 (≈3.01 cents).
    this.leslieVibDepth.gain.setTargetAtTime( targetDepth * 0.00016, now, depthTC);

    // Bias del tremolo (gain medio) — 0.72 quando attivo, 1.0 quando off
    const biasTarget = mode === 0 ? 1.0 : 0.72;
    this.leslieTremGain.gain.setTargetAtTime(biasTarget, now, 0.8);
  }

  // ─────────────────────────────────────────────────────────────────────────────
  //  METODI SINGOLI (per aggiornamenti live puntuali)
  // ─────────────────────────────────────────────────────────────────────────────
  setLeslie(mode)    { this._applyLeslie(mode); }
  setVolume(v)       {
    this._forceApply = true; // parametri toccati fuori da applyState: invalida la guardia diff
    this.masterGain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.045);
  }

  // ─────────────────────────────────────────────────────────────────────────────
  //  BYPASS PHASER (Performance Mode) — crossfade gain-only, MAI connect/
  //  disconnect sul grafo live. A differenza del tentativo precedente
  //  (commit 24250c7, revertito in c410bbb) che scollegava fisicamente i
  //  nodi dopo un fade via setTimeout — un pattern a rischio race condition
  //  (bypass ri-toggled durante la finestra del timer, o applyState() che
  //  tenta di far ripartire il gain su un nodo appena disconnesso) — qui i
  //  nodi restano SEMPRE collegati: solo send/wet/feedback vengono
  //  rampati a 0 con lo stesso setTargetAtTime (TC 0.02s) già usato in
  //  tutta la chain. Il loop di feedback (phaserFB→phaserInput) va azzerato
  //  insieme a send/wet, altrimenti l'energia già in circolo continuerebbe
  //  a risuonare per un istante invece di spegnersi con tutto il resto.
  // ─────────────────────────────────────────────────────────────────────────────
  setPhaserBypassed(bypassed) {
    const next = !!bypassed;
    if (next === this._phaserBypassed) return;
    this._forceApply = true; // parametri toccati fuori da applyState: invalida la guardia diff

    this._phaserBypassed = next;
    const now = this.ctx.currentTime;
    if (next) {
      this.phaserSend.gain.setTargetAtTime(0, now, 0.02);
      this.phaserWet.gain.setTargetAtTime(0, now, 0.02);
      this.phaserFB.gain.setTargetAtTime(0, now, 0.02);
    } else {
      this.applyState(this._lastState); // ripristina il mix reale del preset corrente
    }
  }
  getPhaserBypassed() { return this._phaserBypassed; }

  setShimmerBypassed(bypassed) {
    const next = !!bypassed;
    if (next === this._shimmerBypassed) return;
    this._forceApply = true; // parametri toccati fuori da applyState: invalida la guardia diff

    this._shimmerBypassed = next;
    const now = this.ctx.currentTime;
    if (next) {
      this.shimmerSend.gain.setTargetAtTime(0, now, 0.02);
      this.shimmerWet.gain.setTargetAtTime(0, now, 0.02);
    } else {
      this.applyState(this._lastState); // ripristina il mix reale del preset corrente
    }
  }
  getShimmerBypassed() { return this._shimmerBypassed; }

  setGranularBypassed(bypassed) {
    const next = !!bypassed;
    if (next === this._granularBypassed) return;
    this._forceApply = true; // parametri toccati fuori da applyState: invalida la guardia diff

    this._granularBypassed = next;
    const now = this.ctx.currentTime;
    if (next) {
      this.granSend.gain.setTargetAtTime(0, now, 0.02);
      this.granWet.gain.setTargetAtTime(0, now, 0.02);
      // Il feedback nei 4 loop non serve azzerarlo: con send=0 non entra più
      // segnale nel loop, si esaurisce da solo (gain di loop < 1).
    } else {
      this.applyState(this._lastState);
    }
  }
  getGranularBypassed() { return this._granularBypassed; }

  // Bypass Reverb (Performance Mode) — stessa strategia dei tre sopra:
  // send/wet a 0, nodi sempre collegati, tail residuo che si esaurisce da
  // solo. È il percorso wet più costoso della catena (4 comb + 2 allpass +
  // limiter): disattivarlo davvero in ECO toglie un carico continuo dal
  // render thread sul device, non solo dalle configurazioni.
  setReverbBypassed(bypassed) {
    const next = !!bypassed;
    if (next === this._reverbBypassed) return;
    this._forceApply = true; // parametri toccati fuori da applyState: invalida la guardia diff

    this._reverbBypassed = next;
    const now = this.ctx.currentTime;
    if (next) {
      this.reverbSend.gain.setTargetAtTime(0, now, 0.02);
      this.reverbWet.gain.setTargetAtTime(0, now, 0.02);
    } else {
      this.applyState(this._lastState); // ripristina il mix reale del preset corrente
    }
  }
  getReverbBypassed() { return this._reverbBypassed; }

  // ─────────────────────────────────────────────────────────────────────────────
  //  CLEANUP
  // ─────────────────────────────────────────────────────────────────────────────
  destroy() {
    const toStop = [this.chorusLFO, this.leslieTremLFO, this.leslieVibLFO, this.flangerLFO, this.ringCarrier, this.autoPanLFO,
      this.fsCarrierSin, this.fsCarrierCos, this.phaserLFO, this.tremLFO];
    if (this._pitchTimer) clearInterval(this._pitchTimer);
    if (this._cycleTimer) clearInterval(this._cycleTimer);
    toStop.forEach(n => { try { n.stop(); n.disconnect(); } catch(e) {} });
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  OscFX  — mini catena effetti per singolo oscillatore
//  Chain: inputNode → filter → driveNode → (dry→output) + (chorus→output)
//  Tutti i parametri a 0 = bypass automatico (CPU minima)
// ─────────────────────────────────────────────────────────────────────────────
export class OscFX {
  constructor(ctx, outputNode) {
    this.ctx = ctx;

    // Unico punto di ingresso — tutti gli env di questo OSC si collegano qui
    this.inputNode = ctx.createGain();

    // ── Filter ─────────────────────────────────────────────────────────────────
    this._filter = ctx.createBiquadFilter();
    this._filter.type = "lowpass";
    this._filter.frequency.value = 20000; // bypass di default
    this._filter.Q.value = 0.7;

    // ── Overdrive (WaveShaper) ──────────────────────────────────────────────────
    this._driveNode = ctx.createWaveShaper();
    this._driveNode.oversample = "2x";
    // curve = null → passthrough

    // ── Chorus ─────────────────────────────────────────────────────────────────
    this._chorusLFO  = ctx.createOscillator();
    this._chorusLFO.frequency.value = 1.5;
    this._chorusLFOG = ctx.createGain();
    this._chorusLFOG.gain.value = 0;
    this._chorusDly1 = ctx.createDelay(0.05);
    this._chorusDly1.delayTime.value = 0.015;
    this._chorusDly2 = ctx.createDelay(0.05);
    this._chorusDly2.delayTime.value = 0.022;
    this._chorusWet  = ctx.createGain();
    this._chorusWet.gain.value = 0;

    this._chorusLFO.connect(this._chorusLFOG);
    this._chorusLFOG.connect(this._chorusDly1.delayTime);
    this._chorusLFOG.connect(this._chorusDly2.delayTime);
    this._chorusLFO.start();

    // ── Routing ────────────────────────────────────────────────────────────────
    // inputNode → filter → driveNode → dry → output
    //                                ↘ dly1 → chorusWet → output
    //                                ↘ dly2 → chorusWet → output
    this.inputNode.connect(this._filter);
    this._filter.connect(this._driveNode);
    this._driveNode.connect(outputNode);
    this._driveNode.connect(this._chorusDly1);
    this._driveNode.connect(this._chorusDly2);
    this._chorusDly1.connect(this._chorusWet);
    this._chorusDly2.connect(this._chorusWet);
    this._chorusWet.connect(outputNode);
  }

  setParam(name, value) {
    // Guardia diff — la stessa gia' presente in _setDriveCurve, estesa agli
    // altri parametri. SynthEngine.applyState chiama questa 5 volte per
    // ciascuno dei 3 oscillatori ad ogni movimento di qualunque knob,
    // riscrivendo quasi sempre valori identici. Filtrare su nome+valore basta:
    // a parita' dei due, le scritture prodotte sono le stesse. Nessun altro
    // writer tocca questi nodi, quindi la cache non puo' andare stale.
    const cache = (this._setParamCache ??= {});
    if (cache[name] === value) return;
    cache[name] = value;

    const now = this.ctx.currentTime;
    const ramp = (p, v) => p.setTargetAtTime(v, now, 0.045);

    if (name === "filterFreq") {
      // 0 = bypass (20kHz), 0-1 → logaritmico 200Hz-8000Hz
      const hz = value < 0.001 ? 20000 : 200 * Math.pow(40, value);
      ramp(this._filter.frequency, hz);
    } else if (name === "drive") {
      this._setDriveCurve(value);
    } else if (name === "chorusDepth") {
      ramp(this._chorusLFOG.gain, value * 0.008); // max 8ms sweep
      ramp(this._chorusWet.gain, value * 0.7);
    } else if (name === "chorusRate") {
      ramp(this._chorusLFO.frequency, 0.1 + value * 4); // 0.1-4.1 Hz
    }
  }

  _setDriveCurve(amount) {
    // Stessa guardia degli shaper di SynthEffects: SynthEngine.applyState
    // chiama setParam("drive") per OSC1/2/3 ad ogni movimento di knob, quindi
    // senza questa erano altre 3 riassegnazioni di curva (256 float l'una)
    // per evento, anche sui 202 preset che il drive non lo usano affatto.
    if (amount === this._driveAmount) return;
    this._driveAmount = amount;
    if (amount < 0.01) { this._driveNode.curve = null; return; }
    const N = 256;
    const curve = new Float32Array(N);
    const k = 1 + amount * 50;
    for (let i = 0; i < N; i++) {
      const x = (i * 2) / N - 1;
      curve[i] = Math.tanh(k * x) / Math.tanh(k);
    }
    this._driveNode.curve = curve;
  }

  destroy() {
    try { this._chorusLFO.stop(); } catch(e) {}
    [this.inputNode, this._filter, this._driveNode,
     this._chorusLFO, this._chorusLFOG,
     this._chorusDly1, this._chorusDly2, this._chorusWet
    ].forEach(n => { try { n.disconnect(); } catch(e) {} });
  }
}

export default SynthEffects;
