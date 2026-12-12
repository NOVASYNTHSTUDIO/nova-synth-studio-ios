/**
 * PIOGGIA SU NEON CITY — brano ORIGINALE ispirato allo stile synth cinematografico
 * anni '80 (pad lenti, ottoni sintetici, lead con vibrato e glide, pioggia).
 * Nessun tema o melodia di colonne sonore protette. FA lidio / RE minore, 52 BPM.
 *   node demo/compose/stile-neon.mjs
 */
import { Song, drumPattern, n, env, hold, close, root, spread, chord, sound } from "./lib.mjs";
import * as S from "./sounds.mjs";

const OUT = new URL("..", import.meta.url).pathname;
const song = new Song({
  id: "demo-neon-city", name: "NOVA - PIOGGIA SU NEON CITY", bpm: 52, kit: "ANALOG", synthGain: 0.5, drumGain: 0.42,
  credits: "Brano originale di Christian Brogi con Vibraniam NOVA Synth, ispirato allo stile delle colonne sonore elettroniche anni '80.",
  trackMix: [
    { volume: 0.6, pan: 0, mute: false, solo: false }, { volume: 0.78, pan: 0, mute: false, solo: false },
    { volume: 0.66, pan: 0.08, mute: false, solo: false }, { volume: 0.55, pan: -0.15, mute: false, solo: false },
  ],
  drumParams: {
    KICK: { tune: 44, decay: 0.7, volume: 1.15 }, SNARE: { tune: 150, decay: 0.55, volume: 0.95 }, CLAP: { tune: 800, decay: 0.45, volume: 0.7 },
    HIHAT_C: { tune: 8000, decay: 0.04, volume: 0.45 }, TOM_L: { tune: 87.3, decay: 1.0, volume: 0.95 }, CYMBAL: { tune: 4200, decay: 2.6, volume: 0.5 },
  },
});
const BRASS = sound("NOVA NEON BRASS", "CS80 PAD", { ...env(0.9, 0.6, 0.85, 0.4), osc1Pan: -0.7, osc2Pan: 0.7, stereoWidth: 0.85, autoPanMix: 0.3, autoPanRate: 0.05, autoPanDepth: 0.9, reverbMix: 0.65, reverbType: "bigplate", reverbDecay: 0.95, volume: 0.55 });
const RAIN = sound("NOVA NEON RAIN", "WIND", { ...env(2.5, 0.5, 0.9, 0.4), stereoWidth: 0.9, autoPanMix: 0.4, autoPanRate: 0.11, volume: 0.35 });
const NEON = S.vary(S.LEAD_BIG, "NOVA NEON LEAD", { portamento: 0.28, lfoDepth: 0.09, lfoRate: 4.6, lfoDelay: 0.7, lfoFadeTime: 1.2, delayMix: 0.42, delayTime: 0.87, delayFeedback: 0.5, reverbMix: 0.6, volume: 0.58 });
const DROPS = S.vary(S.BELLS, "NOVA NEON DROPS", { delayTime: 0.58, delayFeedback: 0.55, delayMix: 0.45, volume: 0.32 });
const T = (snd, notes) => (notes?.length ? { snd, notes } : null);
const B = (chs, ...t) => song.bank(t, chs.map(chord));
const span = (c) => 32 / c.length;
const each = (chs, f) => chs.flatMap((c, i) => f(c, i * span(chs), span(chs)));
const pad = (chs, lo = 53) => T(BRASS, each(chs, (c, o, L) => hold(close(c, lo).concat(close(c, lo + 12)), o, L - 1)));
const bass = (chs) => T(S.BASS_SUB, each(chs, (c, o, L) => [[root(c, 26), o, L - 1]]));
const drops = (chs, lo) => T(DROPS, each(chs, (c, o, L) => [2, 7, 11].filter((s) => s < L - 4).map((s, k) => [close(c, lo)[(k * 2) % 3] + 12, o + s, 1])));
const mel = (a) => T(NEON, a.map(([s, st, l]) => [n(s), st, l]));
const D = {
  none: song.drum(drumPattern()),
  far: song.drum(drumPattern({ TOM_L: "X...............................", CYMBAL: "................X..............." })),
  slow: song.drum(drumPattern({ KICK: "X.........X.....X.........X.....", SNARE: "........X...............X.......", CLAP: "........x...............x.......", HIHAT_C: "x...x...x...x...x...x...x...x..." })),
  slowFill: song.drum(drumPattern({ KICK: "X.........X.....X.........X.....", SNARE: "........X...............X...XxXX", CLAP: "........x...............x.......", HIHAT_C: "x...x...x...x...x...x...x......." , TOM_L: "............................x.xX"})),
};
// armonie: Fmaj7 (lidio con il SI) → Ebmaj7 → Dm9 → Csus2 ...
const A = ["Fmaj7", "Ebmaj7"], Bh = ["Dm7", "Bbmaj7"], C = ["Gm7", "Asus4"], E = ["Dm7", "Dm7"];
const r1 = B(["Fmaj7", "Fmaj7"], T(RAIN, [[n("F3"), 0, 31]]), T(S.DRONE, [[n("F1"), 0, 31]]), null, T(DROPS, [[n("C6"), 4, 1], [n("A5"), 12, 1], [n("E6"), 20, 1], [n("G5"), 28, 1]]));
const r2 = B(A, pad(A), bass(A), null, drops(A, 65));
const r3 = B(Bh, pad(Bh), bass(Bh), null, drops(Bh, 65));
const r4 = B(C, pad(C), bass(C), null, drops(C, 62));
const m1 = B(A, pad(A), bass(A), mel([["C5", 0, 4], ["E5", 4, 4], ["G5", 8, 8], ["Bb4", 16, 4], ["D5", 20, 4], ["G5", 24, 7]]), drops(A, 65));
const m2 = B(Bh, pad(Bh), bass(Bh), mel([["A5", 0, 12], ["F5", 12, 4], ["D5", 16, 4], ["F5", 20, 4], ["A5", 24, 7]]), drops(Bh, 65));
const m3 = B(C, pad(C), bass(C), mel([["Bb5", 0, 8], ["D6", 8, 8], ["E6", 16, 8], ["C#6", 24, 7]]), drops(C, 62));
const m4 = B(E, pad(E), bass(E), mel([["D6", 0, 16], ["A5", 16, 15]]), T(S.TIMPANI, [[n("D2"), 0, 8]]));
const h1 = B(A, pad(A, 48), bass(A), mel([["G6", 0, 4], ["E6", 4, 12], ["D6", 16, 4], ["G6", 20, 11]]), T(S.STRINGS, each(A, (c, o, L) => hold(spread(chord(c), 72, 91), o, L - 1))));
const h2 = B(Bh, pad(Bh, 48), bass(Bh), mel([["F6", 0, 8], ["A6", 8, 8], ["D6", 16, 8], ["F6", 24, 7]]), T(S.STRINGS, each(Bh, (c, o, L) => hold(spread(chord(c), 72, 91), o, L - 1))));
const end = B(["Fmaj7", "Fmaj7"], T(RAIN, [[n("F3"), 0, 28]]), T(S.DRONE, [[n("F1"), 0, 28]]), mel([["E6", 0, 24]]), T(DROPS, [[n("C6"), 4, 1], [n("A5"), 12, 1], [n("E6"), 20, 1]]));
const plan = [[r1, D.none], [r1, D.far], [r2, D.none], [r3, D.none], [r4, D.far], [r2, D.none],
  [m1, D.slow], [m2, D.slow], [m3, D.slow], [m4, D.slowFill], [h1, D.slow], [h2, D.slow], [m3, D.slow], [m4, D.slowFill],
  [r2, D.none], [r3, D.far], [end, D.none], [end, D.none]];
for (const [b, d] of plan) song.play(b, d);
song.automate(0, 10, "reverbMix", 0.72); song.automate(2, 10, "reverbMix", 0.65);
song.write(OUT, "NOVA_Stile_Neon_Pioggia_su_Neon_City");
