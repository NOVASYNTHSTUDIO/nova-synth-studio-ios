/**
 * ============================================================
 *  NOVA — SynthPresetsNova2.js
 *  25 preset nuovi (gratuiti), aggiunti in coda a FACTORY:
 *   - NOVA DEEP SPACE : pad/drone/texture ispirati ad Absynth, spazialità
 *                       massima, modulazioni lente (LFO 0.03-0.15 Hz, CYCLE)
 *   - GUITAR          : chitarre elettriche, anche con effetto LARSEN
 *   - NOVA ORCHESTRA  : timpani, archi, ottoni, cori, bassi e lead con glide
 *
 *  Regole seguite (verificate sul motore, v. tools/preset-lab):
 *   - SOLO parametri che il motore legge davvero (DEFAULTS in SynthPresets.js);
 *   - inviluppi PER-OSCILLATORE sempre espliciti (osc1Attack…, subAttack…);
 *   - livelli misurati con render offline: nessun picco sopra -1 dBFS sulla
 *     frase di prova del ruolo (accordi da 5-9 note, TUTTI fino a 30 note).
 *
 *  Spazialità: il motore non ha un panner HRTF. La profondità viene da
 *  oscillatori panoramicati agli estremi con chorus per-oscillatore a velocità
 *  DIVERSE (i due canali non sono mai uguali), auto-pan lentissimo, delay,
 *  riverbero hall/bigplate, shimmer e granular freeze. I preset "BINAURAL"
 *  mettono due oscillatori a frequenze leggermente diverse, uno per orecchio:
 *  in cuffia si sente il battimento binaurale (1-4 Hz) dentro la testa.
 * ============================================================
 */

// Inviluppo per tutte le sorgenti: o = { a, h, d, s, r } base, più eventuali
// correzioni per singolo oscillatore (osc3: {a:…}, sub: {…}).
// La chiave globale (attack/decay/sustain/release) resta uguale alla base:
// la usa il generatore di rumore (noise), che non ha un inviluppo proprio.
function env(o, per = {}) {
  const out = {
    attack: o.a, decay: o.d, sustain: o.s, release: o.r,
  };
  for (const k of ["osc1", "osc2", "osc3"]) {
    const e = { ...o, ...(per[k] ?? {}) };
    out[`${k}Attack`] = e.a; out[`${k}Hold`] = e.h ?? 0; out[`${k}Decay`] = e.d;
    out[`${k}Sustain`] = e.s; out[`${k}Decay2`] = 0; out[`${k}Sustain2`] = e.s;
    out[`${k}Release`] = e.r;
  }
  const e = { ...o, ...(per.sub ?? {}) };
  out.subAttack = e.a; out.subDecay = e.d; out.subSustain = e.s; out.subRelease = e.r;
  return out;
}

const P = (name, o) => ({ name, ...o });

