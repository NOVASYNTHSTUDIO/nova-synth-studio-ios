/**
 * NOVA — GeneratorRuntime.js
 *
 * Parte NON visuale del Generatore procedurale: simulazione, trigger delle
 * note, budget di polifonia e buffer degli eventi.
 *
 * Perché esiste un file in più. All'inizio tutto questo viveva dentro
 * GeneratorPanel: funzionava, ma legava il motore al ciclo di vita del
 * componente React, quindi bastava cambiare scheda per far smontare il
 * pannello e fermare la generazione — e una registrazione in corso perdeva il
 * generatore da quel momento in poi. Qui il motore vive in App (come
 * DrumEngine, Sequencer e MultiTrackRecorder) e sopravvive ai cambi di scheda;
 * il pannello resta un telecomando che legge e comanda, e può essere smontato
 * quando vuole.
 *
 * Il pannello conserva solo il disegno su canvas, che è giusto si fermi quando
 * non è visibile.
 */
import { GeneratorEngine, midiName } from "./GeneratorEngine.js";

export const ENV_DEFAULT = { attack: 8, decay: 120, sustain: 0.35, release: 550 }; // ms / 0-1
export const MAX_VOICES_DEFAULT = 4;

// Durata del sustain prima del release, per tipo di evento: stessi rapporti
// del prototipo (holdRef * 0.25 secondi).
const HOLD_BY_SOURCE = { muro: 0.6, settore: 0.6, armonia: 0.85, filotassi: 0.7 };
const holdFor = (source) => Math.max(0.03, (HOLD_BY_SOURCE[source] ?? 0.9) * 0.25);

// Quanto della coda di rilascio pesa nel budget di polifonia. Contarla al 100%
// è inutilmente severo: una coda oltre metà strada è troppo debole per
// contribuire al picco, e farle occupare un posto fa scartare note anche nelle
// leggi che non sono in sovraccarico. Misurato su 2 minuti per legge: al 40% il
// picco peggiore resta identico (1.93, quanto un accordo di 4 tasti suonato a
// mano) ma le note scartate scendono dal 18% all'8%.
const TAIL_WEIGHT = 0.4;

/**
 * Costruisce lo state della nota generata: copia dello state del synth con
 * SOLO l'ADSR sostituito. Le chiavi per-oscillatore vanno allineate perché in
 * SynthEngine._programVoice vincono su quelle globali (`st[atkK] ?? st.attack`):
 * senza questo, un preset con inviluppi per-osc ignorerebbe il generatore.
 */
export function buildEnvState(base, env) {
  const a = Math.max(env.attack, 1) / 1000;
  const d = Math.max(env.decay, 1) / 1000;
  const s = Math.min(Math.max(env.sustain, 0), 1);
  const r = Math.max(env.release, 10) / 1000;
  const st = { ...(base ?? {}), attack: a, decay: d, sustain: s, release: r };
  for (const p of ["osc1", "osc2", "osc3", "sub"]) {
    st[`${p}Attack`]  = a;
    st[`${p}Decay`]   = d;
    st[`${p}Sustain`] = s;
    st[`${p}Release`] = r;
  }
  return st;
}

export class GeneratorRuntime {
  constructor(audioEngine) {
    this._audio = audioEngine;

    this.config = {
      scaleName: "Pentatonica maggiore",
      rootKey:   "C3",
      motion:    "riflessione",
      ballCount: 4,
      seed:      (Math.random() * 0xFFFFFFFF) >>> 0,
      bpm:       120,
      env:       { ...ENV_DEFAULT },
      maxVoices: MAX_VOICES_DEFAULT,
    };

    this.gen = new GeneratorEngine({ ...this.config });
    this._synthState = {};
    this._envState   = buildEnvState({}, this.config.env);

    this._running   = false;
    this._timer     = null;
    this._lastTime  = 0;

    this._order     = [];        // midi tenuti, in ordine di trigger
    this._offTimers = new Map(); // midi → timeout di rilascio
    this._sounding  = new Map(); // midi → istante di fine peso sul budget
    this._noteLog   = [];        // eventi recenti per "Invia al Sequencer"
    this._logLines  = [];        // ultime righe leggibili per la UI

    this.onLog = null;           // () => void, chiamato quando _logLines cambia
    // (running: boolean) => void — serve all'indicatore nell'header, che deve
    // sapere se il generatore suona anche quando il pannello GEN non è montato.
    this.onRunChange = null;
    this._logFlush = 0;
  }

  isRunning()   { return this._running; }
  getEngine()   { return this.gen; }
  getLogLines() { return this._logLines; }
  getNoteLog()  { return this._noteLog; }

  setSynthState(state) {
    this._synthState = state ?? {};
    this._envState = buildEnvState(this._synthState, this.config.env);
  }

  /** State corrente del synth: serve al pannello per il tasto "Dal synth",
   *  che copia l'ADSR del preset attivo negli slider del generatore. */
  getSynthState() { return this._synthState; }

