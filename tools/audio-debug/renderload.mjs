// Misura il CARICO REALE del thread audio in una condizione d'uso etichettata.
// Uso: node renderload.mjs <wsUrl> init
//      node renderload.mjs <wsUrl> measure <etichetta> [secondi]
//
// Nato il 25/08/2026 per l'indagine sul crepitio con sequencer + batteria + note
// live. Misura, non corregge. Come gli altri script qui: Node >= 22, WebSocket
// nativo, nessuna dipendenza, aggregazione IN-PAGE (non trasferiamo campioni).
//
// Tre grandezze, perche' nessuna delle tre da sola basta:
//   1. renderCapacity - quanto del budget di ogni quanto e' consumato, e il
//      rapporto di underrun. E' l'unica misura che dice "il thread audio non ce
//      la fa". NON e' garantita su ogni Chromium: viene sondata a runtime, e se
//      manca si ricade su un worklet che cronometra se stesso.
//   2. click-detector - il worklet di worklet.mjs, che sul thread audio vede
//      OGNI campione di ENTRAMBI i canali. Un carico basso con salti di campione
//      alti significa che il crepitio non e' un underrun ma un bug nostro di
//      gain o di scheduling.
//   3. ricostruzioni dell'AudioContext - quante volte il contesto e' stato
//      ricreato durante la finestra. Chiudere e ricreare il contesto mentre si
//      suona produce interruzioni per definizione, a prescindere dal carico:
//      sospetto rimasto aperto dal 23/08 (~10 ricostruzioni contro 2-3
//      commutazioni utente).

const [, , WS_URL, CMD, LABEL, SECONDI, ATTESA] = process.argv;

if (!WS_URL || !CMD) {
  console.error("Uso: node renderload.mjs <wsUrl> init");
  console.error("     node renderload.mjs <wsUrl> measure <etichetta> [secondi] [attesaMax]");
  process.exit(64);
}

const DURATA = Math.max(1, Number(SECONDI) || 12);
// La finestra non parte al lancio del comando ma quando il click-detector sente
// del segnale: cosi' non serve sincronizzare a voce "vai" con chi suona, e non
// si rischia di misurare i secondi di silenzio mentre l'operatore si posiziona.
const ATTESA_MAX = Math.max(0, Number(ATTESA) ?? 0) || 60;

// -- Codice iniettato a inizio documento ------------------------------------
// Va installato PRIMA che l'app costruisca alcunche', percio' passa da
// Page.addScriptToEvaluateOnNewDocument + reload e non da una semplice
// Runtime.evaluate: la patch su connect() deve vedere il grafo dal primo arco.
// Cosi' non serve piu' commutare la modalita' buffer per farsi catturare la
// catena, come richiedeva il metodo di agosto.
const INIT_SCRIPT = `
(() => {
  if (window.__rlInit) return;
  window.__rlInit = true;

  // Contatore di ricostruzioni: ogni AudioContext costruito dalla pagina.
  window.__rlContesti = { costruiti: 0, chiusi: 0 };
  for (const nome of ['AudioContext', 'webkitAudioContext']) {
    const Orig = window[nome];
    if (!Orig) continue;
    const Patched = function (...args) {
      const c = new Orig(...args);
      window.__rlContesti.costruiti++;
      const closeOrig = c.close.bind(c);
      c.close = function (...a) { window.__rlContesti.chiusi++; return closeOrig(...a); };
      return c;
    };
    Patched.prototype = Orig.prototype;
    window[nome] = Patched;
  }

  // Registro degli archi, per risolvere il limiter finale senza esplorare il
  // grafo (Web Audio non lo permette). Teniamo i riferimenti veri: la
  // risoluzione avviene sempre PER CONTESTO, mai per id, perche' ad ogni
  // ricostruzione gli id vecchi puntano a contesti morti.
  if (!window.__graph) window.__graph = { nodi: [], archi: [] };
  const G = window.__graph;
  let prossimoId = 0;
  const idDi = (n) => {
    let voce = G.nodi.find(v => v.ref === n);
    if (!voce) { voce = { id: ++prossimoId, tipo: n.constructor.name, ref: n }; G.nodi.push(voce); }
    return voce.id;
  };
  const connectOrig = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (dest, ...resto) {
    try {
      if (dest instanceof AudioNode) {
        G.archi.push({ da: idDi(this), a: dest.constructor.name, aId: idDi(dest) });
      }
    } catch (e) { /* la strumentazione non deve mai rompere l'audio */ }
    return connectOrig.call(this, dest, ...resto);
  };
})();
`;

