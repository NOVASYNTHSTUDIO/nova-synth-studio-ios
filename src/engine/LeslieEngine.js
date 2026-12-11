// Phasing — questo effetto è rinominato "Phasing" nella UI
//
// Doppio rotore indipendente, come un Leslie fisico:
//  - HORN (alti): rotore piccolo/leggero, gira veloce, inerzia bassa (accelera/decelera in ~1-2s)
//  - DRUM (bassi): rotore/baffle grande/pesante, gira lento, inerzia alta (accelera/decelera in ~4-6s)
// Un crossover (LP+HP Linkwitz-Riley a 4 poli, somma piatta) divide il segnale tra i due rami.
// Ogni ramo ha il proprio pitch-LFO (Doppler via delay modulato) e pan-LFO. Le velocità di
// HORN e DRUM non sono mai multiple esatte l'una dell'altra, quindi la loro fase relativa
// deriva continuamente nel tempo — è questo drift a dare lo "swirl" caratteristico.

const HORN_RATE_HZ = [0, 1.0, 11];    // OFF / SLOW / FAST — rotore alti
const DRUM_RATE_HZ = [0, 0.68, 4.7];  // OFF / SLOW / FAST — rotore bassi, sempre più lento dell'horn

const HORN_TC_FAST = 0.4;   // rotore leggero: swoosh breve verso FAST (~1-2s)
const HORN_TC_OTHER = 0.6;  // swoosh breve verso SLOW/OFF
const DRUM_TC_FAST = 1.4;   // rotore pesante: swoosh lungo verso FAST (~4-6s, più inerzia)
const DRUM_TC_OTHER = 1.8;  // swoosh lungo verso SLOW/OFF

// Target Doppler in cent di picco (unità percettiva) — NON un delay fisso in ms:
// lo shift di pitch di una delay-line modulata dipende da depth_sec × 2π × rate_Hz,
// quindi la stessa depth in ms produce cent diversi a rate diversi (bug storico:
// 2.2ms/0.9ms a 6.7Hz davano ~154/56 cent, un'ottava di sirena). La depth in secondi
// va sempre ricavata dal target in cent e dal rate corrente, mai scritta a mano.
const HORN_PITCH_TARGET_CENTS = 5; // horn: Doppler più marcato
const DRUM_PITCH_TARGET_CENTS = 3; // drum: Doppler più contenuto

const HORN_PAN_DEPTH = 0.85; // pan più rapido ma leggermente meno estremo
const DRUM_PAN_DEPTH = 1.0;  // pan più lento ma con ampiezza più larga

const CROSSOVER_FREQ_DEFAULT = 800; // Hz, regolabile via setCrossover()

// depth_sec = ratio_dev(target_cents) / (2π × rate_Hz) — vedi commento sopra
function centsToDelayDepthSec(cents, rateHz) {
  if (rateHz <= 0) return 0;
  const ratioDev = Math.pow(2, cents / 1200) - 1;
  return ratioDev / (2 * Math.PI * rateHz);
}

export class LeslieEngine {
  constructor(ctx) {
    this.ctx    = ctx;
    this.mode   = 0;
    this._depth = 0.7;
    this._hornPitchTargetCents = HORN_PITCH_TARGET_CENTS;
    this._drumPitchTargetCents = DRUM_PITCH_TARGET_CENTS;

    this.inputNode  = ctx.createGain();
    this.outputNode = ctx.createGain();

    // ── Crossover Linkwitz-Riley 4° ordine (2 biquad in serie per ramo) ──────
    // Stessa frequenza/Q su entrambi i rami: la somma LP+HP resta piatta in
    // ampiezza attorno al punto di taglio (nessun buco percepibile).
    this._xoverLP1 = ctx.createBiquadFilter();
    this._xoverLP2 = ctx.createBiquadFilter();
    this._xoverHP1 = ctx.createBiquadFilter();
    this._xoverHP2 = ctx.createBiquadFilter();
    for (const f of [this._xoverLP1, this._xoverLP2]) { f.type = "lowpass";  f.Q.value = 0.7071; f.frequency.value = CROSSOVER_FREQ_DEFAULT; }
    for (const f of [this._xoverHP1, this._xoverHP2]) { f.type = "highpass"; f.Q.value = 0.7071; f.frequency.value = CROSSOVER_FREQ_DEFAULT; }
    this._xoverLP1.connect(this._xoverLP2); // → ramo DRUM
    this._xoverHP1.connect(this._xoverHP2); // → ramo HORN
    this.inputNode.connect(this._xoverLP1);
    this.inputNode.connect(this._xoverHP1);

    // ── Ramo HORN (rotore veloce, alti) ──────────────────────────────────────
    this._hornDelay   = ctx.createDelay(0.02);
    this._hornDelay.delayTime.value = 0.006;
    this._hornPanner  = ctx.createStereoPanner();
    this._hornGain    = ctx.createGain();

    this._hornPitchLFO   = ctx.createOscillator();
    this._hornPitchDepth = ctx.createGain();
    this._hornPitchLFO.type = "sine";
    this._hornPitchLFO.frequency.value = 0;
    this._hornPitchDepth.gain.value = 0;
    this._hornPitchLFO.connect(this._hornPitchDepth);
    this._hornPitchDepth.connect(this._hornDelay.delayTime);

    this._hornPanLFO   = ctx.createOscillator();
    this._hornPanDepth = ctx.createGain();
    this._hornPanLFO.type = "sine";
    this._hornPanLFO.frequency.value = 0;
    this._hornPanDepth.gain.value = 0;
    this._hornPanLFO.connect(this._hornPanDepth);
    this._hornPanDepth.connect(this._hornPanner.pan);

    this._xoverHP2.connect(this._hornDelay);
    this._hornDelay.connect(this._hornPanner);
    this._hornPanner.connect(this._hornGain);
    this._hornGain.connect(this.outputNode);

    // ── Ramo DRUM (rotore lento, bassi) ──────────────────────────────────────
    this._drumDelay  = ctx.createDelay(0.02);
    this._drumDelay.delayTime.value = 0.004;
    this._drumPanner = ctx.createStereoPanner();
    this._drumGain   = ctx.createGain();

    this._drumPitchLFO   = ctx.createOscillator();
    this._drumPitchDepth = ctx.createGain();
    this._drumPitchLFO.type = "sine";
    this._drumPitchLFO.frequency.value = 0;
    this._drumPitchDepth.gain.value = 0;
    this._drumPitchLFO.connect(this._drumPitchDepth);
    this._drumPitchDepth.connect(this._drumDelay.delayTime);

    this._drumPanLFO   = ctx.createOscillator();
    this._drumPanDepth = ctx.createGain();
    this._drumPanLFO.type = "sine";
    this._drumPanLFO.frequency.value = 0;
    this._drumPanDepth.gain.value = 0;
    this._drumPanLFO.connect(this._drumPanDepth);
    this._drumPanDepth.connect(this._drumPanner.pan);

    this._xoverLP2.connect(this._drumDelay);
    this._drumDelay.connect(this._drumPanner);
    this._drumPanner.connect(this._drumGain);
    this._drumGain.connect(this.outputNode);

    this._hornPitchLFO.start();
    this._hornPanLFO.start();
    this._drumPitchLFO.start();
    this._drumPanLFO.start();
  }

