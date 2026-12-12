/**
 * ORIZZONTE — brano da 5 minuti (MI minore, 60 BPM, 38 blocchi da 8 s)
 * Ambient → groove lento → stacco corale "pesante" con timpani (ispirazione,
 * nessuna melodia altrui) → pausa sospesa con assolo → climax con l'orchestra
 * di synth (fino a ~30 note insieme) → coda.   node demo/compose/orizzonte.mjs
 */
import { Song, drumPattern, n, chord, close, root, spread, hold, env } from "./lib.mjs";
import * as S from "./sounds.mjs";

const OUT = new URL("..", import.meta.url).pathname;
const song = new Song({
  id: "demo-orizzonte", name: "NOVA - ORIZZONTE (5 min)", bpm: 60, kit: "ANALOG", synthGain: 0.4, drumGain: 0.44,
  credits: "Elaborazione di Christian Brogi con Vibraniam NOVA Synth",
  trackMix: [
    { volume: 0.6, pan: 0, mute: false, solo: false },
    { volume: 0.8, pan: 0, mute: false, solo: false },
    { volume: 0.64, pan: 0.1, mute: false, solo: false },
    { volume: 0.62, pan: -0.1, mute: false, solo: false },
  ],
  drumParams: {
    KICK: { tune: 43, decay: 0.7, volume: 1.25 }, SNARE: { tune: 160, decay: 0.34, volume: 1.0 },
    HIHAT_C: { tune: 7000, decay: 0.05, volume: 0.6 }, HIHAT_O: { tune: 7000, decay: 0.5, volume: 0.5 },
    CLAP: { tune: 900, decay: 0.32, volume: 0.85 }, TOM_H: { tune: 165, decay: 0.5, volume: 0.95 },
    TOM_M: { tune: 105, decay: 0.65, volume: 1.0 }, TOM_L: { tune: 55, decay: 0.95, volume: 1.1 },
    RIM: { tune: 880, decay: 0.1, volume: 0.6 }, COWBELL: { tune: 415, decay: 0.9, volume: 0.4 },
    CYMBAL: { tune: 4500, decay: 2.0, volume: 0.66 }, PERC: { tune: 290, decay: 0.2, volume: 0.7 },
  },
});

// suoni locali
const STAB = S.vary(S.CHOIR, "NOVA CHOIR STAB", { ...env(0.01, 0.25, 0.7, 0.12), volume: 0.5, autoPanMix: 0 });
const ORGAN_STAB = S.vary(S.ORGAN, "NOVA ORGAN STAB", { ...env(0.005, 0.2, 0.8, 0.12), volume: 0.42 });
const HUGE_PAD = S.vary(S.PAD_GLASS, "NOVA OCEAN OF SYNTHS", { volume: 0.3, reverbMix: 0.6 });
const HUGE_STR = S.vary(S.STRINGS, "NOVA SKY STRINGS", { volume: 0.28 });

const T = (snd, notes) => ({ snd, notes });
const B = (chs, t1, t2, t3, t4) => song.bank([t1, t2, t3, t4], chs.map(chord));
const span = (chs) => 32 / chs.length;
const each = (chs, f) => chs.flatMap((c, i) => f(c, i * span(chs), span(chs)));
const pad = (chs, snd = S.PAD, lo = 55) => T(snd, each(chs, (c, o, L) => hold(close(c, lo), o, L - 1)));
const huge = (chs, lo, hi, snd) => T(snd, each(chs, (c, o, L) => hold(spread(chord(c), lo, hi), o, L - 1)));
const bassSlide = (chs, snd = S.BASS_DEEP) => T(snd, each(chs, (c, o, L) => { const r = root(c, 28); return [[r, o, L - 3], [r + 12, o + L - 3, 2], [r, o + L - 1, 1]]; }));
const bassHold = (chs) => T(S.BASS_SUB, each(chs, (c, o, L) => [[root(c, 28), o, L]]));
const bassTres = (chs) => T(S.BASS_DEEP, each(chs, (c, o, L) => { const r = root(c, 28); return L === 8 ? [[r, o, 3], [r + 12, o + 3, 2], [r, o + 5, 1], [r + 12, o + 6, 2]] : [[r, o, 3], [r + 12, o + 3, 3], [r, o + 6, 2], [r + 7, o + 8, 4], [r + 12, o + 12, 2], [r, o + 14, 2]]; }));
const pound = (chs, snd, lo) => T(snd, each(chs, (c, o, L) => Array.from({ length: L / 2 }, (_, k) => hold(close(c, lo), o + k * 2, 1)).flat()));
const mel = (snd, arr) => T(snd, arr.map(([s, st, l]) => [n(s), st, l]));
const timp = (arr) => T(S.TIMPANI, arr.map(([s, st, l = 4]) => [n(s), st, l]));
const X2 = (s) => s + s;