export const NOVA2_PRESETS = [

  // ═══════════════════════════════════════════════════════════════════════
  //  NOVA DEEP SPACE — ispirati ad Absynth
  // ═══════════════════════════════════════════════════════════════════════

  P("AETHER CATHEDRAL", { // pad enorme e lento: seghe ai lati, voce /a/ al centro, shimmer
    osc1Wave:"Saw", osc1Mix:0.57, osc1Detune:-0.12, osc1Pan:-0.85, osc1FilterFreq:0.72, osc1ChorusDepth:0.5, osc1ChorusRate:0.08,
    osc2Wave:"Saw", osc2Mix:0.57, osc2Detune: 0.12, osc2Pan: 0.85, osc2FilterFreq:0.72, osc2ChorusDepth:0.5, osc2ChorusRate:0.17,
    osc3Wave:"Vocal_Aah", osc3Mix:0.48, osc3Pan:0,
    subMix:0.28,
    ...env({ a:2.2, d:1.5, s:0.85, r:4.0 }, { osc3:{ a:3.0 }, sub:{ a:1.6 } }),
    filterCutoff:0.62, filterResonance:0.12,
    lfoTarget:"Filter", lfoRate:0.06, lfoDepth:0.12,
    eqLow:0.55, eqMid:0.48, eqHigh:0.55,
    chorus:0.35, chorusRate:0.18, chorusDepth:0.6,
    delayMix:0.22, delayTime:0.62, delayFeedback:0.45,
    reverbMix:0.55, reverbType:"hall", reverbDecay:1.0, reverbPreDelay:0.06,
    shimmerAmount:0.25,
    autoPanMix:0.35, autoPanRate:0.07, autoPanDepth:0.7,
    phaserMix:0.22, phaserRate:0.05, phaserDepth:0.6, phaserFeedback:0.3, phaserMixCycle:21,
    volume:0.90,
  }),

  P("ORBITAL DRIFT", { // vetro e campane che girano attorno all'ascoltatore
    osc1Wave:"Bell", osc1Mix:0.67, osc1Pan:-0.7, osc1ChorusDepth:0.35, osc1ChorusRate:0.3,
    osc2Wave:"SoftSine", osc2Mix:0.59, osc2Detune:0.06, osc2Pan:0.7, osc2ChorusDepth:0.35, osc2ChorusRate:0.12,
    osc3Wave:"Triangle", osc3Mix:0.37, osc3Detune:-0.06, osc3Pan:0,
    subMix:0.00,
    ...env({ a:0.9, d:2.5, s:0.6, r:3.5 }),
    filterCutoff:0.78, filterResonance:0.1,
    autoPanMix:0.5, autoPanRate:0.11, autoPanDepth:0.9,
    freqShiftMix:0.12, freqShiftAmount:0, freqShiftFine:0.4,
    delayMix:0.32, delayTime:0.74, delayFeedback:0.55,
    reverbMix:0.5, reverbType:"bigplate", reverbDecay:1.1, reverbPreDelay:0.04,
    shimmerAmount:0.35,
    volume:0.90,
  }),

  P("BINAURAL DREAM", { // CUFFIE: osc1 solo a sinistra, osc2 solo a destra, ~15 cent di differenza
    osc1Wave:"SoftSine", osc1Mix:0.73, osc1Detune:-0.15, osc1Pan:-1,
    osc2Wave:"SoftSine", osc2Mix:0.73, osc2Detune: 0.15, osc2Pan: 1,
    osc3Wave:"Triangle", osc3Mix:0.29, osc3Pan:0,
    subMix:0.26,
    ...env({ a:2.5, d:1.0, s:0.9, r:4.0 }, { osc3:{ a:3.5 } }),
    filterCutoff:0.70, filterResonance:0.05,
    eqLow:0.55, eqHigh:0.45,
    // Niente chorus/auto-pan/widener: mescolerebbero i due canali e
    // cancellerebbero il battimento binaurale. Solo un riverbero morbido.
    reverbMix:0.30, reverbType:"hall", reverbDecay:0.9, reverbPreDelay:0.05,
    volume:0.90,
  }),

  P("BINAURAL ABYSS", { // CUFFIE: drone grave, battimento lento (1-4 Hz) tra le orecchie
    osc1Wave:"Sine", osc1Mix:0.73, osc1Detune:-0.35, osc1Pan:-1,
    osc2Wave:"Sine", osc2Mix:0.73, osc2Detune: 0.35, osc2Pan: 1,
    osc3Wave:"Vocal_Ooh", osc3Mix:0.24, osc3Pan:0,
    subMix:0.30,
    ...env({ a:3.0, d:1.5, s:0.9, r:5.0 }),
    filterCutoff:0.55, filterResonance:0.05,
    reverbMix:0.28, reverbType:"hall", reverbDecay:1.0, reverbPreDelay:0.08,
    volume:0.90,
  }),

  P("ABYSSAL CHOIR", { // coro scuro (vocali O/U), formante, respiro lentissimo del filtro
    osc1Wave:"Vocal_Ooh", osc1Mix:0.59, osc1Detune:-0.10, osc1Pan:-0.6, osc1ChorusDepth:0.4, osc1ChorusRate:0.1,
    osc2Wave:"Vocal_Aah", osc2Mix:0.53, osc2Detune: 0.10, osc2Pan: 0.6, osc2ChorusDepth:0.4, osc2ChorusRate:0.22,
    osc3Wave:"Saw", osc3Mix:0.18, osc3Pan:0, osc3FilterFreq:0.45,
    subMix:0.29,
    ...env({ a:1.6, d:1.0, s:0.9, r:3.0 }),
    formantMix:0.35, formantVowel:3,
    filterCutoff:0.60, filterResonance:0.1,
    lfoTarget:"Filter", lfoRate:0.09, lfoDepth:0.08,
    chorus:0.4, chorusRate:0.22, chorusDepth:0.7,
    reverbMix:0.6, reverbType:"hall", reverbDecay:1.05, reverbPreDelay:0.05,
    shimmerAmount:0.15,
    autoPanMix:0.25, autoPanRate:0.05, autoPanDepth:0.6,
    volume:0.90,
  }),

  P("NEBULA BREATH", { // respiro di rumore intonato + seni, phaser e granular
    osc1Wave:"Sine", osc1Mix:0.55, osc1Pan:-0.5,
    osc2Wave:"Triangle", osc2Mix:0.55, osc2Detune:0.10, osc2Pan:0.5,
    osc3Wave:"Sine", osc3Mix:0.00,
    subMix:0.27,
    noiseMix:1.00, noiseColor:0.7, noiseQ:4, noiseTune:0,
    ...env({ a:1.8, d:1.2, s:0.8, r:3.2 }),
    filterCutoff:0.66, filterResonance:0.1,
    lfoTarget:"Filter", lfoRate:0.07, lfoDepth:0.15,
    phaserMix:0.35, phaserRate:0.06, phaserDepth:0.8, phaserFeedback:0.5,
    granularMix:0.30, granularFreeze:0.85,
    reverbMix:0.6, reverbType:"hall", reverbDecay:1.0, reverbPreDelay:0.03,
    autoPanMix:0.45, autoPanRate:0.09, autoPanDepth:0.8,
    volume:0.90,
  }),

  P("TIME CRYSTAL", { // campane pizzicate con coda congelata e scintille all'ottava
    osc1Wave:"Bell", osc1Mix:0.69, osc1Pan:-0.4,
    osc2Wave:"Bell", osc2Mix:0.49, osc2Detune:0.2, osc2Pan:0.4,
    osc3Wave:"Sine", osc3Mix:0.42, osc3Pan:0,
    subMix:0.00,
    ...env({ a:0.003, d:2.8, s:0, r:3.0 }, { osc3:{ d:3.5 } }),
    filterCutoff:0.85,
    granularMix:0.35, granularFreeze:0.9,
    shimmerAmount:0.35,
    delayMix:0.30, delayTime:0.48, delayFeedback:0.5,
    reverbMix:0.45, reverbType:"bigplate", reverbDecay:1.0,
    autoPanMix:0.30, autoPanRate:0.13, autoPanDepth:0.8,
    volume:0.90,
  }),

  P("FROZEN AURORA", { // pad ghiacciato: granular freeze lungo, ampiezza stereo che respira (19 s)
    osc1Wave:"Saw", osc1Mix:0.47, osc1Pan:-0.9, osc1FilterFreq:0.55, osc1ChorusDepth:0.6, osc1ChorusRate:0.05,
    osc2Wave:"PWM", osc2Mix:0.47, osc2Detune:0.10, osc2Pan:0.9, osc2FilterFreq:0.55, osc2ChorusDepth:0.6, osc2ChorusRate:0.12,
    osc3Wave:"Vocal_Aah", osc3Mix:0.41, osc3Pan:0,
    subMix:0.20,
    ...env({ a:3.0, d:2.0, s:0.85, r:5.0 }),
    filterCutoff:0.55, filterResonance:0.2,
    lfoTarget:"Filter", lfoRate:0.04, lfoDepth:0.1,
    granularMix:0.45, granularFreeze:0.95,
    reverbMix:0.5, reverbType:"hall", reverbDecay:1.1, reverbPreDelay:0.05,
    stereoWidth:0.7, widenerMixCycle:19,
    volume:0.90,
  }),

  P("HELIOS WIND", { // PWM + sega digitale, filtro che si apre e chiude in ~20 s, phaser lento
    osc1Wave:"PWM", osc1Mix:0.97, osc1Detune:-0.10, osc1Pan:-0.6,
    osc2Wave:"DigitalSaw", osc2Mix:0.86, osc2Detune: 0.10, osc2Pan: 0.6,
    osc3Wave:"Saw", osc3Mix:0.43, osc3Pan:0,
    subMix:0.43,
    ...env({ a:1.2, d:1.0, s:0.85, r:3.0 }),
    filterCutoff:0.55, filterResonance:0.4,
    lfoTarget:"Filter", lfoRate:0.05, lfoDepth:0.25,
    phaserMix:0.4, phaserRate:0.08, phaserDepth:0.7, phaserFeedback:0.6,
    delayMix:0.25, delayTime:0.55, delayFeedback:0.5,
    reverbMix:0.45, reverbType:"hall", reverbDecay:0.95,
    autoPanMix:0.30, autoPanRate:0.06, autoPanDepth:0.7,
    volume:0.90,
  }),

  P("SPECTRAL TIDE", { // frequency shifter a 3 Hz che va e viene (17 s): marea di battimenti
    osc1Wave:"Saw", osc1Mix:0.76, osc1Detune:-0.08, osc1Pan:-0.7, osc1FilterFreq:0.6,
    osc2Wave:"Vocal_Aah", osc2Mix:0.76, osc2Detune:0.08, osc2Pan:0.7,
    osc3Wave:"Triangle", osc3Mix:0.48, osc3Pan:0,
    subMix:0.29,
    ...env({ a:1.5, d:1.2, s:0.85, r:3.5 }),
    filterCutoff:0.6, filterResonance:0.15,
    freqShiftMix:0.35, freqShiftAmount:3, freqShiftFine:0, freqShiftMixCycle:17,
    phaserMix:0.25, phaserRate:0.04, phaserDepth:0.7, phaserFeedback:0.4, phaserRateCycle:29,
    chorus:0.3, chorusRate:0.15, chorusDepth:0.6,
    reverbMix:0.55, reverbType:"hall", reverbDecay:1.0, reverbPreDelay:0.04,
    volume:0.85,
  }),

  P("DEEP SPACE DRONE", { // organo e sub profondissimi, ring mod a 1 Hz, attacco di 4 s
    osc1Wave:"Organ", osc1Mix:0.40, osc1Detune:-0.05, osc1Pan:-0.5,
    osc2Wave:"Saw", osc2Mix:0.25, osc2Detune: 0.05, osc2Pan: 0.5, osc2FilterFreq:0.35,
    osc3Wave:"Sine", osc3Mix:0.30, osc3Pan:0,
    subMix:0.45,
    ...env({ a:4.0, d:2.0, s:0.9, r:6.0 }),
    filterCutoff:0.45, filterResonance:0.25,
    lfoTarget:"Filter", lfoRate:0.03, lfoDepth:0.1,
    ringMix:0.15, ringFreq:1,
    granularMix:0.25, granularFreeze:0.85,
    reverbMix:0.55, reverbType:"hall", reverbDecay:1.1, reverbPreDelay:0.08,
    autoPanMix:0.30, autoPanRate:0.04, autoPanDepth:0.7,
    eqLow:0.6,
    volume:0.76,
  }),

  // ═══════════════════════════════════════════════════════════════════════
  //  GUITAR — chitarre elettriche (con LARSEN)
  //  Larsen = innesco tra corde e amplificatore. Qui: OSC3 sinusoidale con
  //  attacco lento che "sboccia" sopra la nota tenuta + comb filter ad alto
  //  feedback (la risonanza che fischia) + distorsione. Il comb è accordato
  //  su LA (110/220 Hz): in altre tonalità cambiare COMB FREQ.
  // ═══════════════════════════════════════════════════════════════════════

  P("LARSEN LEAD", { // chitarra solista distorta: la nota tenuta innesca il feedback
    osc1Wave:"Saw", osc1Mix:0.65, osc1Pan:-0.15, osc1Drive:0.6, osc1FilterFreq:0.55,
    osc2Wave:"Square", osc2Mix:0.42, osc2Detune:0.06, osc2Pan:0.15, osc2Drive:0.5, osc2FilterFreq:0.5,
    osc3Wave:"Sine", osc3Mix:0.35, osc3Pan:0,
    subMix:0.08,
    ...env({ a:0.004, d:1.2, s:0.55, r:0.45 }, { osc3:{ a:1.6, d:0.1, s:1.0, r:0.6 } }),
    monophonic:true, portamento:0.06,
    lfoTarget:"Pitch", lfoRate:5.5, lfoDepth:0.035, lfoDelay:0.9, lfoFadeTime:1.2,
    distortionMix:0.6, distortionDrive:0.75,
    filterCutoff:0.68, filterResonance:0.15,
    eqLow:0.48, eqMid:0.62, eqHigh:0.5,
    combMix:0.2, combFreq:220, combFeedback:0.9,
    shimmerAmount:0.12,
    delayMix:0.3, delayTime:0.42, delayFeedback:0.38,
    reverbMix:0.3, reverbType:"hall", reverbDecay:0.8,
    stereoWidth:0.35,
    volume:0.59,
  }),

  P("LARSEN HOWL", { // muro di feedback: accordo distorto che ulula all'ottava sopra
    osc1Wave:"Saw", osc1Mix:0.5, osc1Pan:-0.3, osc1Drive:0.8, osc1FilterFreq:0.5,
    osc2Wave:"Saw", osc2Mix:0.35, osc2Detune:0.10, osc2Pan:0.3, osc2Drive:0.7, osc2FilterFreq:0.5,
    osc3Wave:"Sine", osc3Mix:0.5, osc3Pan:0,
    subMix:0,
    ...env({ a:0.005, d:2.5, s:0.35, r:1.2 }, { osc3:{ a:2.5, d:0.1, s:1.0, r:1.5 } }),
    distortionMix:0.7, distortionDrive:0.85,
    filterCutoff:0.66, filterResonance:0.1,
    eqMid:0.6,
    combMix:0.35, combFreq:110, combFeedback:0.93,
    pitchMix:0.18, pitchShift:12,
    shimmerAmount:0.3,
    granularMix:0.2, granularFreeze:0.8,
    delayMix:0.35, delayTime:0.6, delayFeedback:0.55,
    reverbMix:0.45, reverbType:"hall", reverbDecay:1.0,
    autoPanMix:0.3, autoPanRate:0.15, autoPanDepth:0.6,
    volume:0.53,
  }),

  P("SKY BEND SOLO", { // assolo anni '70 col glide: le legature "tirano" la corda
    osc1Wave:"Saw", osc1Mix:0.62, osc1Pan:-0.1, osc1Drive:0.45, osc1FilterFreq:0.6,
    osc2Wave:"Square", osc2Mix:0.35, osc2Detune:0.04, osc2Pan:0.1, osc2Drive:0.35,
    osc3Wave:"Sine", osc3Mix:0.28, osc3Pan:0,
    subMix:0,
    ...env({ a:0.005, d:0.9, s:0.6, r:0.6 }, { osc3:{ a:0.8, d:0.1, s:1.0, r:0.7 } }),
    monophonic:true, portamento:0.18,
    lfoTarget:"Pitch", lfoRate:5.0, lfoDepth:0.03, lfoDelay:0.6, lfoFadeTime:1.0,
    distortionMix:0.45, distortionDrive:0.6,
    filterCutoff:0.64, filterResonance:0.12,
    eqMid:0.6,
    chorus:0.15, chorusRate:0.5, chorusDepth:0.3,
    delayMix:0.38, delayTime:0.44, delayFeedback:0.45,
    reverbMix:0.4, reverbType:"hall", reverbDecay:0.9, reverbPreDelay:0.03,
    stereoWidth:0.3,
    volume:0.69,
  }),

  P("EBOW INFINITE", { // sustain infinito tipo archetto elettrico, attacco morbido
    osc1Wave:"Saw", osc1Mix:1.00, osc1Pan:-0.2, osc1Drive:0.3, osc1FilterFreq:0.5,
    osc2Wave:"Triangle", osc2Mix:0.82, osc2Detune:0.05, osc2Pan:0.2,
    osc3Wave:"SoftSine", osc3Mix:0.55, osc3Pan:0,
    subMix:0.00,
    ...env({ a:0.5, d:0.5, s:0.95, r:1.5 }),
    monophonic:true, portamento:0.12,
    lfoTarget:"Pitch", lfoRate:4.5, lfoDepth:0.02, lfoDelay:1.2, lfoFadeTime:2.0,
    distortionMix:0.3, distortionDrive:0.5,
    filterCutoff:0.66,
    delayMix:0.3, delayTime:0.5, delayFeedback:0.5,
    reverbMix:0.45, reverbType:"hall", reverbDecay:0.95,
    shimmerAmount:0.15,
    volume:0.90,
  }),

  P("CRUNCH POWER", { // ritmica crunch per power chord, larga in stereo
    osc1Wave:"Saw", osc1Mix:0.55, osc1Pan:-0.35, osc1Drive:0.55, osc1FilterFreq:0.55,
    osc2Wave:"Square", osc2Mix:0.40, osc2Detune:0.08, osc2Pan:0.35, osc2Drive:0.5, osc2FilterFreq:0.5,
    osc3Wave:"Saw", osc3Mix:0.22, osc3Detune:-0.08, osc3Pan:0,
    subMix:0.12,
    ...env({ a:0.003, d:0.8, s:0.5, r:0.25 }),
    distortionMix:0.55, distortionDrive:0.7,
    filterCutoff:0.66, filterResonance:0.1,
    eqLow:0.55, eqMid:0.6,
    reverbMix:0.25, reverbType:"room", reverbDecay:0.6,
    stereoWidth:0.4,
    volume:0.64,
  }),

  P("CLEAN CHORUS GTR", { // chitarra pulita pizzicata con chorus, per arpeggi
    osc1Wave:"Triangle", osc1Mix:0.61, osc1Pan:-0.2,
    osc2Wave:"Saw", osc2Mix:0.28, osc2Detune:0.05, osc2Pan:0.2, osc2FilterFreq:0.45,
    osc3Wave:"Sine", osc3Mix:0.22, osc3Pan:0,
    subMix:0.00,
    ...env({ a:0.002, d:1.4, s:0.15, r:0.5 }),
    filterCutoff:0.7, filterResonance:0.1,
    filterEnvAmount:0.3, filterEnvAttack:0.002, filterEnvDecay:0.25, filterEnvSustain:0.2,
    chorus:0.5, chorusRate:0.6, chorusDepth:0.5,
    delayMix:0.2, delayTime:0.38, delayFeedback:0.3,
    reverbMix:0.3, reverbType:"plate", reverbDecay:0.6,
    stereoWidth:0.45,
    volume:0.90,
  }),

  // ═══════════════════════════════════════════════════════════════════════
  //  NOVA ORCHESTRA — timpani, archi, ottoni, cori, bassi e lead con glide
  // ═══════════════════════════════════════════════════════════════════════

  P("TIMPANI ABYSS", { // timpano profondissimo: colpo di battente (rumore) + corpo sinusoidale + sub
    osc1Wave:"Sine", osc1Mix:1.00, osc1Pan:0,
    osc2Wave:"Triangle", osc2Mix:0.50, osc2Detune:-0.04, osc2Pan:-0.15,
    osc3Wave:"SoftSine", osc3Mix:0.43, osc3Detune:0.10, osc3Pan:0.15,
    subMix:0.71,
    ...env({ a:0.002, d:2.2, s:0, r:2.0 }, { sub:{ d:2.8, r:2.5 } }),
    // il rumore usa l'ADSR globale: lo teniamo cortissimo (battente)
    attack:0.001, decay:0.12, sustain:0, release:0.1,
    noiseMix:0.50, noiseColor:0.9, noiseQ:1.2, noiseTune:0,
    filterCutoff:0.5, filterResonance:0.1,
    eqLow:0.66, eqMid:0.45,
    reverbMix:0.4, reverbType:"hall", reverbDecay:0.9, reverbPreDelay:0.02,
    volume:0.90,
  }),

  P("TUTTI SYNTH ORCHESTRA", { // per accordi ENORMI (fino a 30 note): livello per voce basso
    osc1Wave:"Brass", osc1Mix:0.30, osc1Pan:-0.5,
    osc2Wave:"Saw", osc2Mix:0.28, osc2Detune:0.08, osc2Pan:0.5, osc2FilterFreq:0.6,
    osc3Wave:"Vocal_Aah", osc3Mix:0.22, osc3Pan:0,
    subMix:0.10,
    ...env({ a:0.35, d:0.8, s:0.85, r:2.2 }),
    filterCutoff:0.62, filterResonance:0.08,
    chorus:0.3, chorusRate:0.2, chorusDepth:0.5,
    reverbMix:0.5, reverbType:"hall", reverbDecay:1.0, reverbPreDelay:0.04,
    stereoWidth:0.5,
    volume:0.89,
  }),

  P("STRINGS HORIZON", { // sezione d'archi larghissima, vibrato d'insieme che arriva dopo
    osc1Wave:"Saw", osc1Mix:0.80, osc1Detune:-0.10, osc1Pan:-0.8, osc1FilterFreq:0.62, osc1ChorusDepth:0.45, osc1ChorusRate:0.12,
    osc2Wave:"Saw", osc2Mix:0.80, osc2Detune: 0.10, osc2Pan: 0.8, osc2FilterFreq:0.62, osc2ChorusDepth:0.45, osc2ChorusRate:0.2,
    osc3Wave:"Triangle", osc3Mix:0.50, osc3Pan:0,
    subMix:0.20,
    ...env({ a:1.0, d:0.8, s:0.9, r:2.2 }),
    lfoTarget:"Pitch", lfoRate:5.0, lfoDepth:0.006, lfoDelay:0.8, lfoFadeTime:1.5,
    filterCutoff:0.6, filterResonance:0.05,
    chorus:0.3, chorusRate:0.3, chorusDepth:0.5,
    reverbMix:0.5, reverbType:"hall", reverbDecay:1.0, reverbPreDelay:0.03,
    autoPanMix:0.2, autoPanRate:0.05, autoPanDepth:0.5,
    volume:0.90,
  }),

  P("TITAN BRASS STAB", { // colpo d'orchestra di ottoni synth, per accenti e climax
    osc1Wave:"Brass", osc1Mix:0.70, osc1Pan:-0.3,
    osc2Wave:"Saw", osc2Mix:0.51, osc2Detune:0.07, osc2Pan:0.3,
    osc3Wave:"Square", osc3Mix:0.25, osc3Detune:-0.07, osc3Pan:0,
    subMix:0.25,
    ...env({ a:0.015, d:0.5, s:0.35, r:0.9 }),
    filterCutoff:0.7, filterResonance:0.12,
    filterEnvAmount:0.4, filterEnvAttack:0.02, filterEnvDecay:0.35, filterEnvSustain:0.3,
    distortionMix:0.1, distortionDrive:0.4,
    reverbMix:0.45, reverbType:"hall", reverbDecay:0.95, reverbPreDelay:0.02,
    stereoWidth:0.45,
    volume:0.90,
  }),

  P("CHOIR OF STARS", { // coro chiaro con shimmer: aria e luce sopra l'orchestra
    osc1Wave:"Vocal_Aah", osc1Mix:0.73, osc1Detune:-0.08, osc1Pan:-0.6, osc1ChorusDepth:0.4, osc1ChorusRate:0.15,
    osc2Wave:"Vocal_Aah", osc2Mix:0.66, osc2Detune: 0.08, osc2Pan: 0.6, osc2ChorusDepth:0.4, osc2ChorusRate:0.27,
    osc3Wave:"SoftSine", osc3Mix:0.29, osc3Pan:0,
    subMix:0.00,
    ...env({ a:1.2, d:0.8, s:0.9, r:2.8 }),
    formantMix:0.3, formantVowel:0,
    filterCutoff:0.72,
    chorus:0.35, chorusRate:0.25, chorusDepth:0.6,
    shimmerAmount:0.3,
    reverbMix:0.55, reverbType:"hall", reverbDecay:1.05, reverbPreDelay:0.04,
    volume:0.90,
  }),

  P("PROG GLIDE BASS", { // basso synth prog anni '70: grosso, con glide tra le note
    osc1Wave:"Saw", osc1Mix:1.00, osc1Pan:0, osc1FilterFreq:0.45,
    osc2Wave:"Square", osc2Mix:0.64, osc2Detune:-0.06, osc2Pan:0,
    osc3Wave:"Sine", osc3Mix:0.00,
    subMix:0.64,
    ...env({ a:0.005, d:0.5, s:0.7, r:0.25 }),
    monophonic:true, portamento:0.14,
    filterCutoff:0.42, filterResonance:0.35,
    filterEnvAmount:0.35, filterEnvAttack:0.005, filterEnvDecay:0.3, filterEnvSustain:0.25,
    distortionMix:0.1, distortionDrive:0.4,
    softSatAmount:0.3,
    eqLow:0.62,
    reverbMix:0.12, reverbType:"room", reverbDecay:0.5,
    volume:0.90,
  }),

  P("ABYSS SUB GLIDE", { // sub-basso sinusoidale con slittamenti lunghi
    osc1Wave:"Sine", osc1Mix:1.00, osc1Pan:0,
    osc2Wave:"Triangle", osc2Mix:0.43, osc2Pan:0,
    osc3Wave:"Sine", osc3Mix:0.00,
    subMix:0.79,
    ...env({ a:0.02, d:0.3, s:0.9, r:0.5 }),
    monophonic:true, portamento:0.25,
    filterCutoff:0.4,
    softSatAmount:0.25,
    eqLow:0.6,
    volume:0.90,
  }),

  P("PROG PORTA LEAD", { // lead prog con portamento e vibrato ritardato
    osc1Wave:"Saw", osc1Mix:1.00, osc1Detune:-0.05, osc1Pan:-0.15,
    osc2Wave:"Saw", osc2Mix:0.83, osc2Detune: 0.05, osc2Pan: 0.15,
    osc3Wave:"Square", osc3Mix:0.42, osc3Pan:0,
    subMix:0.17,
    ...env({ a:0.01, d:0.3, s:0.85, r:0.5 }),
    monophonic:true, portamento:0.12,
    lfoTarget:"Pitch", lfoRate:5.5, lfoDepth:0.025, lfoDelay:0.5, lfoFadeTime:0.8,
    filterCutoff:0.66, filterResonance:0.3,
    filterEnvAmount:0.3, filterEnvAttack:0.01, filterEnvDecay:0.4, filterEnvSustain:0.4,
    delayMix:0.3, delayTime:0.45, delayFeedback:0.4,
    reverbMix:0.35, reverbType:"hall", reverbDecay:0.85,
    stereoWidth:0.3,
    volume:0.90,
  }),
];

