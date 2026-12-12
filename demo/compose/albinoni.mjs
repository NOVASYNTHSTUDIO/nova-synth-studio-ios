/**
 * T. ALBINONI — Adagio dal Concerto Op. 9 n. 2 (pubblico dominio), note dalla
 * riduzione per trio di demo/sources/albinoni.json, con synth atmosferici.
 * NON è l'"Adagio in sol minore" (che è di Giazotto, 1958, protetto).
 * 3/4, semiminima = 50 come in partitura; 1 step = 1/16 → 1 bank = 8 quarti.
 *   node demo/compose/albinoni.mjs
 */
import { readFileSync } from "node:fs";
import { Song, drumPattern, n, env, hold } from "./lib.mjs";
import { chunks, arpFromVoices } from "./score.mjs";
import * as S from "./sounds.mjs";

const OUT = new URL("..", import.meta.url).pathname;
const src = JSON.parse(readFileSync(new URL("../sources/albinoni.json", import.meta.url)));
const SPQ = 4, TOTAL_Q = 64 * 3;

const song = new Song({
  id: "demo-albinoni-adagio-v2", name: "ALBINONI - ADAGIO OP.9 N.2 (NOVA v2)", bpm: 50, kit: "ANALOG", synthGain: 1.0, drumGain: 0.5,
  credits: "Tomaso Albinoni, Adagio dal Concerto Op. 9 n. 2 (pubblico dominio). Elaborazione di Christian Brogi con Vibraniam NOVA Synth.",
  trackMix: [
    { volume: 0.7, pan: 0.06, mute: false, solo: false },   // T1 violino I / "oboe"
    { volume: 0.78, pan: 0, mute: false, solo: false },     // T2 violoncello
    { volume: 0.55, pan: -0.2, mute: false, solo: false },  // T3 violino II (figurazioni con eco)
    { volume: 0.5, pan: 0.2, mute: false, solo: false },    // T4 coro che raddoppia le note lunghe
  ],
  drumParams: { TOM_L: { tune: 55, decay: 1.0, volume: 0.9 }, CYMBAL: { tune: 4500, decay: 2.4, volume: 0.4 } },
});

const VOICE = S.vary(S.LEAD_SOFT, "NOVA ALBINONI VOICE", { portamento: 0.035, lfoDepth: 0.05, lfoDelay: 0.4, lfoFadeTime: 0.8, delayMix: 0.25, delayTime: 0.6, reverbMix: 0.55, volume: 0.6 });
const CELLO = S.vary(S.BASS_DEEP, "NOVA ALBINONI CELLO", { portamento: 0.03, ...env(0.03, 0.4, 0.85, 0.2), filterCutoff: 0.45, reverbMix: 0.3, volume: 0.72 });
const FIGURE = S.vary(S.ARP, "NOVA ALBINONI ECHOES", { ...env(0.004, 0.5, 0.2, 0.25), delayTime: 0.6, delayFeedback: 0.38, volume: 0.42 });
const HALO = S.vary(S.CHOIR, "NOVA ALBINONI HALO", { ...env(0.5, 0.4, 0.85, 0.3), volume: 0.4 });

const FAST = S.seqAt(S.SEQ_FAST, 50, 0.5, "NOVA ALBINONI BOUNCE"), SLOW = S.seqAt(S.SEQ_SLOW, 50, 0.75, "NOVA ALBINONI SLOW BOUNCE");
const part = (i) => chunks(src.parts[i].notes, { spq: SPQ, fromQ: 0, toQ: TOTAL_Q, mono: true });
const v1 = part(0), v2 = part(1), vc = part(2);
const T = (snd, notes) => (notes?.length ? { snd, notes } : null);
// coro: le note lunghe del violino I (>= una semiminima) un'ottava sotto, come un alone
const halo = (notes) => notes.filter(([, , l]) => l >= 4).map(([m, s, l]) => [m - 12, s, l]);

const none = song.drum(drumPattern());
const timp = song.drum(drumPattern({ TOM_L: "X...............................", CYMBAL: "X..............................." }));
// v2: T4 alterna l'alone del coro e sequencer rimbalzanti fatti solo con le note di Albinoni in quel momento
const t4 = (b) => { const voices = [v1.banks[b], v2.banks[b], vc.banks[b]];
  if (b >= 8 && b < 20) return b % 2 ? T(FAST, arpFromVoices(voices, { win: 4, rate: 1, lo: 62, hi: 86 })) : T(SLOW, arpFromVoices(voices, { win: 4, rate: 2, lo: 50, hi: 74, shape: "up" }));
  return T(HALO, halo(v1.banks[b])); };
const banks = v1.banks.map((_, b) => song.bank([T(VOICE, v1.banks[b]), T(CELLO, vc.banks[b]), T(FIGURE, v2.banks[b]), t4(b)]));
banks.forEach((b, i) => song.play(b, i === 0 || i === banks.length - 1 ? timp : none));
// ultima nota tenuta (corona): accordo finale delle tre voci
const lastQ = TOTAL_Q;
const fin = src.parts.map((p) => p.notes.filter(([, s, d]) => Math.abs(s + d - lastQ) < 1e-6).map(([m]) => m));
const coda = song.bank([T(VOICE, hold(fin[0], 0, 20)), T(CELLO, hold(fin[2], 0, 20)), T(HALO, hold(fin[1].concat(fin[0].map((m) => m - 12)), 0, 20)), T(S.TIMPANI, [[n("D2"), 0, 8]])]);
song.play(coda, none);
song.automate(0, 12, "reverbMix", 0.62); song.automate(3, 12, "shimmerAmount", 0.25);
song.write(OUT, "NOVA_Albinoni_Adagio_Op9n2_v2");
console.log("note spostate:", v1.moved + v2.moved + vc.moved, "| scartate:", v1.dropped + v2.dropped + vc.dropped, "| ultimo accordo:", fin);
