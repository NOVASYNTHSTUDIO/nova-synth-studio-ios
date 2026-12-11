/**
 * ============================================================
 *  NOVA  —  DrumEngine.js
 *  Batteria elettronica sintetizzata  (nessun sample esterno)
 *
 *  12 voci sintetizzate con Web Audio API:
 *    KICK   — sinusoide con pitch envelope + body noise
 *    SNARE  — noise BP filtrato + tone
 *    HIHAT_C — noise HP filtrato, brevissimo
 *    HIHAT_O — noise HP filtrato, decay lungo
 *    CLAP   — 3 burst noise sovrapposti
 *    TOM_H  — tom alto  (pitch sinusoide)
 *    TOM_M  — tom medio
 *    TOM_L  — tom basso
 *    RIM    — rimshot (noise corto + sine breve)
 *    COWBELL — 2 oscillatori metallici (stile 808)
 *    CYMBAL  — 6 oscillatori metallici + noise
 *    PERC   — percussione configurabile (pitch + decay)
 *
 *  API:
 *    trigger(drumId, velocity, time)    — suona un colpo
 *    setParam(drumId, param, value)     — tune/decay/volume per drum
 *    getParams(drumId)
 *    getDrumList()                      → [{ id, name, color }]
 *
 *  Pattern (storage per il Sequencer):
 *    patterns[bankIdx][step][drumId]  = 0 (off) | 1 (normal) | 2 (accent)
 *    getPattern(bank) / setPattern(bank, data) / clearPattern(bank)
 *
 *  Routing:
 *    ogni drum → drumGain[id] → masterDrumGain → AudioEngine.getFxInput() → FX chain → master
 * ============================================================
 */

import { DRUMS_META } from "../drumsMeta.js";

export const DRUMS = DRUMS_META;

// Parametri default per ogni drum (tune=Hz base, decay=sec, volume=0-1)
const DRUM_DEFAULTS = {
  KICK:    { tune: 60,   decay: 0.5,  volume: 0.9  },
  SNARE:   { tune: 220,  decay: 0.18, volume: 0.8  },
  HIHAT_C: { tune: 8000, decay: 0.04, volume: 0.7  },
  HIHAT_O: { tune: 8000, decay: 0.35, volume: 0.65 },
  CLAP:    { tune: 1400, decay: 0.14, volume: 0.75 },
  TOM_H:   { tune: 220,  decay: 0.22, volume: 0.75 },
  TOM_M:   { tune: 150,  decay: 0.28, volume: 0.75 },
  TOM_L:   { tune: 90,   decay: 0.38, volume: 0.75 },
  RIM:     { tune: 1200, decay: 0.06, volume: 0.65 },
  COWBELL: { tune: 562,  decay: 0.55, volume: 0.6  },
  CYMBAL:  { tune: 6000, decay: 0.9,  volume: 0.55 },
  PERC:    { tune: 400,  decay: 0.12, volume: 0.7  },
};