// Categoria di ogni preset nel modale PRESET (per nome: indipendente dalla
// posizione nell'array FACTORY).
const CAT = {
  "NOVA DEEP SPACE": ["AETHER CATHEDRAL","ORBITAL DRIFT","BINAURAL DREAM","BINAURAL ABYSS","ABYSSAL CHOIR",
    "NEBULA BREATH","TIME CRYSTAL","FROZEN AURORA","HELIOS WIND","SPECTRAL TIDE","DEEP SPACE DRONE"],
  "GUITAR": ["LARSEN LEAD","LARSEN HOWL","SKY BEND SOLO","EBOW INFINITE","CRUNCH POWER","CLEAN CHORUS GTR"],
  "NOVA ORCHESTRA": ["TIMPANI ABYSS","TUTTI SYNTH ORCHESTRA","STRINGS HORIZON","TITAN BRASS STAB",
    "CHOIR OF STARS","PROG GLIDE BASS","ABYSS SUB GLIDE","PROG PORTA LEAD"],
};
export const NOVA2_CATEGORY = Object.fromEntries(
  Object.entries(CAT).flatMap(([cat, names]) => names.map(n => [n, cat]))
);

// Frase di prova usata da tools/preset-lab/run.mjs --all-new (non entra nello stato del synth)
export const NOVA2_TEST_ROLE = {
  "TIME CRYSTAL":"pad", "LARSEN LEAD":"lead", "LARSEN HOWL":"guitar", "SKY BEND SOLO":"lead",
  "EBOW INFINITE":"lead", "CRUNCH POWER":"guitar", "CLEAN CHORUS GTR":"guitar", "TIMPANI ABYSS":"hit",
  "TUTTI SYNTH ORCHESTRA":"tutti30", "TITAN BRASS STAB":"stab", "PROG GLIDE BASS":"bass",
  "ABYSS SUB GLIDE":"bass", "PROG PORTA LEAD":"lead", "STRINGS HORIZON":"big",
};
