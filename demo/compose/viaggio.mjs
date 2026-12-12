/**
 * IL VIAGGIO — suite da 10 minuti (RE minore → RE maggiore, 56 BPM, 70 blocchi da 8,6 s)
 * I Alba · II Cammino · III Rito · IV Spazio · V Ascesa · VI Ritorno
 * node demo/compose/viaggio.mjs
 */
import { Song, drumPattern, n, chord, close, root, spread, hold, env } from "./lib.mjs";
import * as S from "./sounds.mjs";

const OUT = new URL("..", import.meta.url).pathname;
const song = new Song({
  id: "demo-il-viaggio", name: "NOVA - IL VIAGGIO (10 min)", bpm: 56, kit: "ANALOG", synthGain: 0.4, drumGain: 0.44,
  credits: "Elaborazione di Christian Brogi con Vibraniam NOVA Synth",
  trackMix: [
    { volume: 0.6, pan: 0, mute: false, solo: false },
    { volume: 0.8, pan: 0, mute: false, solo: false },
    { volume: 0.64, pan: 0.1, mute: false, solo: false },
    { volume: 0.62, pan: -0.1, mute: false, solo: false },
  ],
  drumParams: {
    KICK: { tune: 43, decay: 0.7, volume: 1.25 }, SNARE: { tune: 158, decay: 0.34, volume: 1.0 },
    HIHAT_C: { tune: 7000, decay: 0.05, volume: 0.6 }, HIHAT_O: { tune: 7000, decay: 0.5, volume: 0.5 },
    CLAP: { tune: 900, decay: 0.32, volume: 0.85 }, TOM_H: { tune: 160, decay: 0.5, volume: 0.95 },
    TOM_M: { tune: 102, decay: 0.65, volume: 1.0 }, TOM_L: { tune: 55, decay: 1.0, volume: 1.1 },
    RIM: { tune: 880, decay: 0.1, volume: 0.6 }, COWBELL: { tune: 415, decay: 0.9, volume: 0.4 },
    CYMBAL: { tune: 4500, decay: 2.0, volume: 0.66 }, PERC: { tune: 290, decay: 0.2, volume: 0.7 },
  },
});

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
const bassSlide = (chs) => T(S.BASS_DEEP, each(chs, (c, o, L) => { const r = root(c, 28); return [[r, o, L - 3], [r + 12, o + L - 3, 2], [r, o + L - 1, 1]]; }));
const bassHold = (chs) => T(S.BASS_SUB, each(chs, (c, o, L) => [[root(c, 28), o, L]]));
const bassTres = (chs) => T(S.BASS_DEEP, each(chs, (c, o, L) => { const r = root(c, 28); return L === 8 ? [[r, o, 3], [r + 12, o + 3, 2], [r, o + 5, 1], [r + 12, o + 6, 2]] : [[r, o, 3], [r + 12, o + 3, 3], [r, o + 6, 2], [r + 7, o + 8, 4], [r + 12, o + 12, 2], [r, o + 14, 2]]; }));
const pound = (chs, snd, lo) => T(snd, each(chs, (c, o, L) => Array.from({ length: L / 2 }, (_, k) => hold(close(c, lo), o + k * 2, 1)).flat()));
const mel = (snd, arr) => T(snd, arr.map(([s, st, l]) => [n(s), st, l]));
const timp = (arr) => T(S.TIMPANI, arr.map(([s, st, l = 4]) => [n(s), st, l]));
const arp = (chs, lo) => T(S.ARP, each(chs, (c, o, L) => Array.from({ length: L / 2 }, (_, k) => [close(c, lo)[k % 3] + (k % 6 >= 3 ? 12 : 0), o + k * 2, 1])));
const X2 = (s) => s + s;

