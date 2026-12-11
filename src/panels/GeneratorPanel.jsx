/**
 * NOVA — GeneratorPanel.jsx
 *
 * Generatore procedurale: quattro leggi di moto (riflessione, orbitale,
 * filotassi, frattale 1/f) generano note mappate sui gradi di una scala.
 * Porting del prototipo `generatore-procedurale.html` con tre differenze
 * strutturali volute:
 *
 *  1. Rendering in Canvas2D nativo, niente Three.js — nessuna dipendenza
 *     esterna e nessun costo 3D su mobile.
 *  2. Nessun motore audio proprio: ogni nota passa da AudioEngine
 *     (generatorNoteOn/generatorNoteOff) e quindi dagli oscillatori, dai
 *     filtri e dagli effetti del preset già caricato nel synth.
 *  3. Inviluppo ADSR del generatore come OVERRIDE LOCALE: viene passato
 *     nell'oggetto state della singola nota, non scritto nello stato globale —
 *     i knob del pannello OSC restano esattamente dove li ha messi l'utente.
 *
 * Il MOTORE non vive qui: simulazione, voci e buffer delle note stanno in
 * GeneratorRuntime, istanziato in App accanto a Sequencer e Recorder. Questo
 * pannello è un telecomando — comanda, legge e disegna — e può essere smontato
 * (cambio scheda) senza fermare la generazione, che altrimenti sparirebbe da
 * una registrazione in corso. Qui resta solo il disegno su canvas, che è
 * giusto si fermi quando non è visibile.
 */
import { useState, useEffect, useRef, useCallback } from "react";
import { useTheme } from "../theme.js";
import EditableValue from "../components/EditableValue.jsx";
import {
  SCALES, ROOT_MIDI, MOTION_MODES, TUNING_PRESETS,
  WORLD_R, randomSeed,
} from "../engine/GeneratorEngine.js";
import { ENV_DEFAULT, MAX_VOICES_DEFAULT } from "../engine/GeneratorRuntime.js";
import { getSequencerSubdivision, writeGeneratorPattern } from "./SequencerPanel.jsx";
import { isFounderLifetime } from "../engine/premiumStatus.js";

// Demo non-Founder: 90s di audio dall'avvio della sessione, poi overlay di blocco
// finché la scheda non viene smontata e rimontata (nuova demo) o si diventa Founder.
const DEMO_MS = 90_000;

const FONT = "'Oswald','Inter',sans-serif";
const MONO = "'Space Mono',monospace";

// ── Persistenza preset del generatore ───────────────────────────────────────
// Stesso sistema del Project v2 del Sequencer: slot atomici in localStorage,
// oggetto con version/id/name/savedAt + il resto dello stato.
const PRESETS_KEY = "nova_generator_presets";
const readGenPresets  = () => { try { return JSON.parse(localStorage.getItem(PRESETS_KEY) ?? "[]"); } catch { return []; } };
const writeGenPresets = (arr) => { try { localStorage.setItem(PRESETS_KEY, JSON.stringify(arr)); } catch(e) { console.warn(e); } };
const PRESET_LIMIT = 10;

// Slider definito a livello di modulo, NON dentro il componente: un componente
// creato nel corpo del render è un tipo nuovo ad ogni render, React smonta e
// rimonta l'<input> e il trascinamento in corso si interrompe.
function Slider({ C, text, value, min, max, step = 1, onChange, display }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
      <div style={{ display: "flex", justifyContent: "space-between" }}>
        <span style={{
          fontFamily: FONT, fontSize: 9.5, fontWeight: 600, letterSpacing: "0.12em",
          textTransform: "uppercase", color: C.dim,
        }}>{text}</span>
        <EditableValue
          value={value} min={min} max={max}
          onCommit={onChange}
          format={() => display}
          style={{ fontFamily: MONO, fontSize: 10.5, color: C.accent }}
        />
      </div>
      <input type="range" min={min} max={max} step={step} value={value}
        onChange={e => onChange(parseFloat(e.target.value))}
        style={{ width: "100%", accentColor: C.accent }} />
    </div>
  );
}

