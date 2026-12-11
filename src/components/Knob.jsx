/**
 * NOVA — Knob.jsx  (TR-909 style)
 */
import { useEffect, useRef, useId } from "react";
import { useTheme } from "../theme.js";
import EditableValue from "./EditableValue.jsx";

const FONT = "'Oswald','Inter','Helvetica Neue',system-ui,sans-serif";
const MONO = "'Space Mono',monospace";

export default function Knob({ label, value, min, max, onChange, fmt, sz = 48, color, horizontal = false }) {
  const C      = useTheme();
  const uid    = useId();
  const gradId = `kng${uid.replace(/[^a-z0-9]/gi,"")}`;
  const drag   = useRef(null);
  const cbRef  = useRef(onChange); cbRef.current = onChange;
  const minR   = useRef(min);      minR.current  = min;
  const maxR   = useRef(max);      maxR.current  = max;
  const valRef = useRef(value);    valRef.current = value;

  const accentCol = color || "#E8621A";

  useEffect(() => {
    const move = (e) => {
      if (!drag.current) return;
      e.preventDefault();
      const y = e.touches ? e.touches[0].clientY : e.clientY;
      const d = (drag.current.y - y) / 155 * (maxR.current - minR.current);
      cbRef.current(Math.max(minR.current, Math.min(maxR.current, drag.current.v + d)));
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
    drag.current = { y, v: valRef.current };
  };

  const t   = Math.max(0, Math.min(1, (value - min) / (max - min)));
  const rot = -135 + t * 270;
  const r   = sz / 2 - 4;
  const cx  = sz / 2, cy = sz / 2;

  // Full 270° background arc: from -135° to +135°
  const a1    = -135 * Math.PI / 180;
  const aEnd  =  135 * Math.PI / 180;
  const bx1 = cx + r * Math.cos(a1),   by1 = cy + r * Math.sin(a1);
  const bx2 = cx + r * Math.cos(aEnd), by2 = cy + r * Math.sin(aEnd);

  // Active arc: from -135° to current position
  const a2  = (-135 + t * 270) * Math.PI / 180;
  const x1  = bx1, y1 = by1;
  const x2  = cx + r * Math.cos(a2), y2 = cy + r * Math.sin(a2);
  const lg  = t * 270 > 180 ? 1 : 0;

  // Indicator endpoint (slightly inside the cap)
  const indR = sz / 2 - 10;
  const indX = cx + indR * Math.cos(rot * Math.PI / 180);
  const indY = cy + indR * Math.sin(rot * Math.PI / 180);

  return (
    <div style={{ display:"flex", flexDirection: horizontal ? "row" : "column",
      alignItems:"center", gap: horizontal ? 6 : 2, flexShrink: 0,
      ...(horizontal ? null : { width: sz + 12 }) }}>
      <svg width={sz} height={sz}
        onMouseDown={onStart} onTouchStart={onStart}
        style={{ cursor:"ns-resize", userSelect:"none", touchAction:"none",
          filter:"drop-shadow(0 2px 5px rgba(0,0,0,0.5))" }}
      >
        <defs>
          <radialGradient id={gradId} cx="37%" cy="30%" r="70%" fx="37%" fy="30%">
            <stop offset="0%"   stopColor="#3E3830"/>
            <stop offset="55%"  stopColor="#1E1B17"/>
            <stop offset="100%" stopColor="#0C0A08"/>
          </radialGradient>
        </defs>

        {/* Background track arc (full 270°) */}
        <path d={`M${bx1},${by1} A${r},${r} 0 1,1 ${bx2},${by2}`}
          fill="none" stroke="rgba(26,26,26,0.15)" strokeWidth={3} strokeLinecap="round"/>

        {/* Active arc */}
        {t > 0.005 && (
          <path d={`M${x1},${y1} A${r},${r} 0 ${lg},1 ${x2},${y2}`}
            fill="none" stroke={accentCol} strokeWidth={3} strokeLinecap="round"/>
        )}

        {/* Knob cap — radial gradient for 3D relief */}
        <circle cx={cx} cy={cy} r={r - 3} fill={`url(#${gradId})`}/>

        {/* Highlight shine at ~10 o'clock */}
        <circle
          cx={cx - (r-3) * 0.28} cy={cy - (r-3) * 0.30}
          r={(r-3) * 0.18}
          fill="rgba(255,255,255,0.14)"/>

        {/* Indicator line */}
        <line
          x1={cx} y1={cy} x2={indX} y2={indY}
          stroke={accentCol} strokeWidth={2.5} strokeLinecap="round"
        />

        {/* Center dot */}
        <circle cx={cx} cy={cy} r={sz * 0.08} fill="#2A2520"/>
      </svg>

      <div style={{ display:"flex", flexDirection:"column",
        alignItems: horizontal ? "flex-start" : "center", gap:2 }}>
        <div style={{ color:C.text, fontSize:11, fontWeight:600,
          letterSpacing:"0.08em", fontFamily:FONT, textTransform:"uppercase",
          textAlign:"center", lineHeight:1,
          whiteSpace: horizontal ? "nowrap" : undefined }}>{label}</div>
        <EditableValue
          value={value} min={min} max={max}
          onCommit={onChange}
          format={fmt}
          style={{ color:accentCol, fontSize:11, fontWeight:400,
            fontFamily:MONO, textAlign:"center",
            whiteSpace: horizontal ? "nowrap" : undefined }}
        />
      </div>
    </div>
  );
}
