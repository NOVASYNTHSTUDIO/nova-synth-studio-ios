// Isola QUALE scrittura sul grafo produce il glitch, in una sola finestra.
// Uso: node sospetti.mjs <wsUrl> [secondi] [busA] [busB]
//
// Nato il 25/08/2026. La lettura del codice aveva lasciato quattro candidati
// per l'asimmetria fra percorso live (pulito) e percorso traccia (sporco):
//   1. furto di voce      _claimVoice rampa a zero a ctx.currentTime mentre la
//                         nota parte a startTime, fino a 100 ms dopo
//   2. gradino di gain    trackNoteOn: cancelScheduledValues + setValueAtTime
//                         su gain e pan della traccia, ad ogni nota
//   3. applyState a nota  ritocca le voci che stanno suonando, sull'orologio
//                         sbagliato
//   4. scritture non-AudioParam  .curve, .type, connect/disconnect: istantanee
//                         per natura, nessuna versione a rampa
//
// Testarli uno per uno costerebbe quattro finestre e quattro modifiche. Qui si
// intercettano le PRIMITIVE Web Audio, si classifica ogni chiamata nella
// categoria del candidato che la produce, e si correla ciascuna categoria con
// i burst di discontinuita'. Una sola finestra li discrimina tutti.
//
// Ogni tempo e' nel dominio AUDIO: per le chiamate schedulate vale l'argomento
// `when`, non l'istante della chiamata — e' l'errore che renderebbe la
// correlazione priva di senso, visto che il sequencer programma in anticipo.

const [, , WS_URL, SECONDI, BUS_A, BUS_B] = process.argv;
if (!WS_URL) { console.error("Uso: node sospetti.mjs <wsUrl> [secondi] [busA] [busB]"); process.exit(64); }

const DURATA = Math.max(5, Number(SECONDI) || 20);
const A = Number(BUS_A) || 563;
const B = Number(BUS_B) || 564;

const ARMA = `(() => {
  const ctx = window.__novaVocoder && window.__novaVocoder.ctx;
  if (!ctx) return { errore: "AudioContext assente" };
  if (window.__sospArmato) return { armato: 'gia' };
  window.__sospArmato = true;

  // Un array di NUMERI per categoria: registrare oggetti costerebbe troppo,
  // qui passano decine di migliaia di chiamate in venti secondi.
  const R = window.__sosp = {
    furto: [], gradino: [], rampaLunga: [], target: [],
    curva: [], tipoFiltro: [], connessione: [],
  };
  const CAP = 20000;
  const add = (a, t) => { if (a.length < CAP) a.push(t); };

  const P = AudioParam.prototype;

  const svOrig = P.setValueAtTime;
  P.setValueAtTime = function (v, when) {
    try {
      // Gradino VERO: conta solo se il valore cambia davvero. Riscrivere lo
      // stesso valore non produce discontinuita' e gonfierebbe la categoria.
      if (Math.abs(v - this.value) > 0.01) add(R.gradino, when);
    } catch (e) {}
    return svOrig.call(this, v, when);
  };

  const lrOrig = P.linearRampToValueAtTime;
  P.linearRampToValueAtTime = function (v, end) {
    try {
      const dur = end - ctx.currentTime;
      // Firma del furto di voce in _claimVoice: rampa a ~zero lunga ~4 ms
      // ancorata ad ADESSO. Le rampe d'inviluppo normali sono piu' lunghe o
      // programmate nel futuro.
      if (v <= 0.001 && dur > 0 && dur <= 0.01) add(R.furto, end);
      else add(R.rampaLunga, end);
    } catch (e) {}
    return lrOrig.call(this, v, end);
  };

  const stOrig = P.setTargetAtTime;
  P.setTargetAtTime = function (v, when, tc) {
    try { add(R.target, when); } catch (e) {}
    return stOrig.call(this, v, when, tc);
  };

  // Scritture non-AudioParam: istantanee per definizione.
  const patchSetter = (Klass, prop, arr) => {
    if (!Klass) return;
    const d = Object.getOwnPropertyDescriptor(Klass.prototype, prop);
    if (!d || !d.set) return;
    Object.defineProperty(Klass.prototype, prop, {
      ...d,
      set(v) { try { add(arr, ctx.currentTime); } catch (e) {} return d.set.call(this, v); },
    });
  };
  patchSetter(window.WaveShaperNode, 'curve', R.curva);
  patchSetter(window.BiquadFilterNode, 'type', R.tipoFiltro);

  const cOrig = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (...a) {
    try { add(R.connessione, ctx.currentTime); } catch (e) {}
    return cOrig.apply(this, a);
  };
  const dOrig = AudioNode.prototype.disconnect;
  AudioNode.prototype.disconnect = function (...a) {
    try { add(R.connessione, ctx.currentTime); } catch (e) {}
    return dOrig.apply(this, a);
  };

  return { armato: true };
})()`;