const D = {
  none: song.drum(drumPattern()),
  air: song.drum(drumPattern({ TOM_L: "X...............................", CYMBAL: "................x..............." })),
  soft: song.drum(drumPattern({ KICK: X2("X.......X......."), RIM: X2("....x.......x..."), HIHAT_C: X2("..x...x...x...x.") })),
  floyd: song.drum(drumPattern({ KICK: X2("X.....x.X.....x."), SNARE: X2("....X.......X..."), HIHAT_C: X2("x.x.x.x.x.x.x.x."), HIHAT_O: X2("..............x.") })),
  floydFill: song.drum(drumPattern({ KICK: "X.....x.X.....x.X.....x.X.......", SNARE: "....X.......X.......X.......XxXX", HIHAT_C: "x.x.x.x.x.x.x.x.x.x.x.x.x.x.....", TOM_H: "........................X.x.....", TOM_M: "..........................X.x...", CYMBAL: "X..............................." })),
  tribal: song.drum(drumPattern({ KICK: X2("X.....x.X.....x."), SNARE: X2("....X.......X..."), HIHAT_C: X2("x.x.x.x.x.x.x.x."), TOM_L: X2("...X......X....."), TOM_M: X2("......X.......X."), PERC: X2(".....x.......x..") })),
  drive: song.drum(drumPattern({ KICK: X2("X.x.x.x.X.x.x.x."), SNARE: X2("....X.......X..."), CLAP: X2("....x.......x..."), HIHAT_O: X2(".x.x.x.x.x.x.x.x"), CYMBAL: "X...............................", TOM_L: X2("...X.......X....") })),
  pound: song.drum(drumPattern({ KICK: X2("X...X...X...X..."), TOM_L: X2("X.x.X.x.X.x.X.x."), CYMBAL: "X...............X...............", SNARE: X2("....X.......X...") })),
  poundRoll: song.drum(drumPattern({ KICK: "X...X...X...X...X...X...X.X.XXXX", TOM_L: "X.x.X.x.X.x.X.x.XxxxXxxxXxXxXXXX", CYMBAL: "X...............X..............X", SNARE: "....X.......X.......X...x.x.XXXX" })),
  climax: song.drum(drumPattern({ KICK: X2("X.x.x.x.X.x.x.x."), SNARE: X2("....X.......X..."), CLAP: X2("....x.......x..."), HIHAT_O: X2(".x.x.x.x.x.x.x.x"), CYMBAL: "X.......x.......X.......x.......", TOM_L: X2("X..X......X..X..") })),
  climaxFill: song.drum(drumPattern({ KICK: "X.x.x.x.X.x.x.x.X.x.x.x.X.....XX", SNARE: "....X.......X.......X...XxXxXXXX", HIHAT_O: ".x.x.x.x.x.x.x.x.x.x.x.x........", CYMBAL: "X...............X...............", TOM_L: "X..X......X..X..X.x.X.x.XXXXXXXX" })),
  apex: song.drum(drumPattern({ KICK: "X...X...X...X...X...............", TOM_L: "X.x.X.x.X.x.X.x.XxxxXxxxXxxxXxxx", CYMBAL: "X...............X..............." })),
  outro: song.drum(drumPattern({ KICK: "X.......................X.......", TOM_L: "X...............x..............." })),
};

// ── I · ALBA ──────────────────────────────────────────────────────────────────
const i1 = B(["Dm", "Dm"], pad(["Dm", "Dm"], S.PAD_DRIFT), T(S.DRONE, [[n("D2"), 0, 31]]), mel(S.BELLS, [["A5", 2, 2], ["D6", 8, 2], ["F6", 14, 2], ["E6", 20, 2], ["A5", 26, 2]]), timp([["D2", 0, 8]]));
const i2 = B(["Bb", "F"], pad(["Bb", "F"], S.PAD_DRIFT), T(S.DRONE, [[n("Bb1"), 0, 15], [n("F1"), 16, 15]]), mel(S.BELLS, [["F6", 2, 2], ["D6", 8, 2], ["C6", 20, 2], ["A5", 26, 2]]), null);
const i3 = B(["Gm", "A"], pad(["Gm", "A"], S.PAD_DRIFT), T(S.DRONE, [[n("G1"), 0, 15], [n("A1"), 16, 15]]), null, timp([["G1", 0, 6], ["A1", 16, 4], ["A1", 24, 2], ["A1", 26, 2]]));
const i4 = B(["Dm", "C"], pad(["Dm", "C"]), bassSlide(["Dm", "C"]), mel(S.BELLS, [["D6", 4, 2], ["A5", 12, 2], ["G5", 20, 2], ["G6", 28, 2]]), timp([["D2", 0, 6], ["C2", 16, 6]]));
const i1b = B(["Dm", "Dm"], pad(["Dm", "Dm"]), bassSlide(["Dm", "Dm"]), mel(S.LEAD_SOFT, [["A4", 0, 8], ["D5", 8, 8], ["F5", 16, 8], ["E5", 24, 7]]), null);
const i2b = B(["Bb", "F"], pad(["Bb", "F"]), bassSlide(["Bb", "F"]), mel(S.LEAD_SOFT, [["D5", 0, 12], ["F5", 12, 4], ["A5", 16, 8], ["C6", 24, 7]]), null);
const i3b = B(["Gm", "A"], pad(["Gm", "A"]), bassSlide(["Gm", "A"]), mel(S.LEAD_SOFT, [["Bb5", 0, 8], ["G5", 8, 8], ["A5", 16, 4], ["C#6", 20, 11]]), timp([["A1", 24, 2], ["A1", 26, 2]]));
const i4b = B(["Dm", "C"], pad(["Dm", "C"]), bassSlide(["Dm", "C"]), mel(S.LEAD_SOFT, [["D6", 0, 12], ["A5", 12, 4], ["G5", 16, 8], ["E5", 24, 7]]), timp([["C2", 24, 2], ["C2", 26, 2], ["C2", 28, 2]]));

