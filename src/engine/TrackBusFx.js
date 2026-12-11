/**
 * NOVA — TrackBusFx.js
 * Bus FX indipendente di UNA traccia del sequencer: EQ 3 bande in serie +
 * 6 effetti send-based (Chorus, Reverb, Shimmer, Phaser, Granular Freeze,
 * Formant) con topologie e formule speculari alle istanze live di
 * SynthEffects, ma pilotate SOLO dallo state di traccia — un cambio preset
 * sul pannello SYNTH non tocca più il suono delle tracce in esecuzione,
 * e viceversa.
 *
 * Routing: trackPan[t] → inputNode (eqLow→eqMid→eqHigh→postEq)
 *   postEq → dryDest  (SynthEffects.softSatInG: stadio master condiviso
 *                      softSat → Leslie trem/vib → masterGain, fuori scope)
 *   postEq → 6 send   (permanenti; a gain 0 portano silenzio)
 *   terminale di ogni effetto → wetDest (SynthEffects.masterGain) SOLO
 *   attraverso l'arco gated qui sotto.
 *
 * Gating CPU (pull model, stesso principio di _gateTrackFx in AudioEngine:
 * un ramo senza percorso verso una destinazione non viene renderizzato,
 * LFO e loop di feedback inclusi). Due regimi:
 *  - code corte (chorus/shimmer/phaser/formant): state machine a conteggio
 *    note 0=OFF / 1=ON / 2=DRAIN (una nota di grazia col wet già a 0),
 *    identica agli insert per-traccia;
 *  - code lunghe (reverb/granular): DRAIN a TEMPO — il disconnect scatta
 *    solo dopo il t60 stimato della coda (stesse formule del feedback
 *    programmato) + margine per il release che ancora alimenta il send.
 *    Un conteggio note qui taglierebbe la coda a metà sui tempi veloci.
 */
import { knobToDb } from "./SynthPresets.js";
import { REVERB_TYPE_PROFILES, SOFTSAT_HEADROOM } from "./SynthEffects.js";

// Frequenze F1/F2/F3 per vocale [A, E, I, O, U] — stessa tabella del live.
const FORMANT_TABLE = [
  [800,  1200, 2500], // A
  [400,  2300, 2700], // E
  [300,  2700, 3200], // I
  [500,   700, 2500], // O
  [300,   800, 2300], // U
];

export class TrackBusFx {
  /**
   * @param {AudioContext} ctx
   * @param {{dryDest: AudioNode, wetDest: AudioNode}} dests
   */
  constructor(ctx, { dryDest, wetDest }) {
    this.ctx = ctx;
    this._wetDest = wetDest;
    // code corte: 0=OFF (arco assente), 1=ON, 2=DRAIN (grazia + dwell minimo)
    this._gates = { chorus: 0, shimmer: 0, phaser: 0, formant: 0 };
    this._gateDrainAt = { chorus: 0, shimmer: 0, phaser: 0, formant: 0 }; // ingresso in DRAIN (ctx.currentTime)
    // code lunghe: on = arco presente; timer = disconnect pendente a fine coda
    this._longGates = {
      reverb:   { on: false, timer: null },
      granular: { on: false, timer: null },
    };
    this._build(ctx, dryDest);
  }

  get inputNode() { return this.eqLow; }

