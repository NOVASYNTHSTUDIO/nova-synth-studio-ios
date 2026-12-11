/**
 * NOVA — ChordPanel.jsx  v3.1
 * Fix bug 1: setKey non doppia-conta baseKey+transpose
 * Fix bug 3: chordMode snappa le note ai toni dell'accordo scelto
 */

const C = {
  bg:    "#F4EFE6",
  sec:   "#EBE6DC",
  line:  "#C8C3B9",
  text:  "#1A1A1A",
  dim:   "#6B6560",
  dimHi: "#4A4540",
  accent:"#FF6B00",
  teal:  "#006E5C",
  red:   "#CC1100",
};

const FONT = "'Inter','Barlow','Helvetica Neue',system-ui,sans-serif";

const NOTES = [
  { name:"C",  semitone:0,  color:"#CC4800" },
  { name:"C#", semitone:1,  color:"#5522AA" },
  { name:"D",  semitone:2,  color:"#0044CC" },
  { name:"D#", semitone:3,  color:"#5522AA" },
  { name:"E",  semitone:4,  color:"#006633" },
  { name:"F",  semitone:5,  color:"#886600" },
  { name:"F#", semitone:6,  color:"#5522AA" },
  { name:"G",  semitone:7,  color:"#AA0066" },
  { name:"G#", semitone:8,  color:"#5522AA" },
  { name:"A",  semitone:9,  color:"#006E5C" },
  { name:"A#", semitone:10, color:"#5522AA" },
  { name:"B",  semitone:11, color:"#0066CC" },
];

const CHORD_MODES = [
  { label:"SINGLE",  intervals:[0] },
  { label:"MAJ",     intervals:[0,4,7] },
  { label:"MIN",     intervals:[0,3,7] },
  { label:"DOM7",    intervals:[0,4,7,10] },
  { label:"MAJ7",    intervals:[0,4,7,11] },
  { label:"MIN7",    intervals:[0,3,7,10] },
  { label:"SUS4",    intervals:[0,5,7] },
  { label:"DIM",     intervals:[0,3,6] },
];

import { useState, useRef, useEffect } from "react";

const MIDI_MIN = 0;
const MIDI_MAX = 127;
const RANGE    = MIDI_MAX - MIDI_MIN + 1;  // 128

// Restituisce {minNi, maxNi} (indici 0..RANGE-1) per le note attive nella griglia.
// Restituisce null se la griglia è vuota.
function calcPatternRange(grid) {
  let minNi = RANGE, maxNi = -1;
  for (let ni = 0; ni < RANGE; ni++) {
    for (let st = 0; st < 32; st++) {
      if (grid[ni]?.[st]) { if (ni < minNi) minNi = ni; if (ni > maxNi) maxNi = ni; }
    }
  }
  return maxNi === -1 ? null : { minNi, maxNi };
}

// Costruisce una griglia traslata di `semitones` semitoni.
// `semitones` deve essere già clampato a livello di pattern — nessun clamp per-nota qui.
function buildTransposedGrid(sourceGrid, semitones) {
  const g = Array.from({ length: RANGE }, () => Array(32).fill(false));
  for (let ni = 0; ni < RANGE; ni++) {
    for (let st = 0; st < 32; st++) {
      if (!sourceGrid[ni]?.[st]) continue;
      const newNi = ni + semitones;
      if (newNi >= 0 && newNi < RANGE) g[newNi][st] = true;
    }
  }
  return g;
}

// Snappa ogni nota al tono più vicino dell'accordo `intervals` con root `rootSemitone` (0-11)
function buildSnappedGrid(sourceGrid, rootSemitone, intervals) {
  if (!intervals || intervals.length === 0) return sourceGrid;
  const g = Array.from({ length: RANGE }, () => Array(32).fill(false));
  for (let ni = 0; ni < RANGE; ni++) {
    for (let st = 0; st < 32; st++) {
      if (!sourceGrid[ni]?.[st]) continue;
      const midi = ni + MIDI_MIN;
      let best = midi;
      let bestDist = Infinity;
      for (const interval of intervals) {
        const chordClass = ((rootSemitone + interval) % 12 + 12) % 12;
        // Cerca il tono più vicino in ±1 ottava rispetto alla nota originale
        const baseOct = Math.round((midi - chordClass) / 12);
        for (const o of [baseOct - 1, baseOct, baseOct + 1]) {
          const candidate = o * 12 + chordClass;
          const dist = Math.abs(candidate - midi);
          if (dist < bestDist && candidate >= MIDI_MIN && candidate <= MIDI_MAX) {
            bestDist = dist;
            best = candidate;
          }
        }
      }
      const newNi = best - MIDI_MIN;
      if (newNi >= 0 && newNi < RANGE) g[newNi][st] = true;
    }
  }
  return g;
}

