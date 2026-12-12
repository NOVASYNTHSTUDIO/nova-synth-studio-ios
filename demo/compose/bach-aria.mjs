/**
 * J. S. BACH — Aria (Suite per orchestra n. 3, BWV 1068), note originali
 * (trascrizione Mutopia Project dall'edizione Bach-Gesellschaft, CC BY-SA 3.0,
 * demo/sources/bach_air.json), rielaborata con synth, basso, batteria e FX.
 * Forma originale con i ritornelli: A (b. 1-6) ×2, B (b. 7-18) ×2 + corona finale.
 * 1 step = 1/32 dell'originale → 1 bank = 1 battuta; 60 BPM app = semiminima a 30 (≈ 4:50).
 *   node demo/compose/bach-aria.mjs
 */
import { readFileSync } from "node:fs";
import { Song, drumPattern, n, env, hold } from "./lib.mjs";
import { chunks, mergeVoices, arpFromVoices } from "./score.mjs";
import * as S from "./sounds.mjs";

const OUT = new URL("..", import.meta.url).pathname;
const src = JSON.parse(readFileSync(new URL("../sources/bach_air.json", import.meta.url)));
const part = (i) => src.parts[i];
const SPQ = 8;

const song = new Song({
  id: "demo-bach-aria-v2", name: "BACH - ARIA BWV 1068 (NOVA v2)", bpm: 60, kit: "ANALOG", synthGain: 0.5, drumGain: 0.42,
  credits: "J. S. Bach, Aria dalla Suite n. 3 BWV 1068 (pubblico dominio). Elaborazione di Christian Brogi con Vibraniam NOVA Synth. Note: Mutopia Project (jeff covey, CC BY-SA 3.0).",
  trackMix: [
    { volume: 0.68, pan: 0.05, mute: false, solo: false },  // T1 melodia (violino I)
    { volume: 0.8, pan: 0, mute: false, solo: false },      // T2 basso continuo
    { volume: 0.55, pan: -0.08, mute: false, solo: false }, // T3 violino II + viola
    { volume: 0.5, pan: 0.15, mute: false, solo: false },   // T4 colori (campane)
  ],
  drumParams: {
    KICK: { tune: 46, decay: 0.65, volume: 1.2 }, SNARE: { tune: 175, decay: 0.32, volume: 0.95 },
    HIHAT_C: { tune: 7500, decay: 0.04, volume: 0.55 }, HIHAT_O: { tune: 7500, decay: 0.4, volume: 0.45 },
    CLAP: { tune: 950, decay: 0.3, volume: 0.7 }, TOM_H: { tune: 175, decay: 0.45, volume: 0.85 },
    TOM_M: { tune: 115, decay: 0.55, volume: 0.9 }, TOM_L: { tune: 62, decay: 0.9, volume: 1.0 },
    RIM: { tune: 900, decay: 0.08, volume: 0.6 }, COWBELL: { tune: 415, decay: 0.9, volume: 0.35 },
    CYMBAL: { tune: 4800, decay: 2.2, volume: 0.55 }, PERC: { tune: 320, decay: 0.18, volume: 0.6 },
  },
});

// suoni: la melodia "canta" (glide corto, vibrato ritardato), il basso scivola appena
const MELODY = S.vary(S.LEAD_SOFT, "NOVA BACH VOICE", { portamento: 0.05, lfoDepth: 0.05, lfoDelay: 0.35, delayMix: 0.22, delayTime: 0.5, reverbMix: 0.5, volume: 0.6 });
const CONTINUO = S.vary(S.BASS_DEEP, "NOVA BACH CONTINUO", { portamento: 0.04, ...env(0.006, 0.4, 0.8, 0.12), filterCutoff: 0.42, volume: 0.75 });
const INNER = S.vary(S.STRINGS, "NOVA BACH STRINGS", { ...env(0.07, 0.3, 0.85, 0.18), volume: 0.42 });
const INNER_CHOIR = S.vary(S.CHOIR, "NOVA BACH CHOIR", { ...env(0.09, 0.3, 0.85, 0.18), volume: 0.42 });
const SPARK = S.vary(S.BELLS, "NOVA BACH BELLS", { volume: 0.32 });
// v2: sequencer rimbalzanti (solo note dell'armonia di Bach in quel momento)
const FAST = S.seqAt(S.SEQ_FAST, 60, 0.5, "NOVA BACH BOUNCE"), SLOW = S.seqAt(S.SEQ_SLOW, 60, 0.75, "NOVA BACH SLOW BOUNCE");

// ── note per battuta (18 battute, + seconda volta della battuta 6) ────────────
const bars = (i, fromQ, toQ) => chunks(part(i).notes, { spq: SPQ, fromQ, toQ });
const mel = bars(0, 0, 72), v2 = bars(1, 0, 72), va = bars(2, 0, 72), bc = bars(3, 0, 72);
const end2 = (i) => part(i).secondEndingBar6.map(([m, s, d]) => [m, Math.round(s * SPQ), Math.max(1, Math.round(d * SPQ))]);
const stats = { moved: mel.moved + v2.moved + va.moved + bc.moved, dropped: mel.dropped + v2.dropped + va.dropped + bc.dropped };
// campane: raddoppiano un'ottava sopra solo le note lunghe della melodia (>= una semiminima)
const sparkle = (notes) => notes.filter(([, , l]) => l >= 8).map(([m, s]) => [m + 12, s, 4]);

