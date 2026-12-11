// Risale la catena a monte del limiter e misura, nodo per nodo, dove nasce una
// discontinuita' di campione.
// Uso: node risali.mjs <wsUrl> [secondi] [maxNodi] [maxProfondita]
//
// Nato il 25/08/2026: il click-detector sull'uscita del limiter mostrava salti
// fra campioni adiacenti pari a ~1.5 volte il picco del segnale — impossibili
// per una forma d'onda a banda limitata — mentre il limiter risultava inattivo
// (riduzione 0 dB) e il carico del thread audio era identico al silenzio. La
// discontinuita' nasce quindi PRIMA del limiter, e va localizzata.
//
// Metodo: percorso a ritroso sul registro degli archi (installato da
// `renderload.mjs init`), un rilevatore su ciascun nodo attraversato, e una
// sola finestra di misura per tutti. Misurare un nodo alla volta costerebbe
// decine di finestre; qui il costo e' qualche worklet in piu', trascurabile
// visto che il carico misurato e' piatto.
//
// LA GRANDEZZA CHE CONTA E' IL RAPPORTO salto/picco, non il salto assoluto:
// e' indipendente dal guadagno, quindi confrontabile fra punti della catena
// che stanno a livelli diversi. Sopra ~1 e' una discontinuita' vera; una
// forma d'onda pulita sta ben sotto 0.5.

const [, , WS_URL, SECONDI, MAX_NODI, MAX_PROF, DA_ID] = process.argv;
if (!WS_URL) { console.error("Uso: node risali.mjs <wsUrl> [secondi] [maxNodi] [maxProfondita] [idPartenza]"); process.exit(64); }

const DURATA = Math.max(2, Number(SECONDI) || 8);
const NODI = Math.max(1, Number(MAX_NODI) || 24);
const PROF = Math.max(1, Number(MAX_PROF) || 14);
// Ripartire da un nodo scelto invece che dal limiter: la risalita in ampiezza
// esaurisce il tetto di nodi prima di arrivare in fondo al ramo che porta il
// difetto, e continuare da li' evita di rimisurare tutta la coda pulita.
const PARTENZA = Number(DA_ID) > 0 ? Number(DA_ID) : null;

const ws = new WebSocket(WS_URL);
let id = 0; const p = new Map();
const send = (m, q = {}) => { const i = ++id; ws.send(JSON.stringify({ id: i, method: m, params: q })); return new Promise(r => p.set(i, r)); };
ws.onmessage = (e) => { const m = JSON.parse(e.data); const r = m.id != null && p.get(m.id); if (r) { p.delete(m.id); r(m); } };
ws.onerror = () => { console.error("WS ERROR"); process.exit(1); };

