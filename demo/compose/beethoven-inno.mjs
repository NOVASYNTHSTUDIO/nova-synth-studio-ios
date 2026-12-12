/**
 * L. van BEETHOVEN — Inno alla gioia (Sinfonia n. 9, IV mov., tema), pubblico dominio.
 * Note: armonizzazione a 4 voci Mutopia (Public Domain), portata in RE maggiore
 * come nella sinfonia (demo/sources/beethoven_ode_D.json).
 * Come fa Beethoven, il tema cresce in 4 esposizioni: 1) solo nel grave,
 * 2) nel registro medio con basso e controcanto, 3) armonia piena, 4) tutti:
 * orchestra di synth, timpani e batteria. 92 BPM, 1 bank = 2 battute.
 *   node demo/compose/beethoven-inno.mjs
 */
import { readFileSync } from "node:fs";
import { Song, drumPattern, n, env, hold, close, spread, chord } from "./lib.mjs";
import { chunks, mergeVoices, arpFromVoices } from "./score.mjs";
import * as S from "./sounds.mjs";

const OUT = new URL("..", import.meta.url).pathname;
const src = JSON.parse(readFileSync(new URL("../sources/beethoven_ode_D.json", import.meta.url)));
const SPQ = 4, TOTAL_Q = 64;

const song = new Song({
  id: "demo-beethoven-inno-v2", name: "BEETHOVEN - INNO ALLA GIOIA (NOVA v2)", bpm: 92, kit: "ANALOG", synthGain: 0.5, drumGain: 0.42,
  credits: "L. van Beethoven, Inno alla gioia dalla Sinfonia n. 9 (pubblico dominio). Elaborazione di Christian Brogi con Vibraniam NOVA Synth. Armonizzazione: Mutopia Project (Public Domain).",
  trackMix: [
    { volume: 0.7, pan: 0.05, mute: false, solo: false },
    { volume: 0.8, pan: 0, mute: false, solo: false },
    { volume: 0.58, pan: -0.12, mute: false, solo: false },
    { volume: 0.52, pan: 0.15, mute: false, solo: false },
  ],
  drumParams: {
    KICK: { tune: 45, decay: 0.55, volume: 1.2 }, SNARE: { tune: 175, decay: 0.28, volume: 1.0 },
    HIHAT_C: { tune: 7500, decay: 0.04, volume: 0.55 }, HIHAT_O: { tune: 7500, decay: 0.4, volume: 0.45 },
    CLAP: { tune: 950, decay: 0.28, volume: 0.75 }, TOM_H: { tune: 147, decay: 0.4, volume: 0.9 },
    TOM_M: { tune: 110, decay: 0.5, volume: 0.95 }, TOM_L: { tune: 73.4, decay: 0.9, volume: 1.05 },
    RIM: { tune: 900, decay: 0.08, volume: 0.6 }, COWBELL: { tune: 415, decay: 0.9, volume: 0.35 },
    CYMBAL: { tune: 4800, decay: 2.0, volume: 0.6 }, PERC: { tune: 320, decay: 0.18, volume: 0.6 },
  },
});

const voice = (i, tr = 0) => chunks(src.parts[i].notes, { spq: SPQ, fromQ: 0, toQ: TOTAL_Q, transpose: tr }).banks;
const T = (snd, notes) => (notes?.length ? { snd, notes } : null);
const up = (l, k) => l.map(([m, s, d]) => [m + k, s, d]);
const LOWMEL = S.vary(S.BASS_DEEP, "NOVA ODE CELLI", { ...env(0.02, 0.4, 0.85, 0.15), portamento: 0.03, filterCutoff: 0.48, reverbMix: 0.3, volume: 0.72 });
const MIDMEL = S.vary(S.LEAD_SOFT, "NOVA ODE VIOLAS", { portamento: 0.03, reverbMix: 0.45, volume: 0.58 });
const TOPMEL = S.vary(S.LEAD, "NOVA ODE VOICE", { portamento: 0.04, volume: 0.6 });
const BIGMEL = S.vary(S.LEAD_BIG, "NOVA ODE TUTTI", { portamento: 0.04, volume: 0.55 });
const CHOIR = S.vary(S.CHOIR, "NOVA ODE CHOIR", { ...env(0.06, 0.3, 0.85, 0.15), volume: 0.42 });
const BRASS = S.vary(S.STRINGS, "NOVA ODE ORCHESTRA", { ...env(0.04, 0.3, 0.85, 0.15), volume: 0.32 });
const BASSO = S.vary(S.BASS_DEEP, "NOVA ODE BASS", { ...env(0.006, 0.35, 0.8, 0.12), portamento: 0.03, volume: 0.75 });

