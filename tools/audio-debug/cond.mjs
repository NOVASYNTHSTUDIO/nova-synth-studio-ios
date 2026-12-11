// Commuta la condizione dell'esperimento e azzera le sonde.
//   A = tutto normale (i 4 loop dell'app disegnano)
//   B = loop dell'app parcheggiati + un rAF VUOTO che gira senza disegnare
//   C = loop dell'app parcheggiati, nessun rAF (idle completo)
// Uso: node cond.mjs <wsUrl> <A|B|C>
const [, , WS_URL, COND] = process.argv;

const EXPR = `(() => {
  const W = window;
  W.__rafOrig = W.__rafOrig || W.requestAnimationFrame.bind(W);

  const park = () => {
    if (W.__rafKilled) return 0;
    W.__rafQueue = W.__rafQueue || [];
    W.requestAnimationFrame = (cb) => { W.__rafQueue.push(cb); return 0; };
    W.__rafKilled = true;
    return 0;
  };
  const unpark = () => {
    if (!W.__rafKilled) return 0;
    W.requestAnimationFrame = W.__rafOrig;
    W.__rafKilled = false;
    const q = (W.__rafQueue || []).splice(0);
    q.forEach(cb => W.__rafOrig(cb));
    return q.length;
  };
  // Il loop vuoto usa __rafOrig di proposito: deve girare anche mentre
  // requestAnimationFrame e' parcheggiato, altrimenti si parcheggerebbe da solo.
  const startEmpty = () => {
    if (W.__emptyOn) return;
    W.__emptyOn = true;
    const tick = () => { if (!W.__emptyOn) return; W.__emptyFrames++; W.__rafOrig(tick); };
    W.__rafOrig(tick);
  };
  const stopEmpty = () => { W.__emptyOn = false; };

  const c = ${JSON.stringify(COND)};
  let riavviati = 0;
  if      (c === 'A') { riavviati = unpark(); stopEmpty(); }
  else if (c === 'B') { park(); startEmpty(); }
  else                { park(); stopEmpty(); }

  W.__driftProbe.samples.length = 0;
  W.__driftProbe.maxLag = 0;
  W.__driftProbe.n = 0;
  W.__rafCount.frames = 0;
  W.__emptyFrames = 0;
  return { cond: c, appLoopParcheggiati: !!W.__rafKilled, loopVuotoAttivo: !!W.__emptyOn, riavviati };
})()`;

const ws = new WebSocket(WS_URL);
let nextId = 0;
const pending = new Map();
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  const r = m.id != null && pending.get(m.id);
  if (r) { pending.delete(m.id); r(m); }
};
ws.onerror = (e) => { console.error("WS ERROR:", e?.message ?? e); process.exit(1); };
const bail = setTimeout(() => { console.error("TIMEOUT"); process.exit(2); }, 15000);
ws.onopen = async () => {
  const id = ++nextId;
  const p = new Promise((res) => pending.set(id, res));
  ws.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression: EXPR, returnByValue: true } }));
  const r = await p;
  clearTimeout(bail);
  if (r.result?.exceptionDetails) {
    console.error("EXCEPTION:", JSON.stringify(r.result.exceptionDetails.exception, null, 2));
    process.exit(3);
  }
  console.log(JSON.stringify(r.result?.result?.value));
  ws.close();
  process.exit(0);
};