export const DRUM_KITS = {

  // ── ELECTRONIC (free) — drum machine moderna, pulita, house/pop ──────────────
  // Kick diretto e definito, hihat brillantissimi, snare secca con presenza
  "ELECTRONIC": {
    name: "ELECTRONIC",
    description: "TR-909 Style",
    free: true,
    params: {
      KICK:    { tune: 58,    decay: 0.44,  volume: 0.92 },
      SNARE:   { tune: 215,   decay: 0.16,  volume: 0.84 },
      HIHAT_C: { tune: 10000, decay: 0.026, volume: 0.74 },
      HIHAT_O: { tune: 10000, decay: 0.28,  volume: 0.70 },
      CLAP:    { tune: 1350,  decay: 0.14,  volume: 0.80 },
      TOM_H:   { tune: 255,   decay: 0.18,  volume: 0.80 },
      TOM_M:   { tune: 168,   decay: 0.23,  volume: 0.80 },
      TOM_L:   { tune: 98,    decay: 0.30,  volume: 0.80 },
      RIM:     { tune: 1550,  decay: 0.042, volume: 0.70 },
      COWBELL: { tune: 575,   decay: 0.44,  volume: 0.62 },
      CYMBAL:  { tune: 7500,  decay: 0.78,  volume: 0.58 },
      PERC:    { tune: 480,   decay: 0.09,  volume: 0.72 },
    }
  },

  // ── ANALOG (free) — drum machine analogica '70-'80, calore vintage ───────────
  // Kick profondo con lungo decay (808-style), hihat più scuri e morbidi,
  // snare calda/rotonda, tom con sustain lungo e coda naturale
  "ANALOG": {
    name: "ANALOG",
    description: "TR-808 Style",
    free: true,
    params: {
      KICK:    { tune: 36,   decay: 0.95,  volume: 0.96 },
      SNARE:   { tune: 162,  decay: 0.29,  volume: 0.84 },
      HIHAT_C: { tune: 6800, decay: 0.055, volume: 0.68 },
      HIHAT_O: { tune: 6800, decay: 0.65,  volume: 0.64 },
      CLAP:    { tune: 880,  decay: 0.30,  volume: 0.82 },
      TOM_H:   { tune: 185,  decay: 0.38,  volume: 0.80 },
      TOM_M:   { tune: 118,  decay: 0.50,  volume: 0.80 },
      TOM_L:   { tune: 65,   decay: 0.70,  volume: 0.82 },
      RIM:     { tune: 880,  decay: 0.10,  volume: 0.66 },
      COWBELL: { tune: 415,  decay: 0.95,  volume: 0.60 },
      CYMBAL:  { tune: 4800, decay: 1.45,  volume: 0.52 },
      PERC:    { tune: 310,  decay: 0.20,  volume: 0.70 },
    }
  },

  // ── HIP HOP (premium) — boom bap, sub-bass, lo-fi scuro ─────────────────────
  // Kick sub-basso con decay lunghissimo (massima profondità grave),
  // snare grassa e calda, hihat scuri (HPF basso = texture lo-fi),
  // tutti i decay più lunghi per feel "vinile/sporco"
  "HIPHOP": {
    name: "HIP HOP",
    description: "Boom Bap Style",
    free: false,
    params: {
      KICK:    { tune: 30,   decay: 1.05,  volume: 0.97 },
      SNARE:   { tune: 150,  decay: 0.34,  volume: 0.90 },
      HIHAT_C: { tune: 5000, decay: 0.022, volume: 0.66 },
      HIHAT_O: { tune: 5000, decay: 0.20,  volume: 0.62 },
      CLAP:    { tune: 950,  decay: 0.24,  volume: 0.88 },
      TOM_H:   { tune: 195,  decay: 0.35,  volume: 0.84 },
      TOM_M:   { tune: 125,  decay: 0.48,  volume: 0.84 },
      TOM_L:   { tune: 72,   decay: 0.68,  volume: 0.86 },
      RIM:     { tune: 1050, decay: 0.08,  volume: 0.72 },
      COWBELL: { tune: 430,  decay: 0.38,  volume: 0.54 },
      CYMBAL:  { tune: 4800, decay: 1.20,  volume: 0.50 },
      PERC:    { tune: 360,  decay: 0.18,  volume: 0.74 },
    }
  },

  // ── LATIN (premium) — conga/bongo/timbales, pitched & organic ────────────────
  // Il più diverso di tutti: tune altissimi su kick e snare li trasformano
  // in conga/bongo (il sweep del kick a 195Hz parte da ~680Hz = suono pitched),
  // tom molto acuti come bongos, cowbell alto e prominente, perc in primo piano
  "LATIN": {
    name: "LATIN",
    description: "Conga & Timbales",
    free: false,
    params: {
      KICK:    { tune: 195,  decay: 0.20,  volume: 0.90 },
      SNARE:   { tune: 360,  decay: 0.13,  volume: 0.84 },
      HIHAT_C: { tune: 8500, decay: 0.020, volume: 0.72 },
      HIHAT_O: { tune: 8500, decay: 0.22,  volume: 0.68 },
      CLAP:    { tune: 2000, decay: 0.09,  volume: 0.80 },
      TOM_H:   { tune: 390,  decay: 0.16,  volume: 0.86 },
      TOM_M:   { tune: 265,  decay: 0.22,  volume: 0.86 },
      TOM_L:   { tune: 178,  decay: 0.30,  volume: 0.88 },
      RIM:     { tune: 2200, decay: 0.038, volume: 0.82 },
      COWBELL: { tune: 850,  decay: 0.52,  volume: 0.78 },
      CYMBAL:  { tune: 5500, decay: 0.58,  volume: 0.56 },
      PERC:    { tune: 920,  decay: 0.14,  volume: 0.88 },
    }
  },

  // ── TECHNO (premium) — hard, industrial, club secco ──────────────────────────
  // Il più duro e diretto: decay cortissimi su tutto, hihat ultra-acuti e
  // brevissimi (quasi click), kick punchissimo ma non boomy, snare schioccante
  "TECHNO": {
    name: "TECHNO",
    description: "Hard & Industrial",
    free: false,
    params: {
      KICK:    { tune: 52,    decay: 0.28,  volume: 0.99 },
      SNARE:   { tune: 285,   decay: 0.10,  volume: 0.88 },
      HIHAT_C: { tune: 12500, decay: 0.011, volume: 0.78 },
      HIHAT_O: { tune: 11000, decay: 0.09,  volume: 0.72 },
      CLAP:    { tune: 1700,  decay: 0.09,  volume: 0.85 },
      TOM_H:   { tune: 270,   decay: 0.14,  volume: 0.84 },
      TOM_M:   { tune: 162,   decay: 0.19,  volume: 0.84 },
      TOM_L:   { tune: 88,    decay: 0.26,  volume: 0.86 },
      RIM:     { tune: 1900,  decay: 0.030, volume: 0.76 },
      COWBELL: { tune: 680,   decay: 0.28,  volume: 0.64 },
      CYMBAL:  { tune: 9500,  decay: 0.50,  volume: 0.58 },
      PERC:    { tune: 620,   decay: 0.055, volume: 0.78 },
    }
  },
};

