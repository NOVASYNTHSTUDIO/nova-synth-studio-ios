/**
 * ANDALUSIAN DRIFT v2 — giri di Christian (LA-FA-SOL-MI / LA-FA-SOL-RE / FA-SOL-LA-MI)
 * con stacchi, basso profondo con portamento, batteria piena, soli "alla Floyd",
 * timpani e climax. v3: il solista respira (pause), sequencer "rimbalzanti" secchi
 * veloci e lenti (stile scuola di Berlino / elettronica italiana anni '70-'80).
 *   node demo/compose/drift.mjs
 */
import { Song, drumPattern, n, ns, pcs, hold } from "./lib.mjs";
import * as S from "./sounds.mjs";

const OUT = new URL("..", import.meta.url).pathname;
const song = new Song({
  id: "demo-andalusian-drift-v3", name: "NOVA DEMO - ANDALUSIAN DRIFT v3", bpm: 58, kit: "ANALOG",
  credits: "Elaborazione di Christian Brogi con Vibraniam NOVA Synth",
  trackMix: [
    { volume: 0.62, pan: 0, mute: false, solo: false },     // T1 pad / accordi
    { volume: 0.8, pan: 0, mute: false, solo: false },      // T2 basso
    { volume: 0.66, pan: 0.08, mute: false, solo: false },  // T3 solista
    { volume: 0.72, pan: -0.1, mute: false, solo: false },  // T4 timpani / colori
  ],
  drumParams: {
    KICK: { tune: 46, decay: 0.6, volume: 1.2 }, SNARE: { tune: 170, decay: 0.3, volume: 1.0 },
    HIHAT_C: { tune: 7200, decay: 0.045, volume: 0.62 }, HIHAT_O: { tune: 7200, decay: 0.45, volume: 0.55 },
    CLAP: { tune: 900, decay: 0.3, volume: 0.9 }, TOM_H: { tune: 180, decay: 0.4, volume: 0.95 },
    TOM_M: { tune: 115, decay: 0.55, volume: 0.95 }, TOM_L: { tune: 62, decay: 0.8, volume: 1.0 },
    RIM: { tune: 880, decay: 0.1, volume: 0.7 }, COWBELL: { tune: 415, decay: 0.9, volume: 0.45 },
    CYMBAL: { tune: 4800, decay: 1.6, volume: 0.62 }, PERC: { tune: 310, decay: 0.2, volume: 0.75 },
  },
});

// ── Armonia ───────────────────────────────────────────────────────────────────
const CH = {
  Am: { pad: ns("A3 C4 E4"), big: ns("A2 E3 A3 C4 E4 A4 C5 E5"), root: n("A1") },
  F:  { pad: ns("A3 C4 F4"), big: ns("F2 C3 F3 A3 C4 F4 A4 C5"), root: n("F1") },
  G:  { pad: ns("B3 D4 G4"), big: ns("G2 D3 G3 B3 D4 G4 B4 D5"), root: n("G1") },
  E:  { pad: ns("G#3 B3 E4"), big: ns("E2 B2 E3 G#3 B3 E4 G#4 B4"), root: n("E1") },
  D:  { pad: ns("F#3 A3 D4"), big: ns("D2 A2 D3 F#3 A3 D4 F#4 A4"), root: n("D2") },
  Dm: { pad: ns("F3 A3 D4"), big: ns("D2 A2 D3 F3 A3 D4 F4 A4"), root: n("D2") },
};
const A = ["Am", "F", "G", "E"], B = ["Am", "F", "G", "D"], C = ["F", "G", "Am", "E"];
const lab = (g) => g.map((c) => pcs(CH[c].pad));
// pad: nota lunga 7 step su 8 + release 0.35 s → la coda finisce sul cambio, non dopo
const pad = (g, kind = "pad", len = 7) => g.flatMap((c, i) => hold(CH[c][kind], i * 8, len));
// basso profondo: fondamentale lunga, scivolata all'ottava e ritorno (portamento)
const bassSlide = (g) => g.flatMap((c, i) => { const r = CH[c].root, o = i * 8; return [[r, o, 5], [r + 12, o + 5, 2], [r, o + 7, 1]]; });
const bassHold = (g) => g.map((c, i) => [CH[c].root, i * 8, 8]);
const bassTres = (g) => g.flatMap((c, i) => { const r = CH[c].root + 12, o = i * 8; return [[r - 12, o, 3], [r, o + 3, 2], [r - 12, o + 5, 1], [r, o + 6, 2]]; });
const mel = (arr) => arr.map(([s, st, l]) => [n(s), st, l]);
const timp = (arr) => arr.map(([s, st, l = 6]) => [n(s), st, l]);
// sequencer rimbalzanti: veloce = una nota per step (l'eco a mezzo step le raddoppia), lento = ogni 2 step
const FAST = S.seqAt(S.SEQ_FAST, 58, 0.5), SLOW = S.seqAt(S.SEQ_SLOW, 58, 0.75);
const tones = (c, up = 12) => [...CH[c].pad, ...CH[c].pad.map((m) => m + 12)].map((m) => m + up - 12);
const fastArp = (g, up = 12, pat = [0, 2, 4, 2, 1, 3, 5, 3]) => g.flatMap((c, i) => pat.map((k, j) => [tones(c, up)[k], i * 8 + j, 1]));
const slowArp = (g, up = 0, pat = [0, 2, 1, 3]) => g.flatMap((c, i) => pat.map((k, j) => [tones(c, up)[k], i * 8 + j * 2, 2]));