  _build(A, dryDest) {
    // ── EQ 3 bande in serie (stessi tipi/frequenze del live) ────────────────
    this.eqLow  = A.createBiquadFilter(); this.eqLow.type  = "lowshelf";  this.eqLow.frequency.value  = 250;
    this.eqMid  = A.createBiquadFilter(); this.eqMid.type  = "peaking";   this.eqMid.frequency.value  = 1000; this.eqMid.Q.value = 1;
    this.eqHigh = A.createBiquadFilter(); this.eqHigh.type = "highshelf"; this.eqHigh.frequency.value = 4000;
    this.eqLow.gain.value  = 0;
    this.eqMid.gain.value  = 0;
    this.eqHigh.gain.value = 0;
    // Stesso trim di headroom di SynthEffects.preFX: postEq è il gemello per la
    // traccia (alimenta dryDest + i 6 send), quindi qui la traccia scende della
    // stessa quantità del live e il makeup finale (outputMakeup, a valle di
    // masterGain) la recupera insieme a tutto il resto. Senza questo la traccia
    // resterebbe 6× più alta del live.
    this.postEq = A.createGain(); this.postEq.gain.value = 1 / SOFTSAT_HEADROOM; // punto di send

    this.eqLow.connect(this.eqMid);
    this.eqMid.connect(this.eqHigh);
    this.eqHigh.connect(this.postEq);
    this.postEq.connect(dryDest);

    // ── Chorus ───────────────────────────────────────────────────────────────
    this.chorusDelay = A.createDelay(0.05); this.chorusDelay.delayTime.value = 0.003;
    this.chorusLFO   = A.createOscillator(); this.chorusLFO.frequency.value = 0.5;
    this.chorusLFOG  = A.createGain(); this.chorusLFOG.gain.value = 0.002;
    this.chorusSend  = A.createGain(); this.chorusSend.gain.value = 0;
    this.chorusWet   = A.createGain(); this.chorusWet.gain.value  = 0;
    this.chorusLFO.connect(this.chorusLFOG); this.chorusLFOG.connect(this.chorusDelay.delayTime); this.chorusLFO.start();
    this.postEq.connect(this.chorusSend);
    this.chorusSend.connect(this.chorusDelay);
    this.chorusDelay.connect(this.chorusWet);
    // chorusWet → wetDest: arco gated

    // ── Plate Reverb (2 Allpass + 4 Comb con feedback, come il live) ─────────
    this.reverbSend   = A.createGain(); this.reverbSend.gain.value = 0;
    this.reverbWet    = A.createGain(); this.reverbWet.gain.value  = 0;
    this.reverbPreDly = A.createDelay(0.5); this.reverbPreDly.delayTime.value = 0.02;
    const combTimes = [0.0297, 0.0371, 0.0411, 0.0437];
    const combMix   = A.createGain(); combMix.gain.value = 0.35;
    this._combFBs = [];
    this._combDelays = [];
    this._combBaseTimes = combTimes;
    for (let i = 0; i < 4; i++) {
      const d  = A.createDelay(0.5); d.delayTime.value = combTimes[i];
      const fb = A.createGain(); fb.gain.value = 0.50;
      d.connect(fb); fb.connect(d);
      this.reverbPreDly.connect(d);
      d.connect(combMix);
      this._combDelays.push(d);
      this._combFBs.push(fb);
    }
    const ap1 = A.createBiquadFilter(); ap1.type = "allpass"; ap1.frequency.value = 2400; ap1.Q.value = 1;
    const ap2 = A.createBiquadFilter(); ap2.type = "allpass"; ap2.frequency.value = 5800; ap2.Q.value = 1;
    this.reverbDamp = A.createBiquadFilter();
    this.reverbDamp.type = "lowpass";
    this.reverbDamp.frequency.value = 9000;
    combMix.connect(ap1); ap1.connect(ap2); ap2.connect(this.reverbDamp);
    this.reverbDamp.connect(this.reverbWet);
    this.reverbLimiter = A.createDynamicsCompressor();
    this.reverbLimiter.threshold.value = -12;
    this.reverbLimiter.knee.value      = 6;
    this.reverbLimiter.ratio.value     = 15;
    this.reverbLimiter.attack.value    = 0.001;
    this.reverbLimiter.release.value   = 0.1;
    this.postEq.connect(this.reverbSend);
    this.reverbSend.connect(this.reverbPreDly);
    this.reverbWet.connect(this.reverbLimiter);
    this._allpass = [ap1, ap2];
    // reverbLimiter → wetDest: arco gated

    // ── Shimmer Reverb (3 delay paralleli in avanti, no feedback) ────────────
    this.shimmerSend = A.createGain(); this.shimmerSend.gain.value = 0;
    this.shimmerWet  = A.createGain(); this.shimmerWet.gain.value  = 0;
    this.shimmerDly1 = A.createDelay(2.0); this.shimmerDly1.delayTime.value = 0.08;
    this.shimmerDly2 = A.createDelay(2.0); this.shimmerDly2.delayTime.value = 0.13;
    this.shimmerDly3 = A.createDelay(2.0); this.shimmerDly3.delayTime.value = 0.21;
    this.shimmerFilter = A.createBiquadFilter();
    this.shimmerFilter.type            = "lowpass";
    this.shimmerFilter.frequency.value = 3500;
    this.shimmerLimiter = A.createDynamicsCompressor();
    this.shimmerLimiter.threshold.value = -12;
    this.shimmerLimiter.knee.value      = 6;
    this.shimmerLimiter.ratio.value     = 10;
    this.shimmerLimiter.attack.value    = 0.003;
    this.shimmerLimiter.release.value   = 0.15;
    this.postEq.connect(this.shimmerSend);
    this.shimmerSend.connect(this.shimmerDly1);
    this.shimmerSend.connect(this.shimmerDly2);
    this.shimmerSend.connect(this.shimmerDly3);
    this.shimmerDly1.connect(this.shimmerFilter);
    this.shimmerDly2.connect(this.shimmerFilter);
    this.shimmerDly3.connect(this.shimmerFilter);
    this.shimmerFilter.connect(this.shimmerWet);
    this.shimmerWet.connect(this.shimmerLimiter);
    // shimmerLimiter → wetDest: arco gated

    // ── Phaser (6 allpass in cascata + LFO; FB via delay 3ms) ────────────────
    // Il delay nel loop di feedback è OBBLIGATORIO: la spec Web Audio muta
    // qualsiasi ciclo del grafo privo di DelayNode (v. commento SynthEffects).
    this.phaserSend  = A.createGain(); this.phaserSend.gain.value = 0;
    this.phaserWet   = A.createGain(); this.phaserWet.gain.value  = 0;
    this.phaserFB    = A.createGain(); this.phaserFB.gain.value   = 0;
    this.phaserInput = A.createGain(); this.phaserInput.gain.value = 1;
    this.phaserFBDelay = A.createDelay(0.01); this.phaserFBDelay.delayTime.value = 0.003;
    this.phaserLFO   = A.createOscillator(); this.phaserLFO.frequency.value = 0.5;
    this.phaserLFOG  = A.createGain(); this.phaserLFOG.gain.value = 0;
    this._phaserStages = [];
    let phNode = this.phaserInput;
    [300, 550, 900, 1400, 2100, 3200].forEach(f => {
      const ap = A.createBiquadFilter(); ap.type = "allpass"; ap.frequency.value = f; ap.Q.value = 0.7;
      this.phaserLFOG.connect(ap.frequency);
      phNode.connect(ap);
      phNode = ap;
      this._phaserStages.push(ap);
    });
    this.phaserLFO.connect(this.phaserLFOG);
    this.phaserLFO.start();
    this.postEq.connect(this.phaserSend);
    this.phaserSend.connect(this.phaserInput);
    phNode.connect(this.phaserWet);
    phNode.connect(this.phaserFB);
    this.phaserFB.connect(this.phaserFBDelay);
    this.phaserFBDelay.connect(this.phaserInput);
    // phaserWet → wetDest: arco gated

    // ── Granular Freeze (4 loop di delay sfasati, lowpass in-loop) ───────────
    this.granSend = A.createGain(); this.granSend.gain.value = 0;
    this.granWet  = A.createGain(); this.granWet.gain.value  = 0;
    this.granLimiter = A.createDynamicsCompressor();
    this.granLimiter.threshold.value = -6;
    this.granLimiter.knee.value      = 3;
    this.granLimiter.ratio.value     = 20;
    this.granLimiter.attack.value    = 0.001;
    this.granLimiter.release.value   = 0.1;
    this._granLoops = [];
    const granTimes = [0.08, 0.13, 0.19, 0.27];
    for (let i = 0; i < 4; i++) {
      const d  = A.createDelay(2.0); d.delayTime.value = granTimes[i];
      const fb = A.createGain();     fb.gain.value     = 0.55;
      const g  = A.createGain();     g.gain.value      = 0.7;
      const lp = A.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 2500;
      this.granSend.connect(d);
      d.connect(lp); lp.connect(fb); fb.connect(d);
      d.connect(g);  g.connect(this.granWet);
      this._granLoops.push({ d, fb, g, lp });
    }
    this.postEq.connect(this.granSend);
    this.granWet.connect(this.granLimiter);
    // granLimiter → wetDest: arco gated

    // ── Formant Filter (3 bandpass paralleli sulle formanti vocali) ──────────
    this.formantSend = A.createGain(); this.formantSend.gain.value = 0;
    this.formantWet  = A.createGain(); this.formantWet.gain.value  = 0;
    this._formants = [];
    for (let i = 0; i < 3; i++) {
      const bp = A.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = FORMANT_TABLE[0][i]; // default vocale "A"
      bp.Q.value = 8;
      const g = A.createGain(); g.gain.value = [1, 0.7, 0.4][i];
      this.formantSend.connect(bp);
      bp.connect(g);
      g.connect(this.formantWet);
      this._formants.push({ bp, g });
    }
    this.postEq.connect(this.formantSend);
    // formantWet → wetDest: arco gated
  }

