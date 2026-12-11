// Valuta un'espressione JS nella WebView release di NOVA via CDP.
// Uso: node cdp.mjs <wsDebuggerUrl> "<espressione>"
// WebSocket nativo di Node (>= 22), nessuna dipendenza.
const [, , WS_URL, EXPR] = process.argv;

const ws = new WebSocket(WS_URL);
let nextId = 0;
const pending = new Map();

function send(method, params = {}) {
  const id = ++nextId;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
}

ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  const p = msg.id != null && pending.get(msg.id);
  if (p) { pending.delete(msg.id); p.resolve(msg); }
};

ws.onerror = (e) => { console.error("WS ERROR:", e?.message ?? e); process.exit(1); };

const bail = setTimeout(() => { console.error("TIMEOUT"); process.exit(2); }, 15000);

ws.onopen = async () => {
  const r = await send("Runtime.evaluate", {
    expression: EXPR,
    returnByValue: true,
    awaitPromise: true,
  });
  clearTimeout(bail);
  if (r.result?.exceptionDetails) {
    console.error("EXCEPTION:", JSON.stringify(r.result.exceptionDetails.exception, null, 2));
    process.exit(3);
  }
  console.log(JSON.stringify(r.result?.result?.value, null, 2));
  ws.close();
  process.exit(0);
};
