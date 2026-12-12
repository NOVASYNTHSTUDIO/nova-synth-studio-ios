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
