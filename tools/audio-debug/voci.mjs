// Correla le discontinuita' di campione con il CICLO DI VITA delle voci sulle
// tracce che le producono.
// Uso: node voci.mjs <wsUrl> [secondi] [busA] [busB]
//
// Nato il 25/08/2026, dopo che `risali.mjs` ha localizzato l'ingresso del
// difetto ai due bus di traccia 563 e 564 (rapporto salto/picco 1.66 e 1.70)
// mentre gli altri due bus attivi restavano puliti (0.03 e 0.33). A monte di
// quei nodi ci sono solo voci per-nota, create e scartate ad ogni nota: una
// risalita statica non le vede, perche' quando la si misura sono gia' spente.
//
// Metodo: due orologi sulla STESSA base dei tempi (quella dell'AudioContext).
//   1. un rilevatore che gira sul thread audio e marca ogni salto col tempo
//      esatto del campione — `(currentFrame + i) / sampleRate`, non
//      `currentTime`, che ha la risoluzione del blocco da 128 campioni (2.67 ms)
//      e non basta per dire se un glitch cade sull'attacco o sul rilascio;
//   2. agganci su connect/disconnect/start/stop che registrano gli eventi di
//      voce nella stessa scala.
// Poi, per ogni salto, la distanza dall'evento di voce piu' vicino di ciascun
// tipo. Se i salti si addensano attorno a un tipo, quella e' la fase che
// introduce il difetto.
//
// NOTA sui tempi: `start(when)`/`stop(when)` vanno registrati con `when`, non
// con l'istante della chiamata — sono programmati in anticipo, spesso decine
// di millisecondi prima che l'audio accada. connect/disconnect invece hanno
// effetto immediato, quindi valgono a `currentTime`.

const [, , WS_URL, SECONDI, BUS_A, BUS_B] = process.argv;
if (!WS_URL) { console.error("Uso: node voci.mjs <wsUrl> [secondi] [busA] [busB]"); process.exit(64); }

const DURATA = Math.max(3, Number(SECONDI) || 12);
const A = Number(BUS_A) || 563;
const B = Number(BUS_B) || 564;

const PROCESSORE = `
class GlitchTimer extends AudioWorkletProcessor {
  constructor() {
    super();
    this.reset();
    this.port.onmessage = (e) => { if (e.data === 'reset') this.reset(); };
  }
  reset() {
    this.burst = []; this.corrente = null; this.ultimoT = -1e9;
    this.prev = 0; this.picco = 0; this.campioni = 0; this.lastPost = 0; this.totali = 0;
  }
  process(inputs) {
    const inp = inputs[0];
    if (inp && inp.length && inp[0]) {
      // SOLO il canale 0. Scorrere ch0 e poi ch1 farebbe tornare indietro il
      // tempo a meta' blocco e spezzerebbe il raggruppamento in burst; su
      // queste tracce i due canali sono comunque identici (pan al centro).
      const d = inp[0];
      let p = this.prev;
      for (let i = 0; i < d.length; i++) {
        const v = d[i];
        const a = v < 0 ? -v : v;
        if (a > this.picco) this.picco = a;
        let dd = v - p; if (dd < 0) dd = -dd;
        if (dd > 0.25) {
          this.totali++;
          const t = (currentFrame + i) / sampleRate;
          // Un click e' un GRAPPOLO di salti lungo frazioni di millisecondo:
          // contarli uno per uno gonfia un singolo evento in centinaia di
          // campioni e falsa qualunque correlazione. Un distacco di 5 ms apre
          // un burst nuovo.
          if (t - this.ultimoT > 0.005) {
            if (this.corrente && this.burst.length < 600) this.burst.push(this.corrente);
            this.corrente = { t, n: 1, saltoMax: dd, prima: p, dopo: v };
          } else if (this.corrente) {
            this.corrente.n++;
            if (dd > this.corrente.saltoMax) { this.corrente.saltoMax = dd; this.corrente.prima = p; this.corrente.dopo = v; }
          }
          this.ultimoT = t;
        }
        p = v;
      }
      this.prev = p;
      this.campioni += d.length;
    }
    if (currentTime - this.lastPost > 0.4) {
      this.lastPost = currentTime;
      const fuori = this.corrente ? this.burst.concat([this.corrente]) : this.burst;
      this.port.postMessage({ burst: fuori, picco: this.picco, campioni: this.campioni, totali: this.totali });
    }
    return true;
  }
}
registerProcessor('glitch-timer2', GlitchTimer);
`;

