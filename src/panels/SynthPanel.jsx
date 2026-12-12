/**
 * NOVA — SynthPanel.jsx  v3.0
 * UI redesign: KORG/Roland style
 *  - Font bold sans-serif, tutto maiuscolo, testo al limite dei bottoni
 *  - Icone SVG inline intuitive
 *  - Moduli collassabili
 *  - Tastiera fissa in basso
 *  - Dark theme professionale
 */
import { useState, useRef, useEffect, useCallback } from "react";
import Knob     from "../components/Knob.jsx";
import EditableValue from "../components/EditableValue.jsx";
import Icon     from "../components/Icon.jsx";
import { NOVA2_CATEGORY } from "../engine/SynthPresetsNova2.js";
import { FACTORY, FACTORY_PREMIUM, loadUserSlot, hasUserSlot, DEFAULTS,
  getUserNamedPresets, saveUserNamedPreset, renameUserNamedPreset, deleteUserNamedPreset,
  canSavePreset, exportPreset, importPreset,
} from "../engine/SynthPresets.js";
import { isPremiumUnlocked } from "../engine/premiumStatus.js";
import { shouldShowFounderWelcome, markFounderWelcomeShown } from "../engine/purchases.js";
import SupportGateModal from "../components/SupportGateModal.jsx";
import { FOUNDER_URL, FOUNDER_PASSWORD } from "../config/founderArea.js";
import { useTheme } from "../theme.js";
import { PERFORMANCE_LEVELS } from "../engine/PerformanceMode.js";
import { SYNC_DIVISIONS, syncedRateHz } from "../engine/tempoSync.js";

// ─────────────────────────────────────────────────────────────────────────────
//  DESIGN TOKENS  —  stile KORG M-serie / Roland Boutique
// ─────────────────────────────────────────────────────────────────────────────

// Font stack TR-909
const FONT = "'Oswald','Inter','Helvetica Neue',system-ui,sans-serif";
const MONO = "'Space Mono',monospace";

// Icon: vedi src/components/Icon.jsx (estratto per essere riusabile in App.jsx)

// ─────────────────────────────────────────────────────────────────────────────
//  COMPONENTI BASE
// ─────────────────────────────────────────────────────────────────────────────

// Sezione collassabile TR-909: header arancione quando aperto, smooth max-height animation
function Section({ icon, title, accent, children, defaultOpen = true, style, onOpen }) {
  const C = useTheme();
  const [open, setOpen] = useState(defaultOpen);
  const isDark = C.bg === "#1C1A18";
  const textureDot = isDark ? "rgba(255,255,255,0.035)" : "rgba(26,26,26,0.055)";
  return (
    <div style={{
      background: C.panel,
      border: "1px solid rgba(26,26,26,0.15)",
      borderRadius: 8,
      marginBottom: 8,
      overflow: "hidden",
      boxShadow: "0 2px 8px rgba(26,26,26,0.12), 0 1px 2px rgba(26,26,26,0.07)",
      ...style
    }}>
      {/* Header */}
      <button
        onClick={() => {
          if (!open) onOpen?.();
          setOpen(o => !o);
        }}
        style={{
          width: "100%", height: 52,
          display: "flex", alignItems: "center", gap: 10,
          background: open ? "#E8621A" : "transparent",
          border: "none",
          borderBottom: open ? "none" : "1px solid rgba(26,26,26,0.12)",
          padding: "0 14px",
          cursor: "pointer",
          transition: "background 0.2s",
        }}
      >
        <Icon name={icon} size={20} color={open ? "#F5F0E8" : C.text} />
        <span style={{
          flex: 1, textAlign: "left",
          fontFamily: FONT, fontWeight: 700, fontSize: 13,
          letterSpacing: "0.1em", textTransform: "uppercase",
          color: open ? "#F5F0E8" : C.text,
        }}>{title}</span>
        <Icon name={open ? "chevU" : "chevD"} size={16} color={open ? "#F5F0E8" : C.dim} />
      </button>
      {/* Content: smooth max-height animation */}
      <div style={{
        maxHeight: open ? "3000px" : "0px",
        overflow: "hidden",
        transition: "max-height 0.3s ease",
        background: C.panel,
      }}>
        <div style={{ padding: 16,
          backgroundImage: `radial-gradient(circle, ${textureDot} 1px, transparent 1px)`,
          backgroundSize: "5px 5px",
        }}>
          {children}
        </div>
      </div>
    </div>
  );
}

// Pulsante principale KORG-style
function Btn({ children, onClick, active, color, icon, iconSize = 14, style, disabled }) {
  const C = useTheme();
  const col = color || C.accent;
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      style={{
        display: "inline-flex", alignItems: "center", justifyContent: "center",
        gap: 5,
        background: active ? col : C.panel,
        color: active ? "#fff" : C.dimHi,
        border: `2px solid ${active ? col : C.line}`,
        borderRadius: 7,
        padding: "8px 12px",
        fontFamily: FONT, fontWeight: 700, fontSize: 12,
        letterSpacing: "0.1em", textTransform: "uppercase",
        cursor: disabled ? "not-allowed" : "pointer",
        transition: "all 0.12s",
        opacity: disabled ? 0.4 : 1,
        boxShadow: active
          ? `inset 0 1px 3px rgba(0,0,0,0.28), 0 0 10px ${col}55`
          : "inset 0 1px 0 rgba(255,255,255,0.45), inset 0 -1px 0 rgba(0,0,0,0.1), 0 1px 4px rgba(26,26,26,0.15)",
        ...style,
      }}
    >
      {icon && <Icon name={icon} size={iconSize} color={active ? "#fff" : C.dimHi} />}
      {children}
    </button>
  );
}

// Label + valore sotto (per display parametri)
function ParamLabel({ label, value, unit = "", style }) {
  const C = useTheme();
  return (
    <div style={{ display:"flex", flexDirection:"column", alignItems:"center", gap:1, ...style }}>
      <span style={{ fontFamily:FONT, fontWeight:700, fontSize:12, letterSpacing:"0.12em",
        textTransform:"uppercase", color:C.dim }}>{label}</span>
      {value !== undefined && (
        <span style={{ fontFamily:MONO, fontWeight:400, fontSize:11, color:C.text }}>
          {value}{unit}
        </span>
      )}
    </div>
  );
}

// Row flessibile
function Row({ children, gap = 8, style }) {
  return (
    <div style={{ display:"flex", flexWrap:"wrap", gap, alignItems:"flex-start", ...style }}>
      {children}
    </div>
  );
}

// Selettore forma d'onda con icone
const WAVES_STD = ["Sine","Triangle","Saw","Square","Pulse"];
const WAVES_WT  = ["Organ","Clavinet","Brass","Vocal_Aah","Vocal_Ooh","Bell","PWM","DigitalSaw","SoftSine"];
const WAVES     = [...WAVES_STD, ...WAVES_WT];

const WAVE_LABELS = {
  Sine:"Sine", Triangle:"Tri", Saw:"Saw", Square:"Sq", Pulse:"Pulse",
  Organ:"Organ", Clavinet:"Clav", Brass:"Brass",
  Vocal_Aah:"Voc-A", Vocal_Ooh:"Voc-O",
  Bell:"Bell", PWM:"PWM", DigitalSaw:"Digi", SoftSine:"Soft",
};

const WAVE_ICONS = {
  Sine:     <svg viewBox="0 0 30 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M2 8 C5 2 8 2 10 8 C12 14 15 14 17 8 C19 2 22 2 24 8 C26 14 29 14 30 10"/></svg>,
  Triangle: <svg viewBox="0 0 30 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><polyline points="2,12 8,3 15,12 22,3 28,12"/></svg>,
  Saw:      <svg viewBox="0 0 30 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><polyline points="2,12 10,3 10,12 18,3 18,12 26,3 26,12"/></svg>,
  Square:   <svg viewBox="0 0 30 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><polyline points="2,12 2,4 10,4 10,12 18,12 18,4 26,4 26,12"/></svg>,
  Pulse:    <svg viewBox="0 0 30 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><polyline points="2,12 2,4 7,4 7,12 18,12 18,4 22,4 22,12 30,12"/></svg>,
};

function WaveSelect({ value, onChange, label }) {
  const C = useTheme();
  const makeBtn = (w, compact) => (
    <button key={w} onClick={() => onChange(w)} title={w}
      style={{
        flex: compact ? "1 1 0" : 1,
        minWidth: compact ? 40 : 0,
        padding: compact ? "5px 2px" : "6px 2px",
        background: value===w ? C.accent : C.panel,
        color:       value===w ? "#fff" : C.dim,
        border:      `1.5px solid ${value===w ? C.accent : C.line}`,
        borderRadius: 5, cursor:"pointer",
        display:"flex", flexDirection:"column", alignItems:"center", gap: compact ? 1 : 3,
        transition:"all 0.1s",
      }}>
      {!compact && WAVE_ICONS[w] && (
        <span style={{ width:28, height:14, display:"block", color: value===w ? "#fff" : C.dimHi }}>
          {WAVE_ICONS[w]}
        </span>
      )}
      <span style={{ fontFamily:FONT, fontWeight:700,
        fontSize: compact ? 10 : 11,
        letterSpacing:"0.05em", textTransform:"uppercase", lineHeight:1.1 }}>
        {WAVE_LABELS[w] ?? w}
      </span>
    </button>
  );

  return (
    <div>
      <div style={{ fontFamily:FONT, fontWeight:700, fontSize:12, letterSpacing:"0.12em",
        textTransform:"uppercase", color:C.dim, marginBottom:5 }}>{label}</div>
      {/* Onde standard con icone */}
      <div style={{ display:"flex", gap:3 }}>
        {WAVES_STD.map(w => makeBtn(w, false))}
      </div>
      {/* Wavetable — testo compatto, 2 righe */}
      <div style={{ display:"flex", gap:3, flexWrap:"wrap", marginTop:3 }}>
        {WAVES_WT.map(w => makeBtn(w, true))}
      </div>
    </div>
  );
}

// Curva cubica bipolare per il drag del knob freqShiftAmount (stesso principio
// di ADSRLever.toPos/fromPos qui sotto, ma simmetrica attorno allo 0): i valori
// piccoli (vicino a 0 Hz, dove serve precisione per accordare le armoniche)
// occupano più corsa del drag, gli estremi (±1000Hz) si comprimono.
// SOLO per freqShiftAmount — nessun altro knob del synth usa questa curva.
const FS_SHIFT_MAX = 1000;
const fsShiftToPos   = (hz)  => Math.cbrt(Math.max(-1, Math.min(1, hz / FS_SHIFT_MAX)));
const fsShiftFromPos = (pos) => pos * pos * pos * FS_SHIFT_MAX;

// Curva cubica per i knob "CYCLE" dell'automazione ciclica: range utile
// 0.5-30s, ma pos=0 è uno stato OFF distinto (mai "quasi zero secondi").
// Stesso principio di fsShiftToPos/FromPos, qui monopolare (0..1 → 0.5..30s).
const CYCLE_MIN = 0.5, CYCLE_MAX = 30;
const cycleToPos   = (sec) => (sec ?? 0) <= 0 ? 0 : Math.cbrt(Math.min(1, (sec - CYCLE_MIN) / (CYCLE_MAX - CYCLE_MIN)));
const cycleFromPos = (pos) => pos <= 0.001 ? 0 : CYCLE_MIN + Math.pow(pos, 3) * (CYCLE_MAX - CYCLE_MIN);
const cycleFmt     = (pos) => { const s = cycleFromPos(pos); return s <= 0 ? "OFF" : s.toFixed(1) + "s"; };