// melodie originali (dalla v1) + nuovi soli
const MEL_A = mel([["C5", 0, 4], ["E5", 4, 4], ["F5", 8, 4], ["E5", 12, 4], ["D5", 16, 4], ["B4", 20, 4], ["G#4", 24, 4], ["B4", 28, 3]]);
const MEL_B = mel([["C5", 0, 4], ["E5", 4, 4], ["F5", 8, 4], ["E5", 12, 4], ["D5", 16, 4], ["B4", 20, 4], ["A4", 24, 4], ["D5", 28, 4]]);
const MEL_C = mel([["A5", 0, 4], ["G5", 4, 4], ["G5", 8, 4], ["D5", 12, 4], ["E5", 16, 4], ["C5", 20, 4], ["B4", 24, 4], ["G#4", 28, 3]]);
const SOLO1 = mel([["A5", 0, 10], ["G5", 10, 2], ["F5", 12, 4], ["D5", 16, 6], ["B4", 22, 2], ["G#4", 24, 4], ["B4", 28, 4]]);
const SOLO2 = mel([["C6", 0, 6], ["B5", 6, 2], ["A5", 8, 8], ["G5", 16, 6], ["A5", 22, 2], ["F#5", 24, 8]]);
const SOLO3 = mel([["E5", 0, 2], ["A5", 2, 6], ["C6", 8, 6], ["A5", 14, 2], ["B5", 16, 8], ["G#5", 24, 4], ["E5", 28, 4]]);
const SOLO4 = mel([["A5", 0, 4], ["E6", 4, 4], ["C6", 8, 8], ["D6", 16, 8], ["B5", 24, 4], ["G#5", 28, 3]]);
const STACCO_A = mel([["D5", 0, 12], ["F5", 12, 4], ["E5", 16, 12], ["C5", 28, 4]]);   // Dm | Am
const STACCO_B = mel([["C5", 0, 8], ["A5", 8, 8], ["G#5", 16, 8], ["B5", 24, 8]]);    // F | E

