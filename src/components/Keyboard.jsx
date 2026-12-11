/**
 * NOVA — Keyboard.jsx
 * Tastiera a 2 ottave, velocity dalla posizione Y del tocco — estratta da
 * SynthPanel.jsx per vivere nella bottom bar persistente (App.jsx), visibile
 * su tutte le tab.
 *
 * Hit-testing: i tasti bianchi/neri sono puramente visivi (pointerEvents:
 * "none") — tutta l'interazione passa da un handler unico sul contenitore,
 * che decide a quale tasto assegnare il tocco via geometria (vedi hitTest).
 * Necessario perché lo z-index dei neri (sempre sopra) intercetterebbe
 * nativamente ogni tocco nella loro area, anche quando il punto è chiaramente
 * più vicino al centro del bianco sottostante — un problema che CSS/
 * pointer-events da soli non possono risolvere (serve sapere la posizione
 * esatta del tocco, non solo "quale elemento c'è sopra").
 */
import { useRef, useCallback } from "react";
import { useTheme } from "../theme.js";

const WHITE_STEPS = new Set([0,2,4,5,7,9,11]);
const BLACK_POS = { 1:0.65, 3:1.65, 6:3.65, 8:4.65, 10:5.65 };
const BLACK_HEIGHT_PCT = 60; // deve combaciare con lo style height:"60%" dei tasti neri

export default function Keyboard({ octave, onNoteOn, onNoteOff, active }) {
  const C = useTheme();
  const NUM = 24; // 2 ottave
  const whites = [], blacks = [];
  let wi = 0;
  for (let i = 0; i < NUM; i++) {
    const midi = 12 * (octave + 1) + i;
    const step = i % 12;
    if (WHITE_STEPS.has(step)) {
      whites.push({ midi, wi });
      wi++;
    }
  }
  wi = 0;
  for (let i = 0; i < NUM; i++) {
    const midi = 12 * (octave + 1) + i;
    const step = i % 12;
    if (WHITE_STEPS.has(step)) { wi++; continue; }
    const offset = Math.floor(i / 12) * 7 + (BLACK_POS[step] ?? 0);
    blacks.push({ midi, offset });
  }

  const pressed = new Set(active || []);
  const keyW = 100 / whites.length;

  // Geometria REALE per l'hit-test — usa il keyW pieno per i bianchi (non il
  // -0.3% del rendering, che è solo un hairline estetico tra un tasto e
  // l'altro): così tassellano l'intera larghezza senza buchi e ogni x%
  // appartiene sempre esattamente a un bianco.
  const whiteGeom = whites.map(({ midi, wi: idx }) => ({
    midi, left: idx * keyW, right: (idx + 1) * keyW, center: idx * keyW + keyW / 2,
  }));
  const blackW = keyW * 0.6;
  const blackGeom = blacks.map(({ midi, offset }) => ({
    midi, left: offset * keyW, right: offset * keyW + blackW, center: offset * keyW + blackW / 2,
  }));

  const containerRef  = useRef(null);
  const activePointers = useRef(new Map()); // pointerId → midi attualmente suonato

  // Decide quale tasto risponde a un punto (x%,y%) del contenitore.
  // Sotto la banda dei neri (y >= 60%), o se in quella banda nessun nero
  // copre x: vince sempre il bianco sottostante — identico a oggi, il nero
  // non c'entra nulla lì. Se invece x cade anche dentro il box di un nero:
  // la fascia di sovrapposizione tra i due tasti viene divisa a metà — vince
  // chi ha il centro dalla stessa parte del tocco rispetto a quel punto
  // medio (non il centro dell'INTERO tasto: per un bianco largo sarebbe
  // troppo lontano dalla zona contesa per contare mai davvero).
  const hitTest = useCallback((xPct, yPct) => {
    const white = whiteGeom.find(w => xPct >= w.left && xPct < w.right) ?? whiteGeom[whiteGeom.length - 1];
    if (!white) return null;
    if (yPct >= BLACK_HEIGHT_PCT) return white.midi;
    const black = blackGeom.find(b => xPct >= b.left && xPct < b.right);
    if (!black) return white.midi;
    const overlapStart = Math.max(white.left, black.left);
    const overlapEnd   = Math.min(white.right, black.right);
    const mid = (overlapStart + overlapEnd) / 2;
    const xSide     = xPct < mid;
    const whiteSide = white.center < mid;
    return xSide === whiteSide ? white.midi : black.midi;
  }, [whiteGeom, blackGeom]);

  const pointFromEvent = (e) => {
    const rect = containerRef.current.getBoundingClientRect();
    return {
      xPct: ((e.clientX - rect.left) / rect.width) * 100,
      yPct: ((e.clientY - rect.top) / rect.height) * 100,
    };
  };

  const velocityFromY = (yPct) => {
    const vel = Math.max(0.3, Math.min(1.0, 0.3 + (yPct / 100) * 0.7));
    return isFinite(vel) ? vel : 0.8;
  };

  const releasePointer = (pointerId) => {
    const midi = activePointers.current.get(pointerId);
    if (midi === undefined) return;
    activePointers.current.delete(pointerId);
    onNoteOff?.(midi);
  };

  const onDown = (e) => {
    e.preventDefault();
    const { xPct, yPct } = pointFromEvent(e);
    const midi = hitTest(xPct, yPct);
    if (midi == null) return;
    try { containerRef.current.setPointerCapture(e.pointerId); } catch (_) {}
    activePointers.current.set(e.pointerId, midi);
    onNoteOn?.(midi, velocityFromY(yPct));
  };

  const onMove = (e) => {
    if (!activePointers.current.has(e.pointerId)) return;
    const { xPct, yPct } = pointFromEvent(e);
    const midi = hitTest(xPct, yPct);
    // Il dito è scivolato fuori dal tasto originale: si rilascia, come oggi
    // con onPointerLeave — non si accende una nuova nota (nessun glissando,
    // comportamento invariato rispetto a prima di questo fix).
    if (midi !== activePointers.current.get(e.pointerId)) releasePointer(e.pointerId);
  };

  const onUp = (e) => {
    try { containerRef.current.releasePointerCapture(e.pointerId); } catch (_) {}
    releasePointer(e.pointerId);
  };

  return (
    <div ref={containerRef}
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
      style={{ position:"relative", height:72, background:C.bg,
      borderTop:"2px solid rgba(26,26,26,0.2)", userSelect:"none", touchAction:"none",
      cursor:"pointer" }}>
      {/* Tasti bianchi — puramente visivi, vedi hitTest sopra */}
      {whites.map(({ midi, wi: idx }) => (
        <div key={midi}
          style={{
            position:"absolute", left:`${idx * keyW}%`, width:`${keyW - 0.3}%`,
            top:0, height:"100%",
            background: pressed.has(midi) ? `${C.accent}cc` : C.wk,
            border:`1px solid ${C.line}`,
            borderRadius:"0 0 5px 5px",
            boxSizing:"border-box",
            transition:"background 0.05s",
            pointerEvents:"none",
          }}
        />
      ))}
      {/* Tasti neri — puramente visivi, vedi hitTest sopra */}
      {blacks.map(({ midi, offset }) => (
        <div key={midi}
          style={{
            position:"absolute", left:`${offset * keyW}%`, width:`${keyW * 0.6}%`,
            top:0, height:"60%", zIndex:2,
            background: pressed.has(midi) ? C.accent : C.bk,
            border:`1px solid #000`,
            borderRadius:"0 0 4px 4px",
            boxSizing:"border-box",
            transition:"background 0.05s",
            pointerEvents:"none",
          }}
        />
      ))}
    </div>
  );
}
