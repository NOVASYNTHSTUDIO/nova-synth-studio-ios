/**
 * NOVA — libreria comune per comporre progetti .nova-project.json (Project v2)
 *
 * Unità: 1 bank = 32 step (subdivision 16 → 2 battute 4/4). Le note si scrivono
 * come [midi, step, lunghezzaInStep]. Il formato su disco vuole la lunghezza in
 * quarti (step * 4 / subdivision), la conversione la fa bank().
 *
 * Controlli oggettivi fatti a ogni build (stampati e salvati nel .report.json):
 *  - limiti dell'app (32 bank synth, 16 bank batteria, reps 1..32, step 0..31)
 *  - polifonia massima per traccia (PRO = 32 voci per traccia, STANDARD = 8)
 *  - "code" di release che invadono l'accordo successivo con note estranee
 *    (semitono / tritono contro le note del nuovo accordo)
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { FACTORY, DEFAULTS, merge } from "../../src/engine/SynthPresets.js";

export const SUB = 16, STEPS = 32;
const NAMES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** "A2" → 45, "F#4" → 66, "Bb3" → 58 */
export const n = (s) => {
  if (typeof s === "number") return s;
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(s);
  if (!m) throw new Error("nota? " + s);
  return 12 * (+m[3] + 1) + NAMES[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0);
};
export const ns = (str) => str.trim().split(/\s+/).map(n);
const PC = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "G#", "A", "Bb", "B"];
export const name = (m) => PC[m % 12] + (Math.floor(m / 12) - 1);

// ── Suoni ─────────────────────────────────────────────────────────────────────
export const OSCS = ["osc1", "osc2", "osc3", "sub"];
/** Preset di fabbrica + override. Il presetName resta quello di fabbrica + suffisso. */
export function sound(label, base, over = {}) {
  const p = base ? FACTORY.find((x) => x.name === base) : {};
  if (!p) throw new Error("Preset non trovato: " + base);
  return { label, state: merge(DEFAULTS, { ...p, ...over }) };
}
/** Inviluppo uguale su tutti gli oscillatori (i preset di fabbrica ignorano l'ADSR globale). */
export function env(a, d, s, r, extra = {}) {
  const o = { attack: a, decay: d, sustain: s, release: r, ...extra };
  for (const k of ["osc1", "osc2", "osc3"]) Object.assign(o, { [k + "Attack"]: a, [k + "Hold"]: 0, [k + "Decay"]: d, [k + "Sustain"]: s, [k + "Decay2"]: 0, [k + "Sustain2"]: s, [k + "Release"]: r });
  Object.assign(o, { subAttack: a, subDecay: d, subSustain: s, subRelease: r });
  return o;
}
/** Variante di un suono (stesso nome di base, override diversi: dinamica, FX). */
export const vary = (snd, label, over) => ({ label, state: { ...snd.state, ...over } });
/** Release effettivo (s) = la coda più lunga tra gli oscillatori udibili. */
export function releaseOf(st) {
  let r = 0;
  const on = { osc1: st.osc1Active !== false && st.osc1Mix > 0, osc2: st.osc2Active !== false && st.osc2Mix > 0, osc3: st.osc3Active !== false && st.osc3Mix > 0, sub: st.subActive !== false && st.subMix > 0 };
  for (const k of OSCS) if (on[k]) r = Math.max(r, st[k + "Release"] ?? st.release ?? 0.35);
  return r;
}

// ── Batteria ──────────────────────────────────────────────────────────────────
export const DRUM_IDS = ["KICK", "SNARE", "HIHAT_C", "HIHAT_O", "CLAP", "TOM_H", "TOM_M", "TOM_L", "RIM", "COWBELL", "CYMBAL", "PERC"];
/** Pattern da 32 step. hits = { KICK: [[step, 1|2], ...] | "x...x..." stringa da 32 char (x=1, X=2) } */
export function drumPattern(hits = {}) {
  const pat = Array.from({ length: 32 }, () => Object.fromEntries(DRUM_IDS.map((i) => [i, 0])));
  for (const [id, h] of Object.entries(hits)) {
    if (!DRUM_IDS.includes(id)) throw new Error("drum? " + id);
    if (typeof h === "string") {
      const s = h.replace(/\s/g, "");
      if (s.length !== 32) throw new Error(`pattern ${id} lungo ${s.length}`);
      [...s].forEach((c, i) => { if (c === "x") pat[i][id] = 1; else if (c === "X") pat[i][id] = 2; });
    } else for (const [st, v = 1] of h) pat[st][id] = v;
  }
  return pat;
}