const ARMA = `(async () => {
  const G = window.__graph, ctx = window.__novaVocoder && window.__novaVocoder.ctx;
  if (!G || !ctx) return { errore: "patch o AudioContext assenti: lanciare prima 'renderload.mjs init'" };
  const rif = (id) => { const n = G.nodi.find(x => x.id === id && x.ref.context === ctx); return n ? n.ref : null; };
  const bA = rif(${A}), bB = rif(${B});
  if (!bA || !bB) return { errore: "bus ${A}/${B} non trovati nel contesto vivo" };

  if (!window.__vociArmato) {
    window.__vociArmato = true;
    window.__vociEv = [];
    const busDi = new Map([[bA, ${A}], [bB, ${B}]]);
    // Quale sorgente e' attaccata a quale bus: serve a riconoscere, al momento
    // del disconnect, se riguarda una delle tracce sotto osservazione.
    const sorgenti = new WeakMap();
    const push = (o) => { if (window.__vociEv.length < 8000) window.__vociEv.push(o); };

    const connOrig = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (dest, ...r) {
      try {
        const b = busDi.get(dest);
        if (b) { sorgenti.set(this, b); push({ t: ctx.currentTime, ev: 'connect', bus: b, tipo: this.constructor.name }); }
      } catch (e) {}
      return connOrig.call(this, dest, ...r);
    };

    const discOrig = AudioNode.prototype.disconnect;
    AudioNode.prototype.disconnect = function (...r) {
      try {
        const b = sorgenti.get(this);
        if (b) push({ t: ctx.currentTime, ev: 'disconnect', bus: b, tipo: this.constructor.name });
      } catch (e) {}
      return discOrig.apply(this, r);
    };

    // start/stop vanno datati con 'when': sono programmati in anticipo.
    for (const K of [window.OscillatorNode, window.AudioBufferSourceNode]) {
      if (!K) continue;
      for (const nome of ['start', 'stop']) {
        const orig = K.prototype[nome];
        if (!orig) continue;
        K.prototype[nome] = function (when, ...r) {
          try { push({ t: (typeof when === 'number' && when > 0) ? when : ctx.currentTime, ev: nome, tipo: this.constructor.name, programmato: typeof when === 'number' }); } catch (e) {}
          return orig.call(this, when, ...r);
        };
      }
    }
  }

  if (window.__vociDet && window.__vociDet.__nome !== 'glitch-timer2') {
    for (const k of Object.keys(window.__vociDet)) { try { window.__vociDet[k].det.disconnect(); } catch (e) {} }
    window.__vociDet = null;
  }
  if (!window.__vociDet) {
    const url = URL.createObjectURL(new Blob([${JSON.stringify(PROCESSORE)}], { type: 'application/javascript' }));
    await ctx.audioWorklet.addModule(url);
    const mute = ctx.createGain(); mute.gain.value = 0; mute.connect(ctx.destination);
    window.__vociDet = { __nome: 'glitch-timer2' };
    for (const [id, ref] of [[${A}, bA], [${B}, bB]]) {
      const det = new AudioWorkletNode(ctx, 'glitch-timer2', { numberOfInputs:1, numberOfOutputs:1, outputChannelCount:[2] });
      const voce = { dati: null };
      det.port.onmessage = (e) => { voce.dati = e.data; };
      det.onprocessorerror = () => { voce.errore = 'processorerror'; };
      ref.connect(det);
      det.connect(mute);
      window.__vociDet[id] = { det, voce };
    }
  }
  return { armato: true, bus: [${A}, ${B}] };
})()`;