// ── Batteria ──────────────────────────────────────────────────────────────────
const X2 = (s) => s + s;   // cellula di 16 ripetuta sulle due battute
const D = {
  none: song.drum(drumPattern()),
  timpRoll: song.drum(drumPattern({ TOM_L: "X...x...x...x...X...x.x.x.xxxxXX", CYMBAL: "................................" })),
  house: song.drum(drumPattern({
    KICK: X2("X.x.x.x.X.x.x.x."), HIHAT_C: X2(".x.x.x.x.x.x.x.x"), CLAP: X2("..x...x...x...x."), TOM_L: X2("...X.......X...."),
  })),
  tribal: song.drum(drumPattern({
    KICK: X2("X.x.x.x.X.x.x.x."), CLAP: X2("..x...x...x...x."), HIHAT_C: X2(".x.x.x...x.x.x.."), HIHAT_O: X2(".......x.......x"),
    TOM_L: X2("...X.......X...."), TOM_M: X2("......X..x....X."), PERC: X2(".....x.......x.."),
  })),
  chorus: song.drum(drumPattern({
    KICK: X2("X.x.x.x.X.x.x.x."), CLAP: X2("..x...x...x...x."), HIHAT_O: ".x.x.x.x.x.x.x.x.x.x.x.x.x.x.x.x", CYMBAL: "X...............x...............",
    TOM_L: X2("...X.......X...."), TOM_M: X2("......X.......X."), COWBELL: ".....x.......x.......x.......x..", SNARE: "............................xxXX",
  })),
  // groove lento "alla Floyd": cassa 1 e 3-e, rullante pieno su 2 e 4
  floyd: song.drum(drumPattern({
    KICK: X2("X.....x.X.....x."), SNARE: X2("....X.......X..."), HIHAT_C: X2("x.x.x.x.x.x.x.x."), HIHAT_O: X2("..............x."),
  })),
  floydFill: song.drum(drumPattern({
    KICK: "X.....x.X.....x.X.....x.X.......", SNARE: "....X.......X.......X.......XxXX", HIHAT_C: "x.x.x.x.x.x.x.x.x.x.x.x.x.x.....",
    TOM_H: "........................X.x.....", TOM_M: "..........................X.x...", CYMBAL: "X...............................",
  })),
  climax: song.drum(drumPattern({
    KICK: X2("X.x.x.x.X.x.x.x."), SNARE: X2("....X.......X..."), CLAP: X2("....x.......x..."), HIHAT_O: ".x.x.x.x.x.x.x.x.x.x.x.x.x.x.x.x",
    CYMBAL: "X.......x.......X.......x.......", TOM_L: X2("...X.......X...."),
  })),
  climaxFill: song.drum(drumPattern({
    KICK: "X.x.x.x.X.x.x.x.X.x.x.x.X.....XX", SNARE: "....X.......X.......X...XXxXxXXX", HIHAT_O: ".x.x.x.x.x.x.x.x.x.x.x.x........",
    CYMBAL: "X...............X...............", TOM_L: "...X.......X.................X.X",
  })),
  breakPerc: song.drum(drumPattern({ TOM_L: "X..X..x.X..X..x.X..X..x.X..X..x.", PERC: ".....x.......x.......x.......x..", TOM_M: "..........X..X..........X..X....", CYMBAL: "................x..............." })),
};

// ── Bank (4 tracce) ───────────────────────────────────────────────────────────
const T = (snd, notes) => ({ snd, notes });
const I = (g, t1, t2, t3, t4) => song.bank([t1, t2, t3, t4], lab(g));