// ── II · CAMMINO ──────────────────────────────────────────────────────────────
const Q1 = ["Dm", "Bb", "F", "C"], Q2 = ["Gm", "Bb", "C", "A"];
const k1 = B(Q1, pad(Q1), bassTres(Q1), mel(S.LEAD, [["D5", 0, 6], ["F5", 6, 2], ["D5", 8, 4], ["Bb4", 12, 4], ["C5", 16, 6], ["A4", 22, 2], ["G4", 24, 4], ["E5", 28, 3]]), null);
const k2 = B(Q2, pad(Q2), bassTres(Q2), mel(S.LEAD, [["G5", 0, 6], ["F5", 6, 2], ["F5", 8, 8], ["E5", 16, 4], ["G5", 20, 4], ["C#5", 24, 4], ["E5", 28, 3]]), null);
const k3 = B(Q1, pad(Q1, S.PAD_GLASS), bassTres(Q1), mel(S.LEAD, [["A5", 0, 8], ["F5", 8, 4], ["D5", 12, 4], ["C5", 16, 4], ["F5", 20, 4], ["E5", 24, 4], ["G5", 28, 3]]), arp(Q1, 62));
const k4 = B(Q2, pad(Q2, S.PAD_GLASS), bassTres(Q2), mel(S.LEAD, [["Bb5", 0, 4], ["A5", 4, 2], ["G5", 6, 2], ["F5", 8, 4], ["D5", 12, 4], ["E5", 16, 8], ["A5", 24, 4], ["C#6", 28, 3]]), arp(Q2, 62));
const k5 = B(["Bb", "C", "Dm", "Dm"], pad(["Bb", "C", "Dm", "Dm"], S.CHOIR), bassTres(["Bb", "C", "Dm", "Dm"]), mel(S.LEAD, [["F5", 0, 8], ["G5", 8, 8], ["A5", 16, 15]]), timp([["Bb1", 0, 4], ["C2", 8, 4], ["D2", 16, 8]]));
const k6 = B(["Gm", "A", "Dm", "Dm"], pad(["Gm", "A", "Dm", "Dm"], S.CHOIR), bassTres(["Gm", "A", "Dm", "Dm"]), mel(S.LEAD, [["Bb5", 0, 8], ["C#6", 8, 8], ["D6", 16, 15]]), timp([["G1", 0, 4], ["A1", 8, 4], ["D2", 16, 4], ["A1", 24, 2], ["A1", 26, 2]]));

