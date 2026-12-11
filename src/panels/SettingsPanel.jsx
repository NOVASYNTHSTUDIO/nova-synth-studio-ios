/**
 * NOVA — SettingsPanel.jsx
 * Popup impostazioni, stesso stile del popup Accordatura A4 (App.jsx).
 * Contiene per ora solo il toggle modalità buffer audio LIVE/STABILE +
 * benchmark di latenza (AudioEngine.probeLatencyMode(), contesto temporaneo
 * separato — non tocca l'engine live). Il toggle salva solo la preferenza in
 * localStorage: non cambia ancora il comportamento reale dell'audio.
 */
import { useState } from "react";
import { AudioEngine } from "../engine/AudioEngine.js";
import { getSavedBufferMode, getSavedProbeResult, saveProbeResult } from "../engine/latencyMode.js";

const FONT = "'Oswald','Inter',sans-serif";
const MONO = "'Space Mono',monospace";

const MODES = [
  { key:"live",    label:"LIVE" },
  { key:"stabile", label:"STABILE" },
];

function formatProbeText(probe) {
  if (!probe) return "Nessun test ancora eseguito";
  if (probe.driftMs < 0) return "Ultimo test: fallito (contesto audio non partito)";
  return `Ultimo test: ${probe.driftMs.toFixed(1)}ms — Consigliato: ${probe.recommended.toUpperCase()}`;
}

export default function SettingsPanel({ onClose, onSwitchBufferMode }) {
  const [mode,  setMode]  = useState(() => getSavedBufferMode() ?? "stabile");
  const [probe, setProbe] = useState(() => getSavedProbeResult());
  const [busy,  setBusy]  = useState(false);

  // Applica davvero la modalità: App.handleSwitchBufferMode salva la
  // preferenza e ricostruisce l'AudioContext col nuovo latencyHint.
  // busy condiviso col benchmark: mai switch e probe in parallelo.
  const chooseMode = async (m) => {
    if (busy || m === mode) return;
    setBusy(true);
    try {
      await onSwitchBufferMode?.(m);
      setMode(m);
    } catch (e) {}
    setBusy(false);
  };

  const rerunTest = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await AudioEngine.probeLatencyMode();
      const result = { driftMs: r.driftMs, recommended: r.recommended };
      setProbe(result);
      saveProbeResult(result);
    } catch (e) {}
    setBusy(false);
  };

  return (
    <div
      style={{
        position:"fixed", inset:0, zIndex:300,
        background:"rgba(0,0,0,0.72)",
        display:"flex", alignItems:"flex-start", justifyContent:"center",
      }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div style={{
        marginTop:62, width:280,
        background:"#1A1A1A", border:"1px solid rgba(255,255,255,0.14)",
        borderRadius:16, padding:"18px 16px",
        display:"flex", flexDirection:"column", gap:14,
      }}>
        {/* Titolo */}
        <div style={{
          fontFamily:FONT, fontWeight:700,
          fontSize:12, letterSpacing:"0.14em", textTransform:"uppercase",
          color:"rgba(255,255,255,0.85)",
        }}>Impostazioni</div>

        {/* Toggle modalità buffer audio */}
        <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
          <span style={{
            fontFamily:FONT, fontSize:10, fontWeight:600, letterSpacing:"0.1em",
            textTransform:"uppercase", color:"rgba(255,255,255,0.5)",
          }}>Modalità buffer audio</span>
          <div style={{ display:"flex", gap:6 }}>
            {MODES.map(({ key, label }) => (
              <button key={key} onClick={() => chooseMode(key)} style={{
                flex:1, padding:"8px 0",
                background: mode === key ? "#E8621A" : "rgba(255,255,255,0.07)",
                border:`1px solid ${mode === key ? "#E8621A" : "rgba(255,255,255,0.14)"}`,
                borderRadius:8, cursor:"pointer",
                fontFamily:FONT, fontWeight:700, fontSize:12, letterSpacing:"0.05em",
                color: mode === key ? "#fff" : "rgba(255,255,255,0.65)",
                transition:"all 0.1s",
              }}>{label}</button>
            ))}
          </div>
        </div>

        {/* Risultato ultimo benchmark */}
        <div style={{
          fontFamily:MONO, fontSize:10.5, lineHeight:1.4,
          color:"rgba(255,255,255,0.6)",
        }}>{formatProbeText(probe)}</div>

        {/* Rifai il test */}
        <button onClick={rerunTest} disabled={busy} style={{
          padding:"8px 0",
          background:"transparent",
          border:`1.5px solid ${busy ? "rgba(255,255,255,0.14)" : "#E8621A"}`,
          borderRadius:8, cursor: busy ? "default" : "pointer",
          fontFamily:FONT, fontWeight:700, fontSize:11, letterSpacing:"0.08em",
          textTransform:"uppercase",
          color: busy ? "rgba(255,255,255,0.4)" : "#E8621A",
          transition:"all 0.1s",
        }}>{busy ? "Misuro…" : "Rifai il test"}</button>
      </div>
    </div>
  );
}