const MISURA = `(async () => {
  const dormi = ms => new Promise(r => setTimeout(r, ms));
  const ctx = window.__novaVocoder.ctx;
  window.__vociEv.length = 0;
  for (const id of Object.keys(window.__vociDet)) { if (id === '__nome') continue; window.__vociDet[id].det.port.postMessage('reset'); }
  const t0 = ctx.currentTime;
  await dormi(${DURATA} * 1000);
  const t1 = ctx.currentTime;

  const ev = window.__vociEv.slice();
  const perTipo = {};
  for (const e of ev) perTipo[e.ev] = (perTipo[e.ev] || 0) + 1;

  const tempiDi = (nome) => ev.filter(e => e.ev === nome).map(e => e.t).sort((a,b) => a-b);
  const indici = { connect: tempiDi('connect'), disconnect: tempiDi('disconnect'), start: tempiDi('start'), stop: tempiDi('stop') };

  // Distanza (con segno) dall'elemento piu' vicino di una lista ordinata.
  const vicino = (arr, t) => {
    if (!arr.length) return null;
    let lo = 0, hi = arr.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m] < t) lo = m + 1; else hi = m; }
    let best = arr[lo] - t;
    if (lo > 0 && Math.abs(arr[lo-1] - t) < Math.abs(best)) best = arr[lo-1] - t;
    return best;
  };

  const r4 = v => v == null ? null : Math.round(v * 10000) / 10000;
  const risultati = {};
  for (const id of Object.keys(window.__vociDet)) {
    if (id === '__nome') continue;
    const d = window.__vociDet[id].voce.dati;
    if (!d) { risultati[id] = { stato: 'nessun dato', errore: window.__vociDet[id].voce.errore || null }; continue; }
    const burst = d.burst.filter(x => x.t >= t0 && x.t <= t1);
    const durata = t1 - t0;
    const dist = {};
    for (const nome of ['connect','disconnect','start','stop']) {
      const ds = burst.map(s => vicino(indici[nome], s.t)).filter(v => v != null);
      const abs = ds.map(Math.abs).sort((a,b) => a-b);
      // Quota ATTESA PER CASO: con N eventi sparsi su una finestra, un istante
      // a caso cade entro X da uno di essi con probabilita' ~ 2*X*N/durata.
      // Senza questo termine "il 95% entro 5 ms" non significa nulla: va
      // confrontato con quanto darebbe il caso.
      const n = indici[nome].length;
      const atteso = (x) => Math.min(1, 2 * x * n / durata);
      const quota = (x) => abs.length ? abs.filter(v => v <= x).length / abs.length : null;
      dist[nome] = abs.length ? {
        eventi: n,
        entro1ms: abs.filter(v => v <= 0.001).length,
        entro5ms: abs.filter(v => v <= 0.005).length,
        entro20ms: abs.filter(v => v <= 0.020).length,
        mediana_ms: r4(abs[Math.floor(abs.length/2)] * 1000),
        arricchimento5ms: r4(quota(0.005) / (atteso(0.005) || 1)),
        attesoPerCaso5ms: r4(atteso(0.005)),
      } : null;
    }
    risultati[id] = {
      picco: r4(d.picco),
      saltiTotali: d.totali,
      burstNellaFinestra: burst.length,
      saltiPerBurst: burst.length ? r4(burst.reduce((a,b) => a + b.n, 0) / burst.length) : null,
      distanzaDagliEventi: dist,
      primiBurst: burst.slice(0, 6).map(s => ({ t: r4(s.t), salti: s.n, saltoMax: r4(s.saltoMax), prima: r4(s.prima), dopo: r4(s.dopo) })),
    };
  }

  return {
    finestra: { da: r4(t0), a: r4(t1), durata: r4(t1 - t0) },
    eventiDiVoce: perTipo,
    eventiTotali: ev.length,
    legenda: "distanzaDagliEventi: quanti salti cadono entro N ms dall'evento di voce piu' vicino di quel tipo",
    tracce: risultati,
  };
})()`;

const ws = new WebSocket(WS_URL);
let id = 0; const p = new Map();
const send = (m, q = {}) => { const i = ++id; ws.send(JSON.stringify({ id: i, method: m, params: q })); return new Promise(r => p.set(i, r)); };
ws.onmessage = (e) => { const m = JSON.parse(e.data); const r = m.id != null && p.get(m.id); if (r) { p.delete(m.id); r(m); } };
ws.onerror = () => { console.error("WS ERROR"); process.exit(1); };
const bail = setTimeout(() => { console.error("TIMEOUT"); process.exit(2); }, DURATA * 1000 + 30000);

ws.onopen = async () => {
  const a = await send("Runtime.evaluate", { expression: ARMA, returnByValue: true, awaitPromise: true });
  if (a.result?.exceptionDetails) { console.error("EXCEPTION (arma):", JSON.stringify(a.result.exceptionDetails.exception, null, 2)); process.exit(3); }
  const stato = a.result?.result?.value;
  console.log("arma:", JSON.stringify(stato));
  if (stato?.errore) process.exit(4);

  const m = await send("Runtime.evaluate", { expression: MISURA, returnByValue: true, awaitPromise: true });
  clearTimeout(bail);
  if (m.result?.exceptionDetails) { console.error("EXCEPTION (misura):", JSON.stringify(m.result.exceptionDetails.exception, null, 2)); process.exit(3); }
  console.log(JSON.stringify(m.result?.result?.value, null, 2));
  ws.close();
  process.exit(0);
};
