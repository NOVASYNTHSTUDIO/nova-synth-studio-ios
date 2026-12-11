/**
 * NOVA — DrumPanel.jsx
 * 12 pad · 16 bank (2×8) · 16/32 step toggle · LIVE mode
 */
import { useState, useEffect, useRef, useCallback } from "react";
import { useTheme } from "../theme.js";
import EditableValue from "../components/EditableValue.jsx";
import { DRUM_KITS } from "../engine/DrumEngine.js";
import { isPremiumUnlocked } from "../engine/premiumStatus.js";
import { DRUM_PATTERN_PRESETS } from "../engine/DrumPatternPresets.js";
import { DRUMS_META } from "../drumsMeta.js";

const FONT = "'Inter','Helvetica Neue',system-ui,sans-serif";

const LOOKAHEAD_MS   = 25;
const SCHEDULE_AHEAD = 0.1;
const NUM_BANKS      = 16;

/**
 * Tempi disponibili per la griglia batteria.
 *
 * La griglia lavora sempre a sedicesimi: un tempo si esprime quindi come
 * NUMERO DI STEP. 4/4 = 16 sedicesimi, 5/4 = 20, 7/8 = 14, e così via.
 *
 * `group` è ogni quanti step cade un movimento: serve solo alla numerazione e
 * alle linee di accento della griglia, non al suono. È ciò che distingue 3/4
 * da 6/8 — stessi 12 step, ma raggruppati 4+4+4 invece che 6+6.
 *
 * Il massimo è 32 perché è la capacità di un bank (DrumEngine alloca pattern
 * da 32 step); il minimo è 1.
 */
const METERS = [
  { id:"2/4",   steps:8,  group:4 },
  { id:"3/4",   steps:12, group:4 },
  { id:"4/4",   steps:16, group:4 },
  { id:"5/4",   steps:20, group:4 },
  { id:"6/4",   steps:24, group:4 },
  { id:"7/4",   steps:28, group:4 },
  { id:"5/8",   steps:10, group:2 },
  { id:"6/8",   steps:12, group:6 },
  { id:"7/8",   steps:14, group:2 },
  { id:"9/8",   steps:18, group:6 },
  { id:"11/8",  steps:22, group:2 },
  { id:"12/8",  steps:24, group:6 },
  { id:"4/4×2", steps:32, group:4 },
];

/** Tempo corrispondente a un numero di step (il primo che combacia). */
const meterForSteps = (n) => METERS.find(m => m.steps === n) ?? { id:`${n}/16`, steps:n, group:4 };

const emptyPattern = () =>
  Array.from({ length: 32 }, () => {
    const s = {}; DRUMS_META.forEach(d => { s[d.id] = 0; }); return s;
  });

// ── SVG icons ─────────────────────────────────────────────────────────────────
const DIcon = ({ name, size = 14, color = "currentColor" }) => {
  const icons = {
    trash: (
      <svg viewBox="0 0 16 16" fill="none" stroke={color} strokeWidth="1.7"
        strokeLinecap="round" strokeLinejoin="round" width={size} height={size}>
        <polyline points="2,4 14,4"/>
        <path d="M5,4V3a1,1,0,0,1,1-1h4a1,1,0,0,1,1,1V4"/>
        <rect x="3" y="4" width="10" height="10" rx="1"/>
        <line x1="6" y1="7" x2="6" y2="11"/><line x1="10" y1="7" x2="10" y2="11"/>
      </svg>
    ),
    copy: (
      <svg viewBox="0 0 16 16" fill="none" stroke={color} strokeWidth="1.7"
        strokeLinecap="round" strokeLinejoin="round" width={size} height={size}>
        <rect x="5" y="5" width="9" height="9" rx="1.5"/>
        <path d="M4,11H3a1.5,1.5,0,0,1-1.5-1.5V3A1.5,1.5,0,0,1,3,1.5h6.5A1.5,1.5,0,0,1,11,3V4"/>
      </svg>
    ),
    paste: (
      <svg viewBox="0 0 16 16" fill="none" stroke={color} strokeWidth="1.7"
        strokeLinecap="round" strokeLinejoin="round" width={size} height={size}>
        <rect x="2" y="4" width="10" height="11" rx="1.5"/>
        <path d="M5,4V3a1,1,0,0,1,1-1h2a1,1,0,0,1,1,1V4"/>
        <line x1="5" y1="8" x2="9" y2="8"/><line x1="5" y1="11" x2="8" y2="11"/>
      </svg>
    ),
    play: (
      <svg viewBox="0 0 16 16" fill={color} width={size} height={size}>
        <polygon points="3,2 15,8 3,14"/>
      </svg>
    ),
    stop: (
      <svg viewBox="0 0 16 16" fill={color} width={size} height={size}>
        <rect x="2.5" y="2.5" width="11" height="11" rx="2"/>
      </svg>
    ),
  };
  return (
    <span style={{ display:"inline-flex", alignItems:"center",
      justifyContent:"center", flexShrink:0 }}>
      {icons[name] ?? null}
    </span>
  );
};

const DRUM_KITS_KEY = "nova_drum_kits";
const readKits  = () => { try { return JSON.parse(localStorage.getItem(DRUM_KITS_KEY) ?? "[]"); } catch { return []; } };
const writeKits = (arr) => { try { localStorage.setItem(DRUM_KITS_KEY, JSON.stringify(arr)); } catch(e) { console.warn(e); } };

const isDrumKitCompatible = (kit) => {
  if (!kit || !Array.isArray(kit.patterns)) return false;
  if (kit.patterns.length !== NUM_BANKS) return false;
  if (!kit.params || typeof kit.params !== "object") return false;
  return true;
};

