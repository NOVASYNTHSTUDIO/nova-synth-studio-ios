// Installa un AudioWorklet sull'uscita del limiter: gira sul THREAD AUDIO e
// vede ogni campione di ogni canale, senza buchi e senza downmix in mono.
// Uso: node worklet.mjs <wsUrl>
const WS_URL = process.argv[2];

const PROCESSOR = `
class ClickDetector extends AudioWorkletProcessor {
  constructor() {
    super();
    this.reset();
    this.port.onmessage = (e) => { if (e.data === 'reset') this.reset(); };
  }
  reset() {
    this.peak = [0, 0]; this.clip = [0, 0];
    this.maxDelta = [0, 0]; this.d025 = [0, 0]; this.d050 = [0, 0];
    this.prev = [0, 0]; this.frames = 0; this.lastPost = 0;
    this.eventi = [];
  }
  process(inputs) {
    const input = inputs[0];
    if (input && input.length) {
      for (let ch = 0; ch < Math.min(2, input.length); ch++) {
        const d = input[ch];
        if (!d) continue;
        let p = this.prev[ch];
        for (let i = 0; i < d.length; i++) {
          const v = d[i];
          const a = v < 0 ? -v : v;
          if (a > this.peak[ch]) this.peak[ch] = a;
          if (a >= 0.999) this.clip[ch]++;
          let dd = v - p; if (dd < 0) dd = -dd;
          if (dd > this.maxDelta[ch]) this.maxDelta[ch] = dd;
          if (dd > 0.25) this.d025[ch]++;
          if (dd > 0.50) {
            this.d050[ch]++;
            if (this.eventi.length < 40) this.eventi.push({ t: Math.round(currentTime * 100) / 100, ch, salto: Math.round(dd * 1000) / 1000, val: Math.round(v * 1000) / 1000 });
          }
          p = v;
        }
        this.prev[ch] = p;
      }
      if (input[0]) this.frames += input[0].length;
    }
    if (currentTime - this.lastPost > 0.4) {
      this.lastPost = currentTime;
      this.port.postMessage({
        peak: this.peak, clip: this.clip, maxDelta: this.maxDelta,
        d025: this.d025, d050: this.d050, frames: this.frames, eventi: this.eventi,
      });
    }
    return true;
  }
}
registerProcessor('click-detector', ClickDetector);
`;

const EXPR = `(async () => {
  if (window.__wlNode) return 'gia-installato';
  const G = window.__graph, ctx = window.__novaVocoder.ctx;
  // Risolto per CONTESTO, non per id: la catena viene ricostruita ad ogni
  // cambio di modalita' buffer e gli id vecchi puntano a contesti morti.
  const cand = G.archi
    .filter(e => typeof e.a === 'string' && e.a.indexOf('AudioDestinationNode') === 0)
    .map(e => G.nodi.find(n => n.id === e.da))
    .filter(n => n && n.ref.context === ctx && n.ref instanceof DynamicsCompressorNode);
  if (!cand.length) return 'nessun limiter nel contesto vivo';
  const lim = cand[cand.length - 1].ref;
  const src = ${JSON.stringify(PROCESSOR)};
  const url = URL.createObjectURL(new Blob([src], { type: 'application/javascript' }));
  await ctx.audioWorklet.addModule(url);
  const node = new AudioWorkletNode(ctx, 'click-detector', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] });
  window.__wl = null;
  node.port.onmessage = (e) => { window.__wl = e.data; };
  lim.connect(node);
  // Un worklet viene processato solo se il suo output raggiunge la destinazione:
  // lo colleghiamo tramite un gain a ZERO, cosi' viene tirato dal render senza
  // aggiungere una goccia di segnale all'uscita.
  const mute = ctx.createGain();
  mute.gain.value = 0;
  node.connect(mute);
  mute.connect(ctx.destination);
  window.__wlNode = node;
  return { installato: true, canaliUscitaLimiter: lim.channelCount, sampleRate: ctx.sampleRate };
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
const bail = setTimeout(() => { console.error("TIMEOUT"); process.exit(2); }, 20000);
ws.onopen = async () => {
  const id = ++nextId;
  const p = new Promise((res) => pending.set(id, res));
  ws.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression: EXPR, returnByValue: true, awaitPromise: true } }));
  const r = await p;
  clearTimeout(bail);
  if (r.result?.exceptionDetails) {
    console.error("EXCEPTION:", JSON.stringify(r.result.exceptionDetails.exception ?? r.result.exceptionDetails, null, 2));
    process.exit(3);
  }
  console.log(JSON.stringify(r.result?.result?.value, null, 2));
  ws.close();
  process.exit(0);
};