// -- Worklet di fallback: misura gli STALLI del thread audio -----------------
// Serve quando renderCapacity non esiste (Chrome 151 Android: non c'e').
//
// DUE VINCOLI IMPARATI MISURANDO, non da documentazione:
//
// 1. `performance` e' UNDEFINED nello scope di AudioWorklet su questo
//    Chromium — verificato con una sonda dedicata. Usarlo fa lanciare
//    ReferenceError alla prima process(), il processore muore e non posta piu'
//    nulla: un fallimento SILENZIOSO che si manifesta solo come `fallback:
//    null` nel report. Qui si usa `Date.now()`, che c'e'.
// 2. `Date.now()` ha risoluzione 1 ms mentre un quanto dura 2.67 ms a 48 kHz:
//    cronometrare il singolo quanto sarebbe quasi solo rumore di
//    quantizzazione. Si accumulano percio' blocchi da 64 quanti (~170 ms) e si
//    confronta il tempo di parete trascorso con quello che il blocco avrebbe
//    dovuto occupare.
//
// Il rapporto medio tende a 1.0 per costruzione (il thread e' scandito
// dall'hardware): il segnale utile sono i PICCHI. Un blocco con rapporto molto
// sopra 1 significa che il render si e' fermato piu' a lungo di quanto l'audio
// prodotto potesse coprire — cioe' esattamente cio' che precede un dropout.
const NOME_PROBE = "load-probe2";
const LOAD_PROCESSOR = `
class LoadProbe extends AudioWorkletProcessor {
  constructor() {
    super();
    this.reset();
    this.port.onmessage = (e) => { if (e.data === 'reset') this.reset(); };
  }
  reset() {
    this.rapporti = []; this.quanti = 0; this.tBlocco = Date.now();
    this.max = 0; this.somma = 0; this.n = 0; this.lastPost = 0;
    this.oltre125 = 0; this.oltre200 = 0;
  }
  process() {
    this.quanti++;
    if (this.quanti >= 64) {
      const ora = Date.now();
      const atteso = (this.quanti * 128 / sampleRate) * 1000;
      const reale = ora - this.tBlocco;
      const rapporto = reale / atteso;
      this.n++; this.somma += rapporto;
      if (rapporto > this.max) this.max = rapporto;
      if (rapporto > 1.25) this.oltre125++;
      if (rapporto > 2.00) this.oltre200++;
      if (this.rapporti.length < 4000) this.rapporti.push(rapporto);
      this.quanti = 0; this.tBlocco = ora;
    }
    if (currentTime - this.lastPost > 0.4) {
      this.lastPost = currentTime;
      const ord = this.rapporti.slice().sort((a, b) => a - b);
      this.port.postMessage({
        blocchi: this.n,
        quantiPerBlocco: 64,
        rapportoMedio: this.n ? this.somma / this.n : null,
        rapportoMax: this.max,
        rapportoP95: ord.length ? ord[Math.floor(ord.length * 0.95)] : null,
        blocchiOltre125: this.oltre125,
        blocchiOltre200: this.oltre200,
      });
    }
    return true;
  }
}
registerProcessor(${JSON.stringify(NOME_PROBE)}, LoadProbe);
`;

