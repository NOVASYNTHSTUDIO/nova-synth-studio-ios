/**
 * PRIMA LUCE — brano da 1 minuto (RE minore, 64 BPM, 8 blocchi da 7,5 s)
 * Timpani e drone → pad e basso che scivola → batteria e lead → climax con
 * accordi enormi → chiusura.   node demo/compose/prima-luce.mjs
 */
import { Song, drumPattern, n, chord, close, root, spread, hold } from "./lib.mjs";
import * as S from "./sounds.mjs";

const OUT = new URL("..", import.meta.url).pathname;
const song = new Song({
  id: "demo-prima-luce", name: "NOVA - PRIMA LUCE (1 min)", bpm: 64, kit: "ANALOG",
  credits: "Elaborazione di Christian Brogi con Vibraniam NOVA Synth",
  trackMix: [
    { volume: 0.6, pan: 0, mute: false, solo: false },
    { volume: 0.8, pan: 0, mute: false, solo: false },
    { volume: 0.66, pan: 0.1, mute: false, solo: false },
    { volume: 0.7, pan: -0.12, mute: false, solo: false },
  ],
  drumParams: {
    KICK: { tune: 44, decay: 0.65, volume: 1.25 }, SNARE: { tune: 165, decay: 0.32, volume: 1.0 },
    HIHAT_C: { tune: 7000, decay: 0.05, volume: 0.6 }, HIHAT_O: { tune: 7000, decay: 0.45, volume: 0.52 },
    CLAP: { tune: 900, decay: 0.3, volume: 0.85 }, TOM_H: { tune: 170, decay: 0.45, volume: 0.95 },
    TOM_M: { tune: 110, decay: 0.6, volume: 0.95 }, TOM_L: { tune: 58, decay: 0.85, volume: 1.05 },
    RIM: { tune: 880, decay: 0.1, volume: 0.6 }, COWBELL: { tune: 415, decay: 0.9, volume: 0.4 },
    CYMBAL: { tune: 4600, decay: 1.8, volume: 0.65 }, PERC: { tune: 300, decay: 0.2, volume: 0.7 },
  },
});

const T = (snd, notes) => ({ snd, notes });
const B = (chs, t1, t2, t3, t4) => song.bank([t1, t2, t3, t4], chs.map(chord));
const span = (chs) => 32 / chs.length;
const pad = (chs, snd = S.PAD) => T(snd, chs.flatMap((c, i) => hold(close(c, 57), i * span(chs), span(chs) - 1)));
const huge = (chs, lo, hi, snd) => T(snd, chs.flatMap((c, i) => hold(spread(chord(c), lo, hi), i * span(chs), span(chs) - 1)));
const bass = (chs) => T(S.BASS_DEEP, chs.flatMap((c, i) => { const r = root(c, 26), o = i * span(chs), L = span(chs); return [[r, o, L - 3], [r + 12, o + L - 3, 2], [r, o + L - 1, 1]]; }));
const mel = (arr) => arr.map(([s, st, l]) => [n(s), st, l]);
const timp = (arr) => T(S.TIMPANI, arr.map(([s, st, l = 4]) => [n(s), st, l]));
const X2 = (s) => s + s;

const D = {
  none: song.drum(drumPattern()),
  roll: song.drum(drumPattern({ TOM_L: "X.......x.......X...x...x.x.xxXX" })),
  groove: song.drum(drumPattern({ KICK: X2("X.....x.X.....x."), SNARE: X2("....X.......X..."), HIHAT_C: X2("x.x.x.x.x.x.x.x."), TOM_L: "...............................X" })),
  drive: song.drum(drumPattern({ KICK: X2("X.x.x.x.X.x.x.x."), SNARE: X2("....X.......X..."), CLAP: X2("....x.......x..."), HIHAT_O: X2(".x.x.x.x.x.x.x.x"), CYMBAL: "X...............X...............", TOM_L: X2("...X.......X....") })),
  fill: song.drum(drumPattern({ KICK: "X.x.x.x.X.x.x.x.X.x.x.x.X.....XX", SNARE: "....X.......X.......X...XxXxXXXX", CYMBAL: "X...............................", TOM_L: "...X.......X.......X.......X.X.X" })),
  end: song.drum(drumPattern({ KICK: "X...............................", CYMBAL: "X...............................", TOM_L: "X...x...x......................." })),
};