  _apply() {
    const now = this.ctx.currentTime;

    const hornRate = HORN_RATE_HZ[this.mode] ?? 0;
    const drumRate = DRUM_RATE_HZ[this.mode] ?? 0;
    const hornTC = this.mode === 2 ? HORN_TC_FAST : HORN_TC_OTHER;
    const drumTC = this.mode === 2 ? DRUM_TC_FAST : DRUM_TC_OTHER;
    const depthMul = this.mode === 0 ? 0 : this._depth;

    // Depth del delay Doppler ricavata dal target in cent e dal rate *target* corrente
    // (mai un ms fisso — vedi centsToDelayDepthSec) così lo shift percepito resta
    // costante in cent qualunque sia la velocità del rotore.
    const hornPitchDepthSec = centsToDelayDepthSec(this._hornPitchTargetCents, hornRate);
    const drumPitchDepthSec = centsToDelayDepthSec(this._drumPitchTargetCents, drumRate);

    // Rate del pan leggermente diverso da quello del pitch, e rate di HORN/DRUM
    // mai multipli esatti tra loro: la fase relativa deriva sempre, non si sincronizza mai.
    this._hornPitchLFO.frequency.setTargetAtTime(hornRate,        now, hornTC);
    this._hornPanLFO.frequency.setTargetAtTime(hornRate * 1.02,   now, hornTC);
    this._hornPitchDepth.gain.setTargetAtTime(depthMul * hornPitchDepthSec, now, hornTC);
    this._hornPanDepth.gain.setTargetAtTime(depthMul * HORN_PAN_DEPTH,      now, hornTC);

    this._drumPitchLFO.frequency.setTargetAtTime(drumRate,        now, drumTC);
    this._drumPanLFO.frequency.setTargetAtTime(drumRate * 0.97,   now, drumTC);
    this._drumPitchDepth.gain.setTargetAtTime(depthMul * drumPitchDepthSec, now, drumTC);
    this._drumPanDepth.gain.setTargetAtTime(depthMul * DRUM_PAN_DEPTH,      now, drumTC);
  }

  setMode(mode)   { this.mode   = Math.max(0, Math.min(2, mode));  this._apply(); }
  setDepth(depth) { this._depth = Math.max(0, Math.min(1, depth)); this._apply(); }
  getMode()       { return this.mode; }

  // Ritara il target di Doppler in cent (unità percettiva) invece che in ms grezzi —
  // la depth in secondi viene sempre ricalcolata da qui, mai scritta a mano altrove.
  setPitchDepthCents(cents, rotor = "both") {
    const c = Math.max(0, cents);
    if (rotor === "horn" || rotor === "both") this._hornPitchTargetCents = c;
    if (rotor === "drum" || rotor === "both") this._drumPitchTargetCents = c;
    this._apply();
  }

  setCrossover(freq) {
    const f = Math.max(100, Math.min(8000, freq));
    const now = this.ctx.currentTime;
    for (const filt of [this._xoverLP1, this._xoverLP2, this._xoverHP1, this._xoverHP2]) {
      filt.frequency.setTargetAtTime(f, now, 0.02);
    }
  }

  destroy() {
    for (const lfo of [this._hornPitchLFO, this._hornPanLFO, this._drumPitchLFO, this._drumPanLFO]) {
      try { lfo.stop(); lfo.disconnect(); } catch (e) {}
    }
  }
}

export default LeslieEngine;
