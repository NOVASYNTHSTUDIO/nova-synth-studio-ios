// Legge le tre sonde installate nella WebView e aggrega il drift in-page,
// così non trasferiamo 900 campioni grezzi.
const WS_URL = process.argv[2];

const EXPR = `(() => {
  const P = window.__driftProbe;
  const out = {
    pageActive: window.__novaPageActive,
    evLog: window.__evLog,
    drift: null,
  };
  if (!P) { out.drift = 'sonda assente'; return out; }

  const s = P.samples;
  const stat = (arr) => {
    if (!arr.length) return null;
    const lags = arr.map(x => x.lag).sort((a, b) => a - b);
    const sum  = lags.reduce((a, b) => a + b, 0);
    return {
      n: arr.length,
      lagMedio: Math.round(sum / arr.length),
      lagMediano: lags[Math.floor(lags.length / 2)],
      lagP95: lags[Math.floor(lags.length * 0.95)],
      lagMax: lags[lags.length - 1],
      oltre20ms: arr.filter(x => x.lag > 20).length,
      oltre50ms: arr.filter(x => x.lag > 50).length,
      oltre100ms: arr.filter(x => x.lag > 100).length,
      // dPerf grande = il TIMER JS e' stato strozzato (non e' colpa dell'audio)
      timerStrozzato: arr.filter(x => x.dPerf > 250).length,
      dPerfMax: Math.max.apply(null, arr.map(x => x.dPerf)),
    };
  };

  const conFocus  = s.filter(x => x.foc === 1);
  const senzaFocus = s.filter(x => x.foc === 0);

  // indici in cui il focus cambia, per vedere la finestra attorno alla gesture
  const transizioni = [];
  for (let i = 1; i < s.length; i++) {
    if (s[i].foc !== s[i - 1].foc) transizioni.push({ i, da: s[i - 1].foc, a: s[i].foc });
  }
  const finestra = transizioni.length
    ? s.slice(Math.max(0, transizioni[0].i - 4), Math.min(s.length, transizioni[0].i + 8))
    : [];

  out.drift = {
    campioniTotali: s.length,
    tickTotali: P.n,
    maxLagAssoluto: Math.round(P.maxLag),
    conFocus: stat(conFocus),
    senzaFocus: stat(senzaFocus),
    transizioni,
    finestraAttornoAllaPrimaTransizione: finestra,
    peggioriSenzaFocus: senzaFocus.slice().sort((a, b) => b.lag - a.lag).slice(0, 8),
    peggioriConFocus: conFocus.slice().sort((a, b) => b.lag - a.lag).slice(0, 8),
  };
  return out;
})()`;

const ws = new WebSocket(WS_URL);
let nextId = 0;
const pending = new Map();
function send(method, params = {}) {
  const id = ++nextId;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve) => pending.set(id, resolve));
}
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  const r = msg.id != null && pending.get(msg.id);
  if (r) { pending.delete(msg.id); r(msg); }
};
ws.onerror = (e) => { console.error("WS ERROR:", e?.message ?? e); process.exit(1); };
const bail = setTimeout(() => { console.error("TIMEOUT"); process.exit(2); }, 15000);
ws.onopen = async () => {
  const r = await send("Runtime.evaluate", { expression: EXPR, returnByValue: true, awaitPromise: true });
  clearTimeout(bail);
  if (r.result?.exceptionDetails) {
    console.error("EXCEPTION:", JSON.stringify(r.result.exceptionDetails, null, 2));
    process.exit(3);
  }
  console.log(JSON.stringify(r.result?.result?.value, null, 2));
  ws.close();
  process.exit(0);
};