const T = (snd, notes) => (notes?.length ? { snd, notes } : null);
const bank = (b, { inner = INNER, bells = false, second = false, arp = null } = {}) => {
  const M = second ? end2(0) : mel.banks[b], I2 = second ? mergeVoices(end2(1), end2(2)) : mergeVoices(v2.banks[b], va.banks[b]);
  const BC = second ? end2(3) : bc.banks[b];
  const t4 = arp === "fast" ? T(FAST, arpFromVoices([M, BC, I2], { win: 8, rate: 1, lo: 62, hi: 86 }))
    : arp === "slow" ? T(SLOW, arpFromVoices([M, BC, I2], { win: 8, rate: 2, lo: 55, hi: 79, shape: "up" }))
    : bells ? T(SPARK, sparkle(M)) : null;
  return song.bank([T(MELODY, M), T(CONTINUO, BC), T(inner, I2), t4]);
};

// ── batteria trip-hop lenta (1 bank = 1 battuta originale) ────────────────────
const D = {
  none: song.drum(drumPattern()),
  pulse: song.drum(drumPattern({ KICK: "X...............X...............", HIHAT_C: "....x.......x.......x.......x..." })),
  trip: song.drum(drumPattern({ KICK: "X.........x.....X.....x.........", SNARE: "........X...............X.......", HIHAT_C: "x...x...x...x...x...x...x...x...", HIHAT_O: "..............................x." })),
  tripFull: song.drum(drumPattern({ KICK: "X.....x...x.....X.....x...x.....", SNARE: "........X.....x.........X.....x.", HIHAT_C: "x.x.x.x.x.x.x.x.x.x.x.x.x.x.x.x.", RIM: "......x...............x.........", PERC: "...x...........x...x...........x" })),
  fill: song.drum(drumPattern({ KICK: "X.....x...x.....X.....x.........", SNARE: "........X.....x.........XxXxXXXX", HIHAT_C: "x.x.x.x.x.x.x.x.x.x.x.x.........", TOM_L: "........................x.x.x.XX", CYMBAL: "X..............................." })),
  crash: song.drum(drumPattern({ KICK: "X.....x...x.....X.....x...x.....", SNARE: "........X.....x.........X.....x.", HIHAT_C: "..x.x.x.x.x.x.x.x.x.x.x.x.x.x.x.", CYMBAL: "X...............................", TOM_L: "X..............................." })),
  last: song.drum(drumPattern({ KICK: "X...............................", TOM_L: "X.......x.......................", CYMBAL: "X..............................." })),
};

// ── forma: A, A (2ª volta), B, B, corona ──────────────────────────────────────
const A1 = [0, 1, 2, 3, 4, 5].map((b) => bank(b));
const A2 = [0, 1, 2, 3, 4].map((b) => bank(b, { arp: b % 2 ? "slow" : "fast" })).concat(bank(5, { arp: "slow", second: true }));
const Bb = Array.from({ length: 12 }, (_, k) => bank(6 + k, { inner: INNER_CHOIR, bells: k % 4 === 3, arp: k % 4 === 3 ? null : k % 2 ? "slow" : "fast" }));
// corona: l'ultimo accordo tenuto (note che suonano alla fine della b. 18)
const last = src.parts.map((p) => p.notes.filter(([, s, d]) => Math.abs(s + d - 72) < 1e-6).map(([m]) => m));
const fermata = song.bank([T(MELODY, hold(last[0], 0, 24)), T(S.BASS_SUB, [[last[3][0] - 12, 0, 24]]), T(INNER, hold([...last[1], ...last[2]], 0, 24)), T(S.TIMPANI, [[n("D2"), 0, 8]])]);

A1.forEach((b, i) => song.play(b, i < 2 ? D.none : i < 5 ? D.pulse : D.fill));          // A: intimo, poi la pulsazione
A2.forEach((b, i) => song.play(b, i === 0 ? D.crash : i === 5 ? D.fill : D.trip));       // A ripetuto: entra il groove
Bb.forEach((b, i) => song.play(b, i === 0 ? D.crash : i === 11 ? D.fill : i % 4 === 3 ? D.tripFull : D.trip));   // B
Bb.forEach((b, i) => song.play(b, i === 0 ? D.crash : i === 11 ? D.last : D.tripFull)); // B ripetuto, pieno
song.play(fermata, D.none);
// spazio che si apre nel secondo B
song.automate(0, 24, "reverbMix", 0.6); song.automate(2, 24, "reverbMix", 0.6); song.automate(2, 24, "shimmerAmount", 0.2);
const rep = song.write(OUT, "NOVA_Bach_Aria_BWV1068_v2");
console.log("note spostate sulla griglia:", stats.moved, "| note scartate:", stats.dropped);
