/**
 * VuMeter — compact RMS level bar with peak hold, FLAT GREEN.
 * Reads AnalyserNode via getByteTimeDomainData; updates DOM directly
 * (no React state) to avoid re-renders every animation frame.
 * Hardening low-end: rimosso il gradiente colorato (verde→giallo→rosso) in
 * favore di una barra flat verde — stessi dati, costo di compositing minimo.
 */
import { useRef, useEffect } from "react";

export default function VuMeter({ analyser, height = 8 }) {
  const barRef   = useRef(null);
  const peakRef  = useRef(null);
  const rafRef   = useRef(null);
  const stateRef = useRef({ buf: null, peak: 0 });

  useEffect(() => {
    if (!analyser) return;
    stateRef.current.buf  = new Uint8Array(analyser.fftSize);
    stateRef.current.peak = 0;

    // Come per Waveform: 30 fps statici. Un indicatore di livello non
    // guadagna nulla dai frame in più; il loop è rAF puro, nessun timer extra.
    const FRAME_MS = 1000 / 30;
    let lastDraw = 0;

    const draw = (ts = 0) => {
      rafRef.current = requestAnimationFrame(draw);
      if (ts - lastDraw < FRAME_MS) return;
      // Il decadimento del picco era 0.003 per frame, cioè legato al frame
      // rate: a 30 fps scenderebbe alla metà della velocità. Ora è calcolato
      // sul tempo trascorso, così il comportamento resta quello di prima.
      const dt = lastDraw ? (ts - lastDraw) : FRAME_MS;
      lastDraw = ts;

      const { buf } = stateRef.current;
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) {
        const d = (buf[i] - 128) / 128;
        sum += d * d;
      }
      const rms   = Math.sqrt(sum / buf.length);
      const db    = 20 * Math.log10(Math.max(rms, 1e-10));
      const level = Math.max(0, Math.min(1, (db + 60) / 60));

      let { peak } = stateRef.current;
      peak = level > peak ? level : Math.max(0, peak - 0.003 * (dt / 16.667));
      stateRef.current.peak = peak;

      if (barRef.current)
        barRef.current.style.width = `${level * 100}%`;
      if (peakRef.current)
        peakRef.current.style.left = `${Math.min(0.97, peak) * 100}%`;
      // Il frame successivo è già schedulato in cima a draw: rischedularlo
      // anche qui ne creerebbe due per giro, raddoppiando il loop ogni volta.
    };

    rafRef.current = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(rafRef.current); rafRef.current = null; };
  }, [analyser]);

  return (
    <div style={{
      width: "100%", height, borderRadius: 2,
      background: "#14301f", overflow: "hidden",
      position: "relative", flexShrink: 0,
    }}>
      {/* active level bar — flat green, niente gradiente */}
      <div ref={barRef} style={{
        position: "absolute", top: 0, left: 0, bottom: 0, width: 0,
        background: "#22E060",
        borderRadius: 2,
      }}/>
      {/* peak hold indicator */}
      <div ref={peakRef} style={{
        position: "absolute", top: 1, bottom: 1, left: 0,
        width: 2, background: "rgba(255,255,255,0.6)", borderRadius: 1,
        transform: "translateX(-1px)",
      }}/>
    </div>
  );
}