// ── Batteria ──────────────────────────────────────────────────────────────────
const D = {
  none: song.drum(drumPattern()),
  air: song.drum(drumPattern({ TOM_L: "X...............................", CYMBAL: "................x..............." })),
  floyd: song.drum(drumPattern({ KICK: X2("X.....x.X.....x."), SNARE: X2("....X.......X..."), HIHAT_C: X2("x.x.x.x.x.x.x.x."), HIHAT_O: X2("..............x.") })),
  floydFill: song.drum(drumPattern({ KICK: "X.....x.X.....x.X.....x.X.......", SNARE: "....X.......X.......X.......XxXX", HIHAT_C: "x.x.x.x.x.x.x.x.x.x.x.x.x.x.....", TOM_H: "........................X.x.....", TOM_M: "..........................X.x...", CYMBAL: "X..............................." })),
  // stacco "corale": cassa su ogni movimento, timpano (tom basso) che martella, piatti
  pound: song.drum(drumPattern({ KICK: X2("X...X...X...X..."), TOM_L: X2("X.x.X.x.X.x.X.x."), CYMBAL: "X...............X...............", SNARE: X2("....X.......X...") })),
  poundRoll: song.drum(drumPattern({ KICK: "X...X...X...X...X...X...X.X.XXXX", TOM_L: "X.x.X.x.X.x.X.x.XxxxXxxxXxXxXXXX", CYMBAL: "X...............X..............X", SNARE: "....X.......X.......X...x.x.XXXX" })),
  climax: song.drum(drumPattern({ KICK: X2("X.x.x.x.X.x.x.x."), SNARE: X2("....X.......X..."), CLAP: X2("....x.......x..."), HIHAT_O: X2(".x.x.x.x.x.x.x.x"), CYMBAL: "X.......x.......X.......x.......", TOM_L: X2("X..X......X..X..") })),
  climaxFill: song.drum(drumPattern({ KICK: "X.x.x.x.X.x.x.x.X.x.x.x.X.....XX", SNARE: "....X.......X.......X...XxXxXXXX", HIHAT_O: ".x.x.x.x.x.x.x.x.x.x.x.x........", CYMBAL: "X...............X...............", TOM_L: "X..X......X..X..X.x.X.x.XXXXXXXX" })),
  apex: song.drum(drumPattern({ KICK: "X...X...X...X...X...............", TOM_L: "X.x.X.x.X.x.X.x.XxxxXxxxXxxxXxxx", CYMBAL: "X...............X..............." })),
  outro: song.drum(drumPattern({ KICK: "X.......................X.......", TOM_L: "X...............x..............." })),
};

// ── A: ambient ────────────────────────────────────────────────────────────────
const bellsA = mel(S.BELLS, [["B5", 2, 2], ["E6", 8, 2], ["G6", 14, 2], ["F#6", 20, 2], ["B5", 26, 2]]);
const a1 = B(["Em", "Em"], pad(["Em", "Em"], S.PAD_DRIFT), T(S.DRONE, [[n("E2"), 0, 31]]), bellsA, timp([["E1", 0, 8]]));
const a2 = B(["C", "Am"], pad(["C", "Am"], S.PAD_DRIFT), T(S.DRONE, [[n("C2"), 0, 15], [n("A1"), 16, 15]]), mel(S.BELLS, [["G6", 2, 2], ["E6", 8, 2], ["C6", 14, 2], ["A5", 20, 2], ["E6", 26, 2]]), null);
const a3 = B(["Em", "D"], pad(["Em", "D"]), bassSlide(["Em", "D"]), null, timp([["E1", 0, 6], ["D2", 16, 6]]));
const a4 = B(["C", "B"], pad(["C", "B"]), bassSlide(["C", "B"]), null, timp([["C2", 0, 6], ["B1", 16, 4], ["B1", 24, 2], ["B1", 26, 2]]));
const a5 = B(["Em", "D"], pad(["Em", "D"]), bassSlide(["Em", "D"]), mel(S.LEAD_SOFT, [["B4", 0, 6], ["E5", 6, 4], ["G5", 10, 6], ["F#5", 16, 8], ["A5", 24, 7]]), null);
const a6 = B(["C", "B"], pad(["C", "B"]), bassSlide(["C", "B"]), mel(S.LEAD_SOFT, [["G5", 0, 8], ["E5", 8, 8], ["F#5", 16, 8], ["D#5", 24, 7]]), timp([["B1", 24, 2], ["B1", 26, 2]]));