// Levetta ADSR — Pointer Capture API, startV aggiornato ad ogni pointerdown
// compact=true → traccia 22px, font 10px (per riga singola a 7 levette)
function ADSRLever({ label, value, onChange, compact=false, max=1 }) {
  const C = useTheme();
  const trackH   = 80;
  const trackW   = compact ? 22 : 28;
  const thumbW   = compact ? 16 : 22;
  const thumbH   = compact ? 10 : 12;
  const fs       = compact ? 11 : 12;
  const startY   = useRef(0);
  const startPos = useRef(0); // posizione normalizzata 0-1 di partenza (dopo shaping inverso)
  const activeId = useRef(null);

  // Curva di risposta del drag: lineare se max<=1 (SUS/SU2/DC2 — comportamento
  // invariato), cubica se max>1 (ATK/HLD/DEC/REL estesi a 10s) — spalma i valori
  // piccoli (es. 0.05-0.2s) su più corsa del drag e comprime l'alto del range,
  // mantenendo precisione utile su tutta la gamma pur coprendo 0-10s.
  const toPos = (v) => {
    const t = Math.max(0, Math.min(1, v / max));
    return max > 1 ? Math.cbrt(t) : t;
  };
  const fromPos = (pos) => {
    const t = Math.max(0, Math.min(1, pos));
    return (max > 1 ? t * t * t : t) * max;
  };

  const onPointerDown = (e) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    activeId.current = e.pointerId;
    startY.current   = e.clientY;
    startPos.current = toPos(value);
  };

  const onPointerMove = (e) => {
    if (activeId.current === null) return;
    if (e.buttons === 0) { activeId.current = null; return; }
    const dy     = startY.current - e.clientY;
    const newPos = Math.max(0, Math.min(1, startPos.current + dy / trackH));
    onChange(fromPos(newPos));
  };

  const onPointerUp = (e) => {
    activeId.current = null;
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch(_) {}
  };

  // Normalizzazione visiva: usa la STESSA curva del drag (toPos), cubica quando
  // max > 1, così il cursore disegnato coincide con la posizione di trascinamento.
  // I valori audio non cambiano — solo la visualizzazione.
  const visualRatio = toPos(value);
  const thumbY = (1 - visualRatio) * (trackH - 16);

  return (
    <div style={{ display:"flex", flexDirection:"column", alignItems:"center", gap:3,
      userSelect:"none", touchAction:"none" }}>
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        style={{ position:"relative", width:trackW, height:trackH,
          background:C.sec, border:`1.5px solid ${C.line}`, borderRadius:14,
          cursor:"ns-resize",
          boxShadow:`inset 0 2px 5px rgba(0,0,0,0.2), inset 0 1px 0 rgba(255,255,255,0.12)` }}>
        <div style={{
          position:"absolute", bottom:8, left:"50%", transform:"translateX(-50%)",
          width:5, borderRadius:3,
          height:`${visualRatio * (trackH - 16)}px`,
          background:`linear-gradient(to top, ${C.accent}bb, ${C.accent})`,
        }}/>
        <div style={{
          position:"absolute", left:"50%", transform:"translate(-50%,-50%)",
          top: thumbY + 8,
          width:thumbW, height:thumbH,
          background:`linear-gradient(to bottom, ${C.accent}, ${C.accent}cc)`,
          borderRadius:6,
          boxShadow:`inset 0 1px 0 rgba(255,255,255,0.35), 0 0 8px ${C.accent}77, 0 2px 4px rgba(0,0,0,0.3)`,
          pointerEvents:"none",
        }}/>
      </div>
      <EditableValue
        value={value} min={0} max={max}
        onCommit={onChange}
        style={{ fontFamily:MONO, fontWeight:400, fontSize:fs, color:C.text }}
      />
      <span style={{ fontFamily:FONT, fontWeight:700, fontSize:fs,
        letterSpacing:"0.08em", textTransform:"uppercase", color:C.accent }}>{label}</span>
    </div>
  );
}