  // Stessa state machine di AudioEngine._gateTrackFx (il DRAIN tiene l'arco
  // una chiamata in più così le code brevi decadono col wet già rampato a 0),
  // più un dwell minimo di 200ms in DRAIN: con gli update live
  // (AudioEngine.updateTrackFxLive) due chiamate a mix 0 possono distare
  // ~20ms — troppo poco perché il wet (TC 0.045) sia davvero sceso, e il
  // disconnect produrrebbe un click. A 200ms il residuo è ~1.2% (−38dB);
  // sul percorso note-driven il disconnect slitta al più di 1-2 note.
  _gateShort(key, node, active) {
    const cur = this._gates[key] ?? 0;
    if (active) {
      if (cur === 0) node.connect(this._wetDest);
      this._gates[key] = 1;
    } else if (cur === 1) {
      this._gates[key] = 2;
      this._gateDrainAt[key] = this.ctx.currentTime;
    } else if (cur === 2) {
      if (this.ctx.currentTime - this._gateDrainAt[key] < 0.2) return; // resta in DRAIN
      node.disconnect(this._wetDest);
      this._gates[key] = 0;
    }
  }

  // DRAIN a tempo per code lunghe: il timer parte al PRIMO mix==0 dopo ON
  // (l'ingresso al send è cessato lì: le note successive a mix 0 non
  // rimandano la fine della coda) e viene cancellato se il mix risale.
  // tailSec = t60 stimato + margine release; `when` può essere fino a 100ms
  // nel futuro (lookahead sequencer), quindi il delay è ancorato a
  // ctx.currentTime come in scheduleGateOff (SynthEngine).
  _gateLong(key, node, active, tailSec, when) {
    const g = this._longGates[key];
    if (active) {
      if (g.timer) { clearTimeout(g.timer); g.timer = null; }
      if (!g.on) { node.connect(this._wetDest); g.on = true; }
    } else if (g.on && !g.timer) {
      const delayMs = Math.max(0, (when - this.ctx.currentTime) + tailSec) * 1000;
      g.timer = setTimeout(() => {
        try { node.disconnect(this._wetDest); } catch (e) {}
        g.on = false;
        g.timer = null;
      }, delayMs);
    }
  }