// ── Song ──────────────────────────────────────────────────────────────────────
export class Song {
  // synthGain / drumGain: scala unica dei volumi (tracce e batteria) misurata col banco di
  // registrazione, per restare sotto 0 dBFS PRIMA del limiter dell'app (niente distorsione).
  constructor({ id, name, bpm, kit = "ANALOG", drumParams = {}, trackMix, global, credits, synthGain = 0.5, drumGain = 0.5 }) {
    trackMix = trackMix.map((m) => ({ ...m, volume: +(m.volume * synthGain).toFixed(3) }));
    drumParams = Object.fromEntries(Object.entries(drumParams).map(([k, v]) => [k, { ...v, volume: +(v.volume * drumGain).toFixed(3) }]));
    Object.assign(this, { id, name, bpm, kit, drumParams, trackMix, global, credits });
    this.banks = []; this.bankKeys = new Map(); this.bankInfo = [];
    this.drums = []; this.drumKeys = new Map();
    this.slots = []; this.auto = [[], [], [], []];
    this.stepSec = 60 / bpm / 4;
  }
  /** tracks: 4 × ({ snd, notes:[[midi, step, lenSteps]] } | null). chords: etichette per controllo armonico */
  bank(tracks, chords = null) {
    const metas = [], notes = [];
    for (let t = 0; t < 4; t++) {
      const tr = tracks[t];
      if (!tr || !tr.notes?.length) { metas.push({ presetName: "---", presetState: null, numSteps: 32 }); notes.push([]); continue; }
      for (const [m, s, l] of tr.notes) {
        if (!(m >= 0 && m <= 127) || !(s >= 0 && s < 32) || !(l >= 1)) throw new Error(`nota fuori range t${t} ${m}/${s}/${l}`);
      }
      metas.push({ presetName: tr.snd.label, presetState: tr.snd.state, numSteps: 32 });
      notes.push(tr.notes.map(([m, s, l]) => [m, s, l * 4 / SUB]));
    }
    const key = JSON.stringify([notes, metas.map((m) => m.presetName + JSON.stringify(m.presetState))]);
    if (this.bankKeys.has(key)) return this.bankKeys.get(key);
    const idx = this.banks.length;
    if (idx >= 32) throw new Error("Più di 32 bank synth: limite dell'app");
    this.banks.push({ notes, metas, padAutomation: null });
    this.bankInfo.push({ chords });
    this.bankKeys.set(key, idx);
    return idx;
  }
  drum(pattern) {
    const key = JSON.stringify(pattern);
    if (this.drumKeys.has(key)) return this.drumKeys.get(key);
    const idx = this.drums.length;
    if (idx >= 16) throw new Error("Più di 16 bank batteria: limite dell'app");
    this.drums.push(pattern); this.drumKeys.set(key, idx);
    return idx;
  }
  play(synthBank, drumBank, reps = 1) {
    if (reps < 1 || reps > 32) throw new Error("reps 1..32");
    const last = this.slots[this.slots.length - 1];
    if (last && last.synthBank === synthBank && last.drumBank === drumBank && last.reps + reps <= 32) last.reps += reps;
    else this.slots.push({ drumBank, synthBank, reps });
  }
  /** Automazione Song su tempo assoluto (solo chiavi del bus FX di traccia: reverbMix, shimmerAmount, chorus, phaserMix, granularMix, eq...) */
  automate(track, bars, key, value) { this.auto[track].push({ t: +(bars * 32 * this.stepSec).toFixed(3), key, value }); }
  get seconds() { return this.slots.reduce((a, s) => a + s.reps, 0) * 32 * this.stepSec; }
  barAt(sec) { return sec / (32 * this.stepSec); }