// Intro: LA minore lunghissimo, timpani e drone; poi FA → MI
const intro1 = I(["Am", "Am", "Am", "Am"], T(S.PAD_DRIFT, hold(CH.Am.pad, 0, 31)), T(S.DRONE, [[n("A1"), 0, 31]]), null, T(S.TIMPANI, timp([["A1", 0, 8], ["E2", 24, 6], ["A1", 28, 4]])));
const intro2 = I(["F", "F", "E", "E"], T(S.PAD_DRIFT, [...hold(CH.F.pad, 0, 15), ...hold(CH.E.pad, 16, 15)]), T(S.DRONE, [[n("F1"), 0, 15], [n("E1"), 16, 15]]), null, T(S.TIMPANI, timp([["F1", 0, 8], ["E1", 16, 8], ["E1", 28, 2], ["E1", 30, 2]])));
// Strofa: entra il basso profondo con le scivolate, poi il lead
const v1 = I(A, T(S.PAD, pad(A)), T(S.BASS_DEEP, bassSlide(A)), T(SLOW, slowArp(A)), null);
const v2 = I(B, T(S.PAD, pad(B)), T(S.BASS_DEEP, bassSlide(B)), T(SLOW, slowArp(B)), T(FAST, fastArp(B, 12)));
const v3 = I(A, T(S.PAD, pad(A)), T(S.BASS_DEEP, bassSlide(A)), T(S.LEAD_SOFT, MEL_A), null);
const v4 = I(B, T(S.PAD, pad(B)), T(S.BASS_DEEP, bassSlide(B)), T(S.LEAD_SOFT, MEL_B), T(S.TIMPANI, timp([["D2", 24, 4], ["D2", 28, 2], ["A1", 30, 2]])));
// Groove: batteria piena + basso a tresillo + percussioni con eco
const g1 = I(A, T(S.PAD, pad(A)), T(S.BASS_DEEP, bassTres(A)), T(S.LEAD, MEL_A), T(S.TRIBAL, [[n("A3"), 3, 1], [n("E3"), 6, 1], [n("A3"), 19, 1], [n("E3"), 22, 1]]));
const g2 = I(B, T(S.PAD, pad(B)), T(S.BASS_DEEP, bassTres(B)), T(S.LEAD, MEL_B), T(S.TRIBAL, [[n("A3"), 3, 1], [n("E3"), 6, 1], [n("D4"), 7, 1], [n("A3"), 19, 1], [n("E3"), 22, 1], [n("D4"), 23, 1]]));
// il solista tace: al suo posto il sequencer veloce
const g2x = I(B, T(S.PAD, pad(B)), T(S.BASS_DEEP, bassTres(B)), T(FAST, fastArp(B, 12)), T(SLOW, slowArp(B, 0, [0, 3, 1, 4])));
// Ritornello
const c1 = I(C, T(S.PAD_GLASS, pad(C)), T(S.BASS_DEEP, bassTres(C)), T(S.LEAD, MEL_C), T(S.TIMPANI, timp([["F1", 0, 6], ["G1", 8, 6], ["A1", 16, 6], ["E1", 24, 6]])));
const c2 = I(C, T(S.PAD_GLASS, pad(C)), T(S.BASS_DEEP, bassTres(C)), T(S.LEAD, MEL_C), T(S.ARP, [..."0246"].flatMap((k, i) => { const ch = CH[C[i]].pad.map((m) => m + 12); return [[ch[0], i * 8, 1], [ch[1], i * 8 + 2, 1], [ch[2], i * 8 + 4, 1], [ch[1], i * 8 + 6, 1]]; })));
const c1x = I(C, T(S.PAD_GLASS, pad(C)), T(S.BASS_DEEP, bassTres(C)), T(FAST, fastArp(C, 12, [0, 3, 1, 4, 2, 5, 4, 3])), T(S.TIMPANI, timp([["F1", 0, 6], ["G1", 8, 6], ["A1", 16, 6], ["E1", 24, 6]])));
// Stacco 1: tutto si apre, groove lento, assolo "cantato"
const s1 = I(["Dm", "Dm", "Am", "Am"], T(S.CHOIR, [...hold(CH.Dm.pad, 0, 15), ...hold(CH.Am.pad, 16, 15)]), T(S.BASS_SUB, [[n("D2"), 0, 12], [n("A1"), 12, 4], [n("A1"), 16, 16]]), T(S.LEAD, STACCO_A), T(S.TIMPANI, timp([["D2", 0, 8], ["A1", 16, 8]])));
const s2 = I(["F", "F", "E", "E"], T(S.CHOIR, [...hold(CH.F.pad, 0, 15), ...hold(CH.E.pad, 16, 15)]), T(S.BASS_SUB, [[n("F1"), 0, 16], [n("E1"), 16, 12], [n("E2"), 28, 4]]), T(S.LEAD, STACCO_B), T(S.TIMPANI, timp([["F1", 0, 8], ["E1", 16, 4], ["E1", 20, 4], ["E1", 24, 2], ["E1", 26, 2], ["E1", 28, 2], ["E1", 30, 2]])));
// Assolo su groove Floyd
const solo = (g, ph, t4) => I(g, T(S.PAD, pad(g)), T(S.BASS_DEEP, bassSlide(g)), T(S.LEAD, ph), t4);
const so1 = solo(A, SOLO1, T(SLOW, slowArp(A, 12)));
const so2 = solo(B, SOLO2.filter(([, st]) => st < 16), T(FAST, fastArp(B, 12)));   // frase corta, poi respiro
const so3 = solo(A, SOLO3, T(FAST, fastArp(A, 0, [0, 1, 2, 3, 4, 5, 4, 2])));
const so4 = solo(A, SOLO4, T(SLOW, slowArp(A, 12, [3, 1, 2, 0])));
// Stacco 2: silenzio, solo timpani e il basso che precipita (portamento lungo)
const drop = I(["Am", "Am", "E", "E"], T(SLOW, [...[0, 2, 4, 6].map((k) => [[n("A3"), n("C4"), n("E4"), n("A4")][k / 2], k * 2, 2]), ...[0, 2, 4, 6].map((k) => [[n("G#3"), n("B3"), n("E4"), n("G#4")][k / 2], 16 + k * 2, 2])]), T(S.BASS_SUB, [[n("A2"), 0, 4], [n("A1"), 4, 12], [n("E2"), 16, 4], [n("E1"), 20, 12]]), null, T(S.TIMPANI, timp([["A1", 0, 8], ["E1", 16, 4], ["E1", 22, 2], ["E1", 24, 2], ["E1", 26, 2]])));
// Climax: accordi enormi (8 voci) + archi all'ottava + timpani + lead in alto
const big = (g, ph, t4) => I(g, T(S.PAD_GLASS, pad(g, "big")), T(S.BASS_DEEP, bassTres(g)), T(S.LEAD_BIG, ph), t4);
const strings = (g) => T(S.STRINGS, g.flatMap((c, i) => hold(CH[c].pad.map((m) => m + 12), i * 8, 7)));
const k1 = big(C, MEL_C.map(([m, s, l]) => [m + 12 > 96 ? m : m + 12, s, l]), strings(C));
const k2 = big(C, SOLO4.map(([m, s, l]) => [m, s, l]), T(S.TIMPANI, timp([["F1", 0, 6], ["G1", 8, 6], ["A1", 16, 6], ["E1", 24, 2], ["E1", 26, 2]])));
// Coda
const out1 = I(["Am", "Am", "Am", "Am"], T(S.PAD_DRIFT, hold(CH.Am.pad, 0, 28)), T(S.DRONE, [[n("A1"), 0, 28]]), T(S.LEAD_SOFT, mel([["E5", 0, 8], ["C5", 8, 8], ["A4", 16, 12]])), T(S.TIMPANI, timp([["A1", 0, 8], ["A1", 24, 6]])));
const out2 = I(["Am", "Am", "Am", "Am"], T(S.PAD_DRIFT, hold([...CH.Am.pad, n("A4")], 0, 24)), T(S.DRONE, [[n("A1"), 0, 24]]), T(SLOW, slowArp(["Am", "Am", "Am"], 12, [5, 3, 1, 0])), T(S.TIMPANI, timp([["A1", 0, 10]])));