// Curva ADSR SVG — 6 stadi: Attack→Hold→Decay→Sustain→Decay2→Sustain2→Release
function ADSRCurve({ attack, decay, sustain, release, hold=0, decay2=0, sustain2=0, color, style }) {
  const C = useTheme();
  const W = 120, H = 44;
  const pad = 4;

  // Normalizza tutti i segmenti temporali in modo che la curva stia sempre nel viewBox.
  // Il plateau di sustain occupa sempre 14px fissi; il resto è diviso proporzionalmente.
  const hld_  = hold > 0.001 ? hold : 0;
  const d2_   = decay2 > 0.02 ? decay2 * 5 : 0;  // stessa scala dell'engine (×5s)
  const totalT = (attack + hld_ + decay + d2_ + release) || 0.01;
  const susPx  = 14;
  const S      = (W - 2 * pad - susPx) / totalT;

  const aEnd   = pad + attack * S;
  const hEnd   = aEnd + hld_ * S;
  const dEnd   = hEnd + decay * S;
  const d2End  = dEnd + d2_ * S;
  const susEnd = d2End + susPx;
  const rEnd_x = W - pad;

  const sY       = pad + (1 - sustain)  * (H - pad * 2);
  const s2Y      = pad + (1 - sustain2) * (H - pad * 2);
  const plateauY = d2_ > 0 ? s2Y : sY;

  const pts = [`M${pad},${H - pad}`, `L${aEnd.toFixed(1)},${pad}`];
  if (hld_ > 0.001) pts.push(`L${hEnd.toFixed(1)},${pad}`);
  pts.push(`L${dEnd.toFixed(1)},${sY.toFixed(1)}`);
  if (d2_ > 0) pts.push(`L${d2End.toFixed(1)},${s2Y.toFixed(1)}`);
  pts.push(`L${susEnd.toFixed(1)},${plateauY.toFixed(1)}`);
  pts.push(`L${rEnd_x},${H - pad}`);
  const d = pts.join(" ");

  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width:"100%", height:H, ...style }}>
      <path d={d} fill="none" stroke={color || C.accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
      <path d={d} fill={`${color || C.accent}18`} stroke="none"/>
    </svg>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
//  MODALE PRESET
// ─────────────────────────────────────────────────────────────────────────────
const CATEGORY_ORDER = [
  "PIANO & KEYS", "BASS", "STRINGS & PAD", "BRASS & WINDS",
  "LEAD", "GUITAR", "BELLS & MALLET", "FX & AMBIENT",
  "VIBRANIAM ORIGINALS", "ABSYNTH FX COLLECTION", "VIBRANIAM STRATOS", "NOVA DEEP SPACE", "NOVA ORCHESTRA",
];

// Categoria per ogni indice del FACTORY array (224 preset totali: 155 + 66 VIBRANIAM STRATOS + 3 NOVA DEMO)
const FACTORY_CATS = [
  ...Array(20).fill("LEAD"),                          // 0-19  LEADS
  ...Array(20).fill("STRINGS & PAD"),                  // 20-39 PADS
  ...Array(15).fill("BASS"),                           // 40-54 BASS
  ...Array(15).fill("PIANO & KEYS"),                   // 55-69 ORGANS+KEYS
  ...Array(4).fill("BELLS & MALLET"),                  // 70-73 VIBRAPHONE,MUSIC BOX,BELLS,MARIMBA
  "PIANO & KEYS",                                      // 74    DX7 E.PIANO
  ...Array(10).fill("STRINGS & PAD"),                  // 75-84 STRINGS
  ...Array(8).fill("BRASS & WINDS"),                   // 85-92 BRASS & WINDS
  "FX & AMBIENT","FX & AMBIENT","FX & AMBIENT","BELLS & MALLET", // 93-96 LASER,SPACESHIP,WORMHOLE,GLASS HARM
  ...Array(6).fill("FX & AMBIENT"),                    // 97-102 METAL HIT..WIND
  "STRINGS & PAD","STRINGS & PAD","STRINGS & PAD","LEAD",        // 103-106 JUNO106,PROPHET5,D50,OB6LEAD
  "STRINGS & PAD","STRINGS & PAD","PIANO & KEYS","STRINGS & PAD","LEAD","GUITAR", // 107-112
  "PIANO & KEYS","GUITAR","FX & AMBIENT","STRINGS & PAD","LEAD", // 113-117 MISC
  ...Array(3).fill("VIBRANIAM ORIGINALS"),             // 118-120 VIBRANIAM ORIGINALS
  ...Array(25).fill("ABSYNTH FX COLLECTION"),          // 121-145
  // Wavetable presets
  "PIANO & KEYS","PIANO & KEYS","PIANO & KEYS",        // 146-148 HAMMOND B3, CLAVINET FUNK, BELL PIANO
  "STRINGS & PAD","STRINGS & PAD","STRINGS & PAD",     // 149-151 VOCAL PAD AAH, BRASS ENSEMBLE, GHOST VOICES
  "FX & AMBIENT","FX & AMBIENT","FX & AMBIENT",        // 152-154 DIGITAL STORM, BELL TOWER WT, SOFT DREAMSCAPE
  ...Array(66).fill("VIBRANIAM STRATOS"),              // 155-220 VIBRANIAM STRATOS (6 gruppi x 11)
  ...Array(3).fill("VIBRANIAM ORIGINALS"),             // 221-223 NOVA DEEP DRIFT, NOVA GLIDE LEAD, NOVA TRIBAL ECHO (demo)
];

// ─────────────────────────────────────────────────────────────────────────────
//  Popup di benvenuto Founder — compare SOLO dopo un acquisto reale.
//  Il link esterno usa un <a target="_blank"> semplice, lo stesso pattern del
//  link Instagram in App.jsx: capacitor.config.json non definisce
//  server.allowNavigation, quindi il WebView passa ogni URL http(s) esterno al
//  browser di sistema via Intent.ACTION_VIEW. Nessun plugin nativo aggiuntivo.
// ─────────────────────────────────────────────────────────────────────────────
// FOUNDER_URL / FOUNDER_PASSWORD sono ora in config/founderArea.js: isolate per
// poterle ruotare o escludere da un commit senza toccare questo file. Non sono
// un segreto — finiscono comunque nel bundle, v. la nota in quel modulo.

function FounderWelcomeModal({ onClose }) {
  return (
    <div style={{
      position:"fixed", inset:0, background:"rgba(0,0,0,0.82)", zIndex:200,
      display:"flex", alignItems:"center", justifyContent:"center", padding:20,
    }} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={{
        width:"100%", maxWidth:360,
        background:"#E8621A",                       // arancio del brand
        border:"2px solid #FFB088", borderRadius:16,
        padding:"20px 18px 16px",
        boxShadow:"0 10px 40px rgba(0,0,0,0.6)",
        display:"flex", flexDirection:"column", gap:14,
      }}>
        <div style={{
          fontFamily:FONT, fontWeight:800, fontSize:17, lineHeight:1.25,
          letterSpacing:"0.06em", textTransform:"uppercase", color:"#fff",
        }}>
          SOON: BENEFIT FOR FOUNDERS
        </div>

        <div style={{ fontFamily:FONT, fontSize:14, lineHeight:1.5, color:"#fff" }}>
          Insert this password at{" "}
          <a href={FOUNDER_URL} target="_blank" rel="noopener noreferrer"
            style={{ color:"#fff", fontWeight:800, textDecoration:"underline", wordBreak:"break-all" }}>
            {FOUNDER_URL}
          </a>:
        </div>

        {/* Selezionabile: serve poterla copiare a mano */}
        <div style={{
          fontFamily:MONO, fontSize:15, fontWeight:700, color:"#fff",
          background:"rgba(0,0,0,0.28)", border:"1px solid rgba(255,255,255,0.35)",
          borderRadius:8, padding:"11px 12px", textAlign:"center",
          userSelect:"text", WebkitUserSelect:"text", wordBreak:"break-all",
        }}>
          {FOUNDER_PASSWORD}
        </div>

        <button onClick={onClose} style={{
          marginTop:2, width:"100%", padding:"11px 0",
          background:"#fff", border:"none", borderRadius:10, cursor:"pointer",
          fontFamily:FONT, fontWeight:800, fontSize:13,
          letterSpacing:"0.12em", textTransform:"uppercase", color:"#E8621A",
        }}>
          Got it
        </button>
      </div>
    </div>
  );
}

function PresetModal({ onSelect, onClose, userPresets = [], onLoadUser, onRenameUser, onDeleteUser, onSaveImported, onFounderPurchased, onRequestPurchase }) {
  const C = useTheme();
  const [search,      setSearch]      = useState("");
  const [renaming,    setRenaming]    = useState(null); // { id, val }
  const [openCats,    setOpenCats]    = useState({ [CATEGORY_ORDER[0]]: true });
  const [importError, setImportError] = useState("");
  const importFileRef = useRef(null);
  const [isPremium, setIsPremium] = useState(() => isPremiumUnlocked());

  // Non parte piu' un acquisto da qui: si apre il gate "Supporta il progetto",
  // che e' l'unico punto autorizzato a chiamare purchaseFounderPass(). Attesa
  // ed errori vivono dentro il gate, per questo `purchasing`/`purchaseError`
  // sono spariti da questo componente.
  const handleBuyFounderPass = () => {
    onRequestPurchase?.((result) => {
      setIsPremium(true);
      if (result.firstPurchase) onFounderPurchased?.();
    });
  };

  const filteredWithIdx = FACTORY
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => !search || p.name.toLowerCase().includes(search.toLowerCase()));

  const filteredUser = userPresets.filter(p =>
    !search || p.name.toLowerCase().includes(search.toLowerCase())
  );

  const confirmRename = () => {
    if (!renaming) return;
    onRenameUser?.(renaming.id, renaming.val);
    setRenaming(null);
  };

  const showUserSection = filteredUser.length > 0 || (!search && userPresets.length === 0);

  const grouped = {};
  FACTORY.forEach((p, i) => {
    const cat = NOVA2_CATEGORY[p.name] ?? FACTORY_CATS[i] ?? "FX & AMBIENT";
    if (!grouped[cat]) grouped[cat] = [];
    grouped[cat].push({ p, i });
  });

  const toggleCat = (cat) => setOpenCats(prev => ({ ...prev, [cat]: !prev[cat] }));

  return (
    <div style={{
      position:"fixed", inset:0, background:"rgba(0,0,0,0.85)", zIndex:100,
      display:"flex", alignItems:"flex-end", justifyContent:"center",
    }} onClick={e => { if(e.target===e.currentTarget) onClose(); }}>
      <div style={{
        width:"100%", maxWidth:480, height:"70vh",
        background:C.panel, border:`1px solid ${C.lineHi}`,
        borderRadius:"18px 18px 0 0",
        display:"flex", flexDirection:"column",
      }}>
        {/* Header */}
        <div style={{ padding:"14px 16px 10px", borderBottom:`1px solid ${C.line}`,
          display:"flex", alignItems:"center", gap:10 }}>
          <Icon name="preset" size={20} color={C.teal}/>
          <span style={{ flex:1, fontFamily:FONT, fontWeight:800, fontSize:14,
            letterSpacing:"0.1em", textTransform:"uppercase", color:C.teal }}>PRESET</span>
          <button onClick={onClose} style={{ background:"none", border:"none",
            color:C.dim, fontSize:22, cursor:"pointer", lineHeight:1 }}>✕</button>
        </div>
        {/* Search */}
        <div style={{ padding:"8px 16px" }}>
          <input
            placeholder="🔍  CERCA PRESET..."
            value={search} onChange={e => setSearch(e.target.value)}
            style={{
              width:"100%", background:C.sec, border:`1.5px solid ${C.line}`,
              borderRadius:8, padding:"10px 14px",
              fontFamily:FONT, fontWeight:600, fontSize:13,
              color:C.text, outline:"none",
              letterSpacing:"0.06em", textTransform:"uppercase",
            }}
          />
        </div>
        {/* Lista */}
        <div style={{ flex:1, overflowY:"auto", padding:"0 8px 16px" }}>

          {/* ── I MIEI PRESET ── */}
          {showUserSection && (
            <div style={{ padding:"8px 8px 4px", display:"flex", alignItems:"center", gap:8 }}>
              <span style={{ fontFamily:FONT, fontWeight:800, fontSize:12,
                letterSpacing:"0.14em", textTransform:"uppercase", color:C.teal }}>
                I MIEI PRESET
              </span>
              <span style={{ fontFamily:FONT, fontSize:12, color:C.dim }}>
                ({userPresets.length})
              </span>
            </div>
          )}

          {filteredUser.map(up => (
            <div key={up.id} style={{
              display:"flex", alignItems:"center", gap:5,
              borderBottom:`1px solid ${C.line}`, padding:"7px 4px",
              minHeight:44,
            }}>
              {renaming?.id === up.id ? (
                <>
                  <input
                    autoFocus
                    value={renaming.val}
                    onChange={e => setRenaming({ ...renaming, val: e.target.value })}
                    onKeyDown={e => {
                      if (e.key === "Enter") confirmRename();
                      if (e.key === "Escape") setRenaming(null);
                    }}
                    style={{
                      flex:1, background:C.sec, border:`1.5px solid ${C.teal}`,
                      borderRadius:6, padding:"7px 10px",
                      fontFamily:FONT, fontWeight:700, fontSize:12,
                      color:C.text, outline:"none", letterSpacing:"0.04em",
                    }}
                  />
                  <button onClick={confirmRename} style={{
                    flexShrink:0, background:`${C.teal}22`, border:`1.5px solid ${C.teal}`,
                    borderRadius:6, padding:"7px 10px",
                    fontFamily:FONT, fontWeight:800, fontSize:14, color:C.teal, cursor:"pointer",
                  }}>✓</button>
                  <button onClick={() => setRenaming(null)} style={{
                    flexShrink:0, background:"none", border:"none",
                    color:C.dim, fontSize:20, cursor:"pointer", lineHeight:1, padding:"0 4px",
                  }}>✕</button>
                </>
              ) : (
                <>
                  {/* Star badge */}
                  <span style={{
                    flexShrink:0, width:28, height:28, borderRadius:6,
                    background:`${C.teal}18`, border:`1px solid ${C.teal}44`,
                    display:"flex", alignItems:"center", justifyContent:"center",
                    fontSize:13,
                  }}>★</span>
                  {/* Name — click to load */}
                  <button onClick={() => { onLoadUser?.(up); onClose(); }}
                    style={{
                      flex:1, textAlign:"left", background:"none", border:"none",
                      cursor:"pointer", padding:"0 4px",
                      fontFamily:FONT, fontWeight:700, fontSize:13,
                      letterSpacing:"0.06em", textTransform:"uppercase", color:C.text,
                    }}>
                    {up.name}
                  </button>
                  {/* Rename */}
                  <button
                    onClick={() => setRenaming({ id: up.id, val: up.name })}
                    title="Rinomina"
                    style={{
                      flexShrink:0, background:"none", border:`1px solid ${C.line}`,
                      borderRadius:6, width:30, height:30,
                      display:"flex", alignItems:"center", justifyContent:"center",
                      cursor:"pointer",
                    }}>
                    <svg viewBox="0 0 16 16" fill="none" stroke={C.dim} strokeWidth="1.6"
                      strokeLinecap="round" width={13} height={13}>
                      <path d="M11 2l3 3-8 8H3v-3z"/>
                      <path d="M9 4l3 3"/>
                    </svg>
                  </button>
                  {/* Export */}
                  <button
                    onClick={() => exportPreset(up).catch(err => setImportError(err.message))}
                    title="Esporta .json"
                    style={{
                      flexShrink:0, background:"none", border:`1px solid ${C.line}`,
                      borderRadius:6, width:30, height:30,
                      display:"flex", alignItems:"center", justifyContent:"center",
                      cursor:"pointer",
                      fontFamily:FONT, fontSize:14, fontWeight:700, color:C.teal, lineHeight:1,
                    }}>↓</button>
                  {/* Delete */}
                  <button
                    onClick={() => onDeleteUser?.(up.id)}
                    title="Elimina"
                    style={{
                      flexShrink:0, background:"none", border:`1px solid ${C.line}`,
                      borderRadius:6, width:30, height:30,
                      display:"flex", alignItems:"center", justifyContent:"center",
                      cursor:"pointer", color:C.red,
                      fontFamily:FONT, fontSize:18, fontWeight:700, lineHeight:1,
                    }}>×</button>
                </>
              )}
            </div>
          ))}

          {!search && userPresets.length === 0 && (
            <div style={{ padding:"6px 10px 12px",
              fontFamily:FONT, fontSize:12, color:C.dim, letterSpacing:"0.04em",
              fontStyle:"italic" }}>
              Nessun preset salvato — usa il bottone SAVE nel pannello.
            </div>
          )}

          {/* Import / error */}
          {!search && (
            <div style={{ padding:"4px 4px 8px", display:"flex", flexDirection:"column", gap:6 }}>
              <input
                ref={importFileRef}
                type="file"
                accept=".novap,.json"
                style={{ display:"none" }}
                onChange={async e => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  e.target.value = "";
                  try {
                    const preset = await importPreset(file);
                    // Applicato al motore SEMPRE (udibile subito); il limite
                    // 10/100 riguarda solo il salvataggio in lista per dopo.
                    const saved = onSaveImported?.(preset);
                    if (saved === false) {
                      setImportError(canSavePreset().reason);
                    } else {
                      setImportError("");
                      onClose();
                    }
                  } catch(err) {
                    setImportError(err.message);
                  }
                }}
              />
              <button
                onClick={() => importFileRef.current?.click()}
                style={{
                  width:"100%", background:`${C.teal}14`, border:`1.5px dashed ${C.teal}66`,
                  borderRadius:8, padding:"9px 12px", cursor:"pointer",
                  fontFamily:FONT, fontWeight:700, fontSize:12, letterSpacing:"0.1em",
                  textTransform:"uppercase", color:C.teal,
                }}>
                ↑ IMPORTA PRESET (.json)
              </button>
              {importError && (
                <div style={{ display:"flex", flexDirection:"column", gap:4 }}>
                  <div style={{
                    padding:"8px 12px", borderRadius:8,
                    background:"rgba(232,98,26,0.08)", border:"1px solid rgba(232,98,26,0.3)",
                    fontFamily:FONT, fontSize:11, color:"#E8621A", letterSpacing:"0.04em",
                  }}>{importError}</div>
                  <button onClick={handleBuyFounderPass} style={{
                    background:"none", border:`1px solid rgba(232,98,26,0.4)`,
                    borderRadius:6, padding:"6px 12px", cursor:"pointer",
                    fontFamily:FONT, fontWeight:700, fontSize:11, color:"#E8621A",
                    letterSpacing:"0.08em", textTransform:"uppercase",
                  }}>SCOPRI PREMIUM</button>
                </div>
              )}
            </div>
          )}

          {/* ── FACTORY ── */}
          <div style={{
            padding:"8px 8px 4px", display:"flex", alignItems:"center", gap:8,
            borderTop: (filteredUser.length > 0 || (!search && userPresets.length === 0)) ? `1px solid ${C.line}` : "none",
            marginTop: (filteredUser.length > 0 || (!search && userPresets.length === 0)) ? 6 : 0,
          }}>
            <span style={{ fontFamily:FONT, fontWeight:800, fontSize:12,
              letterSpacing:"0.14em", textTransform:"uppercase", color:C.accent }}>
              FACTORY PRESET
            </span>
            <span style={{ fontFamily:FONT, fontSize:12, color:C.dim }}>
              ({filteredWithIdx.length})
            </span>
          </div>

          {search ? (
            /* Ricerca attiva → lista piatta */
            filteredWithIdx.map(({ p, i }) => (
              <button key={i} onClick={() => { onSelect(p); onClose(); }}
                style={{
                  width:"100%", display:"flex", alignItems:"center", gap:10,
                  background:"none", border:"none",
                  borderBottom:`1px solid ${C.line}`,
                  padding:"12px 10px", cursor:"pointer",
                  transition:"background 0.1s",
                }}
                onMouseEnter={e => e.currentTarget.style.background = C.sec}
                onMouseLeave={e => e.currentTarget.style.background = "none"}
              >
                <span style={{ width:28, height:28, borderRadius:6,
                  background:`${C.accent}22`, border:`1px solid ${C.accent}44`,
                  display:"flex", alignItems:"center", justifyContent:"center",
                  fontFamily:FONT, fontWeight:800, fontSize:12, color:C.accent, flexShrink:0 }}>
                  ✦
                </span>
                <span style={{ flex:1, textAlign:"left",
                  fontFamily:FONT, fontWeight:700, fontSize:13,
                  letterSpacing:"0.06em", textTransform:"uppercase", color:C.text }}>
                  {p.name}
                </span>
                <span style={{ fontFamily:FONT, fontWeight:600, fontSize:11,
                  color:C.dim, letterSpacing:"0.04em" }}>
                  {NOVA2_CATEGORY[p.name] ?? FACTORY_CATS[i] ?? ""}
                </span>
              </button>
            ))
          ) : (
            /* Nessuna ricerca → accordion per categoria */
            CATEGORY_ORDER.map(cat => {
              const items = grouped[cat];
              if (!items || items.length === 0) return null;
              const isOpen = !!openCats[cat];
              return (
                <div key={cat}>
                  <button
                    onClick={() => toggleCat(cat)}
                    style={{
                      width:"100%", display:"flex", alignItems:"center", gap:8,
                      background: isOpen ? `${C.accent}14` : "none",
                      border:"none", borderBottom:`1px solid ${C.line}`,
                      padding:"10px 10px", cursor:"pointer",
                    }}
                  >
                    <span style={{
                      fontFamily:FONT, fontWeight:800, fontSize:11,
                      letterSpacing:"0.14em", textTransform:"uppercase",
                      color:C.accent, flex:1, textAlign:"left",
                    }}>{cat}</span>
                    <span style={{ fontFamily:FONT, fontSize:11, color:C.dim }}>
                      {items.length}
                    </span>
                    <span style={{ color:C.dim, fontSize:12, marginLeft:4, lineHeight:1 }}>
                      {isOpen ? "▲" : "▼"}
                    </span>
                  </button>
                  {isOpen && items.map(({ p, i }) => (
                    <button key={i} onClick={() => { onSelect(p); onClose(); }}
                      style={{
                        width:"100%", display:"flex", alignItems:"center", gap:10,
                        background:"none", border:"none",
                        borderBottom:`1px solid ${C.line}`,
                        padding:"11px 10px 11px 20px", cursor:"pointer",
                        transition:"background 0.1s",
                      }}
                      onMouseEnter={e => e.currentTarget.style.background = C.sec}
                      onMouseLeave={e => e.currentTarget.style.background = "none"}
                    >
                      <span style={{ width:26, height:26, borderRadius:5,
                        background:`${C.accent}22`, border:`1px solid ${C.accent}44`,
                        display:"flex", alignItems:"center", justifyContent:"center",
                        fontFamily:FONT, fontWeight:800, fontSize:10, color:C.accent, flexShrink:0 }}>
                        {(i+1).toString().padStart(3,"0")}
                      </span>
                      <span style={{ flex:1, textAlign:"left",
                        fontFamily:FONT, fontWeight:700, fontSize:13,
                        letterSpacing:"0.06em", textTransform:"uppercase", color:C.text }}>
                        {p.name}
                      </span>
                    </button>
                  ))}
                </div>
              );
            })
          )}

          {/* ── PREMIUM ── */}
          {!search && (
            <div style={{ marginTop:8 }}>
              {/* Header sezione PREMIUM */}
              <div style={{
                padding:"10px 10px 8px",
                background: isPremium ? `${C.accent}14` : "rgba(26,26,26,0.06)",
                borderTop:`1px solid ${C.line}`,
                borderRadius:"8px 8px 0 0",
                display:"flex", alignItems:"center", gap:8,
              }}>
                <span style={{ fontSize:16 }}>{isPremium ? "⭐" : "🔒"}</span>
                <span style={{
                  fontFamily:FONT, fontWeight:800, fontSize:11,
                  letterSpacing:"0.14em", textTransform:"uppercase",
                  color: isPremium ? C.accent : C.dim, flex:1,
                }}>
                  PREMIUM — {FACTORY_PREMIUM.length} PRESET AGGIUNTIVI
                </span>
              </div>
              {/* Descrizione + bottone (solo se non premium) */}
              {!isPremium && (
                <div style={{
                  padding:"10px 12px 12px",
                  background:"rgba(26,26,26,0.04)",
                  borderBottom:`1px solid ${C.line}`,
                }}>
                  <p style={{
                    fontFamily:FONT, fontSize:12, color:C.dim,
                    letterSpacing:"0.04em", margin:"0 0 10px 0", lineHeight:1.5,
                  }}>
                    Sblocca la collezione completa con NOVA SYNTH PREMIUM
                  </p>
                  <button onClick={handleBuyFounderPass} style={{
                    background:C.accent, border:"none", borderRadius:8,
                    padding:"9px 20px", cursor:"pointer",
                    fontFamily:FONT, fontWeight:800, fontSize:12,
                    letterSpacing:"0.1em", textTransform:"uppercase",
                    color:"#F5F0E8",
                  }}>
                    SCOPRI PREMIUM
                  </button>
                </div>
              )}
              {/* Lista preset premium */}
              {FACTORY_PREMIUM.map((p, idx) => isPremium ? (
                <button key={idx} onClick={() => { onSelect(p); onClose(); }}
                  style={{
                    width:"100%", display:"flex", alignItems:"center", gap:10,
                    background:"none", border:"none",
                    borderBottom:`1px solid ${C.line}`,
                    padding:"11px 10px 11px 20px", cursor:"pointer",
                    transition:"background 0.1s",
                  }}
                  onMouseEnter={e => e.currentTarget.style.background = C.sec}
                  onMouseLeave={e => e.currentTarget.style.background = "none"}
                >
                  <span style={{ width:26, height:26, borderRadius:5,
                    background:`${C.accent}22`, border:`1px solid ${C.accent}44`,
                    display:"flex", alignItems:"center", justifyContent:"center",
                    fontFamily:FONT, fontWeight:800, fontSize:10, color:C.accent, flexShrink:0 }}>
                    ⭐
                  </span>
                  <span style={{ flex:1, textAlign:"left",
                    fontFamily:FONT, fontWeight:700, fontSize:13,
                    letterSpacing:"0.06em", textTransform:"uppercase", color:C.text }}>
                    {p.name}
                  </span>
                </button>
              ) : (
                <div key={idx} style={{
                  width:"100%", display:"flex", alignItems:"center", gap:10,
                  borderBottom:`1px solid ${C.line}`,
                  padding:"11px 10px 11px 20px",
                  opacity:0.5,
                }}>
                  <span style={{ fontSize:13, flexShrink:0 }}>🔒</span>
                  <span style={{
                    flex:1, textAlign:"left",
                    fontFamily:FONT, fontWeight:700, fontSize:13,
                    letterSpacing:"0.06em", textTransform:"uppercase", color:C.dim,
                  }}>
                    {p.name}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
//  FM RATIO SELECTOR  — rotary switch stepped stile synth vintage
// ─────────────────────────────────────────────────────────────────────────────
const FM_RATIO_STEPS = [0.5, 1.0, 1.5, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0];

function FMRatioSelector({ value, onChange, color = "#886600", sz = 60 }) {
  const C = useTheme();
  const snapIdx = FM_RATIO_STEPS.reduce((best, v, i) =>
    Math.abs(v - value) < Math.abs(FM_RATIO_STEPS[best] - value) ? i : best, 0);

  const drag   = useRef(null);
  const cbRef  = useRef(onChange); cbRef.current = onChange;
  const idxRef = useRef(snapIdx);  idxRef.current = snapIdx;

  const N         = FM_RATIO_STEPS.length;  // 10
  const START_DEG = -135;
  const TOTAL_DEG = 270;
  const stepDeg   = TOTAL_DEG / (N - 1);    // 30° per step

  const cx = sz / 2, cy = sz / 2;
  const rBody  = sz / 2 - 6;   // corpo manopola
  const rTick1 = rBody + 1;    // base tick
  const rTick2 = rBody + 7;    // punta tick (fuori corpo)
  const rDot   = rBody + 9;    // punto selezionato

  const curDeg = (START_DEG + snapIdx * stepDeg) * Math.PI / 180;
  const pxEnd  = cx + (rBody - 6) * Math.cos(curDeg);
  const pyEnd  = cy + (rBody - 6) * Math.sin(curDeg);

  useEffect(() => {
    const move = (e) => {
      if (!drag.current) return;
      e.preventDefault();
      const y = e.touches ? e.touches[0].clientY : e.clientY;
      const dy = drag.current.y - y;
      const newIdx = Math.max(0, Math.min(N - 1,
        drag.current.idx + Math.round(dy / 14)));
      if (newIdx !== idxRef.current) {
        cbRef.current(FM_RATIO_STEPS[newIdx]);
      }
    };
    const up = () => { drag.current = null; };
    window.addEventListener("mousemove",  move);
    window.addEventListener("mouseup",    up);
    window.addEventListener("touchmove",  move, { passive: false });
    window.addEventListener("touchend",   up);
    return () => {
      window.removeEventListener("mousemove",  move);
      window.removeEventListener("mouseup",    up);
      window.removeEventListener("touchmove",  move);
      window.removeEventListener("touchend",   up);
    };
  }, []);

  const onStart = (e) => {
    e.preventDefault();
    const y = e.touches ? e.touches[0].clientY : e.clientY;
    drag.current = { y, idx: idxRef.current };
  };

  // Click sinistro = step ─1, destro = step +1
  const onContextMenu = (e) => {
    e.preventDefault();
    const newIdx = Math.max(0, idxRef.current - 1);
    cbRef.current(FM_RATIO_STEPS[newIdx]);
  };
  const onClick = (e) => {
    if (drag.current !== null) return;
    const newIdx = Math.min(N - 1, idxRef.current + 1);
    cbRef.current(FM_RATIO_STEPS[newIdx]);
  };

  return (
    <div style={{ display:"flex", flexDirection:"column", alignItems:"center",
      width: sz + 12, gap: 2, flexShrink: 0 }}>
      <svg width={sz} height={sz}
        onMouseDown={onStart} onTouchStart={onStart}
        onClick={onClick} onContextMenu={onContextMenu}
        style={{ cursor:"ew-resize", userSelect:"none", touchAction:"none" }}
      >
        {/* Corpo manopola TR-909: charcoal */}
        <circle cx={cx} cy={cy} r={rBody} fill="#1A1A1A" stroke="rgba(26,26,26,0.3)" strokeWidth={1.5}/>

        {/* Tick marks per ogni passo */}
        {FM_RATIO_STEPS.map((v, i) => {
          const rad    = (START_DEG + i * stepDeg) * Math.PI / 180;
          const isSel  = i === snapIdx;
          const isMaj  = v === 1.0 || v === 2.0 || v === 4.0 || v === 8.0;
          const r1     = rTick1;
          const r2     = isSel ? rTick2 + 2 : isMaj ? rTick2 + 1 : rTick2;
          return (
            <line key={i}
              x1={cx + r1 * Math.cos(rad)} y1={cy + r1 * Math.sin(rad)}
              x2={cx + r2 * Math.cos(rad)} y2={cy + r2 * Math.sin(rad)}
              stroke={isSel ? color : isMaj ? C.lineHi : C.line}
              strokeWidth={isSel ? 2.5 : isMaj ? 1.5 : 1}
              strokeLinecap="round"
            />
          );
        })}

        {/* Dot posizione selezionata */}
        <circle
          cx={cx + rDot * Math.cos(curDeg)}
          cy={cy + rDot * Math.sin(curDeg)}
          r={3.5} fill={color}
        />

        {/* Indicatore (linea dal centro) */}
        <line
          x1={cx} y1={cy} x2={pxEnd} y2={pyEnd}
          stroke={color} strokeWidth={2.5} strokeLinecap="round"
        />

        {/* Hub centrale */}
        <circle cx={cx} cy={cy} r={sz * 0.13} fill="#2A2520" stroke="rgba(26,26,26,0.4)" strokeWidth={1}/>
      </svg>

      <div style={{ color:C.text, fontSize:11, fontWeight:600,
        letterSpacing:"0.08em", fontFamily:FONT, textTransform:"uppercase",
        textAlign:"center", lineHeight:1 }}>RATIO</div>
      <div style={{ color, fontSize:11, fontWeight:400,
        fontFamily:MONO, textAlign:"center" }}>
        {FM_RATIO_STEPS[snapIdx].toFixed(1)}×
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
//  SYNTH PANEL  (componente principale)
// ─────────────────────────────────────────────────────────────────────────────
// ── OscBlock: componente standalone (NON dentro SynthPanel, altrimenti React
//    lo ricrea ad ogni render e le levette perdono lo stato del drag) ──────────
function OscBlock({ s, setParam, n, label, waveKey, mixKey, detuneKey, panKey, activeKey,
  atkK, hldK, decK, susK, dc2K, su2K, relK, color }) {
  const C = useTheme();
  const active = s[activeKey] !== false;
  const col = color;
  const p = (key) => (val) => setParam(key, val);

  return (
    <div style={{
      background: C.panel, border:`1.5px solid ${active ? col+"66" : C.line}`,
      borderRadius:10, padding:"12px", marginBottom:8, opacity: active ? 1 : 0.55,
      transition:"opacity 0.15s, border-color 0.15s",
    }}>
      {/* Header OSC */}
      <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:10 }}>
        <Icon name="osc" size={18} color={col}/>
        <span style={{ flex:1, fontFamily:FONT, fontWeight:800, fontSize:13,
          letterSpacing:"0.12em", textTransform:"uppercase", color:col }}>
          {label}
        </span>
        <button onClick={() => setParam(activeKey, !active)}
          style={{
            display:"flex", alignItems:"center", gap:4,
            background: active ? col+"22" : C.sec,
            border:`1.5px solid ${active ? col : C.line}`,
            borderRadius:6, padding:"5px 10px", cursor:"pointer",
            fontFamily:FONT, fontWeight:700, fontSize:12,
            letterSpacing:"0.1em", textTransform:"uppercase",
            color: active ? col : C.dim, transition:"all 0.12s",
          }}>
          <Icon name="power" size={12} color={active ? col : C.dim}/>
          {active ? "ON" : "OFF"}
        </button>
      </div>

      <WaveSelect value={s[waveKey] ?? "Saw"} onChange={p(waveKey)} label="FORMA D'ONDA"/>

      <Row gap={6} style={{ marginTop:10 }}>
        <div style={{ flex:1 }}>
          <Knob label="MIX" value={s[mixKey] ?? 0.85} min={0} max={1}
            onChange={p(mixKey)} sz={48} color={col}/>
        </div>
        {detuneKey && (
          <div style={{ flex:1 }}>
            <Knob label="DETUNE" value={s[detuneKey] ?? 0} min={-1} max={1}
              onChange={p(detuneKey)} sz={48} color={col}/>
          </div>
        )}
        {panKey && (
          <div style={{ flex:1 }}>
            <Knob label="PAN" value={s[panKey] ?? 0} min={-1} max={1}
              onChange={p(panKey)} sz={48} color={col}/>
          </div>
        )}
      </Row>

      {/* FX per-oscillatore: FILTER · DRIVE · CHORUS */}
      <Row gap={4} style={{ marginTop:8, justifyContent:"space-around" }}>
        <Knob label="FILTER" value={s[`osc${n}FilterFreq`] ?? 0} min={0} max={1}
          onChange={p(`osc${n}FilterFreq`)} sz={40} color={col}/>
        <Knob label="DRIVE"  value={s[`osc${n}Drive`]       ?? 0} min={0} max={1}
          onChange={p(`osc${n}Drive`)}       sz={40} color={col}/>
        <Knob label="CHR"    value={s[`osc${n}ChorusDepth`] ?? 0} min={0} max={1}
          onChange={p(`osc${n}ChorusDepth`)} sz={40} color={col}/>
      </Row>

      <div style={{ marginTop:12, background:C.sec, borderRadius:8, padding:"10px 10px 6px" }}>
        <div style={{ display:"flex", alignItems:"center", gap:6, marginBottom:8 }}>
          <Icon name="adsr" size={14} color={col}/>
          <span style={{ fontFamily:FONT, fontWeight:700, fontSize:12,
            letterSpacing:"0.12em", textTransform:"uppercase", color:C.dim }}>ENVELOPE</span>
        </div>
        <ADSRCurve
          attack={s[atkK] ?? s.attack ?? 0.03}
          decay={s[decK]  ?? s.decay  ?? 0.12}
          sustain={s[susK]?? s.sustain ?? 0.8}
          release={s[relK]?? s.release ?? 0.35}
          hold={s[hldK] ?? 0}
          decay2={s[dc2K] ?? 0}
          sustain2={s[su2K] ?? 0}
          color={col} style={{ marginBottom:8 }}
        />
        <div style={{ display:"flex", gap:5, justifyContent:"center", flexWrap:"nowrap" }}>
          {(() => {
            const levers = [
              { k:atkK, label:"ATK", def: s.attack  ?? 0.03, max:10 },
              { k:hldK, label:"HLD", def: 0,                 max:10 },
              { k:decK, label:"DEC", def: s.decay   ?? 0.12, max:10 },
              { k:susK, label:"SUS", def: s.sustain ?? 0.8  },
              { k:dc2K, label:"DC2", def: 0 },
              { k:su2K, label:"SU2", def: 0 },
              { k:relK, label:"REL", def: s.release ?? 0.35, max:10 },
            ];
            return levers.map(({ k, label, def, max }) => (
              <ADSRLever key={label} label={label} compact
                value={s[k] ?? def}
                onChange={p(k)}
                max={max ?? 1}
              />
            ));
          })()}
        </div>
      </div>
    </div>
  );
}

export default function SynthPanel({ synth, setParam, loadPreset, analyser,
  presetName, setPresetName,
  setArpParam, arpState, bpm = 120, performanceMode = "STANDARD", setPerformanceMode,
  onVocoderOpen }) {
  const C = useTheme();
  const s = synth || DEFAULTS;
  const p = (key) => (val) => setParam(key, val);

  const [showPreset, setShowPreset] = useState(false);
  const [saveSlot, setSaveSlot] = useState(0);

  // ── Arpeggiator state — sollevato in App.jsx (arpState, non va nel preset
  // synth): deve sopravvivere ad AudioEngine.switchBufferMode(), che ricrea
  // l'Arpeggiator da zero e lo ripopola proprio da questo stato condiviso.
  const { enabled: arpEnabled = false, mode: arpMode = "UP", rate: arpRate = "1/8",
    octaves: arpOctaves = 1, gate: arpGate = 0.8, swing: arpSwing = 0,
    velocity: arpVel = 0.8 } = arpState ?? {};

  const setArp = (key, value) => setArpParam?.(key, value);

  // Rate LFO/Tremolo agganciati al BPM globale (stessa fonte di TAP tempo):
  // ricalcola l'Hz ad ogni cambio di bpm/divisione mentre SYNC è attivo.
  useEffect(() => {
    if (!s.lfoRateSync) return;
    const hz = syncedRateHz(bpm, s.lfoRateSyncDiv ?? "1/8");
    if (hz !== s.lfoRate) setParam("lfoRate", hz);
  }, [bpm, s.lfoRateSync, s.lfoRateSyncDiv]);

  useEffect(() => {
    if (!s.tremoloRateSync) return;
    const hz = syncedRateHz(bpm, s.tremoloRateSyncDiv ?? "1/8");
    if (hz !== s.tremoloRate) setParam("tremoloRate", hz);
  }, [bpm, s.tremoloRateSync, s.tremoloRateSyncDiv]);

  const toggleArp = () => {
    const next = !arpEnabled;
    setArp("enabled", next);
    if (next) setArp("bpm", bpm);
  };

  // ── Vocoder (locale, non va nel preset synth) ────────────────────────────
  // Motore già esistente in VocoderEngine.js, esposto su window.__novaVocoder
  // da AudioEngine.init(). Nessuno stato/prop dedicato: pilotiamo il motore
  // via il suo hook di test da console, come per l'arpeggiatore lo stato UI
  // resta locale al pannello.
  const [vocEnabled, setVocEnabled] = useState(false);
  const [vocMix,     setVocMix]     = useState(0.5);

  const toggleVocoder = () => {
    const next = !vocEnabled;
    setVocEnabled(next);
    window.__novaVocoder?.setVocoderEnabled(next);
  };
  const handleVocMix = (v) => {
    setVocMix(v);
    window.__novaVocoder?.setVocoderMix(v);
  };

  // ── Vocoder DEBUG (temporaneo) — legge lo stato reale del motore ogni
  // 300ms per verificare a vista se enabled/mix/modulator/carrier sono
  // davvero sincronizzati con l'engine. Solo letture di proprietà, nessun
  // nodo audio toccato: zero impatto su audio/performance.
  const [vocDebug, setVocDebug] = useState({ enabled:false, mix:0, mod:false, car:false });
  useEffect(() => {
    const id = setInterval(() => {
      const v = window.__novaVocoder;
      if (!v) return;
      setVocDebug({
        enabled: v.isVocoderEnabled?.() ?? false,
        mix:     v.getVocoderMix?.() ?? 0,
        mod:     !!v._connectedModulator,
        car:     !!v._connectedCarrier,
      });
    }, 300);
    return () => clearInterval(id);
  }, []);

  // Named user presets
  const [userPresets, setUserPresets] = useState(() => getUserNamedPresets());
  const [showSave,    setShowSave]    = useState(false);
  const [saveIntent,  setSaveIntent]  = useState("save"); // "save" | "export" — quale azione conferma il form inline
  const [saveName,    setSaveName]    = useState("");
  const [saveError,   setSaveError]   = useState("");
  const saveInputRef = useRef(null);

  // Gate "Supporta il progetto": informativa obbligatoria prima del pagamento.
  // Lo stato vive qui per lo stesso motivo del popup di benvenuto qui sotto —
  // l'acquisto puo' partire da piu' punti e un solo modal li serve tutti.
  // `onResult` e' la continuazione del chiamante, eseguita ad acquisto riuscito.
  const [supportGate, setSupportGate] = useState(null); // null | { onResult }
  const openSupportGate = useCallback((onResult) => setSupportGate({ onResult }), []);

  // Popup di benvenuto Founder. Lo stato vive qui perché l'acquisto può partire
  // da due punti diversi (il bottone dentro PresetModal e quello del form di
  // salvataggio): un solo modal serve entrambi. Il flag su localStorage viene
  // segnato nel momento in cui si decide di mostrarlo, così non può ricomparire
  // se Play Store dovesse risolvere un acquisto già posseduto.
  const [showFounderWelcome, setShowFounderWelcome] = useState(false);
  const openFounderWelcome = useCallback(() => {
    if (!shouldShowFounderWelcome()) return;
    markFounderWelcomeShown();
    setShowFounderWelcome(true);
  }, []);

  const handleBuyFounderPassFromSave = () => {
    openSupportGate((result) => {
      setSaveError("");
      if (result.firstPurchase) openFounderWelcome();
    });
  };

  const handleSavePreset = () => {
    const name = saveName.trim() || "MY PRESET";
    try {
      saveUserNamedPreset(name, synth);
      setUserPresets(getUserNamedPresets());
      setSaveName("");
      setShowSave(false);
      setSaveError("");
    } catch(e) {
      setSaveError(e.message);
    }
  };

  // Esporta lo stato LIVE (quello che si sta ascoltando in questo momento,
  // salvato o no) come file .json — nessun limite 10/100: è un file, non
  // uno slot locale, quindi non passa da canSavePreset/saveUserNamedPreset.
  const handleExportCurrent = async () => {
    const name = saveName.trim() || (presetName !== "INIT" ? presetName : "MY PRESET");
    try {
      await exportPreset({ name, state: synth });
      setSaveName("");
      setShowSave(false);
      setSaveError("");
    } catch(e) {
      setSaveError(e.message);
    }
  };

  const handleConfirmNameForm = () => {
    if (saveIntent === "export") handleExportCurrent();
    else handleSavePreset();
  };

  const handleLoadUser = (up) => {
    loadPreset(up.state);
    setPresetName(up.name);
  };

  const handleRenameUser = (id, newName) => {
    renameUserNamedPreset(id, newName);
    setUserPresets(getUserNamedPresets());
  };

  const handleDeleteUser = (id) => {
    deleteUserNamedPreset(id);
    setUserPresets(getUserNamedPresets());
  };

  // Ritorna true/false: il chiamante (PresetModal) lo usa per decidere se
  // mostrare l'avviso di limite raggiunto — l'applicazione al motore live
  // qui sopra avviene comunque, a prescindere dall'esito del salvataggio.
  const handleSaveImported = ({ name, state }) => {
    loadPreset(state);
    setPresetName(name || "IMPORTATO");
    try {
      saveUserNamedPreset(name, state);
      setUserPresets(getUserNamedPresets());
      return true;
    } catch(e) {
      return false; // limite raggiunto — mostrato da PresetModal via importError
    }
  };

  // Open save/export form: focus input on next tick
  const openSaveForm = () => {
    setSaveIntent("save");
    setSaveName(presetName !== "INIT" ? presetName : "");
    setShowSave(true);
    setTimeout(() => saveInputRef.current?.focus(), 50);
  };

  const openExportForm = () => {
    setSaveIntent("export");
    setSaveName(presetName !== "INIT" ? presetName : "");
    setShowSave(true);
    setTimeout(() => saveInputRef.current?.focus(), 50);
  };



  // ─────────────────────────────────────────────────────────────────────────
  return (
    <>
      {showPreset && (
        <PresetModal
          onSelect={pr => { loadPreset(pr); setPresetName(pr.name); }}
          onClose={() => setShowPreset(false)}
          userPresets={userPresets}
          onLoadUser={handleLoadUser}
          onRenameUser={handleRenameUser}
          onDeleteUser={handleDeleteUser}
          onSaveImported={handleSaveImported}
          onFounderPurchased={openFounderWelcome}
          onRequestPurchase={openSupportGate}
        />
      )}

      {supportGate && (
        <SupportGateModal
          onClose={() => setSupportGate(null)}
          onPurchased={(result) => { setSupportGate(null); supportGate.onResult?.(result); }}
        />
      )}

      {showFounderWelcome && (
        <FounderWelcomeModal onClose={() => setShowFounderWelcome(false)} />
      )}

      <div style={{
        height:"100%",
        background:C.bg, fontFamily:FONT,
        display:"flex", flexDirection:"column",
        overflow:"hidden",
      }}>
        {/* ── TOP BAR: preset + SAVE + volume ── */}
        <div style={{
          flexShrink:0, padding:"10px 12px 8px",
          display:"flex", alignItems:"center", gap:8,
          borderBottom:"1px solid rgba(26,26,26,0.15)",
          background:C.panel,
          zIndex:10,
        }}>
          {showSave ? (
            /* ── Inline save form ── */
            <div style={{ flex:1, display:"flex", flexDirection:"column", gap:4, minWidth:0 }}>
              <div style={{ display:"flex", alignItems:"center", gap:8 }}>
                <input
                  ref={saveInputRef}
                  value={saveName}
                  onChange={e => setSaveName(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === "Enter") handleConfirmNameForm();
                    if (e.key === "Escape") { setShowSave(false); setSaveName(""); setSaveError(""); }
                  }}
                  placeholder={saveIntent === "export" ? "NOME FILE .JSON..." : "NOME PRESET..."}
                  style={{
                    flex:1, background:C.sec, border:`1.5px solid ${saveError ? "#E8621A" : C.teal}`,
                    borderRadius:8, padding:"9px 12px",
                    fontFamily:FONT, fontWeight:700, fontSize:13,
                    letterSpacing:"0.06em", textTransform:"uppercase",
                    color:C.text, outline:"none",
                  }}
                />
                <button onClick={handleConfirmNameForm} style={{
                  flexShrink:0, background:`${C.teal}22`, border:`1.5px solid ${C.teal}`,
                  borderRadius:8, padding:"9px 13px",
                  fontFamily:FONT, fontWeight:800, fontSize:16, color:C.teal,
                  cursor:"pointer", lineHeight:1,
                }}>✓</button>
                <button onClick={() => { setShowSave(false); setSaveName(""); setSaveError(""); }} style={{
                  flexShrink:0, background:"none", border:`1.5px solid ${C.line}`,
                  borderRadius:8, padding:"9px 11px",
                  fontFamily:FONT, fontWeight:700, fontSize:16, color:C.dim,
                  cursor:"pointer", lineHeight:1,
                }}>✕</button>
              </div>
              {saveError && (
                <div style={{ display:"flex", alignItems:"center", gap:6 }}>
                  <span style={{ flex:1, fontFamily:FONT, fontSize:10, color:"#E8621A",
                    letterSpacing:"0.04em", textTransform:"uppercase" }}>{saveError}</span>
                  <button onClick={handleBuyFounderPassFromSave}
                    style={{ flexShrink:0, background:"none",
                    border:"1px solid rgba(232,98,26,0.5)", borderRadius:5, padding:"3px 8px",
                    fontFamily:FONT, fontWeight:700, fontSize:9, color:"#E8621A",
                    cursor:"pointer", letterSpacing:"0.06em",
                    textTransform:"uppercase",
                  }}>SCOPRI PREMIUM</button>
                </div>
              )}
            </div>
          ) : (
            /* ── Normal: preset selector + save button ── */
            <>
              <button onClick={() => setShowPreset(true)}
                style={{
                  flex:1, display:"flex", alignItems:"center", gap:8,
                  background:C.sec, border:`1.5px solid ${C.lineHi}`,
                  borderRadius:8, padding:"9px 12px", cursor:"pointer",
                }}>
                <Icon name="preset" size={16} color={C.teal}/>
                <span style={{ flex:1, textAlign:"left", fontFamily:FONT, fontWeight:700,
                  fontSize:13, letterSpacing:"0.08em", textTransform:"uppercase", color:C.text }}>
                  {presetName}
                </span>
                <Icon name="chevD" size={14} color={C.dim}/>
              </button>
              {/* SAVE button */}
              <button onClick={openSaveForm}
                title="Salva preset con nome"
                style={{
                  flexShrink:0, display:"flex", alignItems:"center", gap:5,
                  background:`${C.accent}18`, border:`1.5px solid ${C.accent}55`,
                  borderRadius:8, padding:"9px 10px", cursor:"pointer",
                }}>
                <Icon name="save" size={15} color={C.accent}/>
                <span style={{ fontFamily:FONT, fontWeight:800, fontSize:12,
                  letterSpacing:"0.12em", color:C.accent }}>SAVE</span>
              </button>
              {/* EXPORT button — stato live corrente → file .json */}
              <button onClick={openExportForm}
                title="Esporta preset corrente (.json)"
                style={{
                  flexShrink:0, display:"flex", alignItems:"center", justifyContent:"center",
                  background:`${C.teal}18`, border:`1.5px solid ${C.teal}55`,
                  borderRadius:8, width:34, height:34, cursor:"pointer",
                  fontFamily:FONT, fontSize:15, fontWeight:800, color:C.teal, lineHeight:1,
                }}>↓</button>
            </>
          )}
          <Knob label="VOL" value={s.volume ?? 0.85} min={0} max={1}
            onChange={p("volume")} sz={44} color={C.accent}/>
        </div>

        {/* ── PERFORMANCE MODE selector ── */}
        {setPerformanceMode && (() => {
          const PERF_BTNS = [
            { key:"ECO",      label:"ECO", col:"#22C55E" },
            { key:"STANDARD", label:"STD", col:"#E8621A" },
            { key:"PRO",      label:"PRO", col:"#EF4444" },
          ];
          return (
            <div style={{
              flexShrink:0, padding:"5px 12px",
              display:"flex", alignItems:"center", gap:6,
              borderBottom:"1px solid rgba(26,26,26,0.1)",
              background:C.panel,
            }}>
              <span style={{
                fontFamily:FONT, fontWeight:700, fontSize:10,
                letterSpacing:"0.14em", textTransform:"uppercase",
                color:C.dim, flexShrink:0,
              }}>PERFORMANCE</span>
              <div style={{ display:"flex", gap:4, flex:1 }}>
                {PERF_BTNS.map(({ key, label, col }) => {
                  const active = performanceMode === key;
                  return (
                    <button
                      key={key}
                      onClick={() => setPerformanceMode(key)}
                      title={PERFORMANCE_LEVELS[key]?.description ?? ""}
                      style={{
                        flex:1, padding:"4px 0",
                        fontFamily:FONT, fontWeight:800,
                        fontSize:10, letterSpacing:"0.12em",
                        textTransform:"uppercase",
                        border:`1.5px solid ${active ? col : C.line}`,
                        borderRadius:20, cursor:"pointer",
                        background: active ? col : "transparent",
                        color: active ? "#fff" : C.dim,
                        transition:"all 0.1s",
                      }}>
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {/* ── SCROLL AREA — flex:1, scorre sopra la tastiera ── */}
        <div style={{ flex:1, overflowY:"auto", minHeight:0 }}>
        <div style={{ padding:"8px 12px" }}>

          {/* ── OSC 1 ── */}
          <Section icon="osc" title="OSC 1" accent={C.accent} defaultOpen={true}>
            <OscBlock s={s} setParam={setParam} n={1} label="OSC 1" color={C.accent}
              waveKey="osc1Wave" mixKey="osc1Mix" detuneKey="osc1Detune" panKey="osc1Pan"
              activeKey="osc1Active"
              atkK="osc1Attack" hldK="osc1Hold" decK="osc1Decay" susK="osc1Sustain"
              dc2K="osc1Decay2" su2K="osc1Sustain2" relK="osc1Release"/>
          </Section>

          {/* ── OSC 2 ── */}
          <Section icon="osc" title="OSC 2" accent="#5522AA" defaultOpen={false}>
            <OscBlock s={s} setParam={setParam} n={2} label="OSC 2" color="#5522AA"
              waveKey="osc2Wave" mixKey="osc2Mix" detuneKey="osc2Detune" panKey="osc2Pan"
              activeKey="osc2Active"
              atkK="osc2Attack" hldK="osc2Hold" decK="osc2Decay" susK="osc2Sustain"
              dc2K="osc2Decay2" su2K="osc2Sustain2" relK="osc2Release"/>
          </Section>

          {/* ── FM SYNTHESIS ── */}
          <Section icon="fm" title="FM SYNTHESIS" accent="#886600" defaultOpen={false}>
            {/* Info routing */}
            <div style={{
              display:"flex", alignItems:"center", gap:8,
              background:C.panel, borderRadius:7, padding:"7px 10px", marginBottom:12,
              border:`1px solid #ffd04033`,
            }}>
              <Icon name="fm" size={16} color="#886600"/>
              <span style={{ fontFamily:FONT, fontWeight:600, fontSize:12,
                color:C.dim, letterSpacing:"0.04em", lineHeight:1.5 }}>
                OSC2 → modula freq di OSC1
                {(s.fmAmount ?? 0) < 1 && (
                  <span style={{ color:"#ffd04088", marginLeft:6 }}>— disattivata (AMOUNT = 0)</span>
                )}
              </span>
            </div>

            {/* 4 knob FM */}
            <Row gap={6} style={{ justifyContent:"space-around" }}>
              <Knob label="AMOUNT" value={s.fmAmount ?? 0} min={0} max={100}
                onChange={p("fmAmount")} sz={52} color="#886600"/>
              <FMRatioSelector value={s.fmRatio ?? 1}
                onChange={p("fmRatio")} sz={56} color="#886600"/>
              <Knob label="ENV" value={s.fmEnvelope ?? 0} min={0} max={100}
                onChange={p("fmEnvelope")} sz={52} color="#886600"/>
              <Knob label="FEED" value={s.fmFeedback ?? 0} min={0} max={100}
                onChange={p("fmFeedback")} sz={52} color="#886600"/>
              {/* VEL: quanto la forza del tocco apre l'indice FM. A 0 la
                  velocity cambia solo il volume, com'e' sempre stato. */}
              <Knob label="VEL" value={s.fmVel ?? 0} min={0} max={100}
                onChange={p("fmVel")} sz={52} color="#886600"/>
            </Row>

            {/* Legenda */}
            <div style={{
              display:"grid", gridTemplateColumns:"1fr 1fr",
              gap:"4px 10px", marginTop:10,
              padding:"8px 10px", background:C.panel, borderRadius:7,
              fontFamily:FONT, fontSize:12, color:C.dim, lineHeight:1.6,
            }}>
              <span><b style={{color:"#886600"}}>AMOUNT</b> — profondità modulazione</span>
              <span><b style={{color:"#886600"}}>RATIO</b> — freq OSC2 / OSC1</span>
              <span><b style={{color:"#886600"}}>ENV</b> — decay FM (campana/piano)</span>
              <span><b style={{color:"#886600"}}>FEED</b> — auto-mod metallica/glitch</span>
            </div>
          </Section>

          {/* ── OSC 3 ── */}
          <Section icon="osc" title="OSC 3" accent="#0055CC" defaultOpen={false}>
            <OscBlock s={s} setParam={setParam} n={3} label="OSC 3" color="#0055CC"
              waveKey="osc3Wave" mixKey="osc3Mix" detuneKey="osc3Detune" panKey="osc3Pan"
              activeKey="osc3Active"
              atkK="osc3Attack" hldK="osc3Hold" decK="osc3Decay" susK="osc3Sustain"
              dc2K="osc3Decay2" su2K="osc3Sustain2" relK="osc3Release"/>
          </Section>

          {/* ── SUB ── */}
          <Section icon="sub" title="SUB OSC" accent="#006633" defaultOpen={false}>
            <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:10 }}>
              <Icon name="sub" size={18} color="#006633"/>
              <span style={{ flex:1, fontFamily:FONT, fontWeight:800, fontSize:12,
                letterSpacing:"0.1em", textTransform:"uppercase", color:"#006633" }}>SUB</span>
              <button onClick={() => setParam("subActive", !(s.subActive !== false))}
                style={{
                  display:"flex", alignItems:"center", gap:4,
                  background: s.subActive !== false ? "#00663318" : C.sec,
                  border:`1.5px solid ${s.subActive !== false ? "#006633" : C.line}`,
                  borderRadius:6, padding:"5px 10px", cursor:"pointer",
                  fontFamily:FONT, fontWeight:700, fontSize:12,
                  letterSpacing:"0.1em", textTransform:"uppercase",
                  color: s.subActive !== false ? "#006633" : C.dim,
                }}>
                <Icon name="power" size={12} color={s.subActive !== false ? "#006633" : C.dim}/>
                {s.subActive !== false ? "ON" : "OFF"}
              </button>
            </div>
            <Row gap={8}>
              <Knob label="MIX" value={s.subMix ?? 0} min={0} max={1}
                onChange={p("subMix")} sz={48} color="#006633"/>
            </Row>
            <div style={{ marginTop:10, background:C.sec, borderRadius:8, padding:"10px 10px 6px" }}>
              <div style={{ display:"flex", alignItems:"center", gap:6, marginBottom:8 }}>
                <Icon name="adsr" size={14} color="#006633"/>
                <span style={{ fontFamily:FONT, fontWeight:700, fontSize:12,
                  letterSpacing:"0.12em", textTransform:"uppercase", color:C.dim }}>ADSR</span>
              </div>
              <ADSRCurve attack={s.subAttack??0.03} decay={s.subDecay??0.12}
                sustain={s.subSustain??0.8} release={s.subRelease??0.35}
                hold={s.hold??0} decay2={s.decay2??0} sustain2={s.sustain2??0}
                color="#006633"/>
              <div style={{ display:"flex", gap:10, justifyContent:"center", marginTop:8 }}>
                {[
                  { k:"subAttack", label:"ATK", max:10 },
                  { k:"subSustain", label:"SUS" },
                  { k:"subDecay", label:"DEC", max:10 },
                  { k:"subRelease", label:"REL", max:10 },
                ].map(({ k, label, max }) => (
                  <ADSRLever key={label} label={label}
                    value={s[k] ?? 0.5} onChange={p(k)} max={max ?? 1}/>
                ))}
              </div>
            </div>
          </Section>

          {/* ── FILTER ── */}
          <Section icon="filter" title="FILTER" accent={C.teal} defaultOpen={true}>
            <Row gap={6} style={{ marginBottom:10 }}>
              {[
                { t:"lowpass",  label:"LP" },
                { t:"highpass", label:"HP" },
                { t:"bandpass", label:"BP" },
                { t:"notch",    label:"NOTCH" },
              ].map(({ t, label }) => (
                <Btn key={t} active={(s.filterType ?? "lowpass") === t}
                  onClick={() => setParam("filterType", t)}
                  color={C.teal} style={{ flex:1, fontSize:11 }}>
                  {label}
                </Btn>
              ))}
            </Row>
            <Row gap={10} style={{ justifyContent:"space-around" }}>
              <Knob label="CUTOFF" value={s.filterCutoff ?? 1} min={0} max={1}
                onChange={p("filterCutoff")} sz={56} color={C.teal}/>
              <Knob label="RESO" value={s.filterResonance ?? 0} min={0} max={1}
                onChange={p("filterResonance")} sz={56} color={C.teal}/>
            </Row>
            <Row gap={6} style={{ marginTop:8, justifyContent:"space-around" }}>
              <Knob label="ENV AMT" value={s.filterEnvAmount ?? 0} min={0} max={1}
                onChange={p("filterEnvAmount")} sz={44} color={C.teal}/>
              <Knob label="ENV ATK" value={s.filterEnvAttack ?? 0.05} min={0} max={2}
                onChange={p("filterEnvAttack")} sz={44} color={C.teal}/>
              <Knob label="ENV DCY" value={s.filterEnvDecay ?? 0.3} min={0} max={2}
                onChange={p("filterEnvDecay")} sz={44} color={C.teal}/>
            </Row>
          </Section>

          {/* ── LFO ── */}
          <Section icon="lfo" title="LFO" accent={C.yellow} defaultOpen={false}>
            <Row gap={10} style={{ justifyContent:"space-around" }}>
              <div style={{ opacity: s.lfoRateSync ? 0.35 : 1, pointerEvents: s.lfoRateSync ? "none" : "auto" }}>
                <Knob label="RATE" value={s.lfoRate ?? 0.5} min={0.01} max={20}
                  onChange={p("lfoRate")} sz={52} color={C.yellow}/>
              </div>
              <Knob label="DEPTH" value={s.lfoDepth ?? 0} min={0} max={1}
                onChange={p("lfoDepth")} sz={52} color={C.yellow}/>
            </Row>
            <Row gap={6} style={{ marginTop:6 }}>
              <Btn active={!!s.lfoRateSync}
                onClick={() => setParam("lfoRateSync", !s.lfoRateSync)}
                color={C.yellow} style={{ flexShrink:0 }}>
                SYNC
              </Btn>
              {s.lfoRateSync && SYNC_DIVISIONS.map(d => (
                <Btn key={d.id} active={(s.lfoRateSyncDiv ?? "1/8") === d.id}
                  onClick={() => setParam("lfoRateSyncDiv", d.id)}
                  color={C.yellow} style={{ flex:1, fontSize:10, padding:"4px 0" }}>
                  {d.label}
                </Btn>
              ))}
            </Row>
            <Row gap={10} style={{ justifyContent:"space-around", marginTop:10 }}>
              <Knob label="DELAY" value={s.lfoDelay ?? 0} min={0} max={5}
                onChange={p("lfoDelay")} sz={52} color={C.yellow}/>
              <Knob label="FADE" value={s.lfoFadeTime ?? 0} min={0} max={5}
                onChange={p("lfoFadeTime")} sz={52} color={C.yellow}/>
            </Row>
            <Row gap={6} style={{ marginTop:10 }}>
              {["Off","Pitch","Filter"].map(t => (
                <Btn key={t} active={s.lfoTarget===t}
                  onClick={() => setParam("lfoTarget", t)}
                  color={C.yellow} style={{ flex:1 }}>
                  {t}
                </Btn>
              ))}
            </Row>
            <Row gap={6} style={{ marginTop:6 }}>
              {[{ w:"Sine", label:"SINE", icon:"lfo" }, { w:"S&H", label:"S&H", icon:"sh" }].map(({ w, label, icon }) => (
                <Btn key={w} active={(s.lfoWave ?? "Sine") === w}
                  onClick={() => setParam("lfoWave", w)}
                  color={C.yellow} icon={icon} style={{ flex:1 }}>
                  {label}
                </Btn>
              ))}
            </Row>
          </Section>

          {/* ── ARPEGGIATOR ── */}
          <Section icon="lfo" title="ARPEGGIATOR" accent="#E8621A" defaultOpen={false}>
            {/* ROW 1 — Toggle ON/OFF + Modo */}
            <Row gap={6} style={{ marginBottom:10 }}>
              <button
                onClick={toggleArp}
                style={{
                  flexShrink:0, borderRadius:7, padding:"8px 14px", cursor:"pointer",
                  fontFamily:FONT, fontWeight:800, fontSize:12, letterSpacing:"0.12em",
                  textTransform:"uppercase", transition:"all 0.12s",
                  background: arpEnabled ? "#E8621A" : "transparent",
                  color:      arpEnabled ? "#F5F0E8" : "#E8621A",
                  border:     `2px solid #E8621A`,
                }}>
                {arpEnabled ? "ARP ON" : "ARP OFF"}
              </button>
              {[
                { id:"UP",       label:"UP"   },
                { id:"DOWN",     label:"DN"   },
                { id:"UPDOWN",   label:"UP↓"  },
                { id:"RANDOM",   label:"RND"  },
                { id:"AS_PLAYED",label:"PLAY" },
              ].map(({ id, label }) => (
                <Btn key={id} active={arpMode === id} color="#E8621A"
                  style={{ flex:1, padding:"8px 4px", fontSize:11 }}
                  onClick={() => setArp("mode", id)}>
                  {label}
                </Btn>
              ))}
            </Row>

            {/* ROW 2 — Rate + Ottave (solo se ARP ON) */}
            {arpEnabled && (
              <div style={{ marginBottom:10 }}>
                <div style={{ display:"flex", alignItems:"center", gap:6, marginBottom:6 }}>
                  <span style={{ fontFamily:FONT, fontWeight:700, fontSize:10,
                    letterSpacing:"0.12em", color:"#E8621A", textTransform:"uppercase",
                    width:36, flexShrink:0 }}>RATE</span>
                  {["1/4","1/8","1/16","1/32"].map(r => (
                    <Btn key={r} active={arpRate === r} color="#E8621A"
                      style={{ flex:1, padding:"7px 4px", fontSize:10 }}
                      onClick={() => setArp("rate", r)}>
                      {r}
                    </Btn>
                  ))}
                </div>
                <div style={{ display:"flex", alignItems:"center", gap:6 }}>
                  <span style={{ fontFamily:FONT, fontWeight:700, fontSize:10,
                    letterSpacing:"0.12em", color:"#E8621A", textTransform:"uppercase",
                    width:36, flexShrink:0 }}>OCT</span>
                  {[1,2,3,4].map(o => (
                    <Btn key={o} active={arpOctaves === o} color="#E8621A"
                      style={{ flex:1, padding:"7px 4px", fontSize:11 }}
                      onClick={() => setArp("octaves", o)}>
                      {o}
                    </Btn>
                  ))}
                </div>
              </div>
            )}

            {/* ROW 3 — Knob GATE / SWING / VEL (solo se ARP ON) */}
            {arpEnabled && (
              <Row gap={10} style={{ justifyContent:"space-around" }}>
                <Knob label="GATE" value={arpGate} min={0.1} max={1} sz={48} color="#E8621A"
                  onChange={v => setArp("gate", v)}/>
                <Knob label="SWING" value={arpSwing} min={0} max={0.5} sz={48} color="#E8621A"
                  onChange={v => setArp("swing", v)}/>
                <Knob label="VEL" value={arpVel} min={0.1} max={1} sz={48} color="#E8621A"
                  onChange={v => setArp("velocity", v)}/>
              </Row>
            )}

            {/* BPM info */}
            {arpEnabled && (
              <div style={{ marginTop:8, textAlign:"center",
                fontFamily:FONT, fontSize:11, color:"#E8621A",
                letterSpacing:"0.08em", opacity:0.7 }}>
                BPM: {Math.round(bpm)}
              </div>
            )}
          </Section>

          {/* ── EQ ── */}
          <Section icon="eq" title="EQ 3-BAND" accent="#AA0066" defaultOpen={false}>
            <Row gap={10} style={{ justifyContent:"space-around" }}>
              <Knob label="LOW" value={s.eqLow ?? 0.5} min={0} max={1}
                onChange={p("eqLow")} sz={52} color="#AA0066"/>
              <Knob label="MID" value={s.eqMid ?? 0.5} min={0} max={1}
                onChange={p("eqMid")} sz={52} color="#AA0066"/>
              <Knob label="HIGH" value={s.eqHigh ?? 0.5} min={0} max={1}
                onChange={p("eqHigh")} sz={52} color="#AA0066"/>
            </Row>
          </Section>

          {/* ── CHORUS ── */}
          <Section icon="chorus" title="CHORUS" accent="#3344BB" defaultOpen={false}>
            <Row gap={10} style={{ justifyContent:"space-around" }}>
              <Knob label="MIX" value={s.chorus ?? 0} min={0} max={1}
                onChange={p("chorus")} sz={52} color="#3344BB"/>
              <Knob label="RATE" value={s.chorusRate ?? 0.5} min={0.1} max={10}
                onChange={p("chorusRate")} sz={52} color="#3344BB"/>
              <Knob label="DEPTH" value={s.chorusDepth ?? 0} min={0} max={1}
                onChange={p("chorusDepth")} sz={52} color="#3344BB"/>
            </Row>
          </Section>

          {/* ── DISTORTION ── */}
          <Section icon="dist" title="DISTORTION" accent={C.red} defaultOpen={false}>
            <Row gap={10} style={{ justifyContent:"space-around" }}>
              <Knob label="MIX" value={s.distortionMix ?? 0} min={0} max={1}
                onChange={p("distortionMix")} sz={52} color={C.red}/>
              <Knob label="DRIVE" value={s.distortionDrive ?? 0.5} min={0} max={1}
                onChange={p("distortionDrive")} sz={52} color={C.red}/>
            </Row>
          </Section>

          {/* ── DELAY ── */}
          <Section icon="delay" title="DELAY" accent="#CC4400" defaultOpen={false}>
            <Row gap={10} style={{ justifyContent:"space-around" }}>
              <Knob label="MIX" value={s.delayMix ?? 0} min={0} max={1}
                onChange={p("delayMix")} sz={52} color="#CC4400"/>
              <Knob label="TIME" value={s.delayTime ?? 0.35} min={0.01} max={2}
                onChange={p("delayTime")} sz={52} color="#CC4400"/>
              <Knob label="FB" value={s.delayFeedback ?? 0.35} min={0} max={0.95}
                onChange={p("delayFeedback")} sz={52} color="#CC4400"/>
            </Row>
            {/* Multi-tap */}
            <div style={{ marginTop:12, background:C.sec, borderRadius:8, padding:"10px 12px" }}>
              <div style={{ display:"flex", alignItems:"center", gap:6, marginBottom:8 }}>
                <Icon name="multi" size={14} color="#CC4400"/>
                <span style={{ fontFamily:FONT, fontWeight:700, fontSize:12,
                  letterSpacing:"0.12em", textTransform:"uppercase", color:C.dim }}>MULTI-TAP</span>
              </div>
              <Row gap={8}>
                <Knob label="MIX" value={s.multiTapMix ?? 0} min={0} max={1}
                  onChange={p("multiTapMix")} sz={44} color="#CC4400"/>
                <Knob label="BPM" value={s.multiTapBPM ?? 120} min={40} max={240}
                  onChange={p("multiTapBPM")} sz={44} color="#CC4400"/>
                <Knob label="TAPS" value={s.multiTapTaps ?? 3} min={1} max={4}
                  onChange={p("multiTapTaps")} sz={44} color="#CC4400"/>
              </Row>
            </div>
          </Section>

          {/* ── REVERB ── */}
          <Section icon="reverb" title="REVERB" accent="#0066CC" defaultOpen={false}>
            <Row gap={6} style={{ marginBottom:10 }}>
              {["plate","bigplate"].map(t => (
                <Btn key={t} active={(s.reverbType ?? "plate") === t}
                  onClick={() => setParam("reverbType", t)}
                  color="#0066CC" style={{ flex:1, fontSize:12 }}>
                  {t === "plate" ? "PLATE" : "BIG PLATE"}
                </Btn>
              ))}
            </Row>
            <Row gap={10} style={{ justifyContent:"space-around" }}>
              <Knob label="MIX" value={s.reverbMix ?? 0} min={0} max={1}
                onChange={p("reverbMix")} sz={52} color="#0066CC"/>
              <Knob label="DECAY" value={s.reverbDecay ?? 0.6} min={0} max={1}
                onChange={p("reverbDecay")} sz={52} color="#0066CC"/>
              <Knob label="PRE-DLY" value={s.reverbPreDelay ?? 0.02} min={0} max={0.1}
                onChange={p("reverbPreDelay")} sz={52} color="#0066CC"/>
            </Row>
          </Section>

          {/* ── FLANGER ── */}
          <Section icon="flanger" title="FLANGER" accent="#6600CC" defaultOpen={false}>
            <Row gap={10} style={{ justifyContent:"space-around" }}>
              <Knob label="MIX" value={s.flangerMix ?? 0} min={0} max={1}
                onChange={p("flangerMix")} sz={52} color="#6600CC"/>
              <Knob label="RATE" value={s.flangerRate ?? 0.5} min={0.1} max={10}
                onChange={p("flangerRate")} sz={52} color="#6600CC"/>
              <Knob label="DEPTH" value={s.flangerDepth ?? 0.5} min={0} max={1}
                onChange={p("flangerDepth")} sz={52} color="#6600CC"/>
            </Row>
          </Section>

          {/* ── PHASING (Leslie) ── */}
          <Section icon="phasing" title="PHASING" accent="#880099" defaultOpen={false}>
            <Row gap={6} style={{ marginBottom:10 }}>
              {[
                { mode:0, label:"OFF", icon:"power" },
                { mode:1, label:"SLOW", icon:null },
                { mode:2, label:"FAST", icon:null },
              ].map(({ mode, label, icon }) => (
                <Btn key={mode}
                  active={(s.leslieMode ?? 0) === mode}
                  onClick={() => setParam("leslieMode", mode)}
                  color="#880099" icon={icon || undefined}
                  style={{ flex:1 }}>
                  {label}
                </Btn>
              ))}
            </Row>
            <Row gap={10} style={{ justifyContent:"center" }}>
              <Knob label="DEPTH" value={s.leslieDepth ?? 0.5} min={0} max={1}
                onChange={p("leslieDepth")} sz={52} color="#880099"/>
            </Row>
          </Section>

          {/* ── WAVEFOLDER ── */}
          <Section icon="wavefold" title="WAVEFOLDER" accent="#AACC00" defaultOpen={false}>
            <div style={{ display:"flex", gap:12, justifyContent:"center", padding:"8px 0" }}>
              <Knob label="MIX" value={s.wavefoldMix ?? 0} min={0} max={1}
                onChange={p("wavefoldMix")} sz={52} color="#AACC00"/>
              <Knob label="FOLD" value={s.wavefoldAmount ?? 0.5} min={0} max={1}
                onChange={p("wavefoldAmount")} sz={52} color="#AACC00"/>
              {/* CYCLE: automazione ciclica indipendente su MIX e su FOLD, entrambe OFF di default */}
              <Knob label="MIX CYCLE" value={cycleToPos(s.wavefolderMixCycle)} min={0} max={1}
                onChange={(pos) => setParam("wavefolderMixCycle", cycleFromPos(pos))}
                fmt={cycleFmt} sz={52} color="#AACC00"/>
              <Knob label="FOLD CYCLE" value={cycleToPos(s.wavefolderFoldCycle)} min={0} max={1}
                onChange={(pos) => setParam("wavefolderFoldCycle", cycleFromPos(pos))}
                fmt={cycleFmt} sz={52} color="#AACC00"/>
            </div>
          </Section>

          {/* ── GRANULAR FREEZE (nascosto in ECO: bypassato audio, knob inutili) ── */}
          {performanceMode !== "ECO" && (
          <Section icon="granular" title="GRANULAR FREEZE" accent="#CC00AA" defaultOpen={false}>
            <div style={{ display:"flex", gap:12, justifyContent:"center", padding:"8px 0" }}>
              <Knob label="MIX" value={s.granularMix ?? 0} min={0} max={1}
                onChange={p("granularMix")} sz={52} color="#CC00AA"/>
              <Knob label="FREEZE" value={s.granularFreeze ?? 0.85} min={0} max={0.97}
                onChange={p("granularFreeze")} sz={52} color="#CC00AA"/>
            </div>
          </Section>
          )}

          {/* ── COMB FILTER ── */}
          <Section icon="comb" title="COMB FILTER" accent="#00CC88" defaultOpen={false}>
            <div style={{ display:"flex", gap:12, justifyContent:"center", padding:"8px 0" }}>
              <Knob label="MIX" value={s.combMix ?? 0} min={0} max={1}
                onChange={p("combMix")} sz={52} color="#00CC88"/>
              <Knob label="FREQ" value={s.combFreq ?? 220} min={20} max={2000}
                onChange={p("combFreq")} sz={52} color="#00CC88"/>
              <Knob label="RESON" value={s.combFeedback ?? 0.7} min={0} max={0.98}
                onChange={p("combFeedback")} sz={52} color="#00CC88"/>
              {/* CYCLE: automazione ciclica 0→FREQ→0 (floor di sicurezza 20Hz, evita 1/0), OFF di default */}
              <Knob label="CYCLE" value={cycleToPos(s.combFreqCycle)} min={0} max={1}
                onChange={(pos) => setParam("combFreqCycle", cycleFromPos(pos))}
                fmt={cycleFmt} sz={52} color="#00CC88"/>
            </div>
          </Section>

          {/* ── PITCH SHIFTER ── */}
          <Section icon="pitch" title="PITCH SHIFTER" accent="#FF4400" defaultOpen={false}>
            <div style={{ display:"flex", gap:12, justifyContent:"center", padding:"8px 0" }}>
              <Knob label="MIX" value={s.pitchMix ?? 0} min={0} max={1}
                onChange={p("pitchMix")} sz={52} color="#FF4400"/>
              <Knob label="SEMI" value={s.pitchShift ?? 0} min={-12} max={12}
                onChange={p("pitchShift")} sz={52} color="#FF4400"/>
            </div>
          </Section>

          {/* ── BIT CRUSHER ── */}
          <Section icon="bitcrush" title="BIT CRUSHER" accent="#888800" defaultOpen={false}>
            <div style={{ display:"flex", gap:12, justifyContent:"center", padding:"8px 0" }}>
              <Knob label="MIX" value={s.bitMix ?? 0} min={0} max={1}
                onChange={p("bitMix")} sz={52} color="#888800"/>
              <Knob label="BITS" value={s.bitDepth ?? 8} min={1} max={16}
                onChange={p("bitDepth")} sz={52} color="#888800"/>
            </div>
          </Section>

          {/* ── AUTO-PAN ── */}
          <Section icon="autopan" title="AUTO-PAN" accent="#0088FF" defaultOpen={false}>
            <div style={{ display:"flex", gap:12, justifyContent:"center", padding:"8px 0" }}>
              <Knob label="MIX" value={s.autoPanMix ?? 0} min={0} max={1}
                onChange={p("autoPanMix")} sz={52} color="#0088FF"/>
              <Knob label="RATE" value={s.autoPanRate ?? 1} min={0.01} max={20}
                onChange={p("autoPanRate")} sz={52} color="#0088FF"/>
              <Knob label="DEPTH" value={s.autoPanDepth ?? 0.8} min={0} max={1}
                onChange={p("autoPanDepth")} sz={52} color="#0088FF"/>
            </div>
          </Section>

          {/* ── FORMANT FILTER ── */}
          <Section icon="formant" title="FORMANT FILTER" accent="#FF0066" defaultOpen={false}>
            <div style={{ display:"flex", gap:12, justifyContent:"center", padding:"8px 0" }}>
              <Knob label="MIX" value={s.formantMix ?? 0} min={0} max={1}
                onChange={p("formantMix")} sz={52} color="#FF0066"/>
              <Knob label="VOWEL" value={s.formantVowel ?? 0} min={0} max={4}
                onChange={p("formantVowel")} sz={52} color="#FF0066"/>
            </div>
          </Section>

          {/* ── RING MODULATOR ── */}
          <Section icon="ringmod" title="RING MODULATOR" accent="#FF8800" defaultOpen={false}>
            <div style={{ display:"flex", gap:12, justifyContent:"center", padding:"8px 0" }}>
              <Knob label="MIX" value={s.ringMix ?? 0} min={0} max={1}
                onChange={p("ringMix")} sz={52} color="#FF8800"/>
              <Knob label="FREQ" value={s.ringFreq ?? 440} min={1} max={2000}
                onChange={p("ringFreq")} sz={52} color="#FF8800"/>
            </div>
          </Section>

          {/* ── STEREO WIDENER ── */}
          <Section icon="stereo" title="STEREO WIDENER" accent="#00AACC" defaultOpen={false}>
            <div style={{ display:"flex", gap:12, justifyContent:"center", padding:"8px 0" }}>
              <Knob label="WIDTH" value={s.stereoWidth ?? 0} min={0} max={1}
                onChange={p("stereoWidth")} sz={52} color="#00AACC"/>
              {/* CYCLE: automazione ciclica 0→WIDTH→0, OFF di default */}
              <Knob label="CYCLE" value={cycleToPos(s.widenerMixCycle)} min={0} max={1}
                onChange={(pos) => setParam("widenerMixCycle", cycleFromPos(pos))}
                fmt={cycleFmt} sz={52} color="#00AACC"/>
            </div>
          </Section>

          {/* ── NOISE OSCILLATOR ── */}
          <Section icon="noise" title="NOISE OSC" accent="#888888" defaultOpen={false}>
            <div style={{ display:"flex", gap:12, justifyContent:"center", padding:"8px 0" }}>
              <Knob label="MIX" value={s.noiseMix ?? 0} min={0} max={1}
                onChange={p("noiseMix")} sz={52} color="#888888"/>
              <Knob label="COLOR" value={s.noiseColor ?? 0.5} min={0} max={1}
                onChange={p("noiseColor")} sz={52} color="#888888"/>
              <Knob label="Q" value={s.noiseQ ?? 0.8} min={0.1} max={5}
                onChange={p("noiseQ")} sz={52} color="#888888"/>
            </div>
          </Section>

          {/* ── SOFT SATURATION ── */}
          <Section icon="saturation" title="SOFT SATURATION" accent="#CC6600" defaultOpen={false}>
            <div style={{ display:"flex", gap:12, justifyContent:"center", padding:"8px 0" }}>
              <Knob label="AMOUNT" value={s.softSatAmount ?? 0.1} min={0} max={1}
                onChange={p("softSatAmount")} sz={52} color="#CC6600"/>
              {/* CYCLE: automazione ciclica 0→AMOUNT→0, OFF di default */}
              <Knob label="CYCLE" value={cycleToPos(s.softSatMixCycle)} min={0} max={1}
                onChange={(pos) => setParam("softSatMixCycle", cycleFromPos(pos))}
                fmt={cycleFmt} sz={52} color="#CC6600"/>
            </div>
          </Section>

          {/* ── SHIMMER REVERB (nascosto in ECO: bypassato audio, knob inutili) ── */}
          {performanceMode !== "ECO" && (
          <Section icon="shimmer" title="SHIMMER REVERB" accent="#FF6699" defaultOpen={false}>
            <div style={{ display:"flex", gap:12, justifyContent:"center", padding:"8px 0" }}>
              <Knob label="AMOUNT" value={s.shimmerAmount ?? 0} min={0} max={1}
                onChange={p("shimmerAmount")} sz={52} color="#FF6699"/>
            </div>
          </Section>
          )}

          {/* ── FREQUENCY SHIFTER ── */}
          <Section icon="freqshift" title="FREQUENCY SHIFTER" accent="#33AACC" defaultOpen={false}>
            <div style={{ display:"flex", gap:12, justifyContent:"center", padding:"8px 0" }}>
              <Knob label="MIX" value={s.freqShiftMix ?? 0} min={0} max={1}
                onChange={p("freqShiftMix")} sz={52} color="#33AACC"/>
              {/* CYCLE: automazione ciclica 0→MIX→0, OFF di default */}
              <Knob label="CYCLE" value={cycleToPos(s.freqShiftMixCycle)} min={0} max={1}
                onChange={(pos) => setParam("freqShiftMixCycle", cycleFromPos(pos))}
                fmt={cycleFmt} sz={52} color="#33AACC"/>
              {/* Curva cubica bipolare: più risoluzione vicino a 0 Hz per accordare
                  le armoniche con precisione. Il drag lavora in "pos" (-1..1),
                  fmt/onChange convertono da/verso gli Hz reali. */}
              <Knob label="SHIFT Hz" value={fsShiftToPos(s.freqShiftAmount ?? 0)} min={-1} max={1}
                onChange={(pos) => setParam("freqShiftAmount", fsShiftFromPos(pos))}
                fmt={(pos) => fsShiftFromPos(pos).toFixed(1)}
                sz={52} color="#33AACC"/>
              {/* Fine tune: si SOMMA a freqShiftAmount per lo shift finale */}
              <Knob label="FINE" value={s.freqShiftFine ?? 0} min={-10} max={10}
                onChange={p("freqShiftFine")} sz={52} color="#33AACC"/>
            </div>
          </Section>

          {/* ── PHASER (nascosto in ECO: bypassato audio, knob inutili) ── */}
          {performanceMode !== "ECO" && (
          <Section icon="phaser" title="PHASER" accent="#9955EE" defaultOpen={false}>
            {/* flexWrap: 6 knob = 372px, non entrano nei ~258px dei telefoni stretti;
                senza wrap il knob MIX finiva fuori schermo a sinistra (phaser "muto") */}
            <div style={{ display:"flex", gap:12, justifyContent:"center", flexWrap:"wrap", padding:"8px 0" }}>
              <Knob label="MIX" value={s.phaserMix ?? 0} min={0} max={1}
                onChange={p("phaserMix")} sz={52} color="#9955EE"/>
              <Knob label="RATE" value={s.phaserRate ?? 0.5} min={0.01} max={10}
                onChange={p("phaserRate")} sz={52} color="#9955EE"/>
              <Knob label="DEPTH" value={s.phaserDepth ?? 0.5} min={0} max={1}
                onChange={p("phaserDepth")} sz={52} color="#9955EE"/>
              <Knob label="FEEDBACK" value={s.phaserFeedback ?? 0} min={0} max={1}
                onChange={p("phaserFeedback")} sz={52} color="#9955EE"/>
              {/* CYCLE: automazione ciclica indipendente su MIX e su RATE, entrambe OFF di default */}
              <Knob label="MIX CYCLE" value={cycleToPos(s.phaserMixCycle)} min={0} max={1}
                onChange={(pos) => setParam("phaserMixCycle", cycleFromPos(pos))}
                fmt={cycleFmt} sz={52} color="#9955EE"/>
              <Knob label="RATE CYCLE" value={cycleToPos(s.phaserRateCycle)} min={0} max={1}
                onChange={(pos) => setParam("phaserRateCycle", cycleFromPos(pos))}
                fmt={cycleFmt} sz={52} color="#9955EE"/>
            </div>
          </Section>
          )}

          {/* ── TREMOLO ── */}
          <Section icon="tremolo" title="TREMOLO" accent="#E8A400" defaultOpen={false}>
            <div style={{ display:"flex", gap:12, justifyContent:"center", padding:"8px 0" }}>
              <Knob label="MIX" value={s.tremoloMix ?? 0} min={0} max={1}
                onChange={p("tremoloMix")} sz={52} color="#E8A400"/>
              <div style={{ opacity: s.tremoloRateSync ? 0.35 : 1, pointerEvents: s.tremoloRateSync ? "none" : "auto" }}>
                <Knob label="RATE" value={s.tremoloRate ?? 5} min={0.01} max={20}
                  onChange={p("tremoloRate")} sz={52} color="#E8A400"/>
              </div>
              <Knob label="WAVE" value={s.tremoloWave ?? 0} min={0} max={2}
                onChange={p("tremoloWave")} sz={52} color="#E8A400"/>
            </div>
            <Row gap={6} style={{ marginTop:8 }}>
              <Btn active={!!s.tremoloRateSync}
                onClick={() => setParam("tremoloRateSync", !s.tremoloRateSync)}
                color="#E8A400" style={{ flexShrink:0 }}>
                SYNC
              </Btn>
              {s.tremoloRateSync && SYNC_DIVISIONS.map(d => (
                <Btn key={d.id} active={(s.tremoloRateSyncDiv ?? "1/8") === d.id}
                  onClick={() => setParam("tremoloRateSyncDiv", d.id)}
                  color="#E8A400" style={{ flex:1, fontSize:10, padding:"4px 0" }}>
                  {d.label}
                </Btn>
              ))}
            </Row>
          </Section>

          {/* ── VOCODER ── */}
          <Section icon="vocoder" title="VOCODER" accent="#00B8A9" defaultOpen={false} onOpen={onVocoderOpen}>
            <Row gap={6} style={{ marginBottom:10 }}>
              <button
                onClick={toggleVocoder}
                style={{
                  flexShrink:0, borderRadius:7, padding:"8px 14px", cursor:"pointer",
                  fontFamily:FONT, fontWeight:800, fontSize:12, letterSpacing:"0.12em",
                  textTransform:"uppercase", transition:"all 0.12s",
                  background: vocEnabled ? "#00B8A9" : "transparent",
                  color:      vocEnabled ? "#0C1A18" : "#00B8A9",
                  border:     "2px solid #00B8A9",
                }}>
                {vocEnabled ? "VOC ON" : "VOC OFF"}
              </button>
            </Row>
            <div style={{ display:"flex", gap:12, justifyContent:"center", padding:"8px 0" }}>
              <Knob label="MIX" value={vocMix} min={0} max={1}
                onChange={handleVocMix} fmt={(v) => `${Math.round(v * 100)}%`}
                sz={52} color="#00B8A9"/>
            </div>
            {/* DEBUG temporaneo — stato reale letto da window.__novaVocoder */}
            <div style={{
              marginTop:8, fontFamily:MONO, fontSize:10, lineHeight:1.6,
              color:C.dim, textAlign:"center", letterSpacing:"0.02em",
            }}>
              enabled: {String(vocDebug.enabled)} · mix: {vocDebug.mix.toFixed(2)} ·{" "}
              modulator: {vocDebug.mod ? "sì" : "no"} · carrier: {vocDebug.car ? "sì" : "no"}
            </div>
          </Section>

          <div style={{ height:8 }}/>
        </div>{/* fine div padding 8px 12px */}
        </div>{/* fine scroll area */}
      </div>
    </>
  );
}