  // ── Controlli oggettivi ─────────────────────────────────────────────────────
  timeline() {
    const ev = []; let base = 0; const chordsAt = [];
    for (const { synthBank, reps } of this.slots) {
      for (let r = 0; r < reps; r++) {
        const b = this.banks[synthBank], info = this.bankInfo[synthBank];
        if (info.chords) {
          const span = 32 / info.chords.length;
          info.chords.forEach((c, i) => c && chordsAt.push({ t: base + i * span * this.stepSec, pcs: c }));
        }
        b.notes.forEach((list, t) => {
          const st = b.metas[t].presetState; if (!st) return;
          const rel = releaseOf(st);
          // suoni percussivi (sustain 0): la nota si spegne da sola dopo attacco + decadimento
          const selfEnd = (st.osc1Sustain ?? st.sustain) === 0 ? (st.osc1Attack ?? 0) + (st.osc1Decay ?? 0.3) : Infinity;
          for (const [m, s, q] of list) {
            const on = base + s * this.stepSec, off = on + q * SUB / 4 * this.stepSec;
            ev.push({ t, m, on, off, end: Math.min(off + rel, on + selfEnd), mono: !!st.monophonic });
          }
        });
        base += 32 * this.stepSec;
      }
    }
    return { ev, chordsAt, total: base };
  }
  check() {
    const { ev, chordsAt, total } = this.timeline();
    // tracce monofoniche: la nota successiva chiude la coda con un fade di ~80 ms
    for (let t = 0; t < 4; t++) {
      const mono = ev.filter((e) => e.t === t && e.mono).sort((a, b) => a.on - b.on);
      for (let i = 0; i + 1 < mono.length; i++) if (mono[i + 1].on < mono[i].end) mono[i].end = Math.min(mono[i].end, mono[i + 1].on + 0.08);
    }
    // polifonia per traccia (note simultanee incluse le code di release)
    const poly = [0, 0, 0, 0];
    for (let t = 0; t < 4; t++) {
      const pts = ev.filter((e) => e.t === t && !e.mono).flatMap((e) => [[e.on, 1], [e.end, -1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      let c = 0; for (const [, d] of pts) { c += d; poly[t] = Math.max(poly[t], c); }
    }
    // code che invadono il nuovo accordo (> 0.12 s dopo il cambio) con note che "stridono"
    const clashes = [];
    for (let i = 1; i < chordsAt.length; i++) {
      const { t: ct, pcs } = chordsAt[i];
      const prevEnd = chordsAt[i + 1]?.t ?? total;
      for (const e of ev) {
        if (!(e.on < ct - 0.01 && e.end > ct + 0.12)) continue;
        const pc = e.m % 12; if (pcs.includes(pc)) continue;
        const bad = pcs.some((q) => [1, 11, 6].includes((pc - q + 12) % 12));
        if (bad) clashes.push({ at: +ct.toFixed(2), track: e.t + 1, note: name(e.m), overlap: +(Math.min(e.end, prevEnd) - ct).toFixed(2) });
      }
    }
    return { seconds: +total.toFixed(1), slots: this.slots.length, synthBanks: this.banks.length, drumBanks: this.drums.length, maxPolyPerTrack: poly, tailClashes: clashes.length, tailClashList: clashes.slice(0, 20) };
  }

  // ── Scrittura ───────────────────────────────────────────────────────────────
  write(dir, base) {
    const synthBanks = {}; this.banks.forEach((b, i) => { synthBanks[i] = b; });
    const patterns = Array.from({ length: 16 }, (_, i) => this.drums[i] ?? drumPattern());
    const project = {
      version: 2, id: this.id, name: this.name, savedAt: "12/12",
      credits: this.credits,
      transport: { bpm: this.bpm, swing: 0, subdivision: SUB, drumSteps: 32 },
      songMode: true, songSlots: this.slots,
      songAutomation: this.auto.map((a) => a.sort((x, y) => x.t - y.t)),
      globalSynthState: this.global ?? merge(DEFAULTS, {}),
      trackMix: this.trackMix,
      synthBanks,
      drums: { kitName: this.kit, params: this.drumParams, patterns },
    };
    writeFileSync(join(dir, base + ".nova-project.json"), JSON.stringify(project));
    writeFileSync(join(dir, base + ".mid"), this.midi());
    const rep = this.check();
    writeFileSync(join(dir, base + ".check.json"), JSON.stringify(rep, null, 1));
    const mm = Math.floor(rep.seconds / 60), ss = Math.round(rep.seconds % 60);
    console.log(`${this.name}: ${mm}:${String(ss).padStart(2, "0")} | slot ${rep.slots} | bank synth ${rep.synthBanks}/32 | bank drum ${rep.drumBanks}/16 | poly ${rep.maxPolyPerTrack} | code stonate ${rep.tailClashes}`);
    if (rep.tailClashes) console.log(rep.tailClashList);
    return rep;
  }
  /** MIDI tipo 1: tempo + 4 tracce synth (canali 1-4) + batteria (canale 10, GM). Tutto il brano srotolato. */
  midi() {
    const TPB = 480, ST = TPB / 4;
    const GM = { KICK: 36, SNARE: 38, HIHAT_C: 42, HIHAT_O: 46, CLAP: 39, TOM_H: 50, TOM_M: 47, TOM_L: 43, RIM: 37, COWBELL: 56, CYMBAL: 49, PERC: 63 };
    const tracks = [[], [], [], [], []];
    let base = 0;
    for (const { synthBank, drumBank, reps } of this.slots) for (let r = 0; r < reps; r++) {
      this.banks[synthBank].notes.forEach((list, t) => list.forEach(([m, s, q]) => {
        tracks[t].push([base + s * ST, 0x90 | t, m, 90], [base + s * ST + Math.round(q * TPB) - 1, 0x80 | t, m, 0]);
      }));
      this.drums[drumBank]?.forEach((hits, s) => { for (const [id, v] of Object.entries(hits)) if (v) tracks[4].push([base + s * ST, 0x99, GM[id], v === 2 ? 124 : 96], [base + s * ST + ST - 1, 0x89, GM[id], 0]); });
      base += 32 * ST;
    }
    const vl = (x) => { const b = [x & 0x7f]; while ((x >>= 7)) b.unshift((x & 0x7f) | 0x80); return b; };
    const u32 = (x) => [(x >>> 24) & 255, (x >>> 16) & 255, (x >>> 8) & 255, x & 255];
    const chunk = (body) => [0x4d, 0x54, 0x72, 0x6b, ...u32(body.length), ...body];
    const mpq = Math.round(60e6 / this.bpm);
    const out = [0x4d, 0x54, 0x68, 0x64, ...u32(6), 0, 1, 0, 6, (TPB >> 8) & 255, TPB & 255];
    const txt = (s) => [...Buffer.from(s)];
    const t0 = [0, 0xff, 0x03, ...vl(this.name.length), ...txt(this.name), 0, 0xff, 0x51, 3, (mpq >> 16) & 255, (mpq >> 8) & 255, mpq & 255, 0, 0xff, 0x2f, 0];
    out.push(...chunk(t0));
    for (const ev of tracks) {
      ev.sort((a, b) => a[0] - b[0] || (a[1] & 0xf0) - (b[1] & 0xf0));
      const body = []; let last = 0;
      for (const [tk, st, d1, d2] of ev) { body.push(...vl(tk - last), st, d1, d2); last = tk; }
      body.push(0, 0xff, 0x2f, 0); out.push(...chunk(body));
    }
    return Uint8Array.from(out);
  }
}

// ── Aiuti armonici ────────────────────────────────────────────────────────────
/** Insieme delle classi di altezza di un accordo da note midi. */
export const pcs = (notes) => [...new Set(notes.map((m) => m % 12))];
/** Accordo tenuto: tutte le note a step s per len step. */
export const hold = (notes, s, len) => notes.map((m) => [m, s, len]);
/** Tutte le note fra lo e hi (midi) le cui classi di altezza stanno nell'accordo: accordi "enormi" senza note estranee. */
export const spread = (chordPcs, lo, hi) => { const out = []; for (let m = lo; m <= hi; m++) if (chordPcs.includes(m % 12)) out.push(m); return out; };
/** Accordo per nome: "Dm" "Bb" "A" "C#dim" "Fmaj7" "Gm" "Esus4" → classi di altezza */
export function chord(sym) {
  const m = /^([A-G])([#b]?)(.*)$/.exec(sym); const r = (NAMES[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0) + 12) % 12;
  const Q = { "": [0, 4, 7], m: [0, 3, 7], "7": [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], sus4: [0, 5, 7], sus2: [0, 2, 7], dim: [0, 3, 6], add9: [0, 4, 7, 2], madd9: [0, 3, 7, 2], "5": [0, 7] };
  if (!Q[m[3]]) throw new Error("accordo? " + sym);
  return Q[m[3]].map((i) => (r + i) % 12);
}
/** Voicing stretto vicino a una zona (per pad): nota più bassa >= lo, una per classe, in ordine. */
export const close = (sym, lo) => { const p = chord(sym); return p.map((pc) => { let m = lo - ((lo - pc) % 12 + 12) % 12; if (m < lo) m += 12; return m; }).sort((a, b) => a - b); };
/** Fondamentale dell'accordo nell'ottava che contiene lo..lo+11 */
export const root = (sym, lo) => { const pc = chord(sym)[0]; return lo + ((pc - lo) % 12 + 12) % 12; };