// ── Struttura ─────────────────────────────────────────────────────────────────
const P = (b, d, r = 1) => song.play(b, d, r);
P(intro1, D.none); P(intro2, D.timpRoll);                          // 0:00 intro
P(v1, D.none); P(v2, D.none); P(v3, D.none); P(v4, D.none);        // 0:17 strofa (basso, poi lead)
P(g1, D.house); P(g2x, D.tribal); P(g1, D.tribal); P(g2, D.tribal); // 0:50 entra la batteria
P(c1, D.chorus); P(c2, D.chorus); P(c1x, D.chorus); P(c2, D.chorus);// 1:23 ritornello
P(s1, D.floyd); P(s2, D.floydFill);                                // 1:56 stacco
P(so1, D.floyd); P(so2, D.floyd); P(so3, D.floyd); P(so4, D.floydFill); // 2:13 assolo
P(drop, D.none);                                                   // 2:46 stacco 2
P(k1, D.climax); P(k2, D.climax); P(k1, D.climax); P(k2, D.climaxFill); // 2:54 climax
P(out1, D.breakPerc); P(out2, D.none);                             // 3:27 coda
// Spazio che cresce nel climax e si richiude nella coda (automazione Song)
song.automate(0, 21, "reverbMix", 0.65); song.automate(0, 25, "reverbMix", 0.5);
song.automate(2, 14, "reverbMix", 0.55); song.automate(2, 21, "reverbMix", 0.45);
song.write(OUT, "NOVA_Demo_Andalusian_Drift_v3");
