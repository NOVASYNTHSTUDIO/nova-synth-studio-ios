/**
 * Suoni dei brani demo: preset di fabbrica + override (inviluppi domati per
 * non far "sbavare" le code sull'accordo successivo, spazialità: stereoWidth,
 * pan per oscillatore, auto-pan lento, eco e riverberi grandi).
 * Sono incorporati nel progetto: non modificano i preset dell'app.
 */
import { sound, env, vary } from "./lib.mjs";

// stereo "largo": oscillatori aperti a ventaglio + widener
const WIDE = { osc1Pan: -0.7, osc2Pan: 0.7, osc3Pan: 0, stereoWidth: 0.85 };
// movimento lento sinistra/destra (auto-pan), quasi impercettibile ma continuo
const DRIFT = (rate = 0.06, mix = 0.35) => ({ autoPanMix: mix, autoPanRate: rate, autoPanDepth: 0.9 });

export const PAD = sound("NOVA PAD WIDE", "TITAN RISE", {
  ...env(0.45, 0.4, 0.85, 0.35), ...WIDE, ...DRIFT(0.05, 0.3),
  filterCutoff: 0.5, reverbMix: 0.5, reverbType: "bigplate", reverbDecay: 0.85,
  chorus: 0.4, chorusRate: 0.25, chorusDepth: 0.35, volume: 0.6,
});
export const PAD_GLASS = sound("NOVA GLASS WIDE", "GLASS CATHEDRAL", {
  ...env(0.35, 0.5, 0.8, 0.35), ...WIDE, ...DRIFT(0.08, 0.35),
  reverbMix: 0.55, reverbDecay: 0.9, volume: 0.55,
});
export const PAD_DRIFT = sound("NOVA DRIFT WIDE", "NOVA DEEP DRIFT", {
  ...env(0.6, 0.5, 0.85, 0.3), ...WIDE, ...DRIFT(0.04, 0.4), volume: 0.55,
});
export const CHOIR = sound("NOVA CHOIR WIDE", "CHOIR PAD", {
  ...env(0.5, 0.4, 0.85, 0.35), ...WIDE, ...DRIFT(0.07, 0.3), volume: 0.5,
});
export const STRINGS = sound("NOVA STRINGS WIDE", "EPIC STRINGS", {
  ...env(0.25, 0.3, 0.85, 0.3), ...WIDE, ...DRIFT(0.11, 0.25), volume: 0.5,
});
export const ORGAN = sound("NOVA CATHEDRAL ORGAN", "PIPE ORGAN", {
  ...env(0.08, 0.2, 0.9, 0.3), ...WIDE, reverbMix: 0.6, volume: 0.5,
});
export const DRONE = sound("NOVA ABYSS DRONE", "ABYSS GATE", { ...env(1.2, 0.5, 0.9, 0.3), stereoWidth: 0.5, ...DRIFT(0.03, 0.4), volume: 0.62 });

// Basso profondo "anni '70" (moog), monofonico con portamento: scivola tra le note
export const BASS_DEEP = sound("NOVA DEEP MOOG BASS", "MINIMOOG BASS", {
  ...env(0.006, 0.35, 0.75, 0.16), monophonic: true, portamento: 0.11,
  filterCutoff: 0.36, filterResonance: 0.18, filterEnvAmount: 0.3, filterEnvAttack: 0.005, filterEnvDecay: 0.25, filterEnvSustain: 0.25,
  subMix: 0.55, reverbMix: 0.12, volume: 0.8,
});
export const BASS_SUB = sound("NOVA SUB SLIDE", "SUB BASS", {
  ...env(0.05, 0.3, 0.9, 0.2), monophonic: true, portamento: 0.18, volume: 0.82,
});
export const BASS_PULSE = sound("NOVA PULSE BASS", "TECHNO BASS", { ...env(0.003, 0.18, 0.55, 0.1), volume: 0.78 });

// Lead "alla Gilmour": glide, vibrato che arriva tardi, un filo di saturazione, eco lunga
export const LEAD = sound("NOVA FLOYD LEAD", "NOVA GLIDE LEAD", {
  ...env(0.05, 0.3, 0.85, 0.3), portamento: 0.16, monophonic: true,
  lfoTarget: "Pitch", lfoRate: 5.2, lfoDepth: 0.07, lfoDelay: 0.45, lfoFadeTime: 0.7,
  distortionMix: 0.1, distortionDrive: 0.35, delayMix: 0.32, delayTime: 0.78, delayFeedback: 0.42,
  reverbMix: 0.42, stereoWidth: 0.4, volume: 0.66,
});
export const LEAD_SOFT = vary(LEAD, "NOVA FLOYD LEAD SOFT", { distortionMix: 0, filterCutoff: 0.55, volume: 0.58 });
export const LEAD_BIG = sound("NOVA SKY LEAD", "CS80 LEAD", {
  ...env(0.04, 0.3, 0.85, 0.4), monophonic: true, portamento: 0.2,
  lfoTarget: "Pitch", lfoRate: 5, lfoDepth: 0.06, lfoDelay: 0.5, lfoFadeTime: 0.6,
  delayMix: 0.35, delayTime: 0.52, delayFeedback: 0.45, reverbMix: 0.45, reverbType: "bigplate", ...WIDE, volume: 0.6,
});