// ── B: groove lento ───────────────────────────────────────────────────────────
const P1 = ["Em", "C", "G", "D"], P2 = ["Am", "C", "B", "B"];
const L1 = mel(S.LEAD, [["B4", 0, 6], ["E5", 6, 2], ["G5", 8, 6], ["E5", 14, 2], ["D5", 16, 4], ["B4", 20, 4], ["A4", 24, 6], ["F#4", 30, 2]]);
const L2 = mel(S.LEAD, [["C5", 0, 4], ["E5", 4, 4], ["G5", 8, 6], ["F#5", 14, 2], ["F#5", 16, 8], ["D#5", 24, 4], ["B4", 28, 3]]);
const L3 = mel(S.LEAD, [["E5", 0, 4], ["G5", 4, 2], ["B5", 6, 2], ["C6", 8, 8], ["B5", 16, 4], ["G5", 20, 4], ["A5", 24, 8]]);
const L4 = mel(S.LEAD, [["A5", 0, 8], ["G5", 8, 4], ["E5", 12, 4], ["D#5", 16, 8], ["F#5", 24, 4], ["B5", 28, 3]]);
const b1 = B(P1, pad(P1), bassTres(P1), L1, null), b2 = B(P2, pad(P2), bassTres(P2), L2, null);
const b3 = B(P1, pad(P1, S.PAD_GLASS), bassTres(P1), L3, mel(S.ARP, P1.flatMap((c, i) => close(c, 67).map((m, k) => [m, i * 8 + k * 2, 1])))), b4 = B(P2, pad(P2, S.PAD_GLASS), bassTres(P2), L4, timp([["B1", 16, 4], ["B1", 24, 2], ["B1", 26, 2], ["B1", 28, 2]]));

// ── C: stacco corale con timpani ──────────────────────────────────────────────
const c1 = B(["Em", "Em"], pound(["Em", "Em"], STAB, 52), T(S.BASS_DEEP, Array.from({ length: 16 }, (_, k) => [k % 4 === 3 ? n("E2") : n("E1"), k * 2, 2])), pound(["Em", "Em"], ORGAN_STAB, 64), timp(Array.from({ length: 8 }, (_, k) => [k % 2 ? "B1" : "E1", k * 4, 3])));
const c2 = B(["C", "D", "Em", "Em"], pound(["C", "D", "Em", "Em"], STAB, 52), T(S.BASS_DEEP, each(["C", "D", "Em", "Em"], (c, o) => [0, 2, 4, 6].map((k) => [root(c, 28) + (k === 6 ? 12 : 0), o + k, 2]))), pound(["C", "D", "Em", "Em"], ORGAN_STAB, 64), timp([["C2", 0, 3], ["C2", 4, 3], ["D2", 8, 3], ["D2", 12, 3], ["E1", 16, 3], ["B1", 20, 3], ["E1", 24, 3], ["B1", 28, 2]]));
const c4 = B(["Am", "B"], pound(["Am", "B"], STAB, 52), T(S.BASS_DEEP, [[n("A1"), 0, 14], [n("A2"), 14, 2], [n("B1"), 16, 12], [n("B2"), 28, 4]]), pound(["Am", "B"], ORGAN_STAB, 64), timp([["A1", 0, 4], ["A1", 8, 4], ["B1", 16, 2], ["B1", 18, 2], ["B1", 20, 2], ["B1", 22, 2], ["B1", 24, 2], ["B1", 26, 2]]));

// ── D: pausa sospesa con assolo ───────────────────────────────────────────────
const d1 = B(["C", "G"], pad(["C", "G"], S.PAD_DRIFT), bassHold(["C", "G"]), mel(S.LEAD, [["G5", 0, 4], ["E5", 4, 12], ["D5", 16, 4], ["B5", 20, 11]]), null);
const d2 = B(["Am", "Em"], pad(["Am", "Em"], S.PAD_DRIFT), bassHold(["Am", "Em"]), mel(S.LEAD, [["C6", 0, 8], ["A5", 8, 8], ["B5", 16, 8], ["G5", 24, 7]]), mel(S.BELLS, [["E6", 4, 2], ["A6", 12, 2], ["G6", 20, 2], ["E6", 28, 2]]));
const d3 = B(["C", "D"], pad(["C", "D"], S.PAD_DRIFT), bassHold(["C", "D"]), mel(S.LEAD, [["E5", 0, 8], ["G5", 8, 8], ["F#5", 16, 4], ["A5", 20, 11]]), null);
const d4 = B(["B", "B"], pad(["B", "B"], S.PAD_DRIFT), T(S.BASS_SUB, [[n("B1"), 0, 16], [n("B0"), 16, 16]]), mel(S.LEAD, [["B5", 0, 12], ["F#5", 12, 4], ["D#6", 16, 8], ["B5", 24, 7]]), timp([["B1", 16, 4], ["B1", 22, 2], ["B1", 24, 2], ["B1", 26, 2]]));

