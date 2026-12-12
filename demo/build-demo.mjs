/**
 * NOVA — genera il progetto demo "ANDALUSIAN DRIFT"
 *
 *   cd /home/user/nova-synth-studio-ios && npm ci && node demo/build-demo.mjs
 *
 * Scrive in demo/:
 *   NOVA_Demo_Andalusian_Drift.nova-project.json  (progetto completo: note + suoni + batteria + song)
 *   NOVA_Demo_Andalusian_Drift.mid                (solo note + batteria, per il vecchio IMPORTA MIDI)
 *
 * Il formato del .json è quello di Sequencer.buildProjectObject() (Project v2);
 * i suoni sono presi da FACTORY in src/engine/SynthPresets.js (merge con DEFAULTS,
 * esattamente come fa SequencerPanel.handlePresetSelect).
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { FACTORY, DEFAULTS, merge } from "../src/engine/SynthPresets.js";

const OUT = dirname(fileURLToPath(import.meta.url));

// ── Costanti musicali ────────────────────────────────────────────────────────
const BPM = 58;            // 1 step (1/16) = 0.259 s → i colpi "a croce" ogni 2 step = ~116 BPM house
const SUB = 16;            // 16 step per battuta, 1 bank = 32 step = 8 beat = 8.3 s
const STEP_Q = 0.25;       // 1 step = 0.25 quarti (formato su disco: lunghezza in quarti)
const q = (steps) => steps * STEP_Q;

// Accordi (voicing a note comuni, passaggi di mezzo tono/tono) + fondamentale grave
const CH = {
  Am: { pad: [57, 60, 64], root: 45 },
  F:  { pad: [57, 60, 65], root: 41 },
  G:  { pad: [55, 59, 62], root: 43 },
  E:  { pad: [56, 59, 64], root: 40 },   // MI maggiore (SOL# = 56): cadenza andalusa verso LA
  D:  { pad: [54, 57, 62], root: 38 },   // RE maggiore (FA# = 54)
};
const GIRO_A = ["Am", "F", "G", "E"];
const GIRO_B = ["Am", "F", "G", "D"];
const GIRO_C = ["F", "G", "Am", "E"];     // ritornello

// ── Suoni ────────────────────────────────────────────────────────────────────
const preset = (name) => {
  const p = FACTORY.find((x) => x.name === name);
  if (!p) throw new Error(`Preset non trovato: ${name}`);
  return { presetName: name, presetState: merge(DEFAULTS, p), numSteps: 32 };
};
const NONE = { presetName: "---", presetState: null, numSteps: 16 };
const S = {
  padDeep:  preset("TITAN RISE"),
  padGlass: preset("GLASS CATHEDRAL"),
  padDrift: preset("NOVA DEEP DRIFT"),
  drone:    preset("ABYSS GATE"),
  bass:     preset("TECHNO BASS"),
  lead:     preset("NOVA GLIDE LEAD"),
  tribal:   preset("NOVA TRIBAL ECHO"),
};

// ── Costruzione note ─────────────────────────────────────────────────────────
// Un bank = 32 step = 4 accordi da 8 step (o 2 da 16). Note: [midi, step, lenQuarti]
const padNotes = (giro, len = 8) =>
  giro.flatMap((c, i) => CH[c].pad.map((n) => [n, i * 8, q(len)]));
const droneNotes = (giro) => giro.map((c, i) => [CH[c].root, i * 8, q(8)]);
// Basso "tresillo" 3+3+2 per accordo (steps 0,3,6)
const bassTresillo = (giro) =>
  giro.flatMap((c, i) => {
    const r = CH[c].root, o = i * 8;
    return [[r, o, q(2)], [r, o + 3, q(2)], [r + 12, o + 6, q(2)]];
  });
// Basso house a ottavi in levare (steps dispari)
const bassOffbeat = (giro) =>
  giro.flatMap((c, i) => {
    const r = CH[c].root, o = i * 8;
    return [[r, o + 1, q(1)], [r, o + 3, q(1)], [r, o + 5, q(1)], [r + 12, o + 7, q(1)]];
  });
// Melodie lead: due note da 4 step per accordo, glide tra una e l'altra
const MEL_A = [[72, 0], [76, 4], [77, 8], [76, 12], [74, 16], [71, 20], [68, 24], [71, 28]];
const MEL_B = [[72, 0], [76, 4], [77, 8], [76, 12], [74, 16], [71, 20], [69, 24], [74, 28]];
const MEL_C = [[81, 0], [79, 4], [79, 8], [74, 12], [76, 16], [72, 20], [71, 24], [68, 28]]; // ritornello
const lead = (mel) => mel.map(([n, s]) => [n, s, q(4)]);
// Percussioni tonali con eco (T4)
const TRIBAL = {
  verse:  [[57, 3], [52, 6], [62, 7]],
  chorus1: [[62, 2], [57, 3], [52, 6], [57, 7]],
  chorus2: [[62, 1], [57, 3], [52, 4], [60, 6], [57, 7]],
};
const tribal = (kind) =>
  [0, 8, 16, 24].flatMap((o) => TRIBAL[kind].map(([n, s]) => [n, o + s, q(1)]));

const bank = (t1, t2, t3, t4, metas) => ({
  notes: [t1, t2, t3, t4],
  metas: metas.map((m) => ({ ...m })),
  padAutomation: null,
});

const synthBanks = {
  // 4 giri senza batteria: pad + drone
  0: bank(padNotes(GIRO_A), droneNotes(GIRO_A), [], [], [S.padDeep, S.drone, NONE, NONE]),
  1: bank(padNotes(GIRO_B), droneNotes(GIRO_B), [], [], [S.padDeep, S.drone, NONE, NONE]),
  // entra il lead con glide
  2: bank(padNotes(GIRO_A), droneNotes(GIRO_A), lead(MEL_A), [], [S.padDeep, S.drone, S.lead, NONE]),
  3: bank(padNotes(GIRO_B), droneNotes(GIRO_B), lead(MEL_B), [], [S.padDeep, S.drone, S.lead, NONE]),
  // dal giro 9: batteria + basso + percussioni con eco
  4: bank(padNotes(GIRO_A), bassTresillo(GIRO_A), lead(MEL_A), tribal("verse"), [S.padDeep, S.bass, S.lead, S.tribal]),
  5: bank(padNotes(GIRO_B), bassTresillo(GIRO_B), lead(MEL_B), tribal("verse"), [S.padDeep, S.bass, S.lead, S.tribal]),
  // ritornello
  6: bank(padNotes(GIRO_C), bassOffbeat(GIRO_C), lead(MEL_C), tribal("chorus1"), [S.padGlass, S.bass, S.lead, S.tribal]),
  7: bank(padNotes(GIRO_C), bassOffbeat(GIRO_C), lead(MEL_C), tribal("chorus2"), [S.padGlass, S.bass, S.lead, S.tribal]),
  // break (senza cassa) su LA minore -> MI, poi chiusura
  8: bank(
    [...CH.Am.pad.map((n) => [n, 0, q(16)]), ...CH.E.pad.map((n) => [n, 16, q(16)])],
    [[CH.Am.root, 0, q(16)], [CH.E.root, 16, q(16)]],
    [[72, 0, q(16)], [71, 16, q(8)], [68, 24, q(8)]],
    [[52, 0, q(1)], [57, 3, q(1)], [62, 6, q(1)], [52, 8, q(1)], [57, 11, q(1)], [62, 14, q(1)],
     [52, 16, q(1)], [57, 19, q(1)], [62, 22, q(1)], [52, 24, q(1)], [57, 27, q(1)], [62, 30, q(1)]],
    [S.padDrift, S.drone, S.lead, S.tribal]),
  9: bank(
    [...[...CH.Am.pad, 69].map((n) => [n, 0, q(32)])],
    [[CH.Am.root, 0, q(32)]],
    [], [],
    [S.padDrift, S.drone, NONE, NONE]),
};

// ── Batteria (pattern da 32 step; di default l'app ne usa 16 → 2 battute "a croce") ──
const IDS = ["KICK", "SNARE", "HIHAT_C", "HIHAT_O", "CLAP", "TOM_H", "TOM_M", "TOM_L", "RIM", "COWBELL", "CYMBAL", "PERC"];
const emptyPattern = () => Array.from({ length: 32 }, () => Object.fromEntries(IDS.map((i) => [i, 0])));
const patterns = Array.from({ length: 16 }, emptyPattern);
const hit = (bankIdx, id, steps, val = 1) => {
  for (const s of [].concat(steps)) patterns[bankIdx][s][id] = val;
};
const both = (fn) => { fn(0); fn(16); };   // stessa cellula nelle due metà

// D1 — entrata: cassa a croce + charleston in levare + 2 tom
both((o) => {
  [0, 2, 4, 6, 8, 10, 12, 14].forEach((s) => hit(1, "KICK", o + s, s % 8 === 0 ? 2 : 1));
  hit(1, "HIHAT_C", [1, 3, 5, 7, 9, 11, 13, 15].map((s) => o + s));
  hit(1, "TOM_L", [o + 3, o + 11]);
});
// D2 — tribale: cassa, clap, charleston, tom 3+3+2 con echi in diminuendo, perc
function tribalGroove(b) {
  both((o) => {
    [0, 2, 4, 6, 8, 10, 12, 14].forEach((s) => hit(b, "KICK", o + s, s % 8 === 0 ? 2 : 1));
    hit(b, "CLAP", [2, 6, 10, 14].map((s) => o + s));
    hit(b, "HIHAT_C", [1, 3, 5, 9, 11, 13].map((s) => o + s));
    hit(b, "HIHAT_O", [o + 7, o + 15]);
    hit(b, "TOM_L", [o + 3, o + 11], 2);
    hit(b, "TOM_M", [o + 6, o + 14], 2);
    hit(b, "TOM_M", o + 9, 1);                       // eco
    hit(b, "PERC", [o + 5, o + 13]);
  });
  hit(b, "TOM_H", 30, 2); hit(b, "TOM_H", 31, 1);   // mini fill (solo se la batteria è su 32 step)
}
tribalGroove(2);
// D3/D4 — ritornello: come D2 + piatto, cowbell, fill di rullante
tribalGroove(3); tribalGroove(4);
[3, 4].forEach((b) => {
  hit(b, "CYMBAL", 0, 2); hit(b, "CYMBAL", 16, 1);
  hit(b, "COWBELL", [5, 13, 21, 29]);
  hit(b, "HIHAT_O", [1, 3, 9, 11, 17, 19, 25, 27]);
});
hit(3, "SNARE", [30, 31]);
hit(4, "SNARE", [28, 29, 30, 31]); hit(4, "CYMBAL", 16, 2);
// D5 — break: solo percussioni con echi, niente cassa
[0, 8, 16, 24].forEach((o) => {
  hit(5, "TOM_L", [o + 0, o + 3], 2); hit(5, "TOM_L", o + 6, 1);
  hit(5, "PERC", o + 5);
});
hit(5, "TOM_M", [10, 13, 26, 29], 2); hit(5, "CYMBAL", 16, 1);

const KIT = "ANALOG";   // 808 (gratuito): toms e cowbell con coda lunga = eco "tribale"
const drumParams = {
  KICK:    { tune: 44,   decay: 0.55, volume: 0.85 },
  SNARE:   { tune: 162,  decay: 0.29, volume: 0.80 },
  HIHAT_C: { tune: 6800, decay: 0.045, volume: 0.62 },
  HIHAT_O: { tune: 6800, decay: 0.50, volume: 0.58 },
  CLAP:    { tune: 880,  decay: 0.30, volume: 0.66 },
  TOM_H:   { tune: 185,  decay: 0.38, volume: 0.80 },
  TOM_M:   { tune: 118,  decay: 0.50, volume: 0.72 },
  TOM_L:   { tune: 65,   decay: 0.70, volume: 0.74 },
  RIM:     { tune: 880,  decay: 0.10, volume: 0.66 },
  COWBELL: { tune: 415,  decay: 0.95, volume: 0.52 },
  CYMBAL:  { tune: 4800, decay: 1.45, volume: 0.50 },
  PERC:    { tune: 310,  decay: 0.20, volume: 0.70 },
};

// ── Song: (bank synth, bank drum, ripetizioni) — 1 ripetizione = 1 giro = 8,3 s ──
const SLOTS = [
  [0, 0, 2], [1, 0, 2],          // giri 1-4: LA FA SOL MI x2, LA FA SOL RE x2 (pad + drone)
  [2, 0, 2], [3, 0, 2],          // giri 5-8: stessa sequenza, entra il lead con glide
  [4, 1, 2], [5, 2, 2],          // giri 9-12: entra la batteria (house -> tribale)
  [6, 3, 2], [7, 4, 2],          // giri 13-16: ritornello
  [8, 5, 1], [9, 0, 1],          // break percussivo + chiusura
].map(([synthBank, drumBank, reps]) => ({ drumBank, synthBank, reps }));

const project = {
  version: 2,
  id: "demo-andalusian-drift",
  name: "NOVA DEMO - ANDALUSIAN DRIFT",
  savedAt: "11/12 23:00",
  transport: { bpm: BPM, swing: 0, subdivision: SUB },
  songMode: true,
  songSlots: SLOTS,
  songAutomation: [[], [], [], []],
  globalSynthState: merge(DEFAULTS, FACTORY.find((p) => p.name === "NOVA DEEP DRIFT")),
  trackMix: [
    { volume: 0.80, pan: 0,     mute: false, solo: false },
    { volume: 0.65, pan: 0,     mute: false, solo: false },
    { volume: 0.85, pan: 0.1,   mute: false, solo: false },
    { volume: 0.75, pan: -0.15, mute: false, solo: false },
  ],
  synthBanks,
  drums: { kitName: KIT, params: drumParams, patterns },
};
writeFileSync(join(OUT, "NOVA_Demo_Andalusian_Drift.nova-project.json"), JSON.stringify(project));

// ── MIDI (formato 0, 480 tick/quarto): solo note + batteria, 16 bank "srotolati" ──
const TPB = 480, STEP_T = TPB / 4, BANK_STEPS = 32;
const GM = { KICK: 36, SNARE: 38, HIHAT_C: 42, HIHAT_O: 46, CLAP: 39, TOM_H: 50, TOM_M: 47, TOM_L: 43, RIM: 37, COWBELL: 56, CYMBAL: 49, PERC: 63 };
const events = [];   // {tick, on, ch, note, vel}
let plays = 0;
for (const { synthBank, drumBank, reps } of SLOTS) {
  for (let r = 0; r < reps && plays < 16; r++, plays++) {
    const base = plays * BANK_STEPS * STEP_T;
    synthBanks[synthBank].notes.forEach((list, tr) => {
      for (const [note, step, lenQ] of list) {
        events.push({ tick: base + step * STEP_T, on: true, ch: tr, note, vel: 96 });
        events.push({ tick: base + step * STEP_T + Math.round(lenQ * TPB) - 2, on: false, ch: tr, note, vel: 0 });
      }
    });
    patterns[drumBank].forEach((stepHits, step) => {
      for (const [id, v] of Object.entries(stepHits)) {
        if (!v) continue;
        events.push({ tick: base + step * STEP_T, on: true, ch: 9, note: GM[id], vel: v === 2 ? 120 : 90 });
        events.push({ tick: base + step * STEP_T + STEP_T - 2, on: false, ch: 9, note: GM[id], vel: 0 });
      }
    });
  }
}
events.sort((a, b) => a.tick - b.tick || (a.on ? 1 : -1));
const varLen = (n) => { const b = [n & 0x7f]; while ((n >>= 7)) b.unshift((n & 0x7f) | 0x80); return b; };
const mpq = Math.round(60_000_000 / BPM);
const body = [0x00, 0xff, 0x51, 0x03, (mpq >> 16) & 255, (mpq >> 8) & 255, mpq & 255];
let last = 0;
for (const e of events) {
  body.push(...varLen(e.tick - last), (e.on ? 0x90 : 0x80) | e.ch, e.note, e.vel);
  last = e.tick;
}
body.push(0x00, 0xff, 0x2f, 0x00);
const u32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const mid = Uint8Array.from([
  0x4d, 0x54, 0x68, 0x64, ...u32(6), 0, 0, 0, 1, (TPB >> 8) & 255, TPB & 255,
  0x4d, 0x54, 0x72, 0x6b, ...u32(body.length), ...body,
]);
writeFileSync(join(OUT, "NOVA_Demo_Andalusian_Drift.mid"), mid);

const secs = SLOTS.reduce((a, s) => a + s.reps, 0) * BANK_STEPS * (60 / BPM / 4);
console.log(`OK: ${SLOTS.length} slot, ${SLOTS.reduce((a, s) => a + s.reps, 0)} giri, ${secs.toFixed(0)} s totali`);
