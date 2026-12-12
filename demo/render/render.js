// Banco di registrazione: suona un .nova-project.json col motore VERO dell'app
// (AudioEngine + DrumEngine + Sequencer, stessa init di App.jsx) e registra
// l'uscita finale (dopo limiter/clip) in PCM 16 bit, a pezzi, verso Node.
import { AudioEngine } from "../../src/engine/AudioEngine.js";
import { DrumEngine } from "../../src/engine/DrumEngine.js";
import { Sequencer } from "../../src/engine/Sequencer.js";

const WORKLET = `
class Tap extends AudioWorkletProcessor {
  constructor(o){ super(); this.store = o.processorOptions.store; this.bufL=[]; this.bufR=[]; this.n=0; this.peak=0; this.over=0; }
  process(inputs){
    const i = inputs[0]; if (!i || !i.length) return true;
    const L = i[0], R = i[1] || i[0];
    for (let k=0;k<L.length;k++){ const a=Math.abs(L[k]), b=Math.abs(R[k]); const m=a>b?a:b; if(m>this.peak)this.peak=m; if(m>=0.98)this.over++; }
    if (this.store){ this.bufL.push(L.slice()); this.bufR.push(R.slice()); }
    this.n += L.length;
    if (this.n >= sampleRate) { this.flush(); }
    return true;
  }
  flush(){
    const msg = { peak:this.peak, over:this.over, n:this.n };
    if (this.store){ const len=this.bufL.reduce((a,b)=>a+b.length,0); const out=new Int16Array(len*2); let p=0;
      for (let j=0;j<this.bufL.length;j++){ const l=this.bufL[j], r=this.bufR[j]; for(let k=0;k<l.length;k++){ out[p++]=Math.max(-32768,Math.min(32767,Math.round(l[k]*32767))); out[p++]=Math.max(-32768,Math.min(32767,Math.round(r[k]*32767))); } }
      msg.pcm = out.buffer; this.bufL=[]; this.bufR=[]; this.port.postMessage(msg,[out.buffer]); }
    else this.port.postMessage(msg);
    this.n=0; this.peak=0; this.over=0;
  }
}
registerProcessor('nova-tap', Tap);`;

const b64 = (buf) => { const u = new Uint8Array(buf); let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };

window.renderProject = async (project, opts = {}) => {
  localStorage.setItem("nova_performance_mode", "PRO");
  const eng = new AudioEngine();
  eng.init();
  eng.setPerformanceMode(opts.level ?? "PRO");
  const ctx = eng.getContext();
  await ctx.resume();
  const drum = new DrumEngine(ctx, eng.getFxInput());
  const seq = new Sequencer(eng, drum);
  if (project.globalSynthState) eng.applyState(project.globalSynthState);
  seq.setSynthState(project.globalSynthState);
  if (!seq.loadProject(project)) throw new Error("loadProject fallito");
  if (project.transport?.drumSteps) seq.setNumSteps(project.transport.drumSteps);

  await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" })));
  const post = new AudioWorkletNode(ctx, "nova-tap", { numberOfInputs: 1, numberOfOutputs: 0, channelCount: 2, channelCountMode: "explicit", processorOptions: { store: true } });
  const pre = new AudioWorkletNode(ctx, "nova-tap", { numberOfInputs: 1, numberOfOutputs: 0, channelCount: 2, channelCountMode: "explicit", processorOptions: { store: false } });
  eng._finalClip.connect(post);
  eng._analyser.connect(pre);
  const stats = { prePeak: 0, preOver: 0, postPeak: 0, postOver: 0, secs: 0, perSec: [], prePerSec: [] };
  let pending = Promise.resolve();
  post.port.onmessage = (e) => {
    const m = e.data; stats.postPeak = Math.max(stats.postPeak, m.peak); stats.postOver += m.over; stats.secs++;
    stats.perSec.push(+m.peak.toFixed(3));
    const chunk = b64(m.pcm);
    pending = pending.then(() => window.novaChunk(chunk));
  };
  pre.port.onmessage = (e) => { stats.prePeak = Math.max(stats.prePeak, e.data.peak); stats.preOver += e.data.over; stats.prePerSec.push(+e.data.peak.toFixed(3)); };

  await new Promise((r) => setTimeout(r, 1500));   // warm-up
  await new Promise((resolve) => {
    seq.onStop = () => resolve();
    seq.play();
  });
  const tail = opts.tail ?? 6;
  await new Promise((r) => setTimeout(r, tail * 1000));
  post.port.postMessage("x");
  await pending;
  return { ...stats, sampleRate: ctx.sampleRate };
};
window.novaReady = true;
