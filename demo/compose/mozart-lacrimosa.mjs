/**
 * W. A. MOZART — Lacrimosa dal Requiem K. 626 (completamento Süssmayr, pubblico
 * dominio). Note originali delle 4 voci del coro (demo/sources/mozart_lacrimosa.json)
 * suonate da synth: soprano = voce solista, contralto + tenore = coro di synth,
 * basso = basso profondo con sub. 12/8, semiminima = 55 come nel file (≈ 3:05).
 *   node demo/compose/mozart-lacrimosa.mjs
 */
import { readFileSync } from "node:fs";
import { Song, drumPattern, n, env, hold, close } from "./lib.mjs";
import { chunks, mergeVoices, arpFromVoices } from "./score.mjs";
import * as S from "./sounds.mjs";

const OUT = new URL("..", import.meta.url).pathname;
const src = JSON.parse(readFileSync(new URL("../sources/mozart_lacrimosa.json", import.meta.url)));
const SPQ = 4, TOTAL_Q = 168;

const song = new Song({
  id: "demo-mozart-lacrimosa-v2", name: "MOZART - LACRIMOSA (NOVA v2)", bpm: 55, kit: "ANALOG", synthGain: 0.55, drumGain: 0.42,
  credits: "W. A. Mozart / F. X. Süssmayr, Lacrimosa dal Requiem K. 626 (pubblico dominio). Elaborazione di Christian Brogi con Vibraniam NOVA Synth.",
  trackMix: [
    { volume: 0.7, pan: 0.05, mute: false, solo: false },
    { volume: 0.78, pan: 0, mute: false, solo: false },
    { volume: 0.6, pan: -0.1, mute: false, solo: false },
    { volume: 0.55, pan: 0.15, mute: false, solo: false },
  ],
  drumParams: { KICK: { tune: 42, decay: 0.8, volume: 1.0 }, TOM_L: { tune: 73.4, decay: 1.1, volume: 1.1 }, CYMBAL: { tune: 4400, decay: 2.5, volume: 0.45 } },
});

const SOPRANO = S.vary(S.LEAD_SOFT, "NOVA LACRIMOSA VOICE", { portamento: 0.04, lfoDepth: 0.05, lfoDelay: 0.3, delayMix: 0.18, reverbMix: 0.6, volume: 0.6 });
const CHORUS = S.vary(S.CHOIR, "NOVA LACRIMOSA CHOIR", { ...env(0.12, 0.3, 0.85, 0.2), volume: 0.45 });
const BASSV = S.vary(S.BASS_DEEP, "NOVA LACRIMOSA BASS", { portamento: 0.05, ...env(0.02, 0.4, 0.85, 0.18), subMix: 0.7, volume: 0.72 });
const SKY = S.vary(S.STRINGS, "NOVA LACRIMOSA STRINGS", { ...env(0.3, 0.3, 0.85, 0.25), volume: 0.35 });

const FAST = S.seqAt(S.SEQ_FAST, 55, 0.5, "NOVA LACRIMOSA BOUNCE"), SLOW = S.seqAt(S.SEQ_SLOW, 55, 0.75, "NOVA LACRIMOSA SLOW BOUNCE");
const voice = (i) => chunks(src.parts[i].notes, { spq: SPQ, fromQ: 0, toQ: TOTAL_Q });
const sop = voice(0), alt = voice(1), ten = voice(2), bas = voice(3);
const T = (snd, notes) => (notes?.length ? { snd, notes } : null);
// archi alti: raddoppiano soprano e contralto un'ottava sopra solo nelle note lunghe (respiro)
const sky = (b) => mergeVoices(sop.banks[b], alt.banks[b]).filter(([, , l]) => l >= 6).map(([m, s, l]) => [m + 12, s, l]);

const none = song.drum(drumPattern());
const toll = song.drum(drumPattern({ TOM_L: "X.......................X.......", KICK: "X..............................." }));
const swell = song.drum(drumPattern({ TOM_L: "X...........X...........XxxxXxxx", CYMBAL: "........................X......." }));
const amen = song.drum(drumPattern({ TOM_L: "X...........X...........X.......", KICK: "X...........X...........X.......", CYMBAL: "X..............................." }));

// introduzione (non in partitura): RE minore sospeso con timpano, poi il coro
const intro = song.bank([null, T(S.BASS_SUB, [[n("D1"), 0, 30]]), T(S.PAD_DRIFT, hold(close("Dm", 57), 0, 30)), T(S.TIMPANI, [[n("D2"), 0, 8], [n("A1"), 24, 6]])]);
song.play(intro, none);
const B = sop.banks.length;
for (let b = 0; b < B; b++) {
  const id = song.bank([T(SOPRANO, sop.banks[b]), T(BASSV, bas.banks[b]), T(CHORUS, mergeVoices(alt.banks[b], ten.banks[b])), b < 4 ? null : b < 12 ? T(SLOW, arpFromVoices([sop.banks[b], alt.banks[b], ten.banks[b], bas.banks[b]], { win: 6, rate: 2, lo: 50, hi: 74, shape: "up" })) : b < B - 1 ? T(FAST, arpFromVoices([sop.banks[b], alt.banks[b], ten.banks[b], bas.banks[b]], { win: 6, rate: 1, lo: 62, hi: 86 })) : T(SKY, sky(b))]);
  song.play(id, b === B - 1 ? amen : b % 4 === 0 ? toll : b % 4 === 3 ? swell : none);
}
song.automate(0, 8, "reverbMix", 0.66); song.automate(2, 8, "shimmerAmount", 0.2);
song.write(OUT, "NOVA_Mozart_Lacrimosa_v2");
console.log("spostate:", sop.moved + alt.moved + ten.moved + bas.moved, "scartate:", sop.dropped + alt.dropped + ten.dropped + bas.dropped);
