/**
 * LA RUOTA DEL DESTINO — brano ORIGINALE ispirato allo stile corale epico
 * (cori martellanti, timpani, ostinati). Nessuna melodia o tema di opere protette.
 * DO minore, 66 BPM.   node demo/compose/stile-epico.mjs
 */
import { Song, drumPattern, n, env, hold, close, root, spread, chord } from "./lib.mjs";
import * as S from "./sounds.mjs";

const OUT = new URL("..", import.meta.url).pathname;
const song = new Song({
  id: "demo-ruota-destino", name: "NOVA - LA RUOTA DEL DESTINO", bpm: 66, kit: "ANALOG", synthGain: 0.42, drumGain: 0.44,
  credits: "Brano originale di Christian Brogi con Vibraniam NOVA Synth, ispirato allo stile corale epico del Novecento.",
  trackMix: [
    { volume: 0.6, pan: 0, mute: false, solo: false }, { volume: 0.8, pan: 0, mute: false, solo: false },
    { volume: 0.62, pan: 0.1, mute: false, solo: false }, { volume: 0.62, pan: -0.1, mute: false, solo: false },
  ],
  drumParams: {
    KICK: { tune: 42, decay: 0.75, volume: 1.25 }, SNARE: { tune: 160, decay: 0.35, volume: 1.0 },
    HIHAT_C: { tune: 7000, decay: 0.05, volume: 0.5 }, CLAP: { tune: 900, decay: 0.3, volume: 0.8 },
    TOM_H: { tune: 130.8, decay: 0.5, volume: 0.95 }, TOM_M: { tune: 98, decay: 0.7, volume: 1.0 }, TOM_L: { tune: 65.4, decay: 1.1, volume: 1.15 },
    CYMBAL: { tune: 4400, decay: 2.4, volume: 0.65 }, PERC: { tune: 290, decay: 0.2, volume: 0.6 },
  },
});
const STAB = S.vary(S.CHOIR, "NOVA EPIC CHOIR STAB", { ...env(0.008, 0.25, 0.75, 0.1), volume: 0.5, autoPanMix: 0 });
const VOICES = S.vary(S.CHOIR, "NOVA EPIC CHOIR", { ...env(0.06, 0.3, 0.9, 0.18), monophonic: true, portamento: 0.02, volume: 0.48 });
const CHORDS = S.vary(S.CHOIR, "NOVA EPIC CHOIR CHORDS", { ...env(0.06, 0.3, 0.9, 0.18), volume: 0.42 });
const OST = S.vary(S.ORGAN, "NOVA EPIC OSTINATO", { ...env(0.004, 0.18, 0.6, 0.08), volume: 0.38 });
const HUGE = S.vary(S.PAD_GLASS, "NOVA EPIC WALL", { ...env(0.02, 0.4, 0.85, 0.3), volume: 0.28 });
const T = (snd, notes) => (notes?.length ? { snd, notes } : null);
const B = (chs, ...t) => song.bank(t, chs.map(chord));
const span = (c) => 32 / c.length;
const each = (chs, f) => chs.flatMap((c, i) => f(c, i * span(chs), span(chs)));
// ostinato a crome che gira sull'accordo (1-3-5-3...)
const ostinato = (chs, lo) => T(OST, each(chs, (c, o, L) => Array.from({ length: L / 2 }, (_, k) => [close(c, lo)[[0, 1, 2, 1][k % 4]], o + k * 2, 1])));
const stabs = (chs, rhythm, lo = 55) => T(STAB, each(chs, (c, o, L) => rhythm.filter((s) => s < L).flatMap((s) => hold(close(c, lo).concat(close(c, lo + 12)), o + s, 1))));
const pound = (chs) => T(S.BASS_DEEP, each(chs, (c, o, L) => Array.from({ length: L / 2 }, (_, k) => [root(c, 24) + (k % 4 === 3 ? 12 : 0), o + k * 2, 2])));
// timpani su fondamentale e quinta; l'ultimo colpo prima del cambio d'accordo si salta (la coda non invade l'accordo dopo)
const timp = (chs) => T(S.TIMPANI, each(chs, (c, o, L) => Array.from({ length: L / 4 - 1 }, (_, k) => { const r = root(c, 31), f = r + 7 > 43 ? r - 5 : r + 7; return [k % 2 ? f : r, o + k * 4, 3]; })));
const mel = (snd, a) => T(snd, a.map(([s, st, l]) => [n(s), st, l]));
const X2 = (s) => s + s;
const D = {
  none: song.drum(drumPattern()),
  hit: song.drum(drumPattern({ KICK: "X...............................", TOM_L: "X...x...x.......X...............", CYMBAL: "X..............................." })),
  drive: song.drum(drumPattern({ KICK: X2("X...X...X...X..."), TOM_L: X2("X.x.X.x.X.x.X.x."), TOM_M: X2("......x.......x.") })),
  war: song.drum(drumPattern({ KICK: X2("X.x.X...X.x.X..."), SNARE: X2("....X.......X..."), TOM_L: X2("X.x.X.x.X.x.X.x."), CYMBAL: "X...............X...............", HIHAT_C: X2("x.x.x.x.x.x.x.x.") })),
  roll: song.drum(drumPattern({ KICK: "X...X...X...X...X...X...X.X.XXXX", TOM_L: "X.x.X.x.X.x.X.x.XxxxXxxxXxXxXXXX", SNARE: "....X.......X.......X...XxXxXXXX", CYMBAL: "X..............................X" })),
  end: song.drum(drumPattern({ KICK: "X.......X.......X...............", TOM_L: "X.......X.......XxxxXxxxXxxxX...", CYMBAL: "X...............X..............." })),
};
const A = ["Cm", "Cm", "Ab", "Bb"], Bp = ["Cm", "Fm", "G", "G"], C = ["Ab", "Bb", "Cm", "Cm"], E = ["Fm", "G", "Cm", "Cm"];
// apertura: muro di suono su DO minore, poi silenzio teso
const open1 = B(["Cm", "Cm"], T(HUGE, hold(spread(chord("Cm"), 36, 91), 0, 12)), T(S.BASS_SUB, [[n("C1"), 0, 14]]), T(CHORDS, hold(close("Cm", 60).concat(close("Cm", 72)), 0, 12)), T(S.TIMPANI, [[n("C2"), 0, 6], [n("G1"), 16, 3], [n("C2"), 20, 3], [n("G1"), 24, 3], [n("G1"), 28, 3]]));
const open2 = B(["G", "G"], T(HUGE, hold(spread(chord("G"), 35, 91), 0, 12)), T(S.BASS_SUB, [[n("G1"), 0, 14]]), T(CHORDS, hold(close("G", 59).concat(close("G", 71)), 0, 12)), T(S.TIMPANI, [[n("G1"), 0, 6], [n("G1"), 24, 2], [n("G1"), 26, 2], [n("G1"), 28, 2], [n("G1"), 30, 2]]));
// strofa: ostinato e colpi del coro, il basso martella
const v1 = B(A, ostinato(A, 60), pound(A), stabs(A, [0, 6]), null);
const v2 = B(Bp, ostinato(Bp, 60), pound(Bp), stabs(Bp, [0, 6]), null);
const v3 = B(A, ostinato(A, 60), pound(A), mel(VOICES, [["G4", 0, 6], ["Eb4", 6, 2], ["C4", 8, 6], ["D4", 14, 2], ["Eb4", 16, 6], ["C4", 22, 2], ["D4", 24, 6], ["F4", 30, 1]]), timp(A));
const v4 = B(Bp, ostinato(Bp, 60), pound(Bp), mel(VOICES, [["Eb4", 0, 6], ["G4", 6, 2], ["Ab4", 8, 6], ["F4", 14, 2], ["G4", 16, 8], ["B4", 24, 7]]), timp(Bp));
// ponte: sale
const p1 = B(C, ostinato(C, 63), pound(C), stabs(C, [0, 3, 6]), timp(C));
const p2 = B(E, ostinato(E, 63), pound(E), stabs(E, [0, 3, 6]), timp(E));
// climax: muro di synth (~18 note) + coro all'ottava alta + timpani
const huge = (chs) => T(HUGE, each(chs, (c, o, L) => hold(spread(chord(c), 36, 91), o, L - 1)));
const k1 = B(A, huge(A), pound(A), mel(VOICES, [["G5", 0, 6], ["Eb5", 6, 2], ["C5", 8, 6], ["D5", 14, 2], ["Eb5", 16, 6], ["C5", 22, 2], ["D5", 24, 6], ["F5", 30, 1]]), timp(A));
const k2 = B(Bp, huge(Bp), pound(Bp), mel(VOICES, [["Eb5", 0, 6], ["G5", 6, 2], ["Ab5", 8, 6], ["F5", 14, 2], ["G5", 16, 8], ["B5", 24, 7]]), timp(Bp));
const k3 = B(C, huge(C), pound(C), mel(VOICES, [["C6", 0, 8], ["D6", 8, 8], ["Eb6", 16, 16]]), timp(C));
const fin = B(["Cm", "Cm"], T(HUGE, hold(spread(chord("Cm"), 36, 96), 0, 24)), T(S.BASS_SUB, [[n("C1"), 0, 26]]), T(CHORDS, hold([n("C5"), n("Eb5"), n("G5"), n("C6")], 0, 24)), T(S.TIMPANI, [[n("C2"), 0, 4], [n("C2"), 8, 4], [n("C2"), 16, 8]]));
const plan = [[open1, D.hit], [open2, D.hit], [v1, D.none], [v2, D.none], [v1, D.drive], [v2, D.drive], [v3, D.drive], [v4, D.roll],
  [v3, D.war], [v4, D.war], [p1, D.war], [p2, D.roll], [k1, D.war], [k2, D.war], [k1, D.war], [k3, D.roll], [k1, D.war], [k2, D.war], [k3, D.roll], [fin, D.end]];
for (const [b, d] of plan) song.play(b, d);
song.automate(0, 12, "reverbMix", 0.65);
song.write(OUT, "NOVA_Stile_Epico_La_Ruota_del_Destino");
