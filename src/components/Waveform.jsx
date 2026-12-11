/**
 * NOVA — Waveform.jsx
 * Oscilloscopio FLAT GREEN (desktop style): una sola polyline vettoriale
 * leggera dal segnale TIME-DOMAIN dell'AnalyserNode.
 *
 * Hardening low-end: rimosse le 5 bande colorate, i gradienti radiali,
 * shadowBlur e l'animazione di fase. Ora solo fill flat + una linea verde
 * fosforo (stile oscilloscopio da banco). Costo GPU/main-thread minimo: una
 * beginPath + ~fftSize lineTo per frame su rAF STATICO a 30fps (nessun timer,
 * nessuno state extra) e buffer time-domain riusato (zero allocazioni).
 */
import { useRef, useEffect } from "react";

const BG     = "#0a0a0a";   // sfondo flat scuro
const LINE   = "#22E060";   // verde fosforo desktop
const CENTER = "#1d2a22";   // graticola appena visibile

// Oscilloscopio POLARE (radar style): campioni time-domain mappati su raggio
// attorno al centro. Silenzio = anello a metà raggio; ampiezza positiva →
// fuori, negativa → dentro. UNA sola polyline chiusa, flat green, nessun
// gradiente/shadow — stessa leggerezza del percorso lineare.
function drawRadar(ctx, W, H, analyser, active, buf, color) {
  const cx = W / 2, cy = H / 2;
  const r = Math.max(10, Math.min(W, H) / 2 - 4);

  // graticola flat: cerchio esterno, assi, anello di riposo
  ctx.strokeStyle = CENTER;
  ctx.lineWidth   = 1;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx - r, cy); ctx.lineTo(cx + r, cy); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx, cy - r); ctx.lineTo(cx, cy + r); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.5, 0, Math.PI * 2); ctx.stroke();

  // traccia radar
  ctx.strokeStyle = color;
  ctx.lineWidth   = 1.5;
  ctx.lineJoin    = "round";
  ctx.lineCap     = "round";
  ctx.beginPath();
  if (analyser && active) {
    analyser.getByteTimeDomainData(buf);
    const n    = buf.length;
    const rMin = r * 0.2;
    const span = r - rMin;
    for (let i = 0; i <= n; i++) {
      const ang = (i / n) * Math.PI * 2;
      const v   = (buf[i % n] - 128) / 128;          // -1..+1
      const rr  = rMin + (v * 0.5 + 0.5) * span;     // silenzio → metà raggio
      const x = cx + Math.cos(ang) * rr;
      const y = cy + Math.sin(ang) * rr;
      if (i === 0) ctx.moveTo(x, y);
      else         ctx.lineTo(x, y);
    }
    ctx.closePath();
  } else {
    ctx.arc(cx, cy, r * 0.5, 0, Math.PI * 2);        // riposo
  }
  ctx.stroke();
}

export default function Waveform({ analyser, height = 80, active = true, color = LINE, circular = false, style = {} }) {
  const canvasRef = useRef(null);
  const rafRef    = useRef(null);
  const bufRef    = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const strokeColor = color || LINE;
    // Buffer time-domain riusato per tutta la vita del loop.
    bufRef.current = new Uint8Array(analyser?.fftSize ?? 1024);

    // Disegno a 30 fps statici (rAF leggero, nessun timer/state extra).
    const FRAME_MS = 1000 / 30;
    let lastDraw = 0;
    const draw = (ts) => {
      rafRef.current = requestAnimationFrame(draw);
      if (ts - lastDraw < FRAME_MS) return;
      lastDraw = ts;

      const W = canvas.width, H = canvas.height;
      if (!W || !H) return;

      // sfondo flat
      ctx.fillStyle = BG;
      ctx.fillRect(0, 0, W, H);

      if (circular) {
        drawRadar(ctx, W, H, analyser, active, bufRef.current, strokeColor);
        return;
      }

      // linea di riferimento centrale
      ctx.strokeStyle = CENTER;
      ctx.lineWidth   = 1;
      ctx.beginPath();
      ctx.moveTo(0, H / 2);
      ctx.lineTo(W, H / 2);
      ctx.stroke();

      // polyline time-domain: UNA linea verde flat, niente gradienti/shadow
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth   = 1.5;
      ctx.lineJoin    = "round";
      ctx.lineCap     = "round";
      ctx.beginPath();
      if (analyser && active) {
        const buf = bufRef.current;
        analyser.getByteTimeDomainData(buf);
        const n  = buf.length;
        const cx = H / 2, amp = H / 2 - 2;
        for (let i = 0; i < n; i++) {
          const x = (i / n) * W;
          const y = cx + ((buf[i] - 128) / 128) * amp;
          if (i === 0) ctx.moveTo(x, y);
          else         ctx.lineTo(x, y);
        }
      } else {
        // nessun segnale: linea piatta al centro
        ctx.moveTo(0, H / 2);
        ctx.lineTo(W, H / 2);
      }
      ctx.stroke();
    };

    rafRef.current = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafRef.current);
  }, [analyser, active, color, circular]);

  // resize observer
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const effectiveH = Math.max(32, height);
    const ro = new ResizeObserver(() => {
      canvas.width  = canvas.offsetWidth;
      canvas.height = canvas.offsetHeight;
    });
    ro.observe(canvas);
    canvas.width  = canvas.offsetWidth  || 300;
    canvas.height = canvas.offsetHeight || effectiveH;
    return () => ro.disconnect();
  }, [height]);

  return (
    <canvas
      ref={canvasRef}
      style={{
        width: "100%",
        height: Math.max(32, height),
        borderRadius: 6,
        border: "1px solid #222",
        display: "block",
        ...style,
      }}
    />
  );
}