  // Applica lo state di TRACCIA (stesse chiavi e formule del live in
  // SynthEffects.applyState, senza i rami *Cycle: l'automazione ciclica è
  // una feature del ticker del pannello live). Chiamata ad ogni nota da
  // AudioEngine.trackNoteOn, come le altre _applyTrack*State.
  applyState(state, when) {
    const st  = state ?? {};
    const now = when ?? this.ctx.currentTime;
    const ramp = (param, val, t = 0.045) => param.setTargetAtTime(val, now, t);

    // ── EQ (default 0.5 = 0dB, neutro se il preset di traccia non la setta) ──
    ramp(this.eqLow.gain,  knobToDb(st.eqLow  ?? 0.5));
    ramp(this.eqMid.gain,  knobToDb(st.eqMid  ?? 0.5));
    ramp(this.eqHigh.gain, knobToDb(st.eqHigh ?? 0.5));

    // ── Chorus ───────────────────────────────────────────────────────────────
    const chMix = st.chorus ?? 0;
    ramp(this.chorusSend.gain, chMix);
    ramp(this.chorusWet.gain,  chMix);
    this.chorusLFO.frequency.value = st.chorusRate ?? 0.5;
    ramp(this.chorusLFOG.gain, (st.chorusDepth ?? 0) * 0.005);
    this._gateShort("chorus", this.chorusWet, chMix > 0);

    // ── Reverb (Plate/BigPlate/Hall/Room) ────────────────────────────────────
    const rvMix   = st.reverbMix ?? 0;
    const rvDecay = st.reverbDecay ?? 0.6;
    const rvType  = st.reverbType ?? "plate";
    ramp(this.reverbSend.gain, rvMix);
    ramp(this.reverbWet.gain,  rvMix * 0.9);
    this.reverbPreDly.delayTime.setTargetAtTime(st.reverbPreDelay ?? 0.02, now, 0.05);
    const rvProfile = REVERB_TYPE_PROFILES[rvType] ?? REVERB_TYPE_PROFILES.plate;
    const combFB = Math.max(0.15, Math.min(0.94,
      0.3 + Math.min(rvDecay, 2) * 0.5 + rvProfile.fbBoost));
    this._combFBs.forEach(fb => fb.gain.setTargetAtTime(combFB, now, 0.05));
    this._combDelays.forEach((d, i) =>
      d.delayTime.setTargetAtTime(this._combBaseTimes[i] * rvProfile.combScale, now, 0.05));
    this._allpass[0].frequency.setTargetAtTime(rvProfile.apFreq[0], now, 0.05);
    this._allpass[1].frequency.setTargetAtTime(rvProfile.apFreq[1], now, 0.05);
    this.reverbDamp.frequency.setTargetAtTime(rvProfile.dampHz, now, 0.05);
    // t60 dal comb più lungo con il feedback appena programmato: il DRAIN
    // non può scattare prima che la coda reale sia sotto -60dB.
    const t60rv = Math.min(12, Math.max(1,
      (0.0437 * rvProfile.combScale) * (Math.log(0.001) / Math.log(combFB))));
    this._gateLong("reverb", this.reverbLimiter, rvMix > 0,
      t60rv + Math.max(1, st.release ?? 0.35), now);

    // ── Shimmer ──────────────────────────────────────────────────────────────
    const sh = Math.max(0, Math.min(0.6, st.shimmerAmount ?? 0));
    ramp(this.shimmerSend.gain, sh);
    ramp(this.shimmerWet.gain,  sh * 0.4);
    this._gateShort("shimmer", this.shimmerLimiter, sh > 0);

    // ── Phaser ───────────────────────────────────────────────────────────────
    const phMix   = Math.max(0, Math.min(1, st.phaserMix ?? 0));
    const phDepth = Math.max(0, Math.min(1, st.phaserDepth ?? 0.5));
    const phFB    = Math.max(0, Math.min(1, st.phaserFeedback ?? 0));
    const phRate  = Math.max(0.01, Math.min(10, st.phaserRate ?? 0.5));
    ramp(this.phaserSend.gain, phMix);
    ramp(this.phaserWet.gain,  phMix);
    ramp(this.phaserFB.gain,   phFB * 0.7);
    this.phaserLFO.frequency.setTargetAtTime(phRate, now, 0.05);
    ramp(this.phaserLFOG.gain, phDepth * 400);
    this._gateShort("phaser", this.phaserWet, phMix > 0);

    // ── Granular Freeze ──────────────────────────────────────────────────────
    const granMix = Math.max(0, Math.min(1, st.granularMix ?? 0));
    const granRaw = Math.max(0, Math.min(1, st.granularFreeze ?? 0.85));
    const granFB  = 0.30 + granRaw * 0.50; // stesso range anti-larsen del live
    ramp(this.granSend.gain, granMix);
    ramp(this.granWet.gain,  granMix * 0.5);
    this._granLoops.forEach(l => ramp(l.fb.gain, granFB));
    const t60gr = Math.min(10, Math.max(1,
      0.27 * (Math.log(0.001) / Math.log(granFB)))); // loop più lungo: 0.27s
    this._gateLong("granular", this.granLimiter, granMix > 0,
      t60gr + Math.max(1, st.release ?? 0.35), now);

    // ── Formant ──────────────────────────────────────────────────────────────
    const fmMix   = Math.max(0, Math.min(1, st.formantMix ?? 0));
    const fmVowel = Math.round(st.formantVowel ?? 0);
    ramp(this.formantSend.gain, fmMix);
    ramp(this.formantWet.gain,  fmMix * 0.8);
    const freqs = FORMANT_TABLE[Math.min(4, fmVowel)] ?? FORMANT_TABLE[0];
    this._formants.forEach((f, i) => f.bp.frequency.setTargetAtTime(freqs[i], now, 0.05));
    this._gateShort("formant", this.formantWet, fmMix > 0);
  }

  destroy() {
    for (const k of Object.keys(this._longGates)) {
      const g = this._longGates[k];
      if (g.timer) { clearTimeout(g.timer); g.timer = null; }
    }
    try { this.chorusLFO.stop(); } catch (e) {}
    try { this.phaserLFO.stop(); } catch (e) {}
    const terminals = [
      this.eqLow, this.postEq, this.chorusWet, this.reverbLimiter,
      this.shimmerLimiter, this.phaserWet, this.granLimiter, this.formantWet,
    ];
    for (const n of terminals) {
      try { n.disconnect(); } catch (e) {}
    }
  }
}

export default TrackBusFx;