  /** Aggiorna la configurazione; rigenera il mondo solo per le chiavi che lo richiedono. */
  setConfig(partial) {
    const c = this.config;
    for (const [k, v] of Object.entries(partial ?? {})) {
      if (v === undefined) continue;
      c[k] = v;
      switch (k) {
        case "scaleName": this.gen.setScale(v);     break;
        case "rootKey":   this.gen.setRoot(v);      break;
        case "motion":    this.gen.setMotion(v);    break;
        case "ballCount": this.gen.setBallCount(v); break;
        case "seed":      this.gen.setSeed(v);      break;
        case "bpm":       this.gen.setBpm(v);       break;
        case "env":       this._envState = buildEnvState(this._synthState, v); break;
        default: break;
      }
    }
  }

  regenerate(seed) {
    this.setConfig({ seed: seed ?? ((Math.random() * 0xFFFFFFFF) >>> 0) });
    this._noteLog  = [];
    this._logLines = [];
    this.onLog?.();
  }

  start() {
    if (this._running) return;
    this._running  = true;
    this._lastTime = 0;
    this._timer = setInterval(() => this._tick(), 25);
    this.onRunChange?.(true);
  }

  stop() {
    if (!this._running && !this._timer) { this.releaseAll(); return; }
    this._running = false;
    if (this._timer) { clearInterval(this._timer); this._timer = null; }
    this.releaseAll();
    this.onRunChange?.(false);
  }

  destroy() {
    this.stop();
    for (const t of this._offTimers.values()) clearTimeout(t);
    this._offTimers.clear();
  }

  releaseAll() {
    for (const midi of [...this._order]) this._releaseNote(midi);
    this._order = [];
  }

  // ── Interno ───────────────────────────────────────────────────────────────
  _tick() {
    if (!this._running) return;
    const now = performance.now();
    if (!this._lastTime) this._lastTime = now;
    const dt = (now - this._lastTime) / 1000;
    this._lastTime = now;

    const events = this.gen.tick(dt);
    for (const ev of events) this._playEvent(ev);

    // Il log è l'unica cosa che fa ridisegnare la UI: limitato a ~7
    // aggiornamenti al secondo, altrimenti a 40 tick/s il pannello intero si
    // ri-renderizzerebbe ad ogni nota.
    if (events.length && now - this._logFlush > 150) {
      this._logFlush = now;
      this.onLog?.();
    }
  }

  _releaseNote(midi) {
    const t = this._offTimers.get(midi);
    if (t) clearTimeout(t);
    this._offTimers.delete(midi);
    const i = this._order.indexOf(midi);
    if (i !== -1) this._order.splice(i, 1);
    // La nota esce dalle "tenute" ma entra in coda: resta a carico del budget
    // finché la coda non è esaurita. Se il rilascio è anticipato (furto della
    // voce più vecchia), la scadenza si accorcia di conseguenza.
    const rel = this._envState.release ?? 0.35;
    this._sounding.set(midi, performance.now() / 1000 + rel * TAIL_WEIGHT);
    this._audio?.generatorNoteOff(midi, this._envState);
  }

  _playEvent(ev) {
    if (!this._audio) return;
    const now = performance.now() / 1000;

    // ── Budget di polifonia sulle voci UDIBILI, non solo su quelle tenute ────
    // Contando solo le tenute, le code di rilascio si accumulavano libere: in
    // orbitale con 8 palline si arrivava a 48 voci sovrapposte, 16 dB sopra la
    // soglia del limiter finale. Contandole, il picco resta entro quello di un
    // accordo di 4 tasti suonato a mano, cioè il normale dell'app.
    for (const [m, endsAt] of this._sounding) if (endsAt <= now) this._sounding.delete(m);

    // Un pitch già suonante non aggiunge una voce (il retrigger riusa la
    // stessa): passa sempre. Un pitch nuovo passa solo se c'è posto.
    const budget = this.config.maxVoices;
    if (!this._sounding.has(ev.midi) && this._sounding.size >= budget) return;

    const isNew = !this._order.includes(ev.midi);
    while (isNew && this._order.length >= budget) this._releaseNote(this._order[0]);

    const st = this._envState;
    this._audio.generatorNoteOn(ev.midi, st, ev.velocity);

    const gate = (st.attack ?? 0.01) + (st.decay ?? 0.1) + holdFor(ev.source);
    this._sounding.set(ev.midi, now + gate + (st.release ?? 0.35) * TAIL_WEIGHT);

    const prev = this._offTimers.get(ev.midi);
    if (prev) clearTimeout(prev);
    this._offTimers.set(ev.midi, setTimeout(() => this._releaseNote(ev.midi), gate * 1000));
    if (isNew) this._order.push(ev.midi);

    this._noteLog.push({ midi: ev.midi, t: now });
    if (this._noteLog.length > 512) this._noteLog.splice(0, 256);

    this._logLines.unshift(`${ev.source} · grado ${ev.degree + 1} · ${midiName(ev.midi)}`);
    if (this._logLines.length > 5) this._logLines.length = 5;
  }
}

export default GeneratorRuntime;