const sop = voice(0), alt = voice(1), ten = voice(2), bas = voice(3);
const FAST = S.seqAt(S.SEQ_FAST, 92, 0.5, "NOVA ODE BOUNCE"), SLOW = S.seqAt(S.SEQ_SLOW, 92, 0.75, "NOVA ODE SLOW BOUNCE");
const arpB = (b, fast) => fast ? T(FAST, arpFromVoices([sop[b], alt[b], ten[b], bas[b]], { win: 4, rate: 1, lo: 62, hi: 86 })) : T(SLOW, arpFromVoices([sop[b], alt[b], ten[b], bas[b]], { win: 4, rate: 2, lo: 50, hi: 74, shape: "up" }));
const D = {
  none: song.drum(drumPattern()),
  pulse: song.drum(drumPattern({ KICK: "X.......X.......X.......X.......", HIHAT_C: "....x.......x.......x.......x..." })),
  march: song.drum(drumPattern({ KICK: "X.......X.......X.......X.......", SNARE: "....X.......X.......X.......X...", HIHAT_C: "x.x.x.x.x.x.x.x.x.x.x.x.x.x.x.x.", TOM_L: "X...............X..............." })),
  tutti: song.drum(drumPattern({ KICK: "X.....x.X.......X.....x.X.......", SNARE: "....X.......X.......X.......X...", CLAP: "....x.......x.......x.......x...", HIHAT_O: "..x...x...x...x...x...x...x...x.", CYMBAL: "X...............................", TOM_L: "X.......X.......X.......X......." })),
  fill: song.drum(drumPattern({ KICK: "X.....x.X.......X.....x.X.....XX", SNARE: "....X.......X.......X...XxXxXXXX", HIHAT_O: "..x...x...x...x...x...x.........", TOM_L: "X.......X.......X.......x.x.x.XX" })),
  final: song.drum(drumPattern({ KICK: "X...............................", TOM_L: "X.x.x.x.XxxxXxxxXxxxXxxxX.......", CYMBAL: "X.......................X......." })),
};
const play = (ids, drum) => ids.forEach((id, i) => song.play(id, typeof drum === "function" ? drum(i) : drum));
const L = sop.length;
// 1) il tema nel grave, da solo (sopra un RE tenuto)
play(Array.from({ length: L }, (_, b) => song.bank([null, T(LOWMEL, up(sop[b], -24)), b >= 4 ? arpB(b, false) : null, b === 0 ? T(S.DRONE, [[n("D2"), 0, 32]]) : null])), (i) => (i === L - 1 ? D.pulse : D.none));
// 2) registro medio + basso + controcanto (tenore)
play(Array.from({ length: L }, (_, b) => song.bank([T(MIDMEL, up(sop[b], -12)), T(BASSO, bas[b]), T(CHOIR, up(ten[b], 0)), arpB(b, b % 2 === 1)])), (i) => (i === L - 1 ? D.fill : D.pulse));
// 3) armonia piena: melodia all'altezza originale, coro (contralto + tenore), basso
play(Array.from({ length: L }, (_, b) => song.bank([T(TOPMEL, sop[b]), T(BASSO, bas[b]), T(CHOIR, mergeVoices(alt[b], ten[b])), b % 2 === 0 ? T(S.TIMPANI, [[bas[b][0][0] - 12, 0, 4]]) : arpB(b, true)])), (i) => (i === L - 1 ? D.fill : D.march));
// 4) tutti: melodia all'ottava alta, coro raddoppiato, orchestra di synth sopra
play(Array.from({ length: L }, (_, b) => song.bank([T(BIGMEL, up(sop[b], 12)), T(BASSO, bas[b]), T(CHOIR, mergeVoices(alt[b], ten[b], up(alt[b], 12), up(ten[b], 12))), T(BRASS, mergeVoices(sop[b], up(bas[b], 24)))])), (i) => (i === L - 1 ? D.fill : D.tutti));
// chiusura: accordo di RE enorme e timpani
const fin = song.bank([T(BIGMEL, [[n("F#6"), 0, 4], [n("D6"), 4, 26]]), T(S.BASS_SUB, [[n("D1"), 0, 30]]), T(S.vary(S.PAD_GLASS, "NOVA ODE FINALE", { volume: 0.3 }), hold(spread(chord("D"), 38, 86), 0, 28)), T(S.STRINGS, hold(spread(chord("D"), 62, 96), 0, 28))]);
song.play(fin, D.final);
song.automate(0, 24, "reverbMix", 0.6); song.automate(3, 24, "reverbMix", 0.62);
song.write(OUT, "NOVA_Beethoven_Inno_alla_gioia_v2");