const MISURA = `(async () => {
  const dormi = ms => new Promise(r => setTimeout(r, ms));
  const ctx = window.__novaVocoder.ctx;
  const R = window.__sosp;
  for (const k of Object.keys(R)) R[k].length = 0;
  for (const id of Object.keys(window.__vociDet)) { if (id === '__nome') continue; window.__vociDet[id].det.port.postMessage('reset'); }

  const t0 = ctx.currentTime;
  await dormi(${DURATA} * 1000);
  const t1 = ctx.currentTime;
  const durata = t1 - t0;

  const vicino = (arr, t) => {
    if (!arr.length) return null;
    let lo = 0, hi = arr.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m] < t) lo = m + 1; else hi = m; }
    let best = Math.abs(arr[lo] - t);
    if (lo > 0) best = Math.min(best, Math.abs(arr[lo - 1] - t));
    return best;
  };

  const r3 = v => v == null ? null : Math.round(v * 1000) / 1000;
  const cat = {};
  for (const k of Object.keys(R)) cat[k] = R[k].filter(t => t >= t0 && t <= t1).sort((a, b) => a - b);

  const out = {};
  for (const id of Object.keys(window.__vociDet)) {
    if (id === '__nome') continue;
    const d = window.__vociDet[id].voce.dati;
    if (!d) { out[id] = 'nessun dato'; continue; }
    const burst = d.burst.filter(x => x.t >= t0 && x.t <= t1);
    const righe = {};
    for (const k of Object.keys(cat)) {
      const n = cat[k].length;
      if (!n || !burst.length) { righe[k] = { eventi: n, entro1ms: 0, arricchimento: null }; continue; }
      const ds = burst.map(b => vicino(cat[k], b.t));
      const entro1 = ds.filter(v => v <= 0.001).length;
      const entro05 = ds.filter(v => v <= 0.0005).length;
      // Atteso per caso: 2 * finestra * densita' di eventi.
      const atteso = Math.min(1, 2 * 0.001 * n / durata);
      righe[k] = {
        eventi: n,
        entro05ms: entro05,
        entro1ms: entro1,
        quota: r3(entro1 / burst.length),
        attesoPerCaso: r3(atteso),
        arricchimento: atteso > 0 ? r3((entro1 / burst.length) / atteso) : null,
        medianaMs: r3(ds.slice().sort((a,b)=>a-b)[Math.floor(ds.length/2)] * 1000),
      };
    }
    out[id] = { burst: burst.length, candidati: righe };
  }

  return {
    finestra: r3(durata),
    eventiPerCategoria: Object.fromEntries(Object.keys(cat).map(k => [k, cat[k].length])),
    legenda: "arricchimento = quota osservata entro 1 ms / quota attesa per caso. >3 = correlazione reale, ~1 = coincidenza",
    tracce: out,
  };
})()`;

const ws = new WebSocket(WS_URL);
let id = 0; const p = new Map();
const send = (m, q = {}) => { const i = ++id; ws.send(JSON.stringify({ id: i, method: m, params: q })); return new Promise(r => p.set(i, r)); };
ws.onmessage = (e) => { const m = JSON.parse(e.data); const r = m.id != null && p.get(m.id); if (r) { p.delete(m.id); r(m); } };
ws.onerror = () => { console.error("WS ERROR"); process.exit(1); };
const bail = setTimeout(() => { console.error("TIMEOUT"); process.exit(2); }, DURATA * 1000 + 40000);

ws.onopen = async () => {
  const a = await send("Runtime.evaluate", { expression: ARMA, returnByValue: true });
  if (a.result?.exceptionDetails) { console.error("EXC arma:", JSON.stringify(a.result.exceptionDetails.exception, null, 2)); process.exit(3); }
  console.log("arma:", JSON.stringify(a.result?.result?.value));

  const m = await send("Runtime.evaluate", { expression: MISURA, returnByValue: true, awaitPromise: true });
  clearTimeout(bail);
  if (m.result?.exceptionDetails) { console.error("EXC misura:", JSON.stringify(m.result.exceptionDetails.exception, null, 2)); process.exit(3); }
  console.log(JSON.stringify(m.result?.result?.value, null, 2));
  ws.close();
  process.exit(0);
};