// -- Espressione di misura, valutata in pagina ------------------------------
function esprMisura(etichetta, secondi, attesaMax) {
  return `(async () => {
  const ctx = window.__novaVocoder && window.__novaVocoder.ctx;
  if (!ctx) return { errore: "AudioContext non ancora creato: i motori sono lazy-init, tocca un tasto del piano prima di misurare" };
  if (ctx.state !== 'running') return { errore: "AudioContext in stato '" + ctx.state + "', non 'running'" };

  const dormi = (ms) => new Promise(r => setTimeout(r, ms));
  const perc = (arr, p) => { if (!arr.length) return null; const o = arr.slice().sort((a,b)=>a-b); return o[Math.min(o.length-1, Math.floor(o.length*p))]; };
  const media = (arr) => arr.length ? arr.reduce((a,b)=>a+b,0)/arr.length : null;
  const r3 = (v) => (v == null ? null : Math.round(v * 1000) / 1000);

  // 1. renderCapacity, se esiste su questo Chromium
  const rc = ctx.renderCapacity;
  const disponibile = !!(rc && typeof rc.start === 'function');
  const letture = [];
  let onUpdate = null;
  if (disponibile) {
    onUpdate = (e) => letture.push({ a: e.averageLoad, p: e.peakLoad, u: e.underrunRatio });
    rc.addEventListener('update', onUpdate);
    try { rc.start({ updateInterval: 0.1 }); }
    catch (e) { try { rc.start(); } catch (e2) { /* lo diciamo dal conteggio letture */ } }
  }

  // 2. fallback: worklet che si cronometra
  let fallbackAttivo = false;
  let fallbackErrore = null;
  if (!disponibile) {
    try {
      if (!window.__rlLoadNode || window.__rlLoadNode.__nome !== ${JSON.stringify(NOME_PROBE)}) {
        // Un nodo di una versione precedente della sonda va staccato: se e'
        // morto per un'eccezione resterebbe appeso senza postare nulla.
        try { window.__rlLoadNode && window.__rlLoadNode.disconnect(); } catch (e) {}
        const url = URL.createObjectURL(new Blob([${JSON.stringify(LOAD_PROCESSOR)}], { type: 'application/javascript' }));
        await ctx.audioWorklet.addModule(url);
        const n = new AudioWorkletNode(ctx, ${JSON.stringify(NOME_PROBE)});
        n.__nome = ${JSON.stringify(NOME_PROBE)};
        window.__rlLoad = null;
        window.__rlLoadErrore = null;
        n.port.onmessage = (e) => { window.__rlLoad = e.data; };
        // Un processore che lancia muore in SILENZIO: senza questo handler il
        // guasto si vede solo come 'fallback: null', ed e' successo davvero
        // (performance undefined nello scope worklet, 25/08).
        n.onprocessorerror = (e) => { window.__rlLoadErrore = 'processorerror: ' + (e && e.message ? e.message : 'sconosciuto'); };
        // Tirato dal render tramite un gain a zero: nessuna goccia in uscita.
        const mute = ctx.createGain(); mute.gain.value = 0;
        n.connect(mute); mute.connect(ctx.destination);
        window.__rlLoadNode = n;
      }
      window.__rlLoadNode.port.postMessage('reset');
      fallbackAttivo = true;
    } catch (e) {
      fallbackErrore = 'installazione fallita: ' + (e && e.message ? e.message : e);
    }
  }

  // 3. attesa dell'inizio del suono, poi azzeramenti
  // Il click-detector posta ogni 0.4 s: sondarlo ogni 200 ms basta.
  let attesaSuono = "worklet assente: misuro subito";
  if (window.__wlNode) {
    window.__wlNode.port.postMessage('reset');
    const scadenza = performance.now() + ${attesaMax} * 1000;
    attesaSuono = "TIMEOUT senza segnale: la finestra potrebbe essere silenzio";
    while (performance.now() < scadenza) {
      await dormi(200);
      const w = window.__wl;
      if (w && w.peak && Math.max(w.peak[0] || 0, w.peak[1] || 0) > 0.01) {
        attesaSuono = "segnale rilevato, finestra avviata";
        break;
      }
    }
  }

  // Azzeramento definitivo DOPO l'attesa, per entrambe le sonde: se si
  // azzerasse solo prima, la finestra includerebbe i secondi di silenzio
  // passati ad aspettare, e i conteggi non sarebbero confrontabili fra
  // condizioni con attese diverse.
  if (window.__wlNode) window.__wlNode.port.postMessage('reset');
  if (window.__rlLoadNode) window.__rlLoadNode.port.postMessage('reset');
  const contestiPrima = window.__rlContesti ? { costruiti: window.__rlContesti.costruiti, chiusi: window.__rlContesti.chiusi } : null;
  const tPrima = performance.now();
  const ctPrima = ctx.currentTime;

  await dormi(${secondi} * 1000);

  const tDopo = performance.now();
  const ctDopo = ctx.currentTime;
  if (disponibile) { try { rc.stop(); } catch (e) {} rc.removeEventListener('update', onUpdate); }

  // 4. aggregazione
  const carichiMedi  = letture.map(x => x.a).filter(v => typeof v === 'number');
  const carichiPicco = letture.map(x => x.p).filter(v => typeof v === 'number');
  const underrun     = letture.map(x => x.u).filter(v => typeof v === 'number');

  const wl = window.__wl || null;
  const contestiDopo = window.__rlContesti ? { costruiti: window.__rlContesti.costruiti, chiusi: window.__rlContesti.chiusi } : null;

  // Drift fra orologio audio e orologio di parete: se il contesto perde tempo
  // rispetto al muro, ha smesso di renderizzare per un po'.
  const secParete = (tDopo - tPrima) / 1000;
  const secAudio  = ctDopo - ctPrima;

  return {
    etichetta: ${JSON.stringify(etichetta)},
    durataRichiesta: ${secondi},
    avvio: attesaSuono,
    contesto: {
      sampleRate: ctx.sampleRate,
      baseLatency: r3(ctx.baseLatency),
      outputLatency: r3(ctx.outputLatency),
      stato: ctx.state,
      secondiParete: r3(secParete),
      secondiAudio: r3(secAudio),
      driftMs: Math.round((secAudio - secParete) * 1000),
    },
    renderCapacity: disponibile ? {
      disponibile: true,
      letture: letture.length,
      caricoMedio: r3(media(carichiMedi)),
      caricoMedioP95: r3(perc(carichiMedi, 0.95)),
      caricoPiccoMax: r3(carichiPicco.length ? Math.max.apply(null, carichiPicco) : null),
      underrunMedio: r3(media(underrun)),
      underrunMax: r3(underrun.length ? Math.max.apply(null, underrun) : null),
      letturePiuCariche: letture.slice().sort((a,b)=>(b.p||0)-(a.p||0)).slice(0,5).map(x=>({ medio: r3(x.a), picco: r3(x.p), underrun: r3(x.u) })),
    } : {
      disponibile: false,
      nota: "AudioContext.renderCapacity assente su questo Chromium",
      fallbackAttivo,
      fallbackErrore,
      // Se questo e' null con fallbackAttivo true, la sonda e' morta: guardare
      // fallbackErroreRuntime prima di concludere qualsiasi cosa sul carico.
      fallback: window.__rlLoad || null,
      fallbackErroreRuntime: window.__rlLoadErrore || null,
    },
    clickDetector: wl ? {
      picco: wl.peak, clip: wl.clip, saltoMax: wl.maxDelta,
      saltiOltre025: wl.d025, saltiOltre050: wl.d050,
      campioniVisti: wl.frames,
      primiEventi: (wl.eventi || []).slice(0, 10),
    } : "worklet non installato: lanciare prima worklet.mjs",
    ricostruzioniAudioContext: (contestiPrima && contestiDopo) ? {
      costruitiPrima: contestiPrima.costruiti,
      costruitiDopo: contestiDopo.costruiti,
      nuoveNellaFinestra: contestiDopo.costruiti - contestiPrima.costruiti,
      chiusiNellaFinestra: contestiDopo.chiusi - contestiPrima.chiusi,
    } : "patch non installata: lanciare prima 'init'",
  };
})()`;
}