// Sincronizza la griglia nel sequencer per la traccia attiva, sulla bank
// esplicita: in song mode la bank attiva del motore segue il playback, non
// la UI, quindi la scrittura implicita finirebbe nella bank sbagliata.
function syncToSequencer(seq, grid, activeTrack, synthBank) {
  for (let st = 0; st < 32; st++) {
    const notes = [];
    for (let ni = 0; ni < RANGE; ni++) {
      if (grid[ni]?.[st]) notes.push({ note: ni + MIDI_MIN, vel:0.8, len:0.5, active:true });
    }
    seq?.setMelodicStepAt(synthBank, activeTrack, st, notes.length ? notes : null);
  }
}

// trackGrid:    [RANGE][32] boolean — grid della traccia attiva
// setTrackGrid: (newGrid) => void
// activeTrack:  0-3
export default function ChordPanel({ trackGrid, setTrackGrid, activeTrack, synthBank, sequencer, visible, onClose }) {
  // Hooks sempre prima dell'early return (Rules of Hooks)
  const [baseKey,    setBaseKey]    = useState(0);
  const [chordMode,  setChordMode]  = useState(0);
  const [transpose,  setTranspose]  = useState(0);
  const [limitFlash, setLimitFlash] = useState(false);
  const flashRef = useRef(null);

  // Ref sempre aggiornato: evita stale closure su trackGrid tra render successivi
  const gridRef = useRef(trackGrid);
  gridRef.current = trackGrid;
  // Baseline catturata all'apertura del pannello (o dopo ogni setKey).
  // applyTranspose lavora sempre da qui, non dalla griglia corrente già alterata,
  // così RST ripristina esattamente la griglia originale senza accumulo di errori di clamp.
  const baselineRef  = useRef(trackGrid);
  const transposeRef = useRef(0);
  const prevVisRef   = useRef(false);

  // Snapshot at panel open (false→true): captures current trackGrid as the
  // invariant starting point for all transpositions in this session.
  // Runs synchronously during render so it's available before any click handler fires.
  if (visible && !prevVisRef.current) {
    baselineRef.current  = trackGrid.map(row => [...row]);
    transposeRef.current = 0;
  }
  prevVisRef.current = visible;

  // Reset display counters when panel opens (after snapshot above already committed).
  useEffect(() => {
    if (visible) {
      setTranspose(0); setBaseKey(0); setLimitFlash(false);
      if (flashRef.current) { clearTimeout(flashRef.current); flashRef.current = null; }
    }
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!visible) return null;

  const seq = sequencer?.current;

  // ── ±1/±8va: trasla le note dal baseline, aggiorna transpose ─────────────
  const applyTranspose = (semitones) => {
    const range   = calcPatternRange(baselineRef.current);
    const rawNewT = transposeRef.current + semitones;
    let   newT    = rawNewT;
    if (range) {
      // Clamp the whole-pattern shift so no note falls outside [0, RANGE-1].
      // This preserves all relative distances — the pattern moves as a rigid block.
      const maxUp   = (RANGE - 1) - range.maxNi;
      const maxDown = -range.minNi;
      newT = Math.max(maxDown, Math.min(maxUp, rawNewT));
    }
    if (newT === transposeRef.current) {
      if (rawNewT !== transposeRef.current) {
        setLimitFlash(true);
        if (flashRef.current) clearTimeout(flashRef.current);
        flashRef.current = setTimeout(() => setLimitFlash(false), 500);
      }
      return;
    }
    transposeRef.current = newT;
    const newGrid = buildTransposedGrid(baselineRef.current, newT);
    setTrackGrid(newGrid);
    syncToSequencer(seq, newGrid, activeTrack, synthBank);
    setTranspose(newT);
  };

  // ── Click tonalità: trasponi alla key target + eventuale snap accordo ─────
  const setKey = (semitone) => {
    // Use transposeRef (always current) — closure `transpose` can be stale on rapid ±1 clicks.
    const currentTranspose = transposeRef.current;
    const currentKeyVal = ((baseKey + currentTranspose) % 12 + 12) % 12;
    let diff = semitone - currentKeyVal;
    if (diff > 6)  diff -= 12;
    if (diff < -6) diff += 12;

    // Apply the same pattern-level clamp as applyTranspose.
    // Without this, a stale-inflated totalShift could push notes outside RANGE and lose them.
    const range = calcPatternRange(baselineRef.current);
    let totalShift = currentTranspose + diff;
    if (range) {
      const maxUp   = (RANGE - 1) - range.maxNi;
      const maxDown = -range.minNi;
      totalShift = Math.max(maxDown, Math.min(maxUp, totalShift));
    }

    let newGrid = buildTransposedGrid(baselineRef.current, totalShift);
    // Se modalità accordo attiva, snappa al chord
    if (chordMode > 0) {
      newGrid = buildSnappedGrid(newGrid, semitone, CHORD_MODES[chordMode].intervals);
    }
    setTrackGrid(newGrid);
    syncToSequencer(seq, newGrid, activeTrack, synthBank);

    // Commit: la griglia risultante diventa il nuovo baseline, transpose torna a 0
    baselineRef.current  = newGrid;
    transposeRef.current = 0;
    setBaseKey(semitone);
    setTranspose(0);
  };

  // RST: ripristina il baseline esatto (nessun ricalcolo, nessun errore di clamp)
  const handleRst = () => {
    const restored = baselineRef.current;
    setTrackGrid(restored);
    syncToSequencer(seq, restored, activeTrack, synthBank);
    transposeRef.current = 0;
    setTranspose(0);
    setBaseKey(0);
  };

  const currentKey = ((baseKey + transpose) % 12 + 12) % 12;

  return (
    <div style={{
      position:"fixed", inset:0,
      background:"rgba(0,0,0,0.75)",
      zIndex:200,
      display:"flex", alignItems:"flex-end", justifyContent:"center",
    }} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>

      <div style={{
        width:"100%", maxWidth:480,
        background:C.bg,
        border:`1px solid ${C.line}`,
        borderRadius:"18px 18px 0 0",
        padding:"0 0 24px",
        fontFamily: FONT,
      }}>

        {/* Header */}
        <div style={{
          display:"flex", alignItems:"center", gap:10,
          padding:"14px 18px 12px",
          borderBottom:`1px solid ${C.line}`,
        }}>
          <svg viewBox="0 0 24 24" fill="none" stroke={C.teal} strokeWidth="2"
            strokeLinecap="round" width={20} height={20}>
            <circle cx="12" cy="12" r="3"/>
            <path d="M12 2v3M12 19v3M4.22 4.22l2.12 2.12M17.66 17.66l2.12 2.12M2 12h3M19 12h3M4.22 19.78l2.12-2.12M17.66 6.34l2.12-2.12"/>
          </svg>
          <span style={{
            flex:1, fontWeight:800, fontSize:14,
            letterSpacing:"0.12em", textTransform:"uppercase", color:C.teal,
          }}>CHORD / TRANSPOSE</span>
          <button onClick={onClose} style={{
            background:"none", border:"none", color:C.dim,
            fontSize:22, cursor:"pointer", lineHeight:1,
          }}>✕</button>
        </div>

        {/* Modalità accordo */}
        <div style={{ padding:"10px 14px 6px" }}>
          <div style={{
            fontFamily:FONT, fontWeight:700, fontSize:12,
            letterSpacing:"0.12em", textTransform:"uppercase",
            color:C.dim, marginBottom:8,
          }}>MODALITÀ</div>
          <div style={{ display:"flex", flexWrap:"wrap", gap:6 }}>
            {CHORD_MODES.map((m, i) => (
              <button key={i} onClick={() => setChordMode(i)} style={{
                background: chordMode===i ? C.teal : C.sec,
                color:      chordMode===i ? "#fff" : C.dim,
                border:     `1.5px solid ${chordMode===i ? C.teal : C.line}`,
                borderRadius:6, padding:"6px 10px", cursor:"pointer",
                fontFamily:FONT, fontWeight:700, fontSize:11,
                letterSpacing:"0.08em", textTransform:"uppercase",
                transition:"all 0.1s",
              }}>
                {m.label}
              </button>
            ))}
          </div>
          {chordMode > 0 && (
            <div style={{ marginTop:6, fontSize:12, color:C.dim, fontFamily:FONT }}>
              ✦ Clic su una tonalità traspone <b style={{color:C.teal}}>e snappa</b> al {CHORD_MODES[chordMode].label} più vicino
            </div>
          )}
        </div>

        {/* Tastiera tonalità */}
        <div style={{ padding:"10px 14px" }}>
          <div style={{
            fontFamily:FONT, fontWeight:700, fontSize:12,
            letterSpacing:"0.12em", textTransform:"uppercase",
            color:C.dim, marginBottom:8,
          }}>TONALITÀ  <span style={{ color:C.accent }}>
            {NOTES[currentKey].name}
            {chordMode > 0 ? " " + CHORD_MODES[chordMode].label : ""}
          </span></div>

          <div style={{ display:"grid", gridTemplateColumns:"repeat(6,1fr)", gap:6 }}>
            {NOTES.map(({ name, semitone, color }) => {
              const isActive = currentKey === semitone;
              const isSharp  = name.includes("#");
              return (
                <button key={semitone} onClick={() => setKey(semitone)} style={{
                  padding:"12px 4px",
                  background: isActive ? color : isSharp ? "#DDDAD0" : C.sec,
                  color:      isActive ? "#fff" : isSharp ? C.dimHi : C.text,
                  border:     `2px solid ${isActive ? color : C.line}`,
                  borderRadius:8, cursor:"pointer",
                  fontFamily:FONT, fontWeight:800, fontSize:14,
                  letterSpacing:"0.04em",
                  boxShadow:  isActive ? `0 0 12px ${color}66` : "none",
                  transition:"all 0.12s",
                }}>
                  {name}
                </button>
              );
            })}
          </div>
        </div>

        {/* Trasponi manuale */}
        <div style={{ padding:"4px 14px 0" }}>
          <div style={{
            fontFamily:FONT, fontWeight:700, fontSize:12,
            letterSpacing:"0.12em", textTransform:"uppercase",
            color:C.dim, marginBottom:8,
          }}>TRASPONI MANUALE</div>
          <div style={{ display:"flex", alignItems:"center", gap:10 }}>
            <button onClick={() => applyTranspose(-12)} style={btnStyle(C.dim)}>−8va</button>
            <button onClick={() => applyTranspose(-1)}  style={btnStyle(C.dim)}>−1</button>
            <div style={{
              flex:1, textAlign:"center",
              fontFamily:FONT, fontWeight:800, fontSize:18,
              color: limitFlash ? C.red : transpose === 0 ? C.dim : C.accent,
              letterSpacing:"0.1em",
              transition:"color 0.15s",
            }}>
              {limitFlash ? "LIMIT" : `${transpose > 0 ? "+" : ""}${transpose} st`}
            </div>
            <button onClick={() => applyTranspose(+1)}  style={btnStyle(C.accent)}>+1</button>
            <button onClick={() => applyTranspose(+12)} style={btnStyle(C.accent)}>+8va</button>
            <button onClick={handleRst}                 style={btnStyle(C.red)}>RST</button>
          </div>
        </div>

        {/* Info */}
        <div style={{
          margin:"12px 14px 0", padding:"8px 12px",
          background:C.sec, borderRadius:8,
          fontFamily:FONT, fontWeight:600, fontSize:12,
          color:C.dim, letterSpacing:"0.06em", lineHeight:1.6,
        }}>
          ✦ Traccia {activeTrack+1} · Bank {synthBank+1} — la batteria non viene toccata
        </div>
      </div>
    </div>
  );
}

function btnStyle(color) {
  return {
    background:C.sec, color, border:`1.5px solid ${color}88`,
    borderRadius:7, padding:"8px 12px", cursor:"pointer",
    fontFamily:"'Inter',system-ui,sans-serif", fontWeight:700, fontSize:12,
    letterSpacing:"0.08em", textTransform:"uppercase",
  };
}