// ── E: climax, orchestra di synth (T1 ~16 note + T4 ~12 note + basso + lead) ──
const H1 = (chs) => huge(chs, 40, 91, HUGE_PAD), H4 = (chs) => huge(chs, 55, 98, HUGE_STR);
const E1 = mel(S.LEAD_BIG, [["E6", 0, 6], ["D6", 6, 2], ["E6", 8, 4], ["G6", 12, 4], ["D6", 16, 6], ["B5", 22, 2], ["A5", 24, 4], ["D6", 28, 3]]);
const E2 = mel(S.LEAD_BIG, [["C6", 0, 4], ["E6", 4, 4], ["G6", 8, 6], ["E6", 14, 2], ["F#6", 16, 8], ["D#6", 24, 4], ["F#6", 28, 3]]);
const P3 = ["C", "D", "Em", "Em"];
const E3 = mel(S.LEAD_BIG, [["G6", 0, 8], ["F#6", 8, 4], ["A6", 12, 4], ["B6", 16, 15]]);
const e1 = B(P1, H1(P1), bassTres(P1), E1, H4(P1)), e2 = B(P2, H1(P2), bassTres(P2), E2, H4(P2)), e3 = B(P3, H1(P3), bassTres(P3), E3, H4(P3));

// ── F: coda ───────────────────────────────────────────────────────────────────
const f1 = B(["Em", "C"], pad(["Em", "C"], S.PAD_GLASS), bassHold(["Em", "C"]), mel(S.LEAD_SOFT, [["B5", 0, 15], ["G5", 16, 15]]), timp([["E1", 0, 8]]));
const f2 = B(["Am", "B"], pad(["Am", "B"], S.PAD_GLASS), bassHold(["Am", "B"]), mel(S.LEAD_SOFT, [["E5", 0, 15], ["D#5", 16, 15]]), timp([["B1", 16, 6]]));
const f3 = B(["Em", "Em"], pad(["Em", "Em"], S.PAD_DRIFT), T(S.DRONE, [[n("E2"), 0, 31]]), mel(S.LEAD_SOFT, [["E5", 0, 24]]), mel(S.BELLS, [["B5", 4, 2], ["G5", 12, 2], ["E5", 20, 2]]));
const f4 = B(["Emadd9", "Emadd9"], T(S.PAD_DRIFT, hold([...close("Em", 52), n("F#4"), n("B4")], 0, 24)), T(S.DRONE, [[n("E2"), 0, 24]]), null, timp([["E1", 0, 10]]));

// ── Struttura (1 blocco = 8 s) ────────────────────────────────────────────────
const plan = [
  [a1, D.none], [a2, D.none], [a3, D.air], [a4, D.air], [a5, D.none], [a6, D.air],              // 0:00 ambient
  [b1, D.floyd], [b2, D.floyd], [b3, D.floyd], [b4, D.floydFill], [b1, D.floyd], [b4, D.floydFill], // 0:48 groove
  [c1, D.pound], [c2, D.pound], [c1, D.pound], [c4, D.poundRoll],                               // 1:36 stacco corale
  [d1, D.none], [d2, D.none], [d3, D.air], [d4, D.none],                                         // 2:08 sospensione
  [e1, D.climax], [e2, D.climax], [e1, D.climax], [e2, D.climaxFill], [e3, D.apex],              // 2:40 climax
  [e1, D.climax], [e2, D.climax], [e1, D.climax], [e2, D.climaxFill], [e3, D.apex],              // 3:20 climax 2
  [f1, D.outro], [f2, D.none], [f1, D.none], [f2, D.outro], [f3, D.none], [f3, D.none], [f4, D.none], [f4, D.none], // 4:00 coda
];
for (const [b, d] of plan) song.play(b, d);
// spazio: più riverbero e shimmer nel climax, poi si richiude
song.automate(0, 20, "reverbMix", 0.68); song.automate(0, 20, "shimmerAmount", 0.25);
song.automate(0, 30, "shimmerAmount", 0.4); song.automate(3, 20, "reverbMix", 0.62);
song.automate(2, 16, "reverbMix", 0.58); song.automate(2, 30, "reverbMix", 0.62);
song.write(OUT, "NOVA_Demo_Orizzonte_5min");
