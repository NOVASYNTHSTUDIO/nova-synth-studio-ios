// Porta la scheda Chrome a schermo intero al PRIMO tocco dell'utente, poi
// riferisce se la tastiera e' diventata suonabile.
// Uso: node fullscreen.mjs <wsUrl> [secondiDiAttesa]
//
// Perche' serve (25/08/2026, strada del dev server). In Chrome Android l'unita'
// CSS `vh` si riferisce alla viewport GRANDE, quella con la toolbar nascosta:
// misurato su questo device `100vh` = 688 px mentre l'area visibile e' 616.
// Lo shell di NOVA e' alto `100vh`, quindi la tastiera finisce a y = 616, cioe'
// esattamente sotto il bordo visibile: **lo strumento non e' suonabile** e le
// condizioni con note live sono impossibili da riprodurre.
//
// Nella WebView di Capacitor il problema non esiste (niente toolbar), quindi
// NON e' un bug dell'app: e' il prezzo di misurare dal browser.
//
// Emulation.setDeviceMetricsOverride non lo risolve — provato: `vh` continua a
// seguire la viewport grande, che l'override ridimensiona insieme al resto.
// A schermo intero invece la toolbar sparisce, `100vh` torna a coincidere con
// l'area visibile e la tastiera rientra.
//
// requestFullscreen() esige un gesto utente FIDATO, percio' non possiamo
// chiamarla noi: installiamo un listener usa-e-getta e chiediamo un tocco.
//
// TRAPPOLA COSTATA UN GIRO (25/08/2026): con `touchstart`/`pointerdown` la
// chiamata viene rifiutata con `Permissions check failed`. Per l'input TOUCH
// Chrome non concede l'attivazione utente alla pressione ma al RILASCIO: gli
// eventi che attivano sono `touchend`, `pointerup` e `click`. Con il mouse
// `pointerdown` funzionerebbe, il che rende l'errore facile da fraintendere
// se si prova prima da desktop.

const [, , WS_URL, ATTESA] = process.argv;

if (!WS_URL) {
  console.error("Uso: node fullscreen.mjs <wsUrl> [secondiDiAttesa]");
  process.exit(64);
}

const SECONDI = Math.max(5, Number(ATTESA) || 45);

const EVENTI = ['touchend', 'pointerup', 'click'];

const INSTALLA = `(() => {
  // Ri-armabile: un tentativo fallito deve poterne consentire un altro.
  window.__fsEsito = null;
  const eventi = ${JSON.stringify(EVENTI)};
  if (window.__fsScatta) {
    for (const ev of eventi) document.removeEventListener(ev, window.__fsScatta, true);
  }
  const scatta = () => {
    for (const ev of eventi) document.removeEventListener(ev, scatta, true);
    // NON await qui prima della chiamata: l'attivazione utente si consuma al
    // primo punto di sospensione, quindi requestFullscreen va invocata per
    // prima cosa, in modo sincrono dentro il gestore.
    document.documentElement.requestFullscreen({ navigationUI: 'hide' })
      .then(() => { window.__fsEsito = 'ok'; })
      .catch((e) => { window.__fsEsito = 'errore: ' + (e && e.message ? e.message : e); });
  };
  window.__fsScatta = scatta;
  // capture: true, cosi' scattiamo prima che l'app fermi la propagazione.
  for (const ev of eventi) document.addEventListener(ev, scatta, true);
  return 'armato su ' + eventi.join('/');
})()`;

const STATO = `(() => {
  const kb = [...document.querySelectorAll('div')]
    .map(e => ({ e, r: e.getBoundingClientRect() }))
    .find(o => Math.round(o.r.height) === 72 && o.r.width > 200);
  const sonda = document.createElement('div');
  sonda.style.cssText = 'position:absolute;top:0;left:0;width:1px;height:100vh;visibility:hidden';
  document.body.appendChild(sonda);
  const vh100 = sonda.getBoundingClientRect().height;
  sonda.remove();
  return {
    esito: window.__fsEsito,
    schermoIntero: !!document.fullscreenElement,
    innerHeight, vh100,
    tastiera: kb ? { y: Math.round(kb.r.y), h: Math.round(kb.r.height), suonabile: kb.r.bottom <= innerHeight + 1 } : null,
  };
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

const dormi = (ms) => new Promise((r) => setTimeout(r, ms));

ws.onopen = async () => {
  const a = await send("Runtime.evaluate", { expression: INSTALLA, returnByValue: true });
  console.log("listener:", a.result?.result?.value);
  console.log(`In attesa di un tocco sullo schermo (max ${SECONDI}s)...`);

  const scadenza = Date.now() + SECONDI * 1000;
  let ultimo = null;
  while (Date.now() < scadenza) {
    const r = await send("Runtime.evaluate", { expression: STATO, returnByValue: true });
    ultimo = r.result?.result?.value ?? null;
    if (ultimo && ultimo.esito) break;
    await dormi(1000);
  }

  console.log(JSON.stringify(ultimo, null, 2));
  ws.close();
  process.exit(ultimo && ultimo.tastiera && ultimo.tastiera.suonabile ? 0 : 5);
};
