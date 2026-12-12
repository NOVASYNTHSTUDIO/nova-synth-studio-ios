/**
 * Da partitura (JSON [midi, inizioQuarti, durataQuarti]) a bank da 32 step.
 * spq = step per quarto (8 = trentaduesimi, 4 = sedicesimi). Le note che cadono
 * fra due step vengono arrotondate; se due note della stessa voce finiscono
 * sullo stesso step si tiene la prima (abbellimento) e lo si conta nel report.
 */
export function slice(notes, { spq, fromQ, toQ, transpose = 0, mono = false }) {
  const out = [];
  let moved = 0, dropped = 0;
  const used = new Set();
  for (const [m, s, d] of notes) {
    if (s < fromQ - 1e-9 || s >= toQ - 1e-9) continue;
    const exact = (s - fromQ) * spq, st = Math.round(exact);
    if (Math.abs(exact - st) > 1e-6) moved++;
    const key = mono ? st : st + ":" + m;
    if (used.has(key)) { dropped++; continue; }
    used.add(key);
    out.push([m + transpose, st, Math.max(1, Math.round(d * spq))]);
  }
  return { notes: out, moved, dropped };
}
/** Tutte le note di una voce divise in blocchi da 32 step a partire da fromQ. */
export function chunks(notes, { spq, fromQ, toQ, transpose = 0, mono = false }) {
  const qPerBank = 32 / spq, res = [];
  let moved = 0, dropped = 0;
  for (let q = fromQ; q < toQ - 1e-9; q += qPerBank) {
    const r = slice(notes, { spq, fromQ: q, toQ: Math.min(q + qPerBank, toQ), transpose, mono });
    res.push(r.notes); moved += r.moved; dropped += r.dropped;
  }
  return { banks: res, moved, dropped };
}
/** Unisce più voci in una traccia polifonica (stessa nota sullo stesso step: una sola). */
export const mergeVoices = (...lists) => {
  const seen = new Set(), out = [];
  for (const l of lists) for (const n of l) { const k = n[0] + ":" + n[1]; if (!seen.has(k)) { seen.add(k); out.push(n); } }
  return out;
};
/**
 * Arpeggio "rimbalzante" ricavato SOLO dalle note già presenti nella partitura:
 * a ogni finestra di `win` step prende le classi di altezza che suonano in quel
 * momento in tutte le voci e le arpeggia nel registro lo..hi, una nota ogni `rate` step.
 * Non aggiunge note estranee all'armonia originale.
 */
export function arpFromVoices(lists, { win = 8, rate = 1, lo = 64, hi = 84, shape = "updown", steps = 32 } = {}) {
  const all = lists.flat(), out = [];
  for (let w = 0; w < steps; w += win) {
    const pcs = [...new Set(all.filter(([, s, l]) => s <= w && w < s + l).map(([m]) => m % 12))];
    if (pcs.length < 2) continue;
    const tones = []; for (let m = lo; m <= hi; m++) if (pcs.includes(m % 12)) tones.push(m);
    if (!tones.length) continue;
    const seq = shape === "updown" ? [...tones, ...tones.slice(1, -1).reverse()] : tones;
    for (let k = 0, s = w; s < Math.min(w + win, steps); s += rate, k++) out.push([seq[k % seq.length], s, Math.max(1, rate)]);
  }
  return out;
}