// Numero di pattern bank e step per pattern. NUM_BANKS allineato al numero
// di banchi realmente selezionabili da UI (DrumPanel.jsx/SequencerPanel.jsx,
// entrambi 2×8 = 16): prima era 32, ma i banchi 16-31 non erano raggiungibili
// da nessun pulsante (dati morti, mai persi ma invisibili e inutilizzabili).
const NUM_BANKS  = 16;
const NUM_STEPS  = 32;

export class DrumEngine {
  /**
   * @param {AudioContext} ctx
   * @param {AudioNode}    destination — dove collegare il master drum gain
   */
  constructor(ctx, destination) {
    this.ctx  = ctx;
    this._dest = destination;

    // Master drum gain
    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 0.85;
    this.masterGain.connect(destination);

    // Gain per drum individuale (per mix in-pattern)
    this._drumGains  = {};
    this._drumParams = {};
    for (const d of DRUMS) {
      const g = ctx.createGain();
      g.gain.value = DRUM_DEFAULTS[d.id].volume;
      g.connect(this.masterGain);
      this._drumGains[d.id]  = g;
      this._drumParams[d.id] = { ...DRUM_DEFAULTS[d.id] };
    }

    // Noise buffer riutilizzabile (2 secondi di white noise)
    this._noiseBuf = this._makeNoiseBuf(2);

    // Pattern storage: [bank][step][drumId] = 0|1|2
    this._patterns = Array.from({ length: NUM_BANKS }, () =>
      Array.from({ length: NUM_STEPS }, () => {
        const step = {};
        DRUMS.forEach(d => { step[d.id] = 0; });
        return step;
      })
    );

    // Kit corrente
    this._currentKit = "ELECTRONIC";
    this.loadKit("ELECTRONIC");

    // Pattern di esempio nella bank 0
    this._initDefaultPattern();
  }

  // ─────────────────────────────────────────────────────────────────────────────
  //  NOISE BUFFER
  // ─────────────────────────────────────────────────────────────────────────────
  _makeNoiseBuf(seconds) {
    const len = Math.ceil(this.ctx.sampleRate * seconds);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d   = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  _noise(dest) {
    const n = this.ctx.createBufferSource();
    n.buffer = this._noiseBuf;
    n.loop   = true;
    n.connect(dest);
    return n;
  }

  // ─────────────────────────────────────────────────────────────────────────────
  //  ENVELOPE HELPER
  //  Crea un GainNode con attack+decay
  // ─────────────────────────────────────────────────────────────────────────────
  _env(dest, attack, decay, peakGain = 1, time) {
    const t   = time ?? this.ctx.currentTime;
    const g   = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peakGain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.001, t + attack + decay);
    g.connect(dest);
    setTimeout(() => { try { g.disconnect(); } catch(e) {} }, (attack + decay + 0.1) * 1000);
    return g;
  }