// ── III · RITO (stacco corale, timpani) ───────────────────────────────────────
const r1 = B(["Dm", "Dm"], pound(["Dm", "Dm"], STAB, 50), T(S.BASS_DEEP, Array.from({ length: 16 }, (_, k) => [k % 4 === 3 ? n("D2") : n("D1"), k * 2, 2])), pound(["Dm", "Dm"], ORGAN_STAB, 62), timp(Array.from({ length: 8 }, (_, k) => [k % 2 ? "A1" : "D2", k * 4, 3])));
const r2 = B(["Bb", "C", "Dm", "Dm"], pound(["Bb", "C", "Dm", "Dm"], STAB, 50), T(S.BASS_DEEP, each(["Bb", "C", "Dm", "Dm"], (c, o) => [0, 2, 4, 6].map((k) => [root(c, 28) + (k === 6 ? 12 : 0), o + k, 2]))), pound(["Bb", "C", "Dm", "Dm"], ORGAN_STAB, 62), timp([["Bb1", 0, 3], ["Bb1", 4, 3], ["C2", 8, 3], ["C2", 12, 3], ["D2", 16, 3], ["A1", 20, 3], ["D2", 24, 3], ["A1", 28, 2]]));
const r3 = B(["Gm", "A"], pound(["Gm", "A"], STAB, 50), T(S.BASS_DEEP, [[n("G1"), 0, 14], [n("G2"), 14, 2], [n("A1"), 16, 12], [n("A2"), 28, 4]]), pound(["Gm", "A"], ORGAN_STAB, 62), timp([["G1", 0, 4], ["G1", 8, 4], ["A1", 16, 2], ["A1", 18, 2], ["A1", 20, 2], ["A1", 22, 2], ["A1", 24, 2], ["A1", 26, 2]]));

// ── IV · SPAZIO (sospensione, assolo) ─────────────────────────────────────────
const s1 = B(["F", "C"], pad(["F", "C"], S.PAD_DRIFT), bassHold(["F", "C"]), mel(S.LEAD, [["A5", 0, 4], ["C6", 4, 12], ["G5", 16, 4], ["E6", 20, 11]]), mel(S.BELLS, [["F6", 6, 2], ["C6", 14, 2], ["G6", 22, 2]]));
const s2 = B(["Dm", "Am"], pad(["Dm", "Am"], S.PAD_DRIFT), bassHold(["Dm", "Am"]), mel(S.LEAD, [["F6", 0, 8], ["D6", 8, 8], ["E6", 16, 8], ["C6", 24, 7]]), null);
const s3 = B(["Bb", "F"], pad(["Bb", "F"], S.PAD_DRIFT), bassHold(["Bb", "F"]), mel(S.LEAD, [["D6", 0, 12], ["F6", 12, 4], ["C6", 16, 8], ["A5", 24, 7]]), mel(S.BELLS, [["Bb5", 6, 2], ["F6", 14, 2], ["A5", 22, 2]]));
const s4 = B(["Gm", "A"], pad(["Gm", "A"], S.PAD_DRIFT), bassHold(["Gm", "A"]), mel(S.LEAD, [["G5", 0, 8], ["Bb5", 8, 8], ["A5", 16, 4], ["E6", 20, 11]]), null);
const t1 = B(["A", "A"], pad(["A", "A"], S.CHOIR), T(S.BASS_SUB, [[n("A1"), 0, 16], [n("A0"), 16, 16]]), null, timp([["A1", 0, 4], ["A1", 8, 4], ["A1", 16, 2], ["A1", 18, 2], ["A1", 20, 2], ["A1", 22, 2], ["A1", 24, 2], ["A1", 26, 2]]));

// ── V · ASCESA (orchestra di synth: ~16 + ~12 note, basso, lead) ──────────────
const H1 = (chs) => huge(chs, 38, 89, HUGE_PAD), H4 = (chs) => huge(chs, 55, 98, HUGE_STR);
const Q3 = ["Bb", "C", "Dm", "Dm"], Q4 = ["Gm", "A", "Bb", "C"];
const e1 = B(Q1, H1(Q1), bassTres(Q1), mel(S.LEAD_BIG, [["D6", 0, 6], ["C6", 6, 2], ["D6", 8, 4], ["F6", 12, 4], ["E6", 16, 6], ["C6", 22, 2], ["G5", 24, 4], ["E6", 28, 3]]), H4(Q1));
const e2 = B(Q2, H1(Q2), bassTres(Q2), mel(S.LEAD_BIG, [["D6", 0, 4], ["Bb5", 4, 4], ["F6", 8, 6], ["D6", 14, 2], ["E6", 16, 4], ["G6", 20, 4], ["E6", 24, 4], ["C#6", 28, 3]]), H4(Q2));
const e3 = B(Q3, H1(Q3), bassTres(Q3), mel(S.LEAD_BIG, [["F6", 0, 8], ["G6", 8, 8], ["A6", 16, 15]]), H4(Q3));
const e4 = B(Q4, H1(Q4), bassTres(Q4), mel(S.LEAD_BIG, [["G6", 0, 8], ["E6", 8, 8], ["F6", 16, 8], ["G6", 24, 7]]), H4(Q4));
const e5 = B(["D", "D"], H1(["D", "D"]), T(S.BASS_SUB, [[n("D2"), 0, 8], [n("D1"), 8, 23]]), mel(S.LEAD_BIG, [["F#6", 0, 8], ["A6", 8, 23]]), H4(["D", "D"]));