const b1 = B(["Dm"], pad(["Dm"], S.PAD_DRIFT), T(S.DRONE, [[n("D2"), 0, 31]]), T(S.BELLS, mel([["A5", 4, 2], ["D6", 12, 2], ["F6", 20, 2], ["A5", 26, 2]])), timp([["D2", 0, 8], ["A1", 24, 4]]));
const b2 = B(["Bb", "C"], pad(["Bb", "C"], S.PAD_DRIFT), bass(["Bb", "C"]), T(S.BELLS, mel([["F6", 4, 2], ["D6", 12, 2], ["E6", 20, 2], ["G6", 28, 2]])), timp([["Bb1", 0, 6], ["C2", 16, 6], ["C2", 28, 2], ["C2", 30, 2]]));
const b3 = B(["Dm", "Bb", "F", "C"], pad(["Dm", "Bb", "F", "C"]), bass(["Dm", "Bb", "F", "C"]), T(S.LEAD, mel([["A4", 0, 4], ["D5", 4, 4], ["F5", 8, 6], ["D5", 14, 2], ["C5", 16, 4], ["A4", 20, 4], ["G4", 24, 4], ["E5", 28, 3]])), null);
const b4 = B(["Gm", "Bb", "C", "A"], pad(["Gm", "Bb", "C", "A"]), bass(["Gm", "Bb", "C", "A"]), T(S.LEAD, mel([["D5", 0, 4], ["G5", 4, 4], ["F5", 8, 4], ["D5", 12, 4], ["E5", 16, 4], ["G5", 20, 4], ["A5", 24, 4], ["C#6", 28, 3]])), timp([["A1", 24, 2], ["A1", 26, 2], ["A1", 28, 2], ["A1", 30, 2]]));
const b5 = B(["Dm", "Bb", "F", "C"], huge(["Dm", "Bb", "F", "C"], 38, 74, S.PAD_GLASS), bass(["Dm", "Bb", "F", "C"]), T(S.LEAD_BIG, mel([["D6", 0, 6], ["C6", 6, 2], ["D6", 8, 4], ["F6", 12, 4], ["E6", 16, 4], ["C6", 20, 4], ["G5", 24, 4], ["E6", 28, 3]])), huge(["Dm", "Bb", "F", "C"], 62, 84, S.STRINGS));
const b6 = B(["Gm", "Bb", "C", "A"], huge(["Gm", "Bb", "C", "A"], 38, 74, S.PAD_GLASS), bass(["Gm", "Bb", "C", "A"]), T(S.LEAD_BIG, mel([["D6", 0, 4], ["Bb5", 4, 4], ["F6", 8, 6], ["D6", 14, 2], ["E6", 16, 4], ["G6", 20, 4], ["E6", 24, 4], ["C#6", 28, 3]])), timp([["G1", 0, 4], ["Bb1", 8, 4], ["C2", 16, 4], ["A1", 24, 2], ["A1", 26, 2]]));
const b7 = B(["Dm"], huge(["Dm"], 38, 86, S.PAD_GLASS), T(S.BASS_SUB, [[n("D2"), 0, 6], [n("D1"), 6, 25]]), T(S.LEAD_BIG, mel([["A5", 0, 4], ["D6", 4, 26]])), timp([["D2", 0, 8], ["D2", 16, 4], ["A1", 24, 6]]));
const b8 = B(["Dm"], T(S.PAD_DRIFT, hold([...close("Dm", 57), n("E5")].filter((m) => m !== n("E5")), 0, 22)), T(S.DRONE, [[n("D2"), 0, 22]]), T(S.BELLS, mel([["D6", 0, 2], ["A5", 6, 2], ["F5", 12, 2], ["D5", 18, 2]])), timp([["D2", 0, 10]]));

for (const [b, d] of [[b1, D.none], [b2, D.roll], [b3, D.groove], [b4, D.fill], [b5, D.drive], [b6, D.fill], [b7, D.end], [b8, D.none]]) song.play(b, d);
song.automate(0, 4, "reverbMix", 0.62); song.automate(0, 7, "reverbMix", 0.75);
song.write(OUT, "NOVA_Demo_Prima_Luce_1min");