const EXPR = `(async () => {
  const dormi = ms => new Promise(r => setTimeout(r, ms));
  const G = window.__graph, ctx = window.__novaVocoder && window.__novaVocoder.ctx;
  if (!G || !ctx) return { errore: "patch o AudioContext assenti: lanciare prima 'renderload.mjs init'" };

  const partenzaId = ${PARTENZA === null ? "null" : PARTENZA};
  const lim = partenzaId
    ? G.nodi.find(n => n.id === partenzaId && n.ref.context === ctx)
    : G.archi.filter(e => e.a === 'AudioDestinationNode')
        .map(e => G.nodi.find(n => n.id === e.da))
        .filter(n => n && n.ref.context === ctx && n.ref instanceof DynamicsCompressorNode).pop();
  if (!lim) return { errore: partenzaId ? ("nodo " + partenzaId + " non trovato nel contesto vivo") : "limiter non trovato nel contesto vivo" };

  // Un nodo e' STRUMENTAZIONE nostra se e' un worklet o un gain a zero usato
  // per farsi tirare dal render: misurarlo non direbbe nulla sull'app.
  const strumentazione = (r) =>
    (typeof AudioWorkletNode !== 'undefined' && r instanceof AudioWorkletNode) ||
    (r instanceof GainNode && r.gain.value === 0);

  // Risalita in ampiezza: dal limiter verso le sorgenti.
  const visti = new Map();
  let fronte = [{ nodo: lim, prof: 0 }];
  visti.set(lim.id, { nodo: lim, prof: 0 });
  for (let d = 1; d <= ${PROF} && visti.size < ${NODI}; d++) {
    const nuovo = [];
    for (const { nodo } of fronte) {
      for (const a of G.archi.filter(x => x.aId === nodo.id)) {
        const s = G.nodi.find(n => n.id === a.da);
        if (!s || s.ref.context !== ctx || visti.has(s.id) || strumentazione(s.ref)) continue;
        visti.set(s.id, { nodo: s, prof: d });
        nuovo.push({ nodo: s, prof: d });
        if (visti.size >= ${NODI}) break;
      }
      if (visti.size >= ${NODI}) break;
    }
    if (!nuovo.length) break;
    fronte = nuovo;
  }

  // Un rilevatore per nodo. Il processore 'click-detector' e' gia' registrato
  // da worklet.mjs: se ne possono istanziare quanti se ne vuole.
  if (!window.__risali) window.__risali = new Map();
  const mute = ctx.createGain(); mute.gain.value = 0; mute.connect(ctx.destination);
  const attivi = [];
  for (const [nid, v] of visti) {
    try {
      let voce = window.__risali.get(nid);
      if (!voce || voce.ctx !== ctx) {
        const det = new AudioWorkletNode(ctx, 'click-detector', { numberOfInputs:1, numberOfOutputs:1, outputChannelCount:[2] });
        voce = { ctx, det, dati: null };
        det.port.onmessage = (e) => { voce.dati = e.data; };
        v.nodo.ref.connect(det);
        det.connect(mute);
        window.__risali.set(nid, voce);
      }
      voce.det.port.postMessage('reset');
      attivi.push({ nid, prof: v.prof, tipo: v.nodo.tipo, voce });
    } catch (e) { /* nodo non collegabile: lo si omette dal rapporto */ }
  }

  await dormi(${DURATA} * 1000);

  const r3 = v => v == null ? null : Math.round(v * 1000) / 1000;
  const righe = attivi.map(a => {
    const d = a.voce.dati;
    if (!d) return { profondita: a.prof, tipo: a.tipo, id: a.nid, stato: 'nessun dato' };
    const picco = Math.max(d.peak[0] || 0, d.peak[1] || 0);
    const salto = Math.max(d.maxDelta[0] || 0, d.maxDelta[1] || 0);
    return {
      profondita: a.prof, tipo: a.tipo, id: a.nid,
      picco: r3(picco), saltoMax: r3(salto),
      rapporto: picco > 0.001 ? r3(salto / picco) : null,
      salti025: (d.d025[0] || 0) + (d.d025[1] || 0),
      salti050: (d.d050[0] || 0) + (d.d050[1] || 0),
      silenzioso: picco <= 0.001,
    };
  });

  righe.sort((a, b) => (a.profondita - b.profondita) || ((b.rapporto || 0) - (a.rapporto || 0)));
  return {
    partenza: { id: lim.id, tipo: lim.tipo },
    nodiSondati: righe.length,
    durata: ${DURATA},
    legenda: "rapporto = saltoMax/picco; >1 = discontinuita' vera, <0.5 = forma d'onda pulita",
    catena: righe,
  };
})()`;

ws.onopen = async () => {
  const r = await send("Runtime.evaluate", { expression: EXPR, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) {
    console.error("EXCEPTION:", JSON.stringify(r.result.exceptionDetails.exception ?? r.result.exceptionDetails, null, 2));
    process.exit(3);
  }
  console.log(JSON.stringify(r.result?.result?.value, null, 2));
  ws.close();
  process.exit(0);
};
