// Preme un tasto della tastiera di NOVA via CDP e riferisce se ne e' uscito
// segnale, leggendo il click-detector installato sul limiter.
// Uso: node tocca.mjs <wsUrl> [durataMs] [indiceTasto]
//
// Perche' esiste (25/08/2026): far coincidere "l'operatore sta suonando" con
// "la finestra di misura e' aperta" via messaggi costa un giro a tentativo e
// non e' ripetibile. Un tocco sintetico dato da CDP e' un evento FIDATO —
// stessa dignita' di un dito — quindi fa sia da gesto di attivazione sia da
// stimolo riproducibile: la stessa nota, per la stessa durata, ad ogni
// condizione. Serve a VERIFICARE la catena e a dare uno stimolo costante, non
// a sostituire il modo di suonare di una persona vera nelle condizioni
// musicali (accordi, dinamica, note che si accavallano).
//
// La tastiera va prima resa raggiungibile con fullscreen.mjs: senza schermo
// intero sta sotto il bordo visibile e il tocco cadrebbe nel vuoto.

const [, , WS_URL, DURATA_MS, TASTI] = process.argv;

if (!WS_URL) {
  console.error("Uso: node tocca.mjs <wsUrl> [durataMs] [tasti]");
  console.error("     tasti: indici separati da virgola, es. 0,2,4 per un accordo");
  process.exit(64);
}

const DURATA = Math.max(50, Number(DURATA_MS) || 2000);
// Piu' dita insieme: Input.dispatchTouchEvent accetta piu' touchPoints, ed e'
// cosi' che si tiene un accordo invece di una nota sola.
const INDICI = (TASTI || "4")
  .split(",")
  .map((s) => parseInt(s.trim(), 10))
  .filter((n) => Number.isInteger(n) && n >= 0);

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
const val = (r) => r.result?.result?.value ?? null;

ws.onopen = async () => {
  // 1. dove sono i tasti, in coordinate CSS
  const geo = val(await send("Runtime.evaluate", {
    expression: `(() => {
      const kb = [...document.querySelectorAll('div')]
        .map(e => ({ e, r: e.getBoundingClientRect() }))
        .find(o => Math.round(o.r.height) === 72 && o.r.width > 200);
      if (!kb) return null;
      const tasti = [...kb.e.children].map(c => {
        const r = c.getBoundingClientRect();
        return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height * 0.75), w: Math.round(r.width) };
      });
      return { y: Math.round(kb.r.y), bottom: Math.round(kb.r.bottom), innerHeight, dentroViewport: kb.r.bottom <= innerHeight + 1, tasti };
    })()`,
    returnByValue: true,
  }));

  if (!geo) { console.error("Tastiera non trovata nel DOM"); process.exit(6); }
  if (!geo.dentroViewport) {
    console.error(JSON.stringify({ errore: "tastiera fuori dalla viewport: lanciare prima fullscreen.mjs", geo }, null, 2));
    process.exit(7);
  }

  const scelti = INDICI.map((i) => Math.min(i, geo.tasti.length - 1))
    .filter((v, i, a) => a.indexOf(v) === i)
    .map((i) => ({ i, ...geo.tasti[i] }));
  if (!scelti.length) { console.error("Nessun tasto valido"); process.exit(64); }

  // 2. azzera il rilevatore, cosi' il picco misurato e' solo di questa nota
  await send("Runtime.evaluate", {
    expression: `(() => { if (window.__wlNode) { window.__wlNode.port.postMessage('reset'); return 'reset'; } return 'worklet assente'; })()`,
    returnByValue: true,
  });
  await dormi(600); // il detector posta ogni 0.4 s: diamogli un giro pulito

  // 3. premi, tieni, rilascia
  // Le dita vanno aggiunte una alla volta: un touchStart con piu' punti nuovi
  // non e' come premerli in sequenza, e la tastiera assegna una voce per
  // pointerId. Ogni evento successivo deve riportare TUTTI i punti ancora giu'.
  const giu = [];
  for (const t of scelti) {
    giu.push({ x: t.x, y: t.y, radiusX: 6, radiusY: 6, force: 1, id: t.i });
    await send("Input.dispatchTouchEvent", {
      type: giu.length === 1 ? "touchStart" : "touchStart",
      touchPoints: giu.slice(),
    });
    await dormi(40);
  }
  await dormi(DURATA);
  await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await dormi(700);

  // 4. cosa ha visto il limiter
  const esito = val(await send("Runtime.evaluate", {
    expression: `(() => {
      const w = window.__wl;
      const ctx = window.__novaVocoder && window.__novaVocoder.ctx;
      return {
        picco: w ? w.peak : null,
        clip: w ? w.clip : null,
        campioniVisti: w ? w.frames : null,
        statoContesto: ctx ? ctx.state : null,
      };
    })()`,
    returnByValue: true,
  }));

  const picco = esito?.picco ? Math.max(esito.picco[0] || 0, esito.picco[1] || 0) : 0;

  console.log(JSON.stringify({
    tastiPremuti: { indici: scelti.map((t) => t.i), punti: scelti.map((t) => [t.x, t.y]), durataMs: DURATA },
    tastiera: { y: geo.y, bottom: geo.bottom, innerHeight: geo.innerHeight, tasti: geo.tasti.length },
    esito,
    verdetto: picco > 0.01
      ? "SEGNALE PRESENTE: la catena audio suona e il detector lo vede"
      : "NESSUN SEGNALE: il tocco non ha prodotto suono al limiter",
  }, null, 2));

  ws.close();
  process.exit(picco > 0.01 ? 0 : 8);
};