// ── Toast ─────────────────────────────────────────────────────────────────────
function Toast({ msg }) {
  if (!msg) return null;
  return (
    <div style={{
      position:"fixed", bottom:100, left:"50%", transform:"translateX(-50%)",
      zIndex:500, pointerEvents:"none",
      background:"rgba(30,28,24,0.92)", color:"#fff",
      fontFamily:FONT, fontWeight:800, fontSize:13, letterSpacing:"0.12em",
      textTransform:"uppercase",
      padding:"10px 22px", borderRadius:30,
      boxShadow:"0 4px 24px rgba(0,0,0,0.4)",
      whiteSpace:"nowrap",
    }}>{msg}</div>
  );
}

// ── KitListModal ──────────────────────────────────────────────────────────────
function KitListModal({ kits, onLoad, onDelete, onClose }) {
  const C = useTheme();
  return (
    <div
      style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.82)",
        zIndex:300, display:"flex", alignItems:"flex-end", justifyContent:"center" }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div style={{
        width:"100%", maxWidth:480, background:C.bg,
        border:`1px solid ${C.lineHi}`, borderRadius:"18px 18px 0 0",
        display:"flex", flexDirection:"column", maxHeight:"65vh",
        fontFamily:FONT,
      }}>
        {/* Header */}
        <div style={{
          display:"flex", alignItems:"center", gap:10,
          padding:"14px 18px 10px", borderBottom:`1px solid ${C.line}`, flexShrink:0,
        }}>
          <span style={{ flex:1, fontWeight:800, fontSize:14, letterSpacing:"0.1em",
            textTransform:"uppercase", color:C.teal }}>
            KIT SALVATI
          </span>
          <span style={{ color:C.dim, fontSize:12, fontWeight:600 }}>
            {kits.length} kit
          </span>
          <button onClick={onClose} style={{
            background:"none", border:"none", color:C.dim,
            fontSize:22, cursor:"pointer", lineHeight:1, padding:"0 4px",
          }}>✕</button>
        </div>

        {/* Lista */}
        <div style={{ overflowY:"auto", flex:1, padding:"8px 12px 20px" }}>
          {kits.length === 0 && (
            <div style={{
              textAlign:"center", color:C.dim, fontSize:13, fontWeight:600,
              padding:"32px 0", letterSpacing:"0.06em",
            }}>
              Nessun kit salvato.<br/>
              <span style={{ fontSize:12, fontWeight:400 }}>
                Usa il tasto SAV nel pannello.
              </span>
            </div>
          )}
          {[...kits].reverse().map(kit => (
            <div key={kit.id} style={{
              display:"flex", alignItems:"center", gap:8,
              padding:"10px 4px", borderBottom:`1px solid ${C.line}`,
            }}>
              {/* Badge */}
              <div style={{
                width:36, height:36, borderRadius:8, flexShrink:0,
                background:`${C.accent}18`, border:`1px solid ${C.accent}44`,
                display:"flex", alignItems:"center", justifyContent:"center",
                fontSize:18,
              }}>🥁</div>

              {/* Info */}
              <div style={{ flex:1, minWidth:0 }}>
                <div style={{ fontWeight:800, fontSize:13, color:C.text,
                  letterSpacing:"0.05em", textTransform:"uppercase",
                  overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>
                  {kit.name}
                </div>
                <div style={{ fontSize:11, color:C.dim, fontWeight:500, marginTop:1 }}>
                  {kit.savedAt}
                </div>
              </div>

              {/* Azioni */}
              {isDrumKitCompatible(kit) ? (
                <button
                  onClick={() => onLoad(kit)}
                  style={{
                    flexShrink:0, background:`${C.teal}18`, border:`1.5px solid ${C.teal}`,
                    borderRadius:7, padding:"6px 12px",
                    fontFamily:FONT, fontWeight:800, fontSize:12, color:C.teal,
                    cursor:"pointer", letterSpacing:"0.08em", textTransform:"uppercase",
                  }}>LOAD</button>
              ) : (
                <span
                  title="Salvato con versione precedente — incompatibile"
                  style={{
                    flexShrink:0, background:`${C.accent}18`, border:`1.5px solid ${C.accent}`,
                    borderRadius:7, padding:"5px 10px",
                    fontFamily:FONT, fontWeight:800, fontSize:12, color:C.accent,
                    letterSpacing:"0.06em", textTransform:"uppercase", cursor:"default",
                    whiteSpace:"nowrap",
                  }}>⚠ Aggiorna</span>
              )}
              <button
                onClick={() => onDelete(kit.id)}
                style={{
                  flexShrink:0, background:"none", border:`1px solid ${C.line}`,
                  borderRadius:7, width:32, height:32,
                  display:"flex", alignItems:"center", justifyContent:"center",
                  cursor:"pointer", color:C.red ?? "#CC2200", fontSize:18, fontWeight:700,
                }}>×</button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function DrumPanel({
  drumEngine, sequencer, initEngines,
  bpm = 120, onBpmChange,
  drumBank = 0, onDrumBankChange,
  onLoadKit, controlledKit,
}) {
  const C = useTheme();
  const [pattern,       setPattern]      = useState(emptyPattern);
  const [selected,      setSelected]     = useState("KICK");
  const [drumClipboard, setDrumClipboard]= useState(null);
  const [flashing,      setFlashing]     = useState(null);
  const [params,        setParams]       = useState({
    KICK:{tune:60,decay:0.5,volume:0.9}, SNARE:{tune:220,decay:0.18,volume:0.8},
    HIHAT_C:{tune:8000,decay:0.04,volume:0.7}, HIHAT_O:{tune:8000,decay:0.35,volume:0.65},
    CLAP:{tune:1400,decay:0.14,volume:0.75}, TOM_H:{tune:220,decay:0.22,volume:0.75},
    TOM_M:{tune:150,decay:0.28,volume:0.75}, TOM_L:{tune:90,decay:0.38,volume:0.75},
    RIM:{tune:1200,decay:0.06,volume:0.65}, COWBELL:{tune:562,decay:0.55,volume:0.6},
    CYMBAL:{tune:6000,decay:0.9,volume:0.55}, PERC:{tune:400,decay:0.12,volume:0.7},
  });
  const [numDrumSteps,  setNumDrumSteps] = useState(16);
  // Tempo scelto: serve solo a sapere come raggruppare i movimenti nella
  // numerazione (3/4 e 6/8 hanno gli stessi 12 step ma accenti diversi).
  const [meterId,       setMeterId]      = useState("4/4");
  const [liveMode,      setLiveMode]     = useState(false);
  const [drumPlaying,   setDrumPlaying]  = useState(false);
  const [currentStep,   setCurrentStep]  = useState(-1);
  // Inizializza dal kit controllato da App: al remount (cambio tab) l'effect
  // controlledKit sotto altrimenti rifarebbe loadKit(factory) sovrascrivendo
  // eventuali params custom già nel motore (es. caricati da un progetto).
  const [activeKit,     setActiveKit]    = useState(controlledKit ?? "ELECTRONIC");
  const [savedKits,     setSavedKits]    = useState(() => readKits());
  const [showKitModal,  setShowKitModal] = useState(false);
  const [showSaveForm,  setShowSaveForm] = useState(false);
  const [saveName,      setSaveName]     = useState("");
  const [toast,         setToast]        = useState(null);
  const [pendingPreset, setPendingPreset] = useState(null);
  const [showPresetConfirm, setShowPresetConfirm] = useState(false);
  const [pendingSaveKit,           setPendingSaveKit]           = useState(null);
  const [showSaveOverwriteConfirm, setShowSaveOverwriteConfirm] = useState(false);

  useEffect(() => {
    if (!controlledKit || controlledKit === activeKit) return;
    initEngines?.();
    drumEngine?.current?.loadKit(controlledKit);
    setActiveKit(controlledKit);
  }, [controlledKit]); // eslint-disable-line react-hooks/exhaustive-deps

  const drumLoopRef  = useRef({ playing:false, step:0, nextTime:0, timerID:null });
  const bankRef      = useRef(0);
  const numStepsRef  = useRef(16);
  const saveInputRef = useRef(null);

  const showToastMsg = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2000);
  };

  useEffect(() => { bankRef.current = drumBank; },       [drumBank]);
  useEffect(() => { numStepsRef.current = numDrumSteps; }, [numDrumSteps]);

  /**
   * Sincronizzazione della lunghezza pattern con il Sequencer.
   *
   * Prima mancava del tutto: numDrumSteps era solo stato React locale, quindi
   * il selettore 16/32 cambiava unicamente il loop di anteprima di questo
   * pannello. La riproduzione dal transport principale e l'export MIDI
   * continuavano a usare Sequencer._numSteps (fermo a 16), e un pattern da 32
   * step veniva esportato tagliato a metà senza alcun avviso.
   *
   * L'ordine conta: al montaggio si LEGGE dal sequencer (un progetto caricato
   * mentre questo pannello era smontato ha già la sua lunghezza), e solo dopo
   * si comincia a scrivere. Senza questa guardia il primo render azzererebbe
   * a 16 la lunghezza appena caricata.
   */
  const stepsSyncedRef = useRef(false);

  useEffect(() => {
    const n = sequencer?.current?.getNumDrumSteps?.();
    if (typeof n === "number" && n >= 1 && n <= 32 && n !== numDrumSteps) {
      setNumDrumSteps(n);
      setMeterId(meterForSteps(n).id);
    }
    stepsSyncedRef.current = true;
  }, [sequencer]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!stepsSyncedRef.current) return;
    sequencer?.current?.setNumSteps?.(numDrumSteps);
  }, [numDrumSteps, sequencer]);

  useEffect(() => () => {
    drumLoopRef.current.playing = false;
    clearTimeout(drumLoopRef.current.timerID);
  }, []);

  // ── Scheduler ─────────────────────────────────────────────────────────────
  const scheduleRef = useRef(null);
  scheduleRef.current = () => {
    const loop = drumLoopRef.current;
    if (!loop.playing) return;
    const ctx = sequencer?.current?.getContext?.();
    const eng = drumEngine?.current;
    if (!ctx || !eng) return;

    while (loop.playing && loop.nextTime < ctx.currentTime + SCHEDULE_AHEAD) {
      const step    = loop.step;
      const time    = loop.nextTime;
      const bpmNow    = sequencer?.current?.getBPM() ?? 120;
      const subdivNow = sequencer?.current?.getSubdivision?.() ?? 16;
      const pat     = eng.getPattern(bankRef.current)?.[step];
      if (pat) {
        for (const [id, val] of Object.entries(pat)) {
          if (val > 0) eng.trigger(id, val === 2 ? 1.0 : 0.35, time);
        }
      }
      const s = step;
      setTimeout(() => setCurrentStep(s), 0);
      loop.nextTime += (60 / bpmNow) * 4 / subdivNow;
      loop.step = (loop.step + 1) % numStepsRef.current;
    }
    loop.timerID = setTimeout(() => scheduleRef.current?.(), LOOKAHEAD_MS);
  };

  const startDrumLoop = () => {
    initEngines?.();
    const ctx = sequencer?.current?.getContext?.();
    if (!ctx) return;
    const loop = drumLoopRef.current;
    loop.playing  = true;
    loop.step     = 0;
    loop.nextTime = ctx.currentTime;
    setDrumPlaying(true);
    scheduleRef.current?.();
  };

  const stopDrumLoop = () => {
    drumLoopRef.current.playing = false;
    clearTimeout(drumLoopRef.current.timerID);
    drumLoopRef.current.timerID = null;
    setDrumPlaying(false);
    setCurrentStep(-1);
  };

  // ── Pattern / bank ─────────────────────────────────────────────────────────
  useEffect(() => {
    const eng = drumEngine?.current;
    if (!eng) return;
    const p = eng.getPattern(drumBank);
    if (p) setPattern(p.map(s => ({ ...s })));
  }, [drumBank, drumEngine]);

  const triggerDrum = useCallback((id) => {
    initEngines?.();
    drumEngine?.current?.trigger(id, 0.85);
    setFlashing(id);
    setTimeout(() => setFlashing(null), 80);
    setSelected(id);
  }, [drumEngine, initEngines]);

  const toggleStep = (step, drumId) => {
    initEngines?.();
    const eng = drumEngine?.current;
    let newVal = 0;
    if (eng) {
      newVal = eng.toggleStep(drumBank, step, drumId);
    } else {
      const cur = pattern[step]?.[drumId] ?? 0;
      newVal = cur === 0 ? 1 : cur === 1 ? 2 : 0;
    }
    setPattern(prev => {
      const next = prev.map(s => ({ ...s }));
      next[step][drumId] = newVal;
      return next;
    });
  };

  const clearPat = () => {
    drumEngine?.current?.clearPattern(drumBank);
    setPattern(emptyPattern());
  };

  const copyPat = () => {
    const eng = drumEngine?.current;
    const src = eng ? eng.getPattern(drumBank) : pattern;
    setDrumClipboard(src.map(step => ({ ...step })));
  };

  const pastePat = () => {
    if (!drumClipboard) return;
    const eng  = drumEngine?.current;
    const copy = drumClipboard.map(step => ({ ...step }));
    if (eng) eng.setPattern(drumBank, copy);
    setPattern(copy.map(step => ({ ...step })));
  };

  const updateParam = (drumId, key, val) => {
    drumEngine?.current?.setParam(drumId, key, val);
    setParams(prev => ({ ...prev, [drumId]: { ...prev[drumId], [key]: val } }));
  };

  const applyPreset = useCallback((preset) => {
    const eng  = drumEngine?.current;
    const copy = preset.pattern.map(s => ({ ...s }));
    if (eng) eng.setPattern(drumBank, copy);
    setPattern(copy);
    showToastMsg(`✓ ${preset.name.toUpperCase()} CARICATO`);
  }, [drumEngine, drumBank]);

  const handleGrooveSelect = (e) => {
    const name = e.target.value;
    e.target.value = "";
    if (!name) return;
    const preset = DRUM_PATTERN_PRESETS.find(p => p.name === name);
    if (!preset) return;
    const isEmpty = pattern.every(step => Object.values(step).every(v => v === 0));
    if (isEmpty) {
      applyPreset(preset);
    } else {
      setPendingPreset(preset);
      setShowPresetConfirm(true);
    }
  };

  const openSaveForm = () => {
    setSaveName("");
    setShowSaveForm(true);
    setTimeout(() => saveInputRef.current?.focus(), 50);
  };

  const handleConfirmSave = useCallback(() => {
    try {
      const eng = drumEngine?.current;
      const patterns = Array.from({ length: NUM_BANKS }, (_, i) => {
        const p = eng?.getPattern(i);
        return p ? p.map(s => ({ ...s })) : emptyPattern();
      });
      const name = saveName.trim() || `KIT ${savedKits.length + 1}`;
      const now  = new Date();
      const savedAt = `${now.getDate().toString().padStart(2,"0")}/${(now.getMonth()+1).toString().padStart(2,"0")} ${now.getHours().toString().padStart(2,"0")}:${now.getMinutes().toString().padStart(2,"0")}`;
      const newKit = { id: String(Date.now()), name, savedAt, patterns, params: { ...params } };

      // Se esiste già un kit con lo stesso nome (case-insensitive), chiedi conferma
      const nameLower = name.toLowerCase();
      const dupIdx = savedKits.findIndex(k => k.name.toLowerCase() === nameLower);
      if (dupIdx !== -1) {
        setPendingSaveKit(newKit);
        setShowSaveForm(false);
        setShowSaveOverwriteConfirm(true);
        return;
      }

      const next = [...savedKits, newKit];
      writeKits(next);
      setSavedKits(next);
      setSaveName("");
      setShowSaveForm(false);
      showToastMsg(`✓ ${name} SALVATO`);
    } catch(e) { console.warn("saveDrumKit:", e); }
  }, [drumEngine, params, saveName, savedKits]);

  const handleOverwriteConfirm = useCallback(() => {
    if (!pendingSaveKit) return;
    const nameLower = pendingSaveKit.name.toLowerCase();
    const next = savedKits.map(k =>
      k.name.toLowerCase() === nameLower
        ? { ...pendingSaveKit, id: k.id }
        : k
    );
    writeKits(next);
    setSavedKits(next);
    setSaveName("");
    setShowSaveOverwriteConfirm(false);
    setPendingSaveKit(null);
    showToastMsg(`✓ ${pendingSaveKit.name} AGGIORNATO`);
  }, [pendingSaveKit, savedKits]);

  const handleLoadKit = useCallback((kit) => {
    try {
      const eng = drumEngine?.current;
      if (kit.patterns && eng) {
        kit.patterns.forEach((bank, i) => eng.setPattern(i, bank));
        const cur = kit.patterns[drumBank];
        if (cur) setPattern(cur.map(s => ({ ...s })));
      }
      if (kit.params) setParams(kit.params);
      setShowKitModal(false);
      showToastMsg(`✓ ${kit.name} CARICATO`);
    } catch(e) { console.warn("loadDrumKit:", e); }
  }, [drumEngine, drumBank]);

  const handleDeleteKit = useCallback((id) => {
    const next = savedKits.filter(k => k.id !== id);
    writeKits(next);
    setSavedKits(next);
  }, [savedKits]);

  const sel = params[selected] ?? {};

  // ── Style helpers ──────────────────────────────────────────────────────────
  const actionBtn = (active, col) => ({
    display:"flex", alignItems:"center", gap:4,
    background: active ? `${col}18` : C.sec,
    color:      active ? col : C.dim,
    border:`1.5px solid ${active ? col : C.line}`,
    borderRadius:6, padding:"5px 8px",
    fontFamily:FONT, fontWeight:700, fontSize:12, letterSpacing:"0.06em",
    cursor: active ? "pointer" : "not-allowed",
    opacity: active ? 1 : 0.4, textTransform:"uppercase",
  });

  const mkToggle = (active, col) => ({
    padding:"5px 10px", borderRadius:6, cursor:"pointer",
    background: active ? `${col}22` : "transparent",
    border:`1.5px solid ${active ? col : C.line}`,
    color: active ? col : C.dim,
    fontFamily:FONT, fontWeight:800, fontSize:12,
    letterSpacing:"0.1em", textTransform:"uppercase",
    transition:"all 0.1s",
  });

  // ── Geometria della griglia ───────────────────────────────────────────────
  // Prima era una scelta fra due soli casi (16 o 32 step). Ora la larghezza
  // scala con continuità, così qualunque lunghezza — 10, 14, 20, 28 — riempie
  // la riga senza celle sproporzionate.
  const meter   = METERS.find(m => m.id === meterId) ?? meterForSteps(numDrumSteps);
  const group   = meter.steps === numDrumSteps ? meter.group : 4;
  const dense   = numDrumSteps > 20;
  const cellW   = Math.max(9, Math.round(376 / numDrumSteps) - 2);
  const cellH   = dense ? 14 : numDrumSteps > 16 ? 18 : 22;
  const cellGap = dense ? 1 : 2;

  return (
    <div style={{ padding:"10px 10px 20px", fontFamily:FONT, overflowY:"auto" }}>

      <Toast msg={toast}/>

      {showKitModal && (
        <KitListModal
          kits={savedKits}
          onLoad={handleLoadKit}
          onDelete={handleDeleteKit}
          onClose={() => setShowKitModal(false)}
        />
      )}

      {/* ── Kit selector ── */}
      {(() => {
        const isPremium = isPremiumUnlocked();
        const KIT_ORDER = ["ELECTRONIC","ANALOG","HIPHOP","LATIN","TECHNO"];
        return (
          <div style={{
            display:"flex", alignItems:"center", gap:6, flexWrap:"wrap",
            marginBottom:8, padding:"6px 8px",
            background:C.sec, border:`1px solid ${C.line}`, borderRadius:8,
          }}>
            <span style={{
              fontFamily:"'Oswald','Inter',sans-serif", fontWeight:700,
              fontSize:11, letterSpacing:"0.12em", color:C.dim,
              textTransform:"uppercase", flexShrink:0,
            }}>KIT:</span>
            {KIT_ORDER.map(key => {
              const kit = DRUM_KITS[key];
              if (!kit) return null;
              const canSelect = kit.free || isPremium;
              const isActive  = activeKit === key;
              return (
                <button
                  key={key}
                  disabled={!canSelect}
                  onClick={() => {
                    if (!canSelect) return;
                    initEngines?.();
                    drumEngine?.current?.loadKit(key);
                    onLoadKit?.(key);
                    setActiveKit(key);
                  }}
                  title={kit.description}
                  style={{
                    fontFamily:"'Oswald','Inter',sans-serif", fontWeight:700,
                    fontSize:11, letterSpacing:"0.08em", textTransform:"uppercase",
                    padding:"4px 9px", borderRadius:20, cursor: canSelect ? "pointer" : "default",
                    border: `1.5px solid ${isActive ? "#E8621A" : canSelect ? C.line : C.line}`,
                    background: isActive ? "#E8621A" : "transparent",
                    color: isActive ? "#fff" : canSelect ? C.text : C.dim,
                    opacity: canSelect ? 1 : 0.5,
                    transition:"all 0.1s",
                  }}>
                  {!kit.free && !isPremium ? `🔒 ${kit.name}` : kit.name}
                </button>
              );
            })}
          </div>
        );
      })()}

      {/* ── Groove preset selector ── */}
      <div style={{
        display:"flex", alignItems:"center", gap:8, marginBottom:8,
        padding:"5px 8px", background:C.sec,
        border:`1px solid ${C.line}`, borderRadius:8,
      }}>
        <span style={{
          fontFamily:"'Oswald','Inter',sans-serif", fontWeight:700,
          fontSize:11, letterSpacing:"0.12em", color:C.dim,
          textTransform:"uppercase", flexShrink:0,
        }}>GROOVE</span>
        <select
          onChange={handleGrooveSelect}
          style={{
            flex:1, background:C.sec, border:`1px solid ${C.line}`,
            borderRadius:6, padding:"4px 6px",
            fontFamily:FONT, fontWeight:700, fontSize:11,
            letterSpacing:"0.06em", textTransform:"uppercase",
            color:C.text, cursor:"pointer", outline:"none",
          }}>
          <option value="">— SCEGLI GROOVE —</option>
          {DRUM_PATTERN_PRESETS.map(p => (
            <option key={p.name} value={p.name}>{p.name.toUpperCase()}</option>
          ))}
        </select>
      </div>

      {/* ── Groove overwrite confirm ── */}
      {showPresetConfirm && pendingPreset && (
        <div style={{
          position:"fixed", inset:0, background:"rgba(0,0,0,0.72)",
          zIndex:400, display:"flex", alignItems:"center", justifyContent:"center",
        }}>
          <div style={{
            background:C.bg, border:`1.5px solid ${C.lineHi}`, borderRadius:14,
            padding:"20px 22px", maxWidth:300, width:"90%", fontFamily:FONT,
          }}>
            <p style={{ fontSize:13, color:C.text, margin:0, lineHeight:1.5 }}>
              Il pattern nella bank attiva verrà sovrascritto.
              <br/>Continuare con <strong>{pendingPreset.name}</strong>?
            </p>
            <div style={{ display:"flex", gap:8, marginTop:16 }}>
              <button
                onClick={() => {
                  applyPreset(pendingPreset);
                  setShowPresetConfirm(false);
                  setPendingPreset(null);
                }}
                style={{
                  flex:1, background:"#E8621A", border:"none", borderRadius:8,
                  padding:"9px", cursor:"pointer",
                  fontFamily:FONT, fontWeight:800, fontSize:12,
                  color:"#fff", textTransform:"uppercase", letterSpacing:"0.08em",
                }}>Conferma</button>
              <button
                onClick={() => { setShowPresetConfirm(false); setPendingPreset(null); }}
                style={{
                  flex:1, background:"none", border:`1.5px solid ${C.line}`,
                  borderRadius:8, padding:"9px", cursor:"pointer",
                  fontFamily:FONT, fontWeight:700, fontSize:12,
                  color:C.dim, textTransform:"uppercase", letterSpacing:"0.08em",
                }}>Annulla</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Save overwrite confirm ── */}
      {showSaveOverwriteConfirm && pendingSaveKit && (
        <div style={{
          position:"fixed", inset:0, background:"rgba(0,0,0,0.72)",
          zIndex:400, display:"flex", alignItems:"center", justifyContent:"center",
        }}>
          <div style={{
            background:C.bg, border:`1.5px solid ${C.lineHi}`, borderRadius:14,
            padding:"20px 22px", maxWidth:300, width:"90%", fontFamily:FONT,
          }}>
            <p style={{ fontSize:13, color:C.text, margin:0, lineHeight:1.5 }}>
              Esiste già un kit chiamato <strong>"{pendingSaveKit.name}"</strong>.
              <br/>Sovrascriverlo con i dati attuali?
            </p>
            <div style={{ display:"flex", gap:8, marginTop:16 }}>
              <button
                onClick={handleOverwriteConfirm}
                style={{
                  flex:1, background:"#E8621A", border:"none", borderRadius:8,
                  padding:"9px", cursor:"pointer",
                  fontFamily:FONT, fontWeight:800, fontSize:12,
                  color:"#fff", textTransform:"uppercase", letterSpacing:"0.08em",
                }}>Sovrascrivi</button>
              <button
                onClick={() => { setShowSaveOverwriteConfirm(false); setPendingSaveKit(null); }}
                style={{
                  flex:1, background:"none", border:`1.5px solid ${C.line}`,
                  borderRadius:8, padding:"9px", cursor:"pointer",
                  fontFamily:FONT, fontWeight:700, fontSize:12,
                  color:C.dim, textTransform:"uppercase", letterSpacing:"0.08em",
                }}>Annulla</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Pattern grid (hidden in LIVE mode) ── */}
      {!liveMode && (
        <div style={{
          background:C.sec, border:`1px solid ${C.line}`,
          borderRadius:9, padding:"8px 6px", marginBottom:10,
        }}>
          {/* Step / beat header — numerazione secondo il tempo scelto.
              Usa lo stesso flex+gap delle righe sottostanti: prima l'header a
              16 step usava width fisso + marginRight mentre le righe usavano
              flex, e le due cose non restavano allineate. */}
          <div style={{ display:"flex", marginBottom:4 }}>
            <div style={{ width:46, flexShrink:0 }}/>
            <div style={{ display:"flex", flex:1, gap:cellGap }}>
              {Array.from({ length:numDrumSteps }, (_, i) => {
                const onBeat = i % group === 0;
                const isCur  = drumPlaying && currentStep === i;
                return (
                  <div key={i} style={{
                    flex:1, textAlign:"center", flexShrink:0,
                    fontSize: dense ? 9 : 11,
                    fontWeight: isCur ? 900 : onBeat ? 800 : 700,
                    color: isCur ? C.teal : onBeat ? C.accent : C.dim,
                    transition:"color 0.05s",
                  }}>
                    {onBeat ? Math.floor(i / group) + 1 : (dense ? "" : "·")}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Drum rows */}
          {DRUMS_META.map(d => (
            <div key={d.id} style={{ display:"flex", alignItems:"center", marginBottom:3 }}>
              <span style={{
                color:d.color, fontSize:12, fontWeight:800, width:46, flexShrink:0,
                letterSpacing:"0.01em", textTransform:"uppercase",
              }}>{d.name}</span>

              <div style={{ display:"flex", flex:1, gap:cellGap }}>
                {Array.from({ length:numDrumSteps }, (_, step) => {
                  const val       = pattern[step]?.[d.id] ?? 0;
                  const isCurStep = drumPlaying && currentStep === step;
                  return (
                    <div key={step}
                      onPointerDown={e => { e.preventDefault(); toggleStep(step, d.id); }}
                      style={{
                        flex:1, height:cellH, borderRadius: dense ? 2 : 3, flexShrink:0,
                        background: isCurStep && val === 0
                          ? `${C.teal}22`
                          : val === 2 ? d.color
                          : val === 1 ? `${d.color}55`
                          : "#E2DDD4",
                        border: val === 2
                          ? `2px solid ${d.color}`
                          : isCurStep ? `1.5px solid ${C.teal}88`
                          : val === 1 ? `1.5px solid ${d.color}77`
                          : `1.5px solid ${C.line}`,
                        // Riga verticale all'inizio di ogni movimento: senza,
                        // una griglia da 14 o 20 step è illeggibile perché
                        // l'occhio continua a cercare i gruppi da 4.
                        borderLeft: step % group === 0
                          ? `2px solid ${C.accent}66`
                          : val === 2 ? `2px solid ${d.color}`
                          : val === 1 ? `1.5px solid ${d.color}77`
                          : `1.5px solid ${C.line}`,
                        boxShadow: val === 2 ? `0 0 6px ${d.color}bb, inset 0 -2px 0 rgba(0,0,0,0.18)` : "none",
                        cursor:"pointer", touchAction:"none",
                        opacity: step % group === 0 && val === 0 && !isCurStep ? 0.55 : 1,
                        transition:"background 0.04s, box-shadow 0.04s",
                      }}
                    />
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── Bank selector (16 banks, 2×8) + azioni ── */}
      <div style={{
        background:C.sec, border:`1px solid ${C.line}`, borderRadius:9,
        padding:"8px 10px", marginBottom:10,
      }}>
        {showSaveForm ? (
          /* ── Inline save form ── */
          <div style={{ display:"flex", gap:5, alignItems:"center", marginBottom:6 }}>
            <input
              ref={saveInputRef}
              value={saveName}
              onChange={e => setSaveName(e.target.value)}
              onKeyDown={e => {
                if (e.key === "Enter") handleConfirmSave();
                if (e.key === "Escape") { setShowSaveForm(false); setSaveName(""); }
              }}
              placeholder="NOME KIT..."
              style={{
                flex:1, background:C.sec, border:`1.5px solid ${C.teal}`,
                borderRadius:7, padding:"6px 10px",
                fontFamily:FONT, fontWeight:700, fontSize:12,
                letterSpacing:"0.06em", textTransform:"uppercase",
                color:C.text, outline:"none",
              }}
            />
            <button onClick={handleConfirmSave} style={{
              flexShrink:0, background:`${C.teal}22`, border:`1.5px solid ${C.teal}`,
              borderRadius:7, padding:"6px 11px",
              fontFamily:FONT, fontWeight:800, fontSize:16, color:C.teal,
              cursor:"pointer", lineHeight:1,
            }}>✓</button>
            <button onClick={() => { setShowSaveForm(false); setSaveName(""); }} style={{
              flexShrink:0, background:"none", border:`1.5px solid ${C.line}`,
              borderRadius:7, padding:"6px 9px",
              fontFamily:FONT, fontWeight:700, fontSize:16, color:C.dim,
              cursor:"pointer", lineHeight:1,
            }}>✕</button>
          </div>
        ) : (
          /* ── Normal header row ── */
          <div style={{ display:"flex", justifyContent:"space-between",
            alignItems:"center", marginBottom:6 }}>
            <span style={{ color:C.dim, fontSize:12, fontWeight:700,
              letterSpacing:"0.1em" }}>BANK</span>
            <div style={{ display:"flex", gap:5 }}>
              <button onClick={clearPat} style={actionBtn(true, C.dim)}>
                <DIcon name="trash" size={13} color={C.dim}/> CLR
              </button>
              <button onClick={copyPat} style={actionBtn(true, C.teal)}>
                <DIcon name="copy" size={13} color={C.teal}/> CPY
              </button>
              <button onClick={pastePat} disabled={!drumClipboard}
                style={actionBtn(!!drumClipboard, C.teal)}>
                <DIcon name="paste" size={13} color={drumClipboard ? C.teal : C.dim}/> PST
              </button>
              <button onClick={openSaveForm} style={actionBtn(true, C.accent)}>
                SAV
              </button>
              <button onClick={() => setShowKitModal(true)}
                style={actionBtn(true, C.teal)}>
                KITS {savedKits.length > 0 && (
                  <span style={{
                    background:C.teal, color:"#fff", borderRadius:10,
                    fontSize:10, fontWeight:900, padding:"1px 5px", marginLeft:2,
                  }}>{savedKits.length}</span>
                )}
              </button>
            </div>
          </div>
        )}
        {[0, 8].map(rowStart => (
          <div key={rowStart} style={{ display:"flex", gap:3,
            marginBottom: rowStart === 0 ? 3 : 0 }}>
            {Array.from({ length:8 }, (_, i) => i + rowStart).map(idx => (
              <button key={idx} onClick={() => onDrumBankChange?.(idx)} style={{
                flex:1, height:27, borderRadius:5,
                background: drumBank === idx ? C.accent : C.bg,
                color:      drumBank === idx ? "#fff" : C.dim,
                border:`1.5px solid ${drumBank === idx ? C.accent : C.line}`,
                fontSize:12, fontWeight:800, fontFamily:FONT, cursor:"pointer",
              }}>{idx + 1}</button>
            ))}
          </div>
        ))}
      </div>

      {/* ── Transport ── */}
      <div style={{
        background:C.sec, border:`1.5px solid ${drumPlaying ? C.teal+"77" : C.line}`,
        borderRadius:10, padding:"10px 12px", marginBottom:10,
        transition:"border-color 0.2s",
      }}>
        <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:8 }}>
          <button
            onClick={drumPlaying ? stopDrumLoop : startDrumLoop}
            style={{
              width:46, height:40, borderRadius:8, flexShrink:0,
              background: drumPlaying ? `${C.teal}18` : C.sec,
              border:`2px solid ${drumPlaying ? C.teal : C.line}`,
              cursor:"pointer", display:"flex", alignItems:"center",
              justifyContent:"center", transition:"all 0.15s",
            }}>
            <DIcon name={drumPlaying ? "stop" : "play"} size={18}
              color={drumPlaying ? C.teal : C.dim}/>
          </button>

          <div style={{ display:"flex", flexDirection:"column",
            alignItems:"center", minWidth:38 }}>
            <span style={{ color:C.dim, fontSize:11, fontWeight:700,
              letterSpacing:"0.1em" }}>BPM</span>
            <EditableValue
              value={bpm} min={40} max={240} precision={0}
              onCommit={v => onBpmChange?.(Math.round(v))}
              style={{ color: drumPlaying ? C.accent : C.text,
                fontSize:20, fontWeight:900, lineHeight:1 }}
            />
          </div>

          <div style={{ flex:1 }}/>

          {drumPlaying && (
            <span style={{ color:C.teal, fontSize:13, fontWeight:800 }}>
              {String(currentStep + 1).padStart(2,"0")}/{numDrumSteps}
            </span>
          )}

          {/* Selettore di tempo. Sostituisce i due soli pulsanti 16/32: da qui
              si scelgono anche i tempi dispari (5/4, 7/8, 9/8, 11/8...), che
              prima non erano rappresentabili. */}
          <select
            value={meterId}
            onChange={e => {
              const m = METERS.find(x => x.id === e.target.value);
              if (!m) return;
              setMeterId(m.id);
              setNumDrumSteps(m.steps);
            }}
            title="Tempo della griglia batteria"
            style={{
              background:C.sec, color:C.accent,
              border:`1.5px solid ${C.line}`, borderRadius:7,
              fontFamily:FONT, fontWeight:800, fontSize:12,
              letterSpacing:"0.06em", padding:"5px 6px",
              cursor:"pointer", minWidth:66,
            }}>
            {METERS.map(m => (
              <option key={m.id} value={m.id}>{m.id} · {m.steps}</option>
            ))}
          </select>

          <button onClick={() => setLiveMode(l => !l)}
            style={mkToggle(liveMode, C.teal)}>
            LIVE
          </button>
        </div>

        <input type="range" min={40} max={240} step={1} value={Math.round(bpm)}
          onChange={e => onBpmChange?.(Number(e.target.value))}
          style={{ width:"100%", accentColor:C.accent }}
        />
      </div>

      {/* ── 12 Pad (4×3) ── */}
      <div style={{
        display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:7,
        marginBottom: liveMode ? 0 : 12,
      }}>
        {DRUMS_META.map(d => (
          <button key={d.id}
            onPointerDown={e => { e.preventDefault(); triggerDrum(d.id); }}
            style={{
              height: liveMode ? 90 : 64, borderRadius:9,
              border:`2px solid ${selected === d.id ? d.color : C.line}`,
              background: flashing === d.id ? d.color
                : selected === d.id ? `${d.color}18` : C.sec,
              color: flashing === d.id ? "#fff" : d.color,
              fontFamily:FONT, fontSize:13, fontWeight:800, letterSpacing:"0.05em",
              cursor:"pointer", transition:"background 0.05s",
              touchAction:"none", userSelect:"none",
            }}>{d.name}</button>
        ))}
      </div>

      {/* ── Selected drum params (hidden in LIVE mode) ── */}
      {!liveMode && (
        <div style={{
          background:C.sec, border:`1px solid ${C.line}`,
          borderRadius:9, padding:"10px 12px", marginBottom:10,
        }}>
          <div style={{ color:C.teal, fontSize:13, fontWeight:800,
            letterSpacing:"0.12em", textTransform:"uppercase", marginBottom:10 }}>
            {selected} · PARAMS
          </div>
          {[
            { k:"volume", label:"VOL",  min:0,    max:1,    fmt: v => v.toFixed(2) },
            { k:"tune",   label:"TUNE", min:30,   max:12000,fmt: v => `${Math.round(v)}Hz` },
            { k:"decay",  label:"DEC",  min:0.01, max:2,    fmt: v => `${v.toFixed(2)}s` },
          ].map(({ k, label, min, max, fmt }) => (
            <div key={k} style={{ display:"flex", alignItems:"center", gap:8, marginBottom:7 }}>
              <span style={{ color:C.dim, fontSize:12, fontWeight:700,
                width:36, letterSpacing:"0.06em", textTransform:"uppercase" }}>{label}</span>
              <input type="range" min={min} max={max} step={(max - min) / 200}
                value={sel[k] ?? min}
                onChange={e => updateParam(selected, k, parseFloat(e.target.value))}
                style={{ flex:1, accentColor:C.accent }}
              />
              <EditableValue
                value={sel[k] ?? min} min={min} max={max}
                onCommit={v => updateParam(selected, k, v)}
                format={fmt}
                style={{ color:C.accent, fontSize:12, fontWeight:700,
                  width:58, textAlign:"right", fontFamily:"'Courier New',monospace" }}
              />
            </div>
          ))}
        </div>
      )}

      <div style={{ textAlign:"center", color:C.dim, fontSize:12, fontWeight:600,
        marginTop:10, letterSpacing:"0.1em", textTransform:"uppercase" }}>
        {liveMode
          ? "LIVE MODE · TAP PAD"
          : "TAP PAD · TAP STEP · 1× NORMAL · 2× ACCENT"}
      </div>
    </div>
  );
}