// ── VI · RITORNO ──────────────────────────────────────────────────────────────
const o1 = B(["Dm", "Bb"], pad(["Dm", "Bb"], S.PAD_GLASS), bassHold(["Dm", "Bb"]), mel(S.LEAD_SOFT, [["A5", 0, 15], ["F5", 16, 15]]), timp([["D2", 0, 8]]));
const o2 = B(["Gm", "A"], pad(["Gm", "A"], S.PAD_GLASS), bassHold(["Gm", "A"]), mel(S.LEAD_SOFT, [["D5", 0, 15], ["C#5", 16, 15]]), timp([["A1", 16, 6]]));
const o3 = B(["D", "D"], pad(["D", "D"], S.PAD_DRIFT), T(S.DRONE, [[n("D2"), 0, 31]]), mel(S.LEAD_SOFT, [["F#5", 0, 24]]), mel(S.BELLS, [["A5", 4, 2], ["F#5", 12, 2], ["D5", 20, 2]]));
const o4 = B(["Dadd9", "Dadd9"], T(S.PAD_DRIFT, hold([...close("D", 50), n("E4"), n("A4")], 0, 24)), T(S.DRONE, [[n("D2"), 0, 24]]), null, timp([["D2", 0, 10]]));

const plan = [
  // I · Alba (12)
  [i1, D.none], [i2, D.none], [i3, D.none], [i4, D.air], [i1, D.none], [i2, D.air], [i3, D.none], [i4, D.air],
  [i1b, D.soft], [i2b, D.soft], [i3b, D.soft], [i4b, D.floydFill],
  // II · Cammino (16)
  [k1, D.floyd], [k2, D.floyd], [k3, D.floyd], [k4, D.floydFill], [k1, D.tribal], [k2, D.tribal], [k3, D.tribal], [k4, D.floydFill],
  [k5, D.drive], [k6, D.drive], [k5, D.drive], [k6, D.climaxFill], [k1, D.drive], [k2, D.drive], [k3, D.drive], [k4, D.poundRoll],
  // III · Rito (8)
  [r1, D.pound], [r2, D.pound], [r1, D.pound], [r3, D.poundRoll], [r1, D.pound], [r2, D.pound], [r1, D.pound], [r3, D.poundRoll],
  // IV · Spazio (10)
  [s1, D.none], [s2, D.none], [s3, D.air], [s4, D.none], [s1, D.soft], [s2, D.soft], [s3, D.soft], [s4, D.floydFill], [t1, D.none], [t1, D.poundRoll],
  // V · Ascesa (16)
  [e1, D.climax], [e2, D.climax], [e1, D.climax], [e2, D.climaxFill], [e3, D.apex],
  [e1, D.climax], [e2, D.climax], [e1, D.climax], [e2, D.climaxFill], [e3, D.apex],
  [e4, D.climax], [e4, D.climaxFill], [e1, D.climax], [e2, D.climaxFill], [e3, D.apex], [e5, D.apex],
  // VI · Ritorno (8)
  [o1, D.outro], [o2, D.none], [o1, D.none], [o2, D.outro], [o3, D.none], [o3, D.none], [o4, D.none], [o4, D.none],
];
for (const [b, d] of plan) song.play(b, d);
song.automate(0, 46, "reverbMix", 0.68); song.automate(0, 46, "shimmerAmount", 0.25); song.automate(0, 56, "shimmerAmount", 0.4);
song.automate(3, 46, "reverbMix", 0.62); song.automate(2, 36, "reverbMix", 0.58); song.automate(2, 62, "reverbMix", 0.62);
song.write(OUT, "NOVA_Demo_Il_Viaggio_10min");