  // ─────────────────────────────────────────────────────────────────────────────
  //  TRIGGER — suona un colpo al tempo `time` (ctx.currentTime se omesso)
  // ─────────────────────────────────────────────────────────────────────────────
  trigger(drumId, velocity = 1, time) {
    const t   = time ?? this.ctx.currentTime;
    const vel = Math.max(0.01, Math.min(1, velocity));
    const p   = this._drumParams[drumId];
    const out = this._drumGains[drumId];
    if (!p || !out) return;

    switch(drumId) {
      case "KICK":    this._kick(p, vel, t, out);    break;
      case "SNARE":   this._snare(p, vel, t, out);   break;
      case "HIHAT_C": this._hihat(p, vel, t, out, false); break;
      case "HIHAT_O": this._hihat(p, vel, t, out, true);  break;
      case "CLAP":    this._clap(p, vel, t, out);    break;
      case "TOM_H":
      case "TOM_M":
      case "TOM_L":   this._tom(p, vel, t, out);     break;
      case "RIM":     this._rim(p, vel, t, out);     break;
      case "COWBELL": this._cowbell(p, vel, t, out); break;
      case "CYMBAL":  this._cymbal(p, vel, t, out);  break;
      case "PERC":    this._perc(p, vel, t, out);    break;
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  //  SINTESI INDIVIDUALE
  // ─────────────────────────────────────────────────────────────────────────────

  // ── KICK ──────────────────────────────────────────────────────────────────
  _kick(p, vel, t, out) {
    const A = this.ctx;
    const decay = p.decay;
    // Oscillatore con pitch envelope (808 style)
    const osc = A.createOscillator(); osc.type = "sine";
    const startFreq = p.tune * 3.5;
    const endFreq   = p.tune * 0.5;
    osc.frequency.setValueAtTime(startFreq, t);
    osc.frequency.exponentialRampToValueAtTime(endFreq, t + decay * 0.6);
    const env = this._env(out, 0.002, decay, vel * 0.95, t);
    osc.connect(env); osc.start(t); osc.stop(t + decay + 0.1);
    // Body noise (punch)
    const filt = A.createBiquadFilter(); filt.type = "lowpass"; filt.frequency.value = 180;
    const nEnv = this._env(out, 0.001, 0.06, vel * 0.3, t);
    const n = this._noise(filt); filt.connect(nEnv);
    n.start(t); n.stop(t + 0.1);
  }

  // ── SNARE ─────────────────────────────────────────────────────────────────
  _snare(p, vel, t, out) {
    const A = this.ctx;
    const decay = p.decay;
    // Tone component
    const osc = A.createOscillator(); osc.type = "triangle";
    osc.frequency.value = p.tune;
    osc.frequency.setValueAtTime(p.tune * 1.5, t);
    osc.frequency.exponentialRampToValueAtTime(p.tune * 0.8, t + 0.05);
    const tEnv = this._env(out, 0.001, decay * 0.6, vel * 0.4, t);
    osc.connect(tEnv); osc.start(t); osc.stop(t + decay + 0.1);
    // Snare wire noise
    const filt = A.createBiquadFilter(); filt.type = "bandpass";
    filt.frequency.value = p.tune * 5; filt.Q.value = 0.5;
    const nEnv = this._env(out, 0.001, decay, vel * 0.7, t);
    const n = this._noise(filt); filt.connect(nEnv);
    n.start(t); n.stop(t + decay + 0.1);
  }

  // ── HI-HAT ────────────────────────────────────────────────────────────────
  _hihat(p, vel, t, out, open) {
    const A = this.ctx;
    const decay = open ? p.decay : Math.min(p.decay, 0.055);
    const filt  = A.createBiquadFilter(); filt.type = "highpass";
    filt.frequency.value = p.tune;
    const env = this._env(out, 0.001, decay, vel * 0.8, t);
    const n = this._noise(filt); filt.connect(env);
    n.start(t); n.stop(t + decay + 0.1);
    // Metallic shimmer: 2 oscillatori altissimi
    if (open) {
      [p.tune * 1.3, p.tune * 1.8].forEach(freq => {
        const o = A.createOscillator(); o.type = "square"; o.frequency.value = freq;
        const eg = this._env(out, 0.001, decay * 0.4, vel * 0.08, t);
        o.connect(eg); o.start(t); o.stop(t + decay + 0.1);
      });
    }
  }

  // ── CLAP ─────────────────────────────────────────────────────────────────
  _clap(p, vel, t, out) {
    const A = this.ctx;
    const decay = p.decay;
    // 3 burst sovrapposti con micro-offset (simula più mani)
    [0, 0.010, 0.021].forEach((offset, i) => {
      const filt = A.createBiquadFilter(); filt.type = "bandpass";
      filt.frequency.value = p.tune; filt.Q.value = 0.7;
      const d = i < 2 ? 0.03 : decay;
      const e = this._env(out, 0.001, d, vel * (i < 2 ? 0.55 : 0.8), t + offset);
      const n = this._noise(filt); filt.connect(e);
      n.start(t + offset); n.stop(t + offset + d + 0.1);
    });
  }

  // ── TOM ──────────────────────────────────────────────────────────────────
  _tom(p, vel, t, out) {
    const A = this.ctx;
    const decay = p.decay;
    const osc = A.createOscillator(); osc.type = "sine";
    osc.frequency.setValueAtTime(p.tune * 1.8, t);
    osc.frequency.exponentialRampToValueAtTime(p.tune * 0.7, t + decay * 0.5);
    const env = this._env(out, 0.002, decay, vel * 0.9, t);
    osc.connect(env); osc.start(t); osc.stop(t + decay + 0.1);
    // Noise body
    const filt = A.createBiquadFilter(); filt.type = "lowpass"; filt.frequency.value = p.tune * 4;
    const nEnv = this._env(out, 0.001, decay * 0.3, vel * 0.2, t);
    const n = this._noise(filt); filt.connect(nEnv);
    n.start(t); n.stop(t + decay + 0.1);
  }

  // ── RIM ──────────────────────────────────────────────────────────────────
  _rim(p, vel, t, out) {
    const A = this.ctx;
    const decay = p.decay;
    // Noise corto highpass
    const filt = A.createBiquadFilter(); filt.type = "highpass"; filt.frequency.value = p.tune;
    const nEnv = this._env(out, 0.001, decay, vel * 0.5, t);
    const n = this._noise(filt); filt.connect(nEnv);
    n.start(t); n.stop(t + decay + 0.1);
    // Click tonale
    const osc = A.createOscillator(); osc.type = "sine"; osc.frequency.value = p.tune * 0.8;
    const oEnv = this._env(out, 0.001, 0.02, vel * 0.4, t);
    osc.connect(oEnv); osc.start(t); osc.stop(t + 0.08);
  }

  // ── COWBELL (stile 808) ───────────────────────────────────────────────────
  _cowbell(p, vel, t, out) {
    const A = this.ctx;
    const decay = p.decay;
    // Due oscillatori distonici
    const freqs = [p.tune, p.tune * 1.507];
    freqs.forEach(freq => {
      const osc = A.createOscillator(); osc.type = "square"; osc.frequency.value = freq;
      const filt = A.createBiquadFilter(); filt.type = "bandpass";
      filt.frequency.value = freq * 2; filt.Q.value = 1.5;
      const env = this._env(out, 0.001, decay, vel * 0.45, t);
      osc.connect(filt); filt.connect(env);
      osc.start(t); osc.stop(t + decay + 0.1);
    });
  }

  // ── CYMBAL ───────────────────────────────────────────────────────────────
  _cymbal(p, vel, t, out) {
    const A = this.ctx;
    const decay = p.decay;
    // 6 oscillatori con rapporti metallici (simile al BD808 cymbal)
    const ratios = [1, 1.483, 1.932, 2.546, 2.734, 3.583];
    ratios.forEach(r => {
      const osc = A.createOscillator(); osc.type = "square"; osc.frequency.value = p.tune * r;
      const filt = A.createBiquadFilter(); filt.type = "highpass"; filt.frequency.value = p.tune * 0.8;
      const env = this._env(out, 0.001, decay, vel * 0.15, t);
      osc.connect(filt); filt.connect(env);
      osc.start(t); osc.stop(t + decay + 0.1);
    });
    // Noise layer
    const hpf = A.createBiquadFilter(); hpf.type = "highpass"; hpf.frequency.value = p.tune * 0.5;
    const nEnv = this._env(out, 0.001, decay * 0.5, vel * 0.25, t);
    const n = this._noise(hpf); hpf.connect(nEnv);
    n.start(t); n.stop(t + decay + 0.1);
  }

  // ── PERC ─────────────────────────────────────────────────────────────────
  _perc(p, vel, t, out) {
    const A = this.ctx;
    const decay = p.decay;
    const osc = A.createOscillator(); osc.type = "sine";
    osc.frequency.setValueAtTime(p.tune * 2, t);
    osc.frequency.exponentialRampToValueAtTime(p.tune, t + decay * 0.3);
    const env = this._env(out, 0.001, decay, vel * 0.8, t);
    osc.connect(env); osc.start(t); osc.stop(t + decay + 0.1);
  }

  // ─────────────────────────────────────────────────────────────────────────────
  //  PARAMETRI PER DRUM
  // ─────────────────────────────────────────────────────────────────────────────
  setParam(drumId, param, value) {
    if (!this._drumParams[drumId]) return;
    this._drumParams[drumId][param] = value;
    // volume → aggiorna gain node direttamente
    if (param === "volume") {
      this._drumGains[drumId].gain.setTargetAtTime(value, this.ctx.currentTime, 0.02);
    }
  }

  getParam(drumId, param) {
    return this._drumParams[drumId]?.[param];
  }

  getParams(drumId) {
    return { ...this._drumParams[drumId] };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  //  PATTERN STORAGE
  // ─────────────────────────────────────────────────────────────────────────────
  getPattern(bank = 0) {
    return this._patterns[bank];
  }

  setPattern(bank, data) {
    this._patterns[bank] = data;
  }

  setStep(bank, step, drumId, value) {
    this._patterns[bank][step][drumId] = value;  // 0|1|2
  }

  getStep(bank, step, drumId) {
    return this._patterns[bank]?.[step]?.[drumId] ?? 0;
  }

  toggleStep(bank, step, drumId) {
    const cur = this.getStep(bank, step, drumId);
    const next = cur === 0 ? 1 : cur === 1 ? 2 : 0;
    this.setStep(bank, step, drumId, next);
    return next;
  }

  clearPattern(bank) {
    this._patterns[bank] = Array.from({ length: NUM_STEPS }, () => {
      const s = {};
      DRUMS.forEach(d => { s[d.id] = 0; });
      return s;
    });
  }

  copyPattern(fromBank, toBank) {
    this._patterns[toBank] = this._patterns[fromBank].map(step => ({ ...step }));
  }

  // Serializza / deserializza per il salvataggio
  exportPatterns() { return JSON.stringify(this._patterns); }
  importPatterns(json) {
    try {
      const parsed = JSON.parse(json);
      // Backup precedenti a NUM_BANKS=16 potevano avere fino a 32 slot (i
      // banchi 16-31 erano comunque irraggiungibili da UI): tronca invece di
      // rompere il caricamento o mantenere slot che l'utente non può vedere.
      this._patterns = Array.isArray(parsed) ? parsed.slice(0, NUM_BANKS) : parsed;
    } catch(e) { console.warn("DrumEngine: importPatterns failed", e); }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  //  UTILITY
  // ─────────────────────────────────────────────────────────────────────────────
  loadKit(kitName) {
    const kit = DRUM_KITS[kitName];
    if (!kit) return false;
    for (const [drumId, params] of Object.entries(kit.params)) {
      for (const [param, value] of Object.entries(params)) {
        this.setParam(drumId, param, value);
      }
    }
    this._currentKit = kitName;
    return true;
  }

  getCurrentKit() { return this._currentKit || "ELECTRONIC"; }

  getDrumList() { return DRUMS; }
  setMasterVolume(v) { this.masterGain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02); }

  // Pattern demo nella bank 0
  _initDefaultPattern() {
    const b = 0;
    // Kick su step 0, 4, 8, 12
    [0, 4, 8, 12].forEach(s => this.setStep(b, s, "KICK", 1));
    this.setStep(b, 0, "KICK", 2); // accent su step 0
    // Snare su 4 e 12
    [4, 12].forEach(s => this.setStep(b, s, "SNARE", 1));
    // HH chiuso su tutti i pari
    [0,2,4,6,8,10,12,14].forEach(s => this.setStep(b, s, "HIHAT_C", 1));
    // HH aperto su step 6
    this.setStep(b, 6, "HIHAT_O", 1);
  }

  destroy() {
    try { this.masterGain.disconnect(); } catch(e) {}
  }
}

export default DrumEngine;