// -- Trasporto CDP ----------------------------------------------------------
const ws = new WebSocket(WS_URL);
let nextId = 0;
const pending = new Map();

function send(method, params = {}) {
  const id = ++nextId;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve) => pending.set(id, resolve));
}

// Gli eventi CDP (non le risposte) arrivano senza `id`: servono per aspettare
// il load dopo un reload, vedi il commento in "init".
const attesaEventi = new Map();

ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id != null) {
    const r = pending.get(msg.id);
    if (r) { pending.delete(msg.id); r(msg); }
    return;
  }
  const a = attesaEventi.get(msg.method);
  if (a) { attesaEventi.delete(msg.method); a(msg); }
};

function attendiEvento(metodo, timeoutMs) {
  return new Promise((resolve) => {
    const t = setTimeout(() => { attesaEventi.delete(metodo); resolve(null); }, timeoutMs);
    attesaEventi.set(metodo, (m) => { clearTimeout(t); resolve(m); });
  });
}
ws.onerror = (e) => { console.error("WS ERROR:", e?.message ?? e); process.exit(1); };

// La misura dura quanto le chiediamo: il timeout deve starci comodamente dentro.
const bail = setTimeout(
  () => { console.error("TIMEOUT"); process.exit(2); },
  CMD === "measure" ? (DURATA + ATTESA_MAX) * 1000 + 20000 : 20000
);