const stamp = () => {
  const n = new Date();
  return `${String(n.getDate()).padStart(2,"0")}/${String(n.getMonth()+1).padStart(2,"0")} ` +
         `${String(n.getHours()).padStart(2,"0")}:${String(n.getMinutes()).padStart(2,"0")}`;
};

export default function GeneratorPanel({
  runtime, initEngines, sequencer,
  bpm, onBpmChange, a4, onA4Change,
}) {
  const C = useTheme();

  // Il motore vive in App e può già star suonando: lo stato iniziale della UI
  // va letto da lui, non ripartito dai default, altrimenti rientrando nella
  // scheda si vedrebbero i valori sbagliati sotto le note che stanno uscendo.
  const rt0 = runtime?.current ?? null;
  const c0  = rt0?.config ?? null;

  // ── Stato UI ──────────────────────────────────────────────────────────────
  const [running,   setRunning]   = useState(rt0?.isRunning() ?? false);
  const [scaleName, setScaleName] = useState(c0?.scaleName ?? "Pentatonica maggiore");
  const [rootKey,   setRootKey]   = useState(c0?.rootKey   ?? "C3");
  const [motion,    setMotion]    = useState(c0?.motion    ?? "riflessione");
  const [ballCount, setBallCount] = useState(c0?.ballCount ?? 4);
  const [seed,      setSeed]      = useState(() => c0?.seed ?? randomSeed());
  const [env,       setEnv]       = useState(c0?.env ? { ...c0.env } : ENV_DEFAULT);
  const [maxVoices, setMaxVoices] = useState(c0?.maxVoices ?? MAX_VOICES_DEFAULT);
  const [customA4,  setCustomA4]  = useState(() => a4);

  const [seqBank,    setSeqBank]    = useState(0);
  const [seqTrack,   setSeqTrack]   = useState(0);
  const [seqSteps,   setSeqSteps]   = useState(() => getSequencerSubdivision());
  const [seqReplace, setSeqReplace] = useState(true);

  const [log,      setLog]      = useState([]);
  const [toast,    setToast]    = useState("");
  const [presets,  setPresets]  = useState(() => readGenPresets());
  const [saveName, setSaveName] = useState("");
  const [showPresets, setShowPresets] = useState(false);

  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast(t => (t === msg ? "" : t)), 2200);
  }, []);

  const canvasRef = useRef(null);
  const rafRef    = useRef(0);

  // ── Demo non-Founder (90s) ────────────────────────────────────────────────
  const [demoLocked, setDemoLocked] = useState(false);
  const demoTimerRef   = useRef(null);
  const demoStartedRef = useRef(false);
  useEffect(() => () => clearTimeout(demoTimerRef.current), []);

  // Scorciatoia al motore persistente. Può essere ancora null se l'utente non
  // ha mai toccato nulla (gli engine nascono al primo gesto): tutte le
  // chiamate sono quindi opzionali.
  const rt = () => runtime?.current ?? null;

  // Il log del motore arriva per callback, non per polling: il runtime lo
  // limita già a ~7 aggiornamenti al secondo.
  useEffect(() => {
    const r = rt();
    if (!r) return;
    r.onLog = () => setLog([...r.getLogLines()]);
    setLog([...r.getLogLines()]);
    setRunning(r.isRunning());
    return () => { r.onLog = null; };
  }, [runtime]);

  // ── Disegno (Canvas2D) ────────────────────────────────────────────────────
  const draw = useCallback(() => {
    const cv = canvasRef.current;
    const gen = rt()?.getEngine();
    if (!cv || !gen) return;
    const dpr = window.devicePixelRatio || 1;
    const w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return;
    if (cv.width !== Math.round(w*dpr) || cv.height !== Math.round(h*dpr)) {
      cv.width = Math.round(w*dpr); cv.height = Math.round(h*dpr);
    }
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = C.sec;
    ctx.fillRect(0, 0, w, h);

    const cx = w/2, cy = h/2;
    const k = (Math.min(w, h)/2 - 12) / WORLD_R;
    const N = gen.sides;
    const step = 2*Math.PI/N;
    const vx = (i) => cx + WORLD_R*k*Math.cos(gen.rotationAngle + i*step - Math.PI/2);
    const vy = (i) => cy + WORLD_R*k*Math.sin(gen.rotationAngle + i*step - Math.PI/2);

    // Cerchio circoscritto (riferimento visivo)
    ctx.beginPath();
    ctx.arc(cx, cy, WORLD_R*k, 0, 2*Math.PI);
    ctx.strokeStyle = C.line;
    ctx.lineWidth = 1;
    ctx.stroke();

    // Poligono: il lato i È il grado i della scala, lampeggia quando suona
    for (let i = 0; i < N; i++) {
      const f = gen.edgeFlash[i] ?? 0;
      ctx.beginPath();
      ctx.moveTo(vx(i), vy(i));
      ctx.lineTo(vx((i+1) % N), vy((i+1) % N));
      ctx.strokeStyle = f > 0.01 ? C.accent : C.lineHi;
      ctx.lineWidth = f > 0.01 ? 1.5 + 2.5*f : 1.2;
      ctx.globalAlpha = f > 0.01 ? 0.45 + 0.55*f : 0.75;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    if (gen.motion === "filotassi") {
      for (const p of gen.phylloPoints) {
        if (!p) continue;
        ctx.beginPath();
        ctx.arc(cx + p.x*k, cy + p.y*k, 3.2, 0, 2*Math.PI);
        ctx.fillStyle = p.color;
        ctx.fill();
      }
    } else if (gen.motion === "frattale") {
      // Parola di Fibonacci: nastro auto-simile dei simboli già emessi
      const sym = gen.fracSymbols;
      const bw = Math.max(2, (w - 24) / 48);
      for (let i = 0; i < sym.length; i++) {
        const one = sym[i] === "1";
        ctx.fillStyle = one ? C.accent : C.teal;
        const bh = one ? 16 : 8;
        ctx.fillRect(12 + i*bw, cy + WORLD_R*k*0.55 - bh/2, Math.max(1.5, bw - 1), bh);
      }
    } else {
      for (const b of gen.balls) {
        const px = cx + b.x*k, py = cy + b.y*k, pr = Math.max(3, b.r*k);
        if (b.flash > 0.01) {
          ctx.beginPath();
          ctx.arc(px, py, pr + 6*b.flash, 0, 2*Math.PI);
          ctx.fillStyle = C.accent;
          ctx.globalAlpha = 0.28 * b.flash;
          ctx.fill();
          ctx.globalAlpha = 1;
        }
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, 2*Math.PI);
        ctx.fillStyle = b.color;
        ctx.fill();
        ctx.strokeStyle = C.bg;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
  }, [C]);

  // ── Disegno: rAF finché il generatore suona, più un frame statico da fermo.
  // Solo disegno: la simulazione gira nel runtime, indipendente da questo
  // componente e dal frame rate.
  useEffect(() => {
    if (!running) { cancelAnimationFrame(rafRef.current); draw(); return; }
    // Disegno limitato a 30 fps statici. Il costo di GEN è quasi tutto qui
    // (la fisica è ~2 ms/s), non scala coi pixel ma col numero di frame, e a
    // 60 fps ridisegnava comunque più spesso di quanto la simulazione avanzi.
    // A 30 fps il moto resta fluido e la metà del carico sparisce. rAF puro.
    const FRAME_MS = 1000 / 30;
    let last = 0;
    const loop = (t) => {
      rafRef.current = requestAnimationFrame(loop);
      if (t - last < FRAME_MS) return;
      last = t;
      draw();
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, [running, draw]);

  // Smontaggio (cambio scheda): si ferma SOLO il disegno. Il motore resta vivo
  // di proposito — è ciò che permette di avviare il generatore, passare alla
  // scheda REC e registrarlo. Si ferma con PAUSA da questa scheda.
  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  // ── Parametri → runtime ───────────────────────────────────────────────────
  useEffect(() => { rt()?.setConfig({ scaleName }); if (!running) draw(); }, [scaleName]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { rt()?.setConfig({ rootKey });   }, [rootKey]);                           // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { rt()?.setConfig({ motion });    if (!running) draw(); }, [motion]);      // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { rt()?.setConfig({ ballCount }); if (!running) draw(); }, [ballCount]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { rt()?.setConfig({ seed });      if (!running) draw(); }, [seed]);        // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { rt()?.setConfig({ bpm });       }, [bpm]);                               // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { rt()?.setConfig({ env });       }, [env]);                               // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { rt()?.setConfig({ maxVoices }); }, [maxVoices]);                         // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { draw(); }, [draw]);

  // ── Transport ─────────────────────────────────────────────────────────────
  const toggleRun = () => {
    if (demoLocked && !isFounderLifetime()) return;   // demo scaduta: riapri la scheda
    initEngines?.();   // AudioContext: serve il gesto utente
    const r = rt();
    if (!r) return;
    // La configurazione corrente della UI viene spinta prima di partire: se il
    // runtime è appena nato (primo gesto) non ha ancora visto nulla.
    r.setConfig({ scaleName, rootKey, motion, ballCount, seed, bpm, env, maxVoices });
    r.onLog = () => setLog([...r.getLogLines()]);
    if (r.isRunning()) {
      r.stop(); setRunning(false);
    } else {
      r.start(); setRunning(true);
      if (!isFounderLifetime() && !demoStartedRef.current) {
        demoStartedRef.current = true;
        demoTimerRef.current = setTimeout(() => {
          rt()?.stop();
          setRunning(false);
          setDemoLocked(true);
        }, DEMO_MS);
      }
    }
  };

  const regenerate = () => {
    const s = randomSeed();
    setSeed(s);
    rt()?.regenerate(s);
    setLog([]);
  };

  // ── Invia al Sequencer ────────────────────────────────────────────────────
  // Quantizza la finestra di note appena generate (lunga esattamente quanto il
  // pattern di destinazione) sulla suddivisione corrente del Sequencer.
  const sendToSequencer = () => {
    const sub = getSequencerSubdivision();
    const steps = Math.max(1, Math.min(32, seqSteps));
    const stepDur = (60 / Math.max(20, bpm)) * (4 / sub);
    const now = performance.now() / 1000;
    const t0 = now - steps * stepDur;

    const seen = new Set();
    const notes = [];
    for (const n of (rt()?.getNoteLog() ?? [])) {
      if (n.t < t0) continue;
      const step = Math.max(0, Math.min(steps - 1, Math.round((n.t - t0) / stepDur)));
      const key = `${n.midi}:${step}`;
      if (seen.has(key)) continue;
      seen.add(key);
      notes.push({ midi: n.midi, step, len: 4 / sub });
    }
    if (!notes.length) { showToast("Nessuna nota da inviare — avvia il generatore"); return; }

    const { written, stepNotes } = writeGeneratorPattern({
      bank: seqBank, track: seqTrack, notes, numSteps: steps, replace: seqReplace,
    });

    // Se il motore esiste già, spingi subito la traccia: il pattern è
    // disponibile anche senza passare dalla tab SEQ (che comunque si
    // riallinea al mount leggendo la stessa persistenza module-level).
    const seq = sequencer?.current;
    if (seq) {
      seq.clearMelodicTrackAt?.(seqBank, seqTrack);
      stepNotes.forEach((list, step) => {
        if (list.length) seq.setMelodicStepAt?.(seqBank, seqTrack, step, list);
      });
      seq.setTrackNumStepsAt?.(seqBank, seqTrack, steps);
    }
    showToast(`${written} note → BANK ${seqBank+1} / TR ${seqTrack+1} (${steps} step)`);
  };

  // ── Preset: salva / carica / esporta file / importa file ──────────────────
  const snapshot = (name) => ({
    version: 1,
    id: String(Date.now()),
    name,
    savedAt: stamp(),
    transport: { bpm: Math.round(bpm) },
    tuning:    { a4 },
    generator: { scaleName, rootKey, motion, ballCount, seed, maxVoices },
    env:       { ...env },
    seqTarget: { bank: seqBank, track: seqTrack, steps: seqSteps, replace: seqReplace },
  });

  const applySnapshot = (p) => {
    if (!p || typeof p !== "object") { showToast("File non valido"); return false; }
    const g = p.generator ?? {};
    if (g.scaleName && SCALES[g.scaleName]) setScaleName(g.scaleName);
    if (g.rootKey && ROOT_MIDI[g.rootKey] !== undefined) setRootKey(g.rootKey);
    if (MOTION_MODES.some(m => m.key === g.motion)) setMotion(g.motion);
    if (Number.isFinite(g.ballCount)) setBallCount(Math.max(1, Math.min(8, g.ballCount)));
    if (Number.isFinite(g.seed)) setSeed(g.seed >>> 0);
    if (Number.isFinite(g.maxVoices)) setMaxVoices(Math.max(1, Math.min(8, g.maxVoices)));
    if (p.env) setEnv({
      attack:  Number.isFinite(p.env.attack)  ? p.env.attack  : ENV_DEFAULT.attack,
      decay:   Number.isFinite(p.env.decay)   ? p.env.decay   : ENV_DEFAULT.decay,
      sustain: Number.isFinite(p.env.sustain) ? p.env.sustain : ENV_DEFAULT.sustain,
      release: Number.isFinite(p.env.release) ? p.env.release : ENV_DEFAULT.release,
    });
    const t = p.seqTarget ?? {};
    if (Number.isFinite(t.bank))  setSeqBank(Math.max(0, Math.min(31, t.bank)));
    if (Number.isFinite(t.track)) setSeqTrack(Math.max(0, Math.min(3, t.track)));
    if (Number.isFinite(t.steps)) setSeqSteps(Math.max(1, Math.min(32, t.steps)));
    if (typeof t.replace === "boolean") setSeqReplace(t.replace);
    // BPM e A4 sono globali dell'app: il preset li pilota come fa il Project v2
    if (Number.isFinite(p.transport?.bpm)) onBpmChange?.(p.transport.bpm);
    if (Number.isFinite(p.tuning?.a4)) { onA4Change?.(p.tuning.a4); setCustomA4(p.tuning.a4); }
    return true;
  };

  const savePreset = () => {
    const name = saveName.trim() || `GEN ${presets.length + 1}`;
    const dupIdx = presets.findIndex(p => p.name.toLowerCase() === name.toLowerCase());
    if (dupIdx === -1 && presets.length >= PRESET_LIMIT) {
      showToast(`Limite ${presets.length}/${PRESET_LIMIT}`);
      return;
    }
    const p = snapshot(name);
    const next = dupIdx !== -1
      ? presets.map((old, i) => i === dupIdx ? { ...p, id: old.id } : old)
      : [...presets, p];
    writeGenPresets(next);
    setPresets(next);
    setSaveName("");
    showToast(`"${name}" salvato`);
  };

  const deletePreset = (id) => {
    const next = presets.filter(p => p.id !== id);
    writeGenPresets(next);
    setPresets(next);
  };

  const exportFile = () => {
    const p = snapshot(saveName.trim() || "GENERATORE");
    const blob = new Blob([JSON.stringify(p, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${p.name.replace(/[^\w\-]+/g, "_")}.nova-gen.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast("File esportato");
  };

  const fileRef = useRef(null);
  const importFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const p = JSON.parse(await file.text());
      if (applySnapshot(p)) showToast(`"${p.name ?? "preset"}" caricato`);
    } catch (err) {
      showToast("File non leggibile");
    }
  };

  // ── Stili condivisi ───────────────────────────────────────────────────────
  const label = {
    fontFamily: FONT, fontSize: 9.5, fontWeight: 600, letterSpacing: "0.12em",
    textTransform: "uppercase", color: C.dim,
  };
  const box = {
    background: C.sec, border: `1px solid ${C.line}`, borderRadius: 10,
    padding: "10px 12px", display: "flex", flexDirection: "column", gap: 10,
  };
  const selectStyle = {
    flex: 1, minWidth: 0, padding: "6px 8px", borderRadius: 6,
    background: C.bg, color: C.text, border: `1px solid ${C.line}`,
    fontFamily: FONT, fontSize: 11.5, fontWeight: 600,
  };
  const btn = (active, accent = C.accent) => ({
    padding: "7px 10px", borderRadius: 7, cursor: "pointer",
    background: active ? accent : "transparent",
    border: `1.5px solid ${active ? accent : C.line}`,
    color: active ? "#fff" : C.dim,
    fontFamily: FONT, fontSize: 10.5, fontWeight: 700,
    letterSpacing: "0.08em", textTransform: "uppercase",
    transition: "all 0.1s",
  });

  return (
    <div style={{ flex: 1, minHeight: 0, position: "relative", display: "flex", flexDirection: "column" }}>
    <div style={{
      flex: 1, minHeight: 0, overflowY: "auto",
      background: C.bg, color: C.text,
      padding: "12px 12px 28px", display: "flex", flexDirection: "column", gap: 12,
    }}>
      {/* ── Transport ─────────────────────────────────────────────────────── */}
      <div style={{ display: "flex", gap: 8 }}>
        <button onClick={toggleRun} style={{
          ...btn(running), flex: 2, padding: "11px 0", fontSize: 12,
        }}>{running ? "PAUSA" : "AVVIA"}</button>
        <button onClick={regenerate} style={{ ...btn(false), flex: 1, padding: "11px 0" }}>
          RIGENERA
        </button>
      </div>

      {/* ── Canvas2D ──────────────────────────────────────────────────────── */}
      <div style={{ position: "relative" }}>
        <canvas ref={canvasRef} style={{
          width: "100%", aspectRatio: "1 / 1", display: "block",
          borderRadius: 12, border: `1px solid ${C.line}`,
        }} />
        <div style={{
          position: "absolute", left: 10, top: 8,
          fontFamily: MONO, fontSize: 9.5, color: C.dim, pointerEvents: "none",
        }}>{SCALES[scaleName].length} lati · {rootKey} · {a4} Hz</div>
      </div>

      {/* ── Log eventi ────────────────────────────────────────────────────── */}
      <div style={{
        minHeight: 46, fontFamily: MONO, fontSize: 9.5, lineHeight: 1.55, color: C.dim,
      }}>
        {log.length === 0
          ? <div style={{ opacity: 0.6 }}>Le note generate appaiono qui.</div>
          : log.map((l, i) => <div key={i} style={{ opacity: 1 - i*0.16 }}>{l}</div>)}
      </div>

      {/* ── Legge di moto ─────────────────────────────────────────────────── */}
      <div style={box}>
        <span style={label}>Legge di moto</span>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
          {MOTION_MODES.map(m => (
            <button key={m.key} onClick={() => setMotion(m.key)} style={btn(motion === m.key)}>
              {m.label}
              <span style={{
                display: "block", fontSize: 8.5, fontWeight: 500, opacity: 0.75,
                letterSpacing: "0.04em", textTransform: "none",
              }}>{m.hint}</span>
            </button>
          ))}
        </div>
      </div>

      {/* ── Scala / tonica / intonazione ──────────────────────────────────── */}
      <div style={box}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ ...label, width: 72 }}>Scala</span>
          <select value={scaleName} onChange={e => setScaleName(e.target.value)} style={selectStyle}>
            {Object.keys(SCALES).map(n => (
              <option key={n} value={n}>{n} ({SCALES[n].length})</option>
            ))}
          </select>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ ...label, width: 72 }}>Tonica</span>
          <select value={rootKey} onChange={e => setRootKey(e.target.value)} style={selectStyle}>
            {Object.keys(ROOT_MIDI).map(n => <option key={n} value={n}>{n}</option>)}
          </select>
        </div>
        {/* L'intonazione pilota l'A4 globale (tuningState.js): stesso
            riferimento del pulsante nell'header, nessuna seconda verità. */}
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ ...label, width: 72 }}>Intonaz.</span>
          <div style={{ display: "flex", gap: 5, flex: 1 }}>
            {TUNING_PRESETS.map(hz => (
              <button key={hz} onClick={() => { onA4Change?.(hz); setCustomA4(hz); }}
                style={{ ...btn(a4 === hz, C.teal), flex: 1, padding: "7px 0", fontSize: 10 }}>
                {hz}
              </button>
            ))}
          </div>
        </div>
        <Slider C={C} text="A4 personalizzato" value={customA4} min={380} max={520} step={1}
          display={`${customA4} Hz`}
          onChange={v => { setCustomA4(v); onA4Change?.(v); }} />
      </div>

      {/* ── Movimento / voci / tempo ──────────────────────────────────────── */}
      <div style={box}>
        <Slider C={C} text="Palline" value={ballCount} min={1} max={8}
          display={ballCount}
          onChange={v => setBallCount(v)} />
        <Slider C={C} text="Voci max generatore" value={maxVoices} min={1} max={8}
          display={maxVoices}
          onChange={v => setMaxVoices(v)} />
        <div style={{ fontFamily: MONO, fontSize: 9, color: C.dim, opacity: 0.8, lineHeight: 1.5, marginTop: -4 }}>
          Conta anche le code di rilascio, non solo le note tenute. Se il
          generatore è denso le note in eccesso vengono saltate invece di
          sovraccaricare l'uscita.
        </div>
        <Slider C={C} text="BPM (globale)" value={bpm} min={40} max={240}
          display={Math.round(bpm)}
          onChange={v => onBpmChange?.(Math.round(v))} />
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={label}>Seme</span>
          <span style={{ fontFamily: MONO, fontSize: 10.5, color: C.dim }}>{seed}</span>
        </div>
      </div>

      {/* ── ADSR del generatore (override locale) ─────────────────────────── */}
      <div style={box}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={label}>Inviluppo generatore</span>
          <button
            onClick={() => {
              const s = rt()?.getSynthState() ?? {};
              setEnv({
                attack:  Math.round((s.attack  ?? 0.03) * 1000),
                decay:   Math.round((s.decay   ?? 0.12) * 1000),
                sustain: s.sustain ?? 0.8,
                release: Math.round((s.release ?? 0.35) * 1000),
              });
            }}
            style={{ ...btn(false, C.teal), padding: "5px 8px", fontSize: 9 }}
          >Dal synth</button>
        </div>
        <div style={{ fontFamily: MONO, fontSize: 9, color: C.dim, opacity: 0.8, lineHeight: 1.5 }}>
          Vale solo per le note del generatore: i knob ADSR del pannello OSC non
          vengono modificati.
        </div>
        <Slider C={C} text="Attack" value={env.attack} min={1} max={2000}
          display={`${env.attack} ms`} onChange={v => setEnv(e => ({ ...e, attack: v }))} />
        <Slider C={C} text="Decay" value={env.decay} min={1} max={3000}
          display={`${env.decay} ms`} onChange={v => setEnv(e => ({ ...e, decay: v }))} />
        <Slider C={C} text="Sustain" value={env.sustain} min={0} max={1} step={0.01}
          display={env.sustain.toFixed(2)} onChange={v => setEnv(e => ({ ...e, sustain: v }))} />
        <Slider C={C} text="Release" value={env.release} min={10} max={5000}
          display={`${env.release} ms`} onChange={v => setEnv(e => ({ ...e, release: v }))} />
      </div>

      {/* ── Invia al Sequencer ────────────────────────────────────────────── */}
      <div style={box}>
        <span style={label}>Invia al Sequencer</span>
        <div style={{ display: "flex", gap: 8 }}>
          <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ ...label, fontSize: 9 }}>Bank</span>
            <select value={seqBank} onChange={e => setSeqBank(parseInt(e.target.value, 10))} style={selectStyle}>
              {Array.from({ length: 32 }, (_, i) => <option key={i} value={i}>{i+1}</option>)}
            </select>
          </div>
          <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ ...label, fontSize: 9 }}>Tr</span>
            <select value={seqTrack} onChange={e => setSeqTrack(parseInt(e.target.value, 10))} style={selectStyle}>
              {[0,1,2,3].map(i => <option key={i} value={i}>{i+1}</option>)}
            </select>
          </div>
        </div>
        <Slider C={C} text="Step del pattern" value={seqSteps} min={1} max={32}
          display={seqSteps} onChange={v => setSeqSteps(Math.round(v))} />
        <div style={{ display: "flex", gap: 6 }}>
          <button onClick={() => setSeqReplace(true)}  style={{ ...btn(seqReplace),  flex: 1 }}>Sostituisci</button>
          <button onClick={() => setSeqReplace(false)} style={{ ...btn(!seqReplace), flex: 1 }}>Fondi</button>
        </div>
        <button onClick={sendToSequencer} style={{ ...btn(false, C.teal), padding: "10px 0", color: C.teal, borderColor: C.teal }}>
          Invia al Sequencer
        </button>
      </div>

      {/* ── Preset del generatore ─────────────────────────────────────────── */}
      <div style={box}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={label}>Preset generatore</span>
          <button onClick={() => setShowPresets(s => !s)} style={{ ...btn(false), padding: "5px 8px", fontSize: 9 }}>
            {showPresets ? "Chiudi" : `Salvati (${presets.length})`}
          </button>
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          <input value={saveName} onChange={e => setSaveName(e.target.value)}
            placeholder="Nome preset"
            style={{ ...selectStyle, fontWeight: 500 }} />
          <button onClick={savePreset} style={{ ...btn(false, C.accent), color: C.accent, borderColor: C.accent }}>
            Salva
          </button>
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          <button onClick={exportFile} style={{ ...btn(false), flex: 1 }}>Esporta JSON</button>
          <button onClick={() => fileRef.current?.click()} style={{ ...btn(false), flex: 1 }}>Importa JSON</button>
          <input ref={fileRef} type="file" accept=".json,application/json"
            onChange={importFile} style={{ display: "none" }} />
        </div>
        {showPresets && (
          <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
            {presets.length === 0 && (
              <span style={{ fontFamily: MONO, fontSize: 10, color: C.dim, opacity: 0.7 }}>
                Nessun preset salvato.
              </span>
            )}
            {presets.map(p => (
              <div key={p.id} style={{
                display: "flex", alignItems: "center", gap: 6,
                padding: "6px 8px", borderRadius: 7,
                background: C.bg, border: `1px solid ${C.line}`,
              }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontFamily: FONT, fontSize: 11.5, fontWeight: 600, color: C.text }}>{p.name}</div>
                  <div style={{ fontFamily: MONO, fontSize: 9, color: C.dim }}>{p.savedAt}</div>
                </div>
                <button onClick={() => { if (applySnapshot(p)) showToast(`"${p.name}" caricato`); }}
                  style={{ ...btn(false, C.teal), color: C.teal, borderColor: C.teal, padding: "5px 8px", fontSize: 9 }}>
                  Carica
                </button>
                <button onClick={() => deletePreset(p.id)}
                  style={{ ...btn(false, C.red), color: C.red, borderColor: C.red, padding: "5px 8px", fontSize: 9 }}>
                  Elim
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── Toast ─────────────────────────────────────────────────────────── */}
      {toast && (
        <div style={{
          position: "fixed", left: "50%", bottom: 24, transform: "translateX(-50%)",
          background: "#1A1A1A", color: "rgba(255,255,255,0.9)",
          padding: "9px 14px", borderRadius: 9, zIndex: 250,
          fontFamily: FONT, fontSize: 11, fontWeight: 600, letterSpacing: "0.04em",
          border: "1px solid rgba(255,255,255,0.14)",
        }}>{toast}</div>
      )}
    </div>

    {/* ── Overlay demo scaduta (non-Founder, 90s) ──────────────────────────── */}
    {demoLocked && !isFounderLifetime() && (
      <div style={{
        position: "absolute", inset: 0, zIndex: 20,
        background: "rgba(10,10,10,0.92)",
        display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
        gap: 10, padding: 24, textAlign: "center",
      }}>
        <span style={{ fontSize: 28 }}>🔒</span>
        <span style={{
          fontFamily: FONT, fontWeight: 800, fontSize: 14,
          letterSpacing: "0.08em", textTransform: "uppercase", color: "#F5F0E8",
        }}>Demo version — support to unlock</span>
        <span style={{
          fontFamily: FONT, fontSize: 11, color: "rgba(245,240,232,0.65)",
          letterSpacing: "0.03em", lineHeight: 1.5, maxWidth: 260,
        }}>Riapri questa scheda per un'altra demo da 90 secondi, oppure sblocca il Founder's Pass per l'accesso illimitato.</span>
      </div>
    )}
    </div>
  );
}