// Timpano sintetico profondissimo: sinusoidi + sub, colpo secco e coda lunga
export const TIMPANI = sound("NOVA DEEP TIMPANI", null, {
  osc1Wave: "Sine", osc1Mix: 1, osc2Wave: "Triangle", osc2Mix: 0.35, osc2Detune: 0.06, osc3Wave: "Sine", osc3Mix: 0, subMix: 0.75,
  ...env(0.002, 1.1, 0, 0.9), noiseMix: 0.12, noiseColor: 0.25,
  filterCutoff: 0.38, filterEnvAmount: 0.35, filterEnvAttack: 0.002, filterEnvDecay: 0.12, filterEnvSustain: 0,
  reverbMix: 0.45, reverbType: "bigplate", reverbDecay: 0.85, stereoWidth: 0.3, osc1Pan: 0, volume: 0.95,
});
export const TRIBAL = sound("NOVA TRIBAL ECHO WIDE", "NOVA TRIBAL ECHO", { stereoWidth: 0.6, ...DRIFT(0.2, 0.5) });
export const BELLS = sound("NOVA STAR BELLS", "STARDUST CHIME", { ...env(0.005, 1.2, 0, 0.8), ...WIDE, ...DRIFT(0.15, 0.5), delayMix: 0.35, delayTime: 0.52, volume: 0.45 });
export const ARP = sound("NOVA ECHO ARP", "PLUCK", { ...env(0.003, 0.35, 0, 0.25), ...WIDE, delayMix: 0.4, delayTime: 0.39, delayFeedback: 0.5, reverbMix: 0.4, ...DRIFT(0.25, 0.5), volume: 0.45 });

export { vary };

// Sequencer "rimbalzanti" stile scuola di Berlino: attacco secchissimo, niente sustain,
// filtro che schiocca. L'eco a mezzo step raddoppia le note (sedicesimi velocissimi).
export const SEQ_FAST = sound("NOVA BOUNCE SEQ", "PLUCK", {
  osc1Wave: "Saw", osc1Mix: 0.8, osc2Wave: "Square", osc2Mix: 0.45, osc2Detune: 0.08, osc3Mix: 0, subMix: 0.15,
  ...env(0.001, 0.1, 0, 0.05), filterCutoff: 0.42, filterResonance: 0.45,
  filterEnvAmount: 0.55, filterEnvAttack: 0.001, filterEnvDecay: 0.09, filterEnvSustain: 0,
  osc1Pan: -0.45, osc2Pan: 0.45, stereoWidth: 0.6, autoPanMix: 0.55, autoPanRate: 1.9, autoPanDepth: 1,
  delayMix: 0.42, delayFeedback: 0.32, reverbMix: 0.12, chorus: 0, volume: 0.42,
});
export const SEQ_SLOW = sound("NOVA SLOW BOUNCE", "PLUCK", {
  osc1Wave: "Triangle", osc1Mix: 0.8, osc2Wave: "Saw", osc2Mix: 0.35, osc2Detune: 0.1, osc3Mix: 0, subMix: 0.2,
  ...env(0.002, 0.22, 0, 0.1), filterCutoff: 0.5, filterResonance: 0.35,
  filterEnvAmount: 0.45, filterEnvAttack: 0.001, filterEnvDecay: 0.16, filterEnvSustain: 0,
  osc1Pan: 0.5, osc2Pan: -0.5, stereoWidth: 0.7, autoPanMix: 0.5, autoPanRate: 0.35, autoPanDepth: 1,
  delayMix: 0.38, delayFeedback: 0.4, reverbMix: 0.25, volume: 0.4,
});
/** Eco legata al tempo: frazione di uno step (0.5 = raddoppia le note, 0.75 = eco puntata) */
export const seqAt = (snd, bpm, frac = 0.5, label = snd.label) => vary(snd, label, { delayTime: +(60 / bpm / 4 * frac).toFixed(4) });