function esci(r) {
  clearTimeout(bail);
  if (r.result?.exceptionDetails) {
    console.error("EXCEPTION:", JSON.stringify(r.result.exceptionDetails.exception ?? r.result.exceptionDetails, null, 2));
    process.exit(3);
  }
  console.log(JSON.stringify(r.result?.result?.value, null, 2));
  ws.close();
  process.exit(0);
}

ws.onopen = async () => {
  if (CMD === "init") {
    await send("Page.enable");
    await send("Page.addScriptToEvaluateOnNewDocument", { source: INIT_SCRIPT });
    // Il reload e' necessario: la patch deve girare prima dell'app.
    await send("Page.reload", { ignoreCache: false });

    // La registrazione di addScriptToEvaluateOnNewDocument vive quanto la
    // SESSIONE CDP: chiudere il socket subito dopo il reload la annulla prima
    // che il nuovo documento nasca, e la patch non viene mai iniettata
    // (imparato a spese nostre il 25/08). Restiamo connessi fino al load.
    await attendiEvento("Page.loadEventFired", 15000);

    // Cintura e bretelle: se il documento corrente fosse nato prima della
    // registrazione, lo patchiamo comunque adesso. La patch e' idempotente
    // grazie alla guardia __rlInit, quindi applicarla due volte non nuoce.
    await send("Runtime.evaluate", { expression: INIT_SCRIPT, returnByValue: true });

    const v = await send("Runtime.evaluate", {
      expression: `({
        rlInit: !!window.__rlInit,
        contesti: window.__rlContesti || null,
        archiRegistrati: window.__graph ? window.__graph.archi.length : null,
        audioContextGiaCreato: !!(window.__novaVocoder && window.__novaVocoder.ctx)
      })`,
      returnByValue: true,
    });
    const stato = v.result?.result?.value ?? null;

    clearTimeout(bail);
    console.log(JSON.stringify({
      init: stato?.rlInit ? "patch attiva" : "PATCH NON ATTIVA — la misura sarebbe cieca",
      stato,
      // Se il contesto esistesse gia', gli archi creati prima della patch non
      // sono nel registro e il limiter potrebbe non essere risolvibile.
      avvertenza: stato?.audioContextGiaCreato
        ? "AudioContext gia' esistente prima della patch: ricaricare e non toccare nulla prima di 'init'"
        : null,
      poi: [
        "tocca un tasto del piano: i motori sono lazy-init",
        "node worklet.mjs <ws>   (installa il click-detector sul limiter)",
        "node renderload.mjs <ws> measure <etichetta> [secondi]",
      ],
    }, null, 2));
    ws.close();
    process.exit(stato?.rlInit ? 0 : 4);
  }

  if (CMD === "measure") {
    if (!LABEL) { console.error("Serve un'etichetta: measure <etichetta> [secondi]"); process.exit(64); }
    const r = await send("Runtime.evaluate", {
      expression: esprMisura(LABEL, DURATA, ATTESA_MAX),
      returnByValue: true,
      awaitPromise: true,
    });
    esci(r);
  } else {
    console.error("Comando sconosciuto:", CMD);
    process.exit(64);
  }
};
