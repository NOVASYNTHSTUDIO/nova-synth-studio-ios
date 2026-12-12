/**
 * NOVA — SequencerPanel.jsx  v3.0
 * Punto 2b: 4 tracce melodiche indipendenti per bank
 *   - ogni traccia ha preset, numSteps e piano roll propri
 *   - modal preset con ricerca per selezionare il preset di ogni traccia
 */
import { useState, useEffect, useRef } from "react";
import ChordPanel from "./ChordPanel.jsx";
import VuMeter from "../components/VuMeter.jsx";
import EditableValue from "../components/EditableValue.jsx";
import { FACTORY, DEFAULTS, merge, getAllUserSlots, getUserNamedPresets } from "../engine/SynthPresets.js";
import { isPremiumUnlocked } from "../engine/premiumStatus.js";
import { Exporter } from "../engine/Exporter.js";
import { useTheme } from "../theme.js";

const FONT = "'Inter','Helvetica Neue',system-ui,sans-serif";

const SUBDIV_VALUES = [2, 3, 4, 5, 6, 7, 8, 12, 16];

const NOTE_LEN_OPTIONS = [
  { label:"1/16", val:0.25 },
  { label:"1/8",  val:0.5  },
  { label:"1/4",  val:1.0  },
  { label:"1/2",  val:2.0  },
  { label:"1/1",  val:4.0  },
  { label:"2/1",  val:8.0  },
];
const lenLabel = (v) => v <= 0.25 ? "16" : v <= 0.5 ? "8" : v <= 1.0 ? "4" : v <= 2.0 ? "2" : v <= 4.0 ? "1" : "2b";
// lenColor is defined inside SequencerPanel where C is available via useTheme

// Solo per il disegno della griglia (specchio di stepsFromQuarters in
// Sequencer.js, che resta l'unica fonte di verità per lo scheduling audio):
// converte la durata scelta dal picker LEN (quarti) in numero di celle da
// disegnare come barra continua.
const stepsFromQuarters = (quarters, subdivision) =>
  Math.max(1, Math.round((quarters ?? 0.5) * (subdivision ?? 16) / 4));
// Inversa esatta di stepsFromQuarters a subdivision invariata — usata per
// riportare in quarti (l'unità con cui allStepLens è persistito/serializzato)
// il numero di step scelto trascinando il bordo della barra.
const quartersFromSteps = (steps, subdivision) =>
  Math.max(1, steps ?? 1) * 4 / (subdivision ?? 16);

const NOTE_NAMES  = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];
const midiName    = (m) => `${NOTE_NAMES[m%12]}${Math.floor(m/12)-1}`;
const MIDI_MIN    = 0;
const MIDI_MAX    = 127;
const MIDI_RANGE  = MIDI_MAX - MIDI_MIN + 1;  // 128 notes
const SHARP_SET   = new Set([1,3,6,8,10]);
// Legacy grid format (MIDI 36-96, 61 notes) — used only for migrating old saved kits
const LEGACY_MIDI_MIN   = 36;
const LEGACY_MIDI_RANGE = 61;
const NUM_BANKS   = 32;
const NUM_TRACKS  = 4;

const emptyTrackGrid    = () => Array.from({ length: MIDI_RANGE }, () => Array(32).fill(false));
// Per-nota (mirror di emptyTrackGrid): allStepLens[bank][track][noteIdx][step],
// non più un solo valore condiviso per step — altrimenti cambiare la durata di
// una nota in un accordo (stesso step, pitch diverse) modifica anche le altre.
const emptyTrackStepLens = () => Array.from({ length: MIDI_RANGE }, () => Array(32).fill(0.5));
const emptyBankStepLens  = () => Array.from({ length: NUM_TRACKS }, () => emptyTrackStepLens());
const emptyAllStepLens   = () => Array.from({ length: NUM_BANKS  }, () => emptyBankStepLens());

// Migra un vecchio stepLens per-step (Array(32) di numeri) al nuovo formato
// per-nota (Array(MIDI_RANGE) di Array(32)): il valore condiviso viene
// applicato a tutte le righe — identico comportamento del vecchio formato
// finché l'utente non modifica una singola nota, da quel momento in poi le
// note dello stesso step diventano indipendenti.
const migrateTrackStepLens = (raw) => {
  if (Array.isArray(raw) && Array.isArray(raw[0])) return raw.map(row => [...row]);
  const flat = Array.isArray(raw) ? raw : Array(32).fill(0.5);
  return Array.from({ length: MIDI_RANGE }, () => flat.map(v => v ?? 0.5));
};
const emptyBankTracks  = () => Array.from({ length: NUM_TRACKS }, () => emptyTrackGrid());
const emptyAllGrids    = () => Array.from({ length: NUM_BANKS  }, () => emptyBankTracks());
const emptyAllMetas    = () =>
  Array.from({ length: NUM_BANKS }, () =>
    Array.from({ length: NUM_TRACKS }, () => ({ presetName:"---", presetState:null, numSteps:16 }))
  );

// Persistenza module-level
let _savedSubdivision = 16;
let _savedGrids = null;
let _savedMetas = null;
const getSavedGrids = () => { if (!_savedGrids) _savedGrids = emptyAllGrids(); return _savedGrids; };
const getSavedMetas = () => { if (!_savedMetas) _savedMetas = emptyAllMetas(); return _savedMetas; };
let _savedStepLens  = null;
const getSavedStepLens = () => { if (!_savedStepLens) _savedStepLens = emptyAllStepLens(); return _savedStepLens; };

// ── API per il Generatore procedurale (GeneratorPanel) ──────────────────────
// Il pannello SEQ è smontato quando è attiva un'altra tab, quindi il Generatore
// non può passare dai suoi setState: scrive direttamente nella persistenza
// module-level, che è la stessa sorgente da cui il pannello si inizializza al
// mount (useState(getSavedGrids)) e da cui syncAllBanksToSeq spinge nel motore
// al primo Play. Nessuna funzione esistente viene toccata.
// NB: se il pannello SEQ fosse montato nello stesso istante non vedrebbe la
// modifica fino al remount — non può succedere, le tab sono mutuamente
// esclusive in App.jsx.
export const getSequencerSubdivision = () => _savedSubdivision;

/**
 * Scrive un pattern di note nella griglia melodica.
 * @param notes  [{ midi, step, len }] — len in quarti (come allStepLens)
 * @param replace true = azzera la traccia prima di scrivere, false = fonde
 * @returns { written, stepNotes } — stepNotes è la traccia risultante nel
 *          formato del motore ([step][{note,vel,len,active}]), così il
 *          chiamante può spingerla nel Sequencer già in play senza ricostruirla
 *          (e senza rischiare di divergere dalla griglia).
 */
export function writeGeneratorPattern({ bank = 0, track = 0, notes = [], numSteps = 16, replace = true }) {
  if (!(bank >= 0 && bank < NUM_BANKS) || !(track >= 0 && track < NUM_TRACKS)) {
    return { written: 0, stepNotes: [] };
  }
  const steps = Math.max(1, Math.min(32, Math.round(numSteps)));
  const grids = getSavedGrids();
  const lens  = getSavedStepLens();
  const metas = getSavedMetas();

  // Copia solo il ramo toccato (bank → track): le altre bank restano gli
  // stessi oggetti, così il mount del pannello non ricostruisce nulla.
  const nextGrids = grids.slice(); nextGrids[bank] = grids[bank].slice();
  const nextLens  = lens.slice();  nextLens[bank]  = lens[bank].slice();
  const nextMetas = metas.slice(); nextMetas[bank] = metas[bank].slice();

  const g = replace ? emptyTrackGrid()     : grids[bank][track].map(row => row.slice());
  const l = replace ? emptyTrackStepLens() : lens[bank][track].map(row => row.slice());

  let written = 0;
  for (const n of notes ?? []) {
    const midi = Math.round(n?.midi);
    const step = Math.round(n?.step);
    if (!(midi >= MIDI_MIN && midi <= MIDI_MAX)) continue;
    if (!(step >= 0 && step < steps)) continue;
    g[midi - MIDI_MIN][step] = true;
    l[midi - MIDI_MIN][step] = n.len ?? 0.5;
    written++;
  }

  nextGrids[bank][track] = g;
  nextLens[bank][track]  = l;
  nextMetas[bank][track] = { ...metas[bank][track], numSteps: steps };
  _savedGrids = nextGrids; _savedStepLens = nextLens; _savedMetas = nextMetas;

  // Foto della traccia risultante nel formato del motore (stessa forma
  // costruita da syncAllBanksToSeq): in modalità fusione include anche le note
  // già presenti, quindi spingerla nel Sequencer non perde nulla.
  const stepNotes = [];
  for (let step = 0; step < steps; step++) {
    const list = [];
    for (let ni = 0; ni < MIDI_RANGE; ni++) {
      if (g[ni][step]) list.push({ note: ni + MIDI_MIN, vel: 0.8, len: l[ni][step] ?? 0.5, active: true });
    }
    stepNotes.push(list);
  }
  return { written, stepNotes };
}

let _savedSongSlots = null;
let _savedSongMode  = false;
let _savedTrackClipboard = null;
let _savedTrackMix  = null;
const defaultTrackMix = () => Array.from({ length: NUM_TRACKS }, () => ({
  volume: 1, pan: 0, mute: false, solo: false,
}));
const getSavedTrackMix = () => { if (!_savedTrackMix) _savedTrackMix = defaultTrackMix(); return _savedTrackMix; };
const getSavedSongSlots = () => {
  if (!_savedSongSlots) _savedSongSlots = [{ drumBank:0, synthBank:0, reps:4 }];
  return _savedSongSlots;
};

// ── Song storage ──────────────────────────────────────────────────────────────
const SONGS_KEY   = "nova_saved_songs";
const readSongs   = () => { try { return JSON.parse(localStorage.getItem(SONGS_KEY) ?? "[]"); } catch { return []; } };
const writeSongs  = (arr) => { try { localStorage.setItem(SONGS_KEY, JSON.stringify(arr)); } catch(e) { console.warn(e); } };
const SONG_LIMIT_FREE    = 3;
const SONG_LIMIT_PREMIUM = 20;

// ── Project storage (v2: salvataggio unico e atomico) ────────────────────────
// Un progetto contiene TUTTO: transport, song slots, note+preset+pad di ogni
// bank, drum kit/params/patterns, mix, synth globale. Le song v1
// (nova_saved_songs) restano caricabili col vecchio flusso, solo arrangement.
const PROJECTS_KEY  = "nova_projects";
const readProjects  = () => { try { return JSON.parse(localStorage.getItem(PROJECTS_KEY) ?? "[]"); } catch { return []; } };
const writeProjects = (arr) => { try { localStorage.setItem(PROJECTS_KEY, JSON.stringify(arr)); } catch(e) { console.warn(e); } };
const PROJECT_LIMIT_FREE    = 3;
const PROJECT_LIMIT_PREMIUM = 10;

// ── Melodic patterns storage ─────────────────────────────────────────────────
const MELODIC_PATTERNS_KEY = "nova_seq_patterns";
const readMelodicKits  = () => { try { return JSON.parse(localStorage.getItem(MELODIC_PATTERNS_KEY) ?? "[]"); } catch { return []; } };
const writeMelodicKits = (arr) => { try { localStorage.setItem(MELODIC_PATTERNS_KEY, JSON.stringify(arr)); } catch(e) { console.warn(e); } };

const isMelodicKitCompatible = (kit) => {
  if (!kit) return false;
  if (!Array.isArray(kit.grids)    || kit.grids.length    !== NUM_TRACKS) return false;
  if (!Array.isArray(kit.metas)    || kit.metas.length    !== NUM_TRACKS) return false;
  if (!Array.isArray(kit.stepLens) || kit.stepLens.length !== NUM_TRACKS) return false;
  // Accept both current 128-note and legacy 61-note (MIDI 36-96) grids — old kits are migrated on load.
  if (!kit.grids.every(tg => Array.isArray(tg) && (tg.length === MIDI_RANGE || tg.length === LEGACY_MIDI_RANGE))) return false;
  return true;
};

// Migrates a legacy 61-note grid (MIDI 36-96) to the full 128-note grid (MIDI 0-127).
// Notes keep their original MIDI pitches — only the array index shifts.
const migrateLegacyGrid = (oldGrid) => {
  const newGrid = Array.from({ length: MIDI_RANGE }, () => Array(32).fill(false));
  for (let ni = 0; ni < LEGACY_MIDI_RANGE; ni++) {
    if (oldGrid[ni]) newGrid[ni + LEGACY_MIDI_MIN] = [...oldGrid[ni]];
  }
  return newGrid;
};

// ── Preset Modal ─────────────────────────────────────────────────────────────
function PresetModal({ visible, onClose, trackIdx, bankIdx, onSelect }) {
  const [query, setQuery] = useState("");
  const C = useTheme();
  if (!visible) return null;

  const filtered = FACTORY.filter(p =>
    p.name.toUpperCase().includes(query.trim().toUpperCase())
  );

  // Preset utente (slot rapidi USER 1-8 + preset con nome) — bug backlog §6:
  // prima assenti dal selettore di traccia, solo i factory erano selezionabili.
  const q = query.trim().toUpperCase();
  const filteredSlots = getAllUserSlots()
    .map((state, i) => state ? { name: `USER ${i + 1}`, state } : null)
    .filter(Boolean)
    .filter(p => p.name.toUpperCase().includes(q));
  const filteredNamed = getUserNamedPresets()
    .filter(p => p.name.toUpperCase().includes(q));

  return (
    <div
      style={{
        position:"fixed", inset:0, background:"rgba(0,0,0,0.78)",
        zIndex:300, display:"flex", alignItems:"flex-end", justifyContent:"center",
      }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div style={{
        width:"100%", maxWidth:480, background:C.bg,
        border:`1px solid ${C.line}`, borderRadius:"18px 18px 0 0",
        display:"flex", flexDirection:"column", maxHeight:"70vh",
        fontFamily:FONT,
      }}>
        {/* Header */}
        <div style={{
          display:"flex", alignItems:"center", gap:10,
          padding:"14px 18px 10px", borderBottom:`1px solid ${C.line}`, flexShrink:0,
        }}>
          <span style={{
            flex:1, fontWeight:800, fontSize:14,
            letterSpacing:"0.10em", textTransform:"uppercase", color:C.teal,
          }}>
            PRESET — TRACCIA {trackIdx + 1}
            <span style={{ color:C.dim, fontWeight:500, marginLeft:8, fontSize:12 }}>
              BANK {bankIdx + 1}
            </span>
          </span>
          <button onClick={onClose} style={{
            background:"none", border:"none", color:C.dim,
            fontSize:22, cursor:"pointer", lineHeight:1,
          }}>✕</button>
        </div>

        {/* Search */}
        <div style={{ padding:"8px 16px 6px", flexShrink:0 }}>
          <input
            type="text"
            placeholder="Cerca preset…"
            value={query}
            onChange={e => setQuery(e.target.value)}
            style={{
              width:"100%", boxSizing:"border-box",
              background:C.sec, border:`1px solid ${C.line}`,
              borderRadius:8, padding:"9px 14px",
              color:C.text, fontSize:13, fontFamily:FONT,
              outline:"none",
            }}
          />
        </div>

        {/* List */}
        <div style={{ overflowY:"auto", flex:1, padding:"4px 10px 16px" }}>
          {/* Global option */}
          <div
            onClick={() => { onSelect(null, null); onClose(); setQuery(""); }}
            style={{
              padding:"11px 14px", borderRadius:8, cursor:"pointer",
              background:C.sec, marginBottom:6,
              display:"flex", alignItems:"center", gap:8,
              border:`1.5px solid ${C.teal}66`,
            }}
          >
            <span style={{ color:C.teal, fontSize:13, fontWeight:700, letterSpacing:"0.06em" }}>
              --- GLOBAL
            </span>
            <span style={{ color:C.dim, fontSize:12 }}>usa il synth corrente</span>
          </div>

          {/* Preset utente: slot rapidi USER 1-8 + preset con nome (backlog §6) */}
          {(filteredSlots.length > 0 || filteredNamed.length > 0) && (
            <div style={{ color:C.dim, fontSize:11, fontWeight:700, letterSpacing:"0.08em", padding:"6px 4px 4px" }}>
              PRESET UTENTE
            </div>
          )}
          {filteredSlots.map(p => (
            <div
              key={`slot-${p.name}`}
              onClick={() => { onSelect(p.name, p.state); onClose(); setQuery(""); }}
              style={{
                padding:"10px 14px", borderRadius:6, cursor:"pointer",
                marginBottom:2,
                background:C.sec,
                color:C.teal, fontSize:13, fontWeight:600,
                letterSpacing:"0.05em",
                border:`1px solid ${C.teal}55`,
                transition:"background 0.08s",
              }}
              onPointerEnter={e => e.currentTarget.style.background="#DDD8CF"}
              onPointerLeave={e => e.currentTarget.style.background=C.sec}
            >
              {p.name}
            </div>
          ))}
          {filteredNamed.map(p => (
            <div
              key={`named-${p.id}`}
              onClick={() => { onSelect(p.name, p.state); onClose(); setQuery(""); }}
              style={{
                padding:"10px 14px", borderRadius:6, cursor:"pointer",
                marginBottom:2,
                background:C.sec,
                color:C.teal, fontSize:13, fontWeight:600,
                letterSpacing:"0.05em",
                border:`1px solid ${C.teal}55`,
                transition:"background 0.08s",
              }}
              onPointerEnter={e => e.currentTarget.style.background="#DDD8CF"}
              onPointerLeave={e => e.currentTarget.style.background=C.sec}
            >
              {p.name}
            </div>
          ))}

          {/* Factory presets */}
          {(filteredSlots.length > 0 || filteredNamed.length > 0) && filtered.length > 0 && (
            <div style={{ color:C.dim, fontSize:11, fontWeight:700, letterSpacing:"0.08em", padding:"10px 4px 4px" }}>
              FACTORY
            </div>
          )}
          {filtered.map(preset => (
            <div
              key={preset.name}
              onClick={() => { onSelect(preset.name, preset); onClose(); setQuery(""); }}
              style={{
                padding:"10px 14px", borderRadius:6, cursor:"pointer",
                marginBottom:2,
                background:C.sec,
                color:C.text, fontSize:13, fontWeight:600,
                letterSpacing:"0.05em",
                border:`1px solid ${C.line}`,
                transition:"background 0.08s",
              }}
              onPointerEnter={e => e.currentTarget.style.background="#DDD8CF"}
              onPointerLeave={e => e.currentTarget.style.background=C.sec}
            >
              {preset.name}
            </div>
          ))}

          {filtered.length === 0 && filteredSlots.length === 0 && filteredNamed.length === 0 && (
            <div style={{ color:C.dim, fontSize:12, textAlign:"center", padding:16 }}>
              Nessun preset trovato
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Toast ─────────────────────────────────────────────────────────────────────
function SeqToast({ msg }) {
  if (!msg) return null;
  return (
    <div style={{
      position:"fixed", bottom:80, left:"50%", transform:"translateX(-50%)",
      background:"rgba(30,28,24,0.92)", color:"#F5F0E8",
      padding:"10px 22px", borderRadius:20, fontSize:13, fontWeight:700,
      fontFamily:FONT, zIndex:500, pointerEvents:"none", letterSpacing:"0.05em",
      whiteSpace:"nowrap",
    }}>
      {msg}
    </div>
  );
}

// ── Melodic pattern list modal ────────────────────────────────────────────────
function MelodicPatternModal({ visible, kits, onClose, onLoad, onDelete }) {
  const C = useTheme();
  if (!visible) return null;
  return (
    <div
      style={{
        position:"fixed", inset:0, background:"rgba(0,0,0,0.78)",
        zIndex:400, display:"flex", alignItems:"flex-end", justifyContent:"center",
      }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div style={{
        width:"100%", maxWidth:480, background:C.bg,
        border:`1px solid ${C.line}`, borderRadius:"18px 18px 0 0",
        display:"flex", flexDirection:"column", maxHeight:"60vh", fontFamily:FONT,
      }}>
        <div style={{
          display:"flex", alignItems:"center", gap:10,
          padding:"14px 18px 10px", borderBottom:`1px solid ${C.line}`, flexShrink:0,
        }}>
          <span style={{ flex:1, fontWeight:800, fontSize:14, letterSpacing:"0.10em",
            textTransform:"uppercase", color:C.teal }}>
            PATTERN SALVATE
          </span>
          <button onClick={onClose} style={{
            background:"none", border:"none", color:C.dim, fontSize:22, cursor:"pointer", lineHeight:1,
          }}>✕</button>
        </div>

        <div style={{ overflowY:"auto", flex:1, padding:"8px 10px 16px" }}>
          {[...kits].reverse().map(kit => (
            <div key={kit.id} style={{
              display:"flex", alignItems:"center", gap:8,
              padding:"10px 12px", borderRadius:8, marginBottom:4,
              background:C.sec, border:`1px solid ${C.line}`,
            }}>
              <div style={{ flex:1, minWidth:0 }}>
                <div style={{
                  color:C.text, fontSize:13, fontWeight:700, fontFamily:FONT,
                  overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap",
                }}>{kit.name}</div>
                <div style={{ color:C.dim, fontSize:11, fontFamily:FONT }}>{kit.savedAt}</div>
              </div>
              {isMelodicKitCompatible(kit) ? (
                <button
                  onClick={() => { onLoad(kit); onClose(); }}
                  style={{
                    background:`${C.teal}20`, border:`1px solid ${C.teal}88`,
                    borderRadius:5, padding:"5px 11px", fontSize:12, fontWeight:700,
                    fontFamily:FONT, color:C.teal, cursor:"pointer", flexShrink:0,
                  }}
                >LOAD</button>
              ) : (
                <span
                  title="Salvato con versione precedente — incompatibile"
                  style={{
                    flexShrink:0, background:`${C.accent}18`, border:`1px solid ${C.accent}`,
                    borderRadius:5, padding:"5px 9px", fontSize:11, fontWeight:800,
                    fontFamily:FONT, color:C.accent, letterSpacing:"0.05em",
                    textTransform:"uppercase", cursor:"default", whiteSpace:"nowrap",
                  }}>⚠ Aggiorna</span>
              )}
              <button
                onClick={() => onDelete(kit.id)}
                style={{
                  background:"transparent", border:"none",
                  color:C.red, fontSize:18, cursor:"pointer", padding:"0 2px", lineHeight:1,
                  flexShrink:0,
                }}
              >×</button>
            </div>
          ))}
          {kits.length === 0 && (
            <div style={{ color:C.dim, fontSize:12, textAlign:"center", padding:16 }}>
              Nessuna pattern salvata
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── SongListModal ─────────────────────────────────────────────────────────────
function SongListModal({ songs, onLoad, onDelete, onClose }) {
  const C = useTheme();
  return (
    <div
      style={{
        position:"fixed", inset:0, background:"rgba(0,0,0,0.82)",
        zIndex:400, display:"flex", alignItems:"flex-end", justifyContent:"center",
      }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div style={{
        width:"100%", maxWidth:480, background:C.bg,
        border:`1px solid ${C.lineHi ?? C.teal}`, borderRadius:"18px 18px 0 0",
        display:"flex", flexDirection:"column", maxHeight:"65vh", fontFamily:FONT,
      }}>
        <div style={{
          display:"flex", alignItems:"center", gap:10,
          padding:"14px 18px 10px", borderBottom:`1px solid ${C.line}`, flexShrink:0,
        }}>
          <span style={{ flex:1, fontWeight:800, fontSize:14, letterSpacing:"0.10em",
            textTransform:"uppercase", color:C.teal }}>LE MIE SONG</span>
          <span style={{ color:C.dim, fontSize:12, fontWeight:600 }}>{songs.length} song</span>
          <button onClick={onClose} style={{
            background:"none", border:"none", color:C.dim,
            fontSize:22, cursor:"pointer", lineHeight:1, padding:"0 4px",
          }}>✕</button>
        </div>
        <div style={{ overflowY:"auto", flex:1, padding:"8px 12px 20px" }}>
          {[...songs].reverse().map(song => (
            <div key={song.id} style={{
              display:"flex", alignItems:"center", gap:8,
              padding:"10px 8px", borderRadius:8, marginBottom:4,
              background:C.sec, border:`1px solid ${C.line}`,
            }}>
              <div style={{ flex:1, minWidth:0 }}>
                <div style={{
                  color:C.text, fontSize:13, fontWeight:700,
                  overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap",
                }}>{song.name}</div>
                <div style={{ color:C.dim, fontSize:11 }}>
                  {song.savedAt} · {song.bpm} BPM · {song.drumKit ?? "—"} · {(song.songSlots ?? []).length} slot
                </div>
              </div>
              <button
                onClick={() => onLoad(song)}
                style={{
                  flexShrink:0, background:`${C.teal}20`, border:`1px solid ${C.teal}88`,
                  borderRadius:5, padding:"5px 11px", fontSize:12, fontWeight:700,
                  fontFamily:FONT, color:C.teal, cursor:"pointer",
                }}>LOAD</button>
              <button
                onClick={() => onDelete(song.id)}
                style={{
                  flexShrink:0, background:"transparent", border:"none",
                  color:C.red ?? "#CC2200", fontSize:18, cursor:"pointer",
                  padding:"0 2px", lineHeight:1,
                }}>×</button>
            </div>
          ))}
          {songs.length === 0 && (
            <div style={{ color:C.dim, fontSize:13, textAlign:"center", padding:"32px 0", fontWeight:600 }}>
              Nessuna song salvata.<br/>
              <span style={{ fontSize:12, fontWeight:400 }}>
                Usa il tasto SAV nel pannello Song.
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── ProjectListModal ──────────────────────────────────────────────────────────
function ProjectListModal({ projects, onLoad, onDelete, onExport, onImportFile, onClose }) {
  const C = useTheme();
  const importRef = useRef(null);
  return (
    <div
      style={{
        position:"fixed", inset:0, background:"rgba(0,0,0,0.82)",
        zIndex:400, display:"flex", alignItems:"flex-end", justifyContent:"center",
      }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div style={{
        width:"100%", maxWidth:480, background:C.bg,
        border:`1px solid ${C.lineHi ?? C.teal}`, borderRadius:"18px 18px 0 0",
        display:"flex", flexDirection:"column", maxHeight:"65vh", fontFamily:FONT,
      }}>
        <div style={{
          display:"flex", alignItems:"center", gap:10,
          padding:"14px 18px 10px", borderBottom:`1px solid ${C.line}`, flexShrink:0,
        }}>
          <span style={{ flex:1, fontWeight:800, fontSize:14, letterSpacing:"0.10em",
            textTransform:"uppercase", color:C.teal }}>I MIEI PROGETTI</span>
          <span style={{ color:C.dim, fontSize:12, fontWeight:600 }}>{projects.length} progetti</span>
          {/* IMPORTA da file .nova-project.json (non occupa uno slot: si apre, poi si può salvare) */}
          <input
            ref={importRef}
            type="file"
            accept=".json,application/json"
            style={{ display:"none" }}
            onChange={onImportFile}
          />
          <button
            onClick={() => importRef.current?.click()}
            style={{
              flexShrink:0, background:`${C.accent}20`, border:`1px solid ${C.accent}88`,
              borderRadius:5, padding:"5px 9px", fontSize:11, fontWeight:700,
              fontFamily:FONT, color:C.accent, cursor:"pointer",
            }}>IMPORTA FILE</button>
          <button onClick={onClose} style={{
            background:"none", border:"none", color:C.dim,
            fontSize:22, cursor:"pointer", lineHeight:1, padding:"0 4px",
          }}>✕</button>
        </div>
        <div style={{ overflowY:"auto", flex:1, padding:"8px 12px 20px" }}>
          {[...projects].reverse().map(p => (
            <div key={p.id} style={{
              display:"flex", alignItems:"center", gap:8,
              padding:"10px 8px", borderRadius:8, marginBottom:4,
              background:C.sec, border:`1px solid ${C.line}`,
            }}>
              <div style={{ flex:1, minWidth:0 }}>
                <div style={{
                  color:C.text, fontSize:13, fontWeight:700,
                  overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap",
                }}>{p.name}</div>
                <div style={{ color:C.dim, fontSize:11 }}>
                  {p.savedAt} · {Math.round(p.transport?.bpm ?? 0) || "—"} BPM · {p.drums?.kitName ?? "—"} · {(p.songSlots ?? []).length} slot · {Object.keys(p.synthBanks ?? {}).length} bank
                </div>
              </div>
              <button
                onClick={() => onLoad(p)}
                style={{
                  flexShrink:0, background:`${C.teal}20`, border:`1px solid ${C.teal}88`,
                  borderRadius:5, padding:"5px 11px", fontSize:12, fontWeight:700,
                  fontFamily:FONT, color:C.teal, cursor:"pointer",
                }}>LOAD</button>
              <button
                onClick={() => onExport(p)}
                title="Esporta questo progetto come file .nova-project.json"
                style={{
                  flexShrink:0, background:"transparent", border:`1px solid ${C.line}`,
                  borderRadius:5, padding:"5px 8px", fontSize:12, fontWeight:700,
                  fontFamily:FONT, color:C.dim, cursor:"pointer",
                }}>⬇</button>
              <button
                onClick={() => onDelete(p.id)}
                style={{
                  flexShrink:0, background:"transparent", border:"none",
                  color:C.red ?? "#CC2200", fontSize:18, cursor:"pointer",
                  padding:"0 2px", lineHeight:1,
                }}>×</button>
            </div>
          ))}
          {projects.length === 0 && (
            <div style={{ color:C.dim, fontSize:13, textAlign:"center", padding:"32px 0", fontWeight:600 }}>
              Nessun progetto salvato.<br/>
              <span style={{ fontSize:12, fontWeight:400 }}>
                Usa SALVA nella riga PROJECT: include pattern, song, preset e drum in un colpo solo.
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── SequencerPanel ────────────────────────────────────────────────────────────
export default function SequencerPanel({ sequencer, synthState, initEngines, analyser, bpm = 120, onBpmChange, drumBank = 0, onDrumBankChange, activeDrumKit = "ELECTRONIC", onLoadDrumKit, onLoadGlobalSynthState, padAutomation, onLoadBankPadAutomation, onPlayingChange, overlayOpen = false, onCloseOverlay, onTransportVisibleChange }) {
  const C = useTheme();
  const lenColor = (v) => v <= 0.5 ? C.dim : v <= 2.0 ? C.teal : v <= 4.0 ? C.accent : "#cc88ff";
  const [playing,      _setPlaying]    = useState(false);
  // `playing` è la fonte di verità reale (sincronizzata col motore, vedi
  // effect sotto); questo wrapper la specchia verso il genitore (App.jsx)
  // per il mini badge REC/PLAY nella bottom bar, fuori dallo scroll di
  // questo pannello — nessuna logica audio coinvolta, solo notifica di stato.
  const setPlaying = (v) => { _setPlaying(v); onPlayingChange?.(v); };
  const [masterStep,   setMasterStep]  = useState(-1);
  const [swing,        setSwing]       = useState(0);
  const [synthBank,    setSynthBank]   = useState(0);
  const [subdivision,  setSubdivRaw]   = useState(() => _savedSubdivision);
  const setSubdivision = (n) => { _savedSubdivision = n; setSubdivRaw(n); };

  const [allGrids, _setAllGrids] = useState(getSavedGrids);
  const [allMetas, _setAllMetas] = useState(getSavedMetas);

  const setAllGrids = (updater) => _setAllGrids(prev => {
    const next = typeof updater === "function" ? updater(prev) : updater;
    _savedGrids = next;
    return next;
  });
  const setAllMetas = (updater) => _setAllMetas(prev => {
    const next = typeof updater === "function" ? updater(prev) : updater;
    _savedMetas = next;
    return next;
  });

  // Tap-tempo: buffer degli ultimi tap (max 4), reset se il gap > 2s.
  // Non è uno stato React separato — calcola e spinge subito su onBpmChange,
  // la stessa fonte di verità dello slider BPM (App.jsx: handleBpmChange).
  const tapTimesRef = useRef([]);
  const handleTap = () => {
    const now = Date.now();
    const prev = tapTimesRef.current;
    const times = (prev.length && now - prev[prev.length - 1] > 2000) ? [] : prev;
    const next = [...times, now].slice(-4);
    tapTimesRef.current = next;
    if (next.length < 2) return;
    const intervals = next.slice(1).map((t, i) => t - next[i]);
    const avg = intervals.reduce((a, b) => a + b, 0) / intervals.length;
    const tapped = Math.max(40, Math.min(240, Math.round(60000 / avg)));
    onBpmChange?.(tapped);
  };

  // LED beat: lampeggia a tempo col BPM globale mentre il transport è in play
  // (metronomo visivo). Solo timer JS, nessun accesso al motore audio.
  const [beatFlash, setBeatFlash] = useState(false);
  useEffect(() => {
    if (!playing) { setBeatFlash(false); return; }
    const periodMs = 60000 / Math.max(1, bpm);
    const flashOn = () => {
      setBeatFlash(true);
      setTimeout(() => setBeatFlash(false), 90);
    };
    flashOn();
    const id = setInterval(flashOn, periodMs);
    return () => clearInterval(id);
  }, [playing, bpm]);

  const [trackClipboard, _setTrackClipboard] = useState(() => _savedTrackClipboard);
  const setTrackClipboard = (v) => { _savedTrackClipboard = v; _setTrackClipboard(v); };

  const [trackMix, _setTrackMix] = useState(getSavedTrackMix);
  const setTrackMix = (updater) => _setTrackMix(prev => {
    const next = typeof updater === "function" ? updater(prev) : updater;
    _savedTrackMix = next;
    return next;
  });

  const [allStepLens, _setAllStepLens] = useState(getSavedStepLens);
  const setAllStepLens = (updater) => _setAllStepLens(prev => {
    const next = typeof updater === "function" ? updater(prev) : updater;
    _savedStepLens = next;
    return next;
  });
  const [selectedLen, setSelectedLen] = useState(0.5);

  const [activeTrack,    setActiveTrack]    = useState(0);
  const [trackSteps,     setTrackSteps]     = useState([-1,-1,-1,-1]);
  const [showChord,      setShowChord]      = useState(false);
  const [showPreset,     setShowPreset]     = useState(false);
  const [songMode,       setSongModeRaw]    = useState(() => _savedSongMode);
  const [songSlots,      setSongSlotsRaw]   = useState(getSavedSongSlots);
  const [curSongSlot,    setCurSongSlot]    = useState(-1);

  const [melodicKits,         setMelodicKits]         = useState(() => readMelodicKits());
  const [showMelodicModal,    setShowMelodicModal]     = useState(false);
  const [showMelodicSaveForm, setShowMelodicSaveForm]  = useState(false);

  const [savedProjects,                setSavedProjects]                = useState(() => readProjects());
  const [showProjectSaveForm,          setShowProjectSaveForm]          = useState(false);
  const [projectSaveName,              setProjectSaveName]              = useState("");
  const [showProjectModal,             setShowProjectModal]             = useState(false);
  const [pendingProjectOverwrite,      setPendingProjectOverwrite]      = useState(null);
  const [showProjectOverwriteConfirm,  setShowProjectOverwriteConfirm]  = useState(false);
  const [pendingProjectLoad,           setPendingProjectLoad]           = useState(null);
  const [showProjectLoadConfirm,       setShowProjectLoadConfirm]       = useState(false);
  const projectSaveInputRef = useRef(null);

  const [savedSongs,               setSavedSongs]               = useState(() => readSongs());
  const [showSongSaveForm,         setShowSongSaveForm]         = useState(false);
  const [songSaveName,             setSongSaveName]             = useState("");
  const [showSongModal,            setShowSongModal]            = useState(false);
  const [pendingSongOverwrite,     setPendingSongOverwrite]     = useState(null);
  const [showSongOverwriteConfirm, setShowSongOverwriteConfirm] = useState(false);
  const [pendingSongLoad,          setPendingSongLoad]          = useState(null);
  const [showSongLoadConfirm,      setShowSongLoadConfirm]      = useState(false);
  const songSaveInputRef = useRef(null);
  const [melodicSaveName,     setMelodicSaveName]      = useState("");
  const [melodicToast,        setMelodicToast]         = useState("");
  const melodicSaveInputRef = useRef(null);
  const rollRef = useRef(null);

  // Auto-hide badge/overlay REC-PLAY quando il vero pannello TRANSPORT è
  // visibile nello scroll — vedi IntersectionObserver più sotto.
  const scrollContainerRef = useRef(null);
  const transportRef       = useRef(null);
  const [transportVisible, setTransportVisible] = useState(true);

  const setSongMode  = (v) => { _savedSongMode = v; setSongModeRaw(v); };
  const setSongSlots = (updater) => setSongSlotsRaw(prev => {
    const next = typeof updater === "function" ? updater(prev) : updater;
    _savedSongSlots = next;
    return next;
  });

  const synthBankRef       = useRef(synthBank);
  const activeTrackRef     = useRef(activeTrack);
  const trackMixRef        = useRef(trackMix);
  const allStepLensRef     = useRef(allStepLens);
  const allGridsRef        = useRef(allGrids);
  const allMetasRef        = useRef(allMetas);
  const selectedLenRef     = useRef(selectedLen);
  const subdivisionRef     = useRef(subdivision);
  const sequencerSyncedRef = useRef(false);
  synthBankRef.current    = synthBank;
  activeTrackRef.current  = activeTrack;
  trackMixRef.current     = trackMix;
  allStepLensRef.current  = allStepLens;
  allGridsRef.current     = allGrids;
  allMetasRef.current     = allMetas;
  selectedLenRef.current  = selectedLen;
  subdivisionRef.current  = subdivision;

  // ── Drag-to-resize sulla griglia note ──────────────────────────────────────
  // dragRef: stato del gesto in corso (ref, non state — aggiornato ad ogni
  // pointermove senza forzare re-render). dragPreview: SOLO la lunghezza live
  // durante un resize, per il feedback visivo immediato della barra; il
  // valore definitivo va in allStepLens/motore solo al pointerup.
  const dragRef = useRef(null);
  const [dragPreview, setDragPreview] = useState(null); // { noteIdx, step, span } | null

  // Scroll piano roll to C4 area on mount (C5 at top → C4 in center of 380px viewport)
  useEffect(() => {
    if (rollRef.current) rollRef.current.scrollTop = (MIDI_MAX - 72) * 15;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Auto-hide badge/overlay REC-PLAY ────────────────────────────────────────
  // Osserva se il vero pannello TRANSPORT (Play/Stop/BPM qui sotto) è visibile
  // nello scroll interno di questo pannello. Quando lo è, non ha senso tenere
  // a schermo un duplicato (mini badge in App.jsx + eventuale overlay): li
  // nascondiamo, e se l'overlay era aperto lo richiudiamo. Solo lettura di
  // posizione/visibilità (nessun nodo audio coinvolto).
  useEffect(() => {
    const target = transportRef.current;
    const root    = scrollContainerRef.current;
    if (!target || !root) return;
    const io = new IntersectionObserver(([entry]) => {
      setTransportVisible(entry.isIntersecting);
      onTransportVisibleChange?.(entry.isIntersecting);
    }, { root, threshold: 0.01 });
    io.observe(target);
    return () => io.disconnect();
  }, [onTransportVisibleChange]);

  useEffect(() => {
    if (transportVisible && overlayOpen) onCloseOverlay?.();
  }, [transportVisible]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Sequencer callbacks ────────────────────────────────────────────────────
  // `sequencer` è un ref stabile (identità mai cambia): un effect con dep
  // `[sequencer]` gira una sola volta per mount e NON si riattiva se
  // `sequencer.current` diventa disponibile più tardi (motore inizializzato
  // lazy al primo gesture). In più, anche quando l'aggancio riesce subito,
  // il codice si limitava a registrare callback per eventi FUTURI, senza mai
  // leggere lo stato REALE già in corso — per questo, rimontando il pannello
  // (cambio tab e ritorno su SEQ) mentre il sequencer suona già in loop, il
  // pulsante ripartiva sempre da "Play" invece di riflettere "Stop".
  // Fix: se sequencer.current non è ancora pronto, ricontrolla a intervalli
  // finché non lo diventa; in entrambi i casi, appena agganciato, sincronizza
  // subito `playing` con lo stato vero del motore (seq.isPlaying()).
  useEffect(() => {
    let attachedSeq = null;
    let pollId = null;

    const attach = (seq) => {
      attachedSeq = seq;
      seq.onStep      = (s) => setMasterStep(s);
      seq.onTrackStep = (t, s) => setTrackSteps(prev => {
        const next = [...prev]; next[t] = s; return next;
      });
      seq.onStop  = () => {
        setPlaying(false);
        setMasterStep(-1);
        setTrackSteps([-1,-1,-1,-1]);
        setCurSongSlot(-1);
      };
      seq.onStart          = () => setPlaying(true);
      seq.onSongSlotChange = (i) => setCurSongSlot(i);
      // Sync immediato: la UI deve riflettere lo stato reale del motore
      // fin da subito, non solo a partire dal prossimo onStart/onStop.
      setPlaying(seq.isPlaying?.() ?? false);
    };

    const seqNow = sequencer?.current;
    if (seqNow) {
      attach(seqNow);
    } else {
      pollId = setInterval(() => {
        const seq = sequencer?.current;
        if (seq) {
          clearInterval(pollId);
          pollId = null;
          attach(seq);
        }
      }, 200);
    }

    return () => {
      if (pollId) clearInterval(pollId);
      if (attachedSeq) {
        attachedSeq.onStep = null; attachedSeq.onTrackStep = null;
        attachedSeq.onSongSlotChange = null;
        attachedSeq.onStop = null; attachedSeq.onStart = null;
      }
    };
  }, [sequencer]);

  useEffect(() => { sequencer?.current?.setSwing(swing); }, [swing, sequencer]);
  useEffect(() => { sequencer?.current?.setSynthState(synthState); }, [synthState, sequencer]);
  useEffect(() => { sequencer?.current?.setSubdivision?.(subdivision); }, [subdivision, sequencer]);
  useEffect(() => { sequencer?.current?.setActiveBank(drumBank); }, [drumBank, sequencer]);
  useEffect(() => {
    const seq = sequencer?.current;
    if (!seq) return;
    seq.setSongMode?.(songMode);
    seq.setSongSlots?.(songSlots);
  }, [songMode, songSlots, sequencer]);

  // ── Subdivision change ────────────────────────────────────────────────────
  const handleSubdivChange = (n) => {
    setSubdivision(n);
    // setSubdivision nel sequencer aggiorna step duration + numSteps di tutti i bank
    sequencer?.current?.setSubdivision?.(n);
    // Allinea lo stato React (UI grid)
    setAllMetas(prev =>
      prev.map(bk => bk.map(m => ({ ...m, numSteps: n })))
    );
  };

  // ── Sync completo UI → motore ──────────────────────────────────────────────
  // Spinge nel motore note+durate+preset di TUTTE le bank. Serve in due punti:
  // al primo Play (note/preset impostati prima di initEngines, quando seq era
  // null e le chiamate incrementali erano no-op) e prima di ogni salvataggio
  // progetto (buildProjectObject legge dal motore, che deve essere identico
  // alla UI).
  const syncAllBanksToSeq = (seq) => {
    const grids = allGridsRef.current;
    const lens  = allStepLensRef.current;
    const metas = allMetasRef.current;
    for (let b = 0; b < NUM_BANKS; b++) {
      for (let t = 0; t < NUM_TRACKS; t++) {
        seq.clearMelodicTrackAt(b, t);
        for (let step = 0; step < 32; step++) {
          const notes = [];
          for (let ni = 0; ni < MIDI_RANGE; ni++) {
            if (grids[b][t][ni]?.[step])
              notes.push({ note: ni + MIDI_MIN, vel: 0.8, len: lens[b][t][ni]?.[step] ?? 0.5, active: true });
          }
          if (notes.length) seq.setMelodicStepAt(b, t, step, notes);
        }
        const m = metas[b][t];
        seq.setTrackPresetAt(b, t, m.presetName ?? "---", m.presetState ?? null);
        seq.setTrackNumStepsAt(b, t, m.numSteps ?? 16);
      }
    }
  };

  // ── Transport ──────────────────────────────────────────────────────────────
  const play = () => {
    initEngines?.();
    const seq = sequencer?.current;
    if (seq) {
      if (!sequencerSyncedRef.current) {
        sequencerSyncedRef.current = true;
        syncAllBanksToSeq(seq);
      }
      seq.setActiveBank?.(drumBank);
      // Dopo un playback in song mode _activeSynthBank resta sull'ultimo slot
      // suonato: in pattern mode va riallineata alla bank selezionata nella UI
      // (in song mode ci pensa seq.play() a impostarla dallo slot 1).
      if (!songMode) seq.setActiveSynthBank(synthBankRef.current);
      trackMixRef.current.forEach((m, t) => {
        seq.setTrackVolume?.(t, m.volume);
        seq.setTrackPan?.(t, m.pan);
        seq.setTrackMute?.(t, m.mute);
        seq.setTrackSolo?.(t, m.solo);
      });
      seq.play();
    }
    setPlaying(true);
  };
  const stop = () => { sequencer?.current?.stop(); setPlaying(false); };

  // ── Bank switch ────────────────────────────────────────────────────────────
  const changeBank = (i) => {
    setSynthBank(i);
    if (!songMode) sequencer?.current?.setActiveSynthBank(i);
  };

  const changeTrack = (t) => { setActiveTrack(t); };

  // ── Song mode ──────────────────────────────────────────────────────────────
  const addSongSlot             = () => setSongSlots(prev => prev.length < 16 ? [...prev, { drumBank:0, synthBank:0, reps:4 }] : prev);
  const removeSongSlot          = (i) => setSongSlots(prev => prev.filter((_,idx) => idx !== i));
  const changeSongSlotDrumBank  = (i, b) => setSongSlots(prev => prev.map((s,idx) => idx===i ? { ...s, drumBank: b % 16 } : s));
  const changeSongSlotSynthBank = (i, b) => setSongSlots(prev => prev.map((s,idx) => idx===i ? { ...s, synthBank:b } : s));
  const changeSongSlotReps      = (i, reps) => setSongSlots(prev => prev.map((s,idx) => idx===i ? { ...s, reps } : s));

  // ── Piano roll toggle ──────────────────────────────────────────────────────
  const toggleCell = (noteIdx, step) => {
    const seq   = sequencer?.current;
    const bank  = synthBankRef.current;
    const track = activeTrackRef.current;
    const wasActive = allGridsRef.current[bank][track][noteIdx][step];
    const newLen = wasActive
      ? allStepLensRef.current[bank][track][noteIdx][step]
      : selectedLenRef.current;

    // Aggiorna la lunghezza SOLO della nota toccata (noteIdx), mai delle altre
    // eventualmente impilate sullo stesso step — altrimenti cambiare la
    // durata di una nota in un accordo modifica anche le sorelle.
    if (!wasActive) {
      setAllStepLens(prev => prev.map((bk, bi) => bi !== bank ? bk :
        bk.map((tl, ti) => {
          if (ti !== track) return tl;
          return tl.map((row, ni) => {
            if (ni !== noteIdx) return row;
            const r = [...row]; r[step] = selectedLenRef.current; return r;
          });
        })
      ));
    }

    setAllGrids(prev => {
      const next = prev.map((bk, bi) => {
        if (bi !== bank) return bk;
        return bk.map((tg, ti) => {
          if (ti !== track) return tg;
          return tg.map((row, ni) => {
            if (ni !== noteIdx) return row;
            const r = [...row]; r[step] = !r[step]; return r;
          });
        });
      });

      const lensForTrack = allStepLensRef.current[bank][track];
      const notes = [];
      for (let ni = 0; ni < MIDI_RANGE; ni++) {
        if (next[bank][track][ni][step]) {
          const len = ni === noteIdx ? newLen : (lensForTrack[ni]?.[step] ?? 0.5);
          notes.push({ note: ni + MIDI_MIN, vel:0.8, len, active:true });
        }
      }
      seq?.setMelodicStepAt(bank, track, step, notes.length ? notes : null);

      return next;
    });
  };

  // Quante celle al massimo può occupare (o essere estesa via drag) una nota
  // che INIZIA a `step` sulla riga `row`, prima di incontrare la prossima
  // nota accesa sulla stessa riga o il bordo della griglia — condivisa fra
  // il rendering statico (rowSpans) e il clamp durante il drag di resize.
  const maxSpanFrom = (row, step) => {
    let max = numSteps - step;
    for (let s = step + 1; s < numSteps; s++) {
      if (row?.[s]) { max = s - step; break; }
    }
    return max;
  };

  // Scrive la lunghezza definitiva (in step) al rilascio di un drag di
  // resize — SOLO per la nota (noteIdx, step) trascinata, le altre
  // eventualmente impilate sullo stesso step restano invariate.
  const commitResize = (bank, track, noteIdx, step, span) => {
    const seq      = sequencer?.current;
    const quarters = quartersFromSteps(span, subdivisionRef.current);

    setAllStepLens(prev => prev.map((bk, bi) => bi !== bank ? bk :
      bk.map((tl, ti) => {
        if (ti !== track) return tl;
        return tl.map((row, ni) => {
          if (ni !== noteIdx) return row;
          const r = [...row]; r[step] = quarters; return r;
        });
      })
    ));

    const grid = allGridsRef.current[bank][track];
    const lens = allStepLensRef.current[bank][track];
    const notes = [];
    for (let ni = 0; ni < MIDI_RANGE; ni++) {
      if (grid[ni]?.[step]) {
        const len = ni === noteIdx ? quarters : (lens[ni]?.[step] ?? 0.5);
        notes.push({ note: ni + MIDI_MIN, vel:0.8, len, active:true });
      }
    }
    seq?.setMelodicStepAt(bank, track, step, notes.length ? notes : null);
  };

  // Pointerdown su una cella: NON decide subito tap vs drag (a differenza del
  // vecchio toggleCell diretto) — arma dragRef e aspetta il pointermove/up
  // globale per distinguere i due casi in base alla soglia di movimento.
  // span/active arrivano già calcolati dal render (rowSpans), niente ricalcolo.
  const handleCellPointerDown = (e, noteIdx, step, span, active) => {
    e.preventDefault();
    const bank  = synthBankRef.current;
    const track = activeTrackRef.current;
    const row   = allGridsRef.current[bank][track][noteIdx];
    const rect  = e.currentTarget.parentElement?.getBoundingClientRect();
    const pxPerStep = rect && numSteps ? rect.width / numSteps : 20;
    dragRef.current = {
      bank, track, noteIdx, step,
      startX: e.clientX,
      pxPerStep,
      baseSpan: span,
      maxSpan: active ? maxSpanFrom(row, step) : 1,
      wasActive: active,
      moved: false,
      liveSpan: span,
    };
  };

  // Listener globali (mount-once, come il pattern di Knob.jsx): toggleCell e
  // commitResize leggono tutto tramite ref/setState funzionali, quindi restano
  // corretti anche richiamati da questa closure "vecchia" di un solo render.
  useEffect(() => {
    const DRAG_PX_THRESHOLD = 6;

    const onMove = (e) => {
      const d = dragRef.current;
      if (!d || !d.wasActive) return; // solo le note esistenti si ridimensionano via drag
      const dx = e.clientX - d.startX;
      if (!d.moved && Math.abs(dx) < DRAG_PX_THRESHOLD) return;
      d.moved = true;
      e.preventDefault();
      const deltaSteps = Math.round(dx / d.pxPerStep);
      const span = Math.max(1, Math.min(d.maxSpan, d.baseSpan + deltaSteps));
      if (span !== d.liveSpan) {
        d.liveSpan = span;
        setDragPreview({ noteIdx: d.noteIdx, step: d.step, span });
      }
    };

    const onUp = () => {
      const d = dragRef.current;
      if (!d) return;
      dragRef.current = null;
      if (d.wasActive && d.moved) {
        commitResize(d.bank, d.track, d.noteIdx, d.step, d.liveSpan);
      } else {
        toggleCell(d.noteIdx, d.step);
      }
      setDragPreview(null);
    };

    // Gesto interrotto (scroll, altro touch...): niente commit, solo pulizia —
    // altrimenti l'anteprima live resterebbe visivamente "incollata".
    const onCancel = () => {
      dragRef.current = null;
      setDragPreview(null);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Clear traccia attiva ───────────────────────────────────────────────────
  const clearTrack = () => {
    const seq   = sequencer?.current;
    const bank  = synthBank;
    const track = activeTrack;
    setAllGrids(prev => {
      const next = prev.map((bk, bi) => {
        if (bi !== bank) return bk;
        return bk.map((tg, ti) => ti === track ? emptyTrackGrid() : tg);
      });
      return next;
    });
    seq?.clearMelodicTrackAt(bank, track);
  };

  // ── Copy / Paste traccia ──────────────────────────────────────────────────
  const copyTrack = () => {
    setTrackClipboard({
      grid:     allGrids[synthBank][activeTrack].map(row => [...row]),
      meta:     { ...allMetas[synthBank][activeTrack] },
      stepLens: allStepLens[synthBank][activeTrack].map(row => [...row]),
    });
  };

  const pasteTrack = () => {
    if (!trackClipboard) return;
    const seq      = sequencer?.current;
    const bank     = synthBank;
    const track    = activeTrack;
    const newGrid  = trackClipboard.grid.map(row => [...row]);
    const newMeta  = { ...trackClipboard.meta };
    const newLens  = migrateTrackStepLens(trackClipboard.stepLens);

    setAllGrids(prev =>
      prev.map((bk, bi) => {
        if (bi !== bank) return bk;
        return bk.map((tg, ti) => ti === track ? newGrid : tg);
      })
    );
    setAllMetas(prev =>
      prev.map((bk, bi) => {
        if (bi !== bank) return bk;
        return bk.map((m, ti) => ti === track ? newMeta : m);
      })
    );
    setAllStepLens(prev => prev.map((bk, bi) => bi !== bank ? bk :
      bk.map((tl, ti) => ti === track ? newLens : tl)
    ));

    if (seq) {
      seq.clearMelodicTrackAt(bank, track);
      for (let step = 0; step < 32; step++) {
        const notes = [];
        for (let ni = 0; ni < MIDI_RANGE; ni++) {
          if (newGrid[ni]?.[step])
            notes.push({ note: ni + MIDI_MIN, vel: 0.8, len: newLens[ni]?.[step] ?? 0.5, active: true });
        }
        if (notes.length) seq.setMelodicStepAt(bank, track, step, notes);
      }
      seq.setTrackPresetAt(bank, track, newMeta.presetName ?? "---", newMeta.presetState ?? null);
      seq.setTrackNumStepsAt(bank, track, newMeta.numSteps ?? 16);
    }
  };

  // ── Track mix handlers ────────────────────────────────────────────────────
  const handleTrackVolume = (t, vol) => {
    setTrackMix(prev => prev.map((m, i) => i === t ? { ...m, volume: vol } : m));
    sequencer?.current?.setTrackVolume?.(t, vol);
  };

  const handleTrackPan = (t, pan) => {
    setTrackMix(prev => prev.map((m, i) => i === t ? { ...m, pan } : m));
    sequencer?.current?.setTrackPan?.(t, pan);
  };

  const handleTrackMute = (t) => {
    setTrackMix(prev => {
      const next = prev.map((m, i) => i === t ? { ...m, mute: !m.mute } : m);
      sequencer?.current?.setTrackMute?.(t, next[t].mute);
      return next;
    });
  };

  const handleTrackSolo = (t) => {
    setTrackMix(prev => {
      const next = prev.map((m, i) => i === t ? { ...m, solo: !m.solo } : m);
      sequencer?.current?.setTrackSolo?.(t, next[t].solo);
      return next;
    });
  };

  // ── Preset selection ────────────────────────────────────────────────────────
  const handlePresetSelect = (presetName, presetData) => {
    const bank  = synthBankRef.current;
    const track = activeTrackRef.current;
    const merged = presetName ? merge(DEFAULTS, presetData) : null;

    setAllMetas(prev => {
      const next = prev.map((bk, bi) => {
        if (bi !== bank) return bk;
        return bk.map((m, ti) => ti === track
          ? { ...m, presetName: presetName ?? "---", presetState: merged }
          : m
        );
      });
      return next;
    });
    sequencer?.current?.setTrackPresetAt(bank, track, presetName ?? "---", merged);
  };

  // ── Track numSteps change ──────────────────────────────────────────────────
  const setTrackNumSteps = (n) => {
    const bank  = synthBankRef.current;
    const track = activeTrackRef.current;
    setAllMetas(prev => {
      const next = prev.map((bk, bi) => {
        if (bi !== bank) return bk;
        return bk.map((m, ti) => ti === track ? { ...m, numSteps: n } : m);
      });
      return next;
    });
    sequencer?.current?.setTrackNumStepsAt(bank, track, n);
  };

  // ── Melodic pattern save / load ──────────────────────────────────────────
  const showMelodicToastMsg = (msg) => {
    setMelodicToast(msg);
    setTimeout(() => setMelodicToast(""), 2000);
  };

  const handleMelodicConfirmSave = () => {
    const name = melodicSaveName.trim();
    if (!name) return;
    const now = new Date();
    const savedAt = `${String(now.getDate()).padStart(2,"0")}/${String(now.getMonth()+1).padStart(2,"0")} ${String(now.getHours()).padStart(2,"0")}:${String(now.getMinutes()).padStart(2,"0")}`;
    // bankPadAutomation: automazione del Motion Pad per QUESTA bank — chiave
    // separata, mai dentro grids/metas/stepLens (vedi engine/padAutomation.js).
    const bankAuto = padAutomation?.[synthBank];
    const kit = {
      id: String(Date.now()),
      name,
      savedAt,
      grids:    allGrids[synthBank].map(tg => tg.map(row => [...row])),
      metas:    allMetas[synthBank].map(m => ({ ...m })),
      stepLens: allStepLens[synthBank].map(tl => tl.map(row => [...row])),
      bankPadAutomation: bankAuto
        ? {
            x: { target: bankAuto.x.target, values: [...bankAuto.x.values] },
            y: { target: bankAuto.y.target, values: [...bankAuto.y.values] },
          }
        : undefined,
    };
    const updated = [...melodicKits, kit];
    writeMelodicKits(updated);
    setMelodicKits(updated);
    setMelodicSaveName("");
    setShowMelodicSaveForm(false);
    showMelodicToastMsg(`"${name}" salvata`);
  };

  const handleMelodicLoadKit = (kit) => {
    const seq  = sequencer?.current;
    const bank = synthBank;
    // Migrate legacy 61-note grids (MIDI 36-96) to full 128-note format if needed
    const isLegacy = kit.grids[0]?.length === LEGACY_MIDI_RANGE;
    const migratedGrids = isLegacy
      ? kit.grids.map(tg => migrateLegacyGrid(tg))
      : kit.grids.map(tg => tg.map(row => [...row]));
    const migratedLens = kit.stepLens.map(tl => migrateTrackStepLens(tl));
    setAllGrids(prev => prev.map((bk, bi) => bi !== bank ? bk : migratedGrids));
    setAllMetas(prev => prev.map((bk, bi) => bi !== bank ? bk : kit.metas.map(m => ({ ...m }))));
    setAllStepLens(prev => prev.map((bk, bi) => bi !== bank ? bk : migratedLens));
    if (seq) {
      for (let t = 0; t < NUM_TRACKS; t++) {
        seq.clearMelodicTrackAt(bank, t);
        const grid = migratedGrids[t];
        const lens = migratedLens[t];
        const meta = kit.metas[t];
        for (let step = 0; step < 32; step++) {
          const notes = [];
          for (let ni = 0; ni < MIDI_RANGE; ni++) {
            if (grid[ni]?.[step])
              notes.push({ note: ni + MIDI_MIN, vel: 0.8, len: lens[ni]?.[step] ?? 0.5, active: true });
          }
          if (notes.length) seq.setMelodicStepAt(bank, t, step, notes);
        }
        seq.setTrackPresetAt(bank, t, meta.presetName ?? "---", meta.presetState ?? null);
        seq.setTrackNumStepsAt(bank, t, meta.numSteps ?? 16);
      }
    }
    // Rimpiazza sempre l'automazione pad della bank (anche azzerandola se il kit
    // è precedente all'introduzione del Motion Pad) — coerente col replace totale
    // già applicato a grids/metas/stepLens sopra, niente dati orfani di un'altra bank.
    onLoadBankPadAutomation?.(bank, kit.bankPadAutomation ?? null);
    showMelodicToastMsg(`"${kit.name}" caricata${isLegacy ? " (migrata al nuovo range)" : ""}`);
  };

  const handleMelodicDeleteKit = (id) => {
    const updated = melodicKits.filter(k => k.id !== id);
    writeMelodicKits(updated);
    setMelodicKits(updated);
  };

  // ── Song save / load / delete ─────────────────────────────────────────────
  const buildSongObject = (name) => {
    const now = new Date();
    const savedAt = `${String(now.getDate()).padStart(2,"0")}/${String(now.getMonth()+1).padStart(2,"0")} ${String(now.getHours()).padStart(2,"0")}:${String(now.getMinutes()).padStart(2,"0")}`;
    const usedSynthBanks = [...new Set(songSlots.map(s => s.synthBank))];
    const synthBanks = {};
    for (const bi of usedSynthBanks) {
      synthBanks[bi] = { metas: allMetas[bi].map(m => ({ ...m })) };
    }
    return {
      id: String(Date.now()),
      name,
      savedAt,
      bpm,
      swing,
      subdivision,
      drumKit: activeDrumKit,
      songSlots: songSlots.map(s => ({ ...s })),
      synthBanks,
    };
  };

  const commitSongSave = (song, replacing = null) => {
    const next = replacing !== null
      ? savedSongs.map(s => s.id === replacing ? { ...song, id: replacing } : s)
      : [...savedSongs, song];
    writeSongs(next);
    setSavedSongs(next);
    setSongSaveName("");
    setShowSongSaveForm(false);
    showMelodicToastMsg(`"${song.name}" salvata`);
  };

  const handleSongSave = () => {
    const name = songSaveName.trim() || `SONG ${savedSongs.length + 1}`;
    const premium = isPremiumUnlocked();
    const limit   = premium ? SONG_LIMIT_PREMIUM : SONG_LIMIT_FREE;
    const nameLower = name.toLowerCase();
    const dupIdx  = savedSongs.findIndex(s => s.name.toLowerCase() === nameLower);

    if (dupIdx === -1 && savedSongs.length >= limit) {
      showMelodicToastMsg(`Limite ${savedSongs.length}/${limit}${!premium ? " — sblocca Premium per 20" : ""}`);
      return;
    }
    const song = buildSongObject(name);
    if (dupIdx !== -1) {
      setPendingSongOverwrite({ song, replacingId: savedSongs[dupIdx].id });
      setShowSongSaveForm(false);
      setShowSongOverwriteConfirm(true);
      return;
    }
    commitSongSave(song);
  };

  const handleSongOverwriteConfirm = () => {
    if (!pendingSongOverwrite) return;
    commitSongSave(pendingSongOverwrite.song, pendingSongOverwrite.replacingId);
    setPendingSongOverwrite(null);
    setShowSongOverwriteConfirm(false);
  };

  const doLoadSong = (song) => {
    const seq = sequencer?.current;
    onBpmChange?.(song.bpm ?? bpm);
    const sw = song.swing ?? 0;
    setSwing(sw);
    seq?.setSwing?.(sw);
    const sub = song.subdivision ?? 16;
    setSubdivision(sub);
    seq?.setSubdivision?.(sub);
    if (song.drumKit) onLoadDrumKit?.(song.drumKit);
    setSongSlots(song.songSlots ?? []);
    if (song.synthBanks) {
      for (const [biStr, data] of Object.entries(song.synthBanks)) {
        const bi = parseInt(biStr, 10);
        if (!Array.isArray(data.metas)) continue;
        setAllMetas(prev => prev.map((bk, idx) => idx === bi ? data.metas.map(m => ({ ...m })) : bk));
        // Sync motore per OGNI bank della song, non solo quella a schermo:
        // in playback il sequencer legge i preset da _trackMeta[bank] per
        // conto suo, quindi ogni bank non sincronizzata suonerebbe col
        // fallback al synth globale corrente.
        if (seq) {
          for (let t = 0; t < NUM_TRACKS; t++) {
            const meta = data.metas[t];
            if (!meta) continue;
            seq.setTrackPresetAt(bi, t, meta.presetName ?? "---", meta.presetState ?? null);
            seq.setTrackNumStepsAt(bi, t, meta.numSteps ?? 16);
          }
        }
      }
    }
    showMelodicToastMsg(`"${song.name}" caricata — formato vecchio: ricarica le pattern manualmente`);
  };

  const handleSongLoad = (song) => {
    setShowSongModal(false);
    if (songSlots.length > 0) {
      setPendingSongLoad(song);
      setShowSongLoadConfirm(true);
    } else {
      doLoadSong(song);
    }
  };

  const handleSongDelete = (id) => {
    const next = savedSongs.filter(s => s.id !== id);
    writeSongs(next);
    setSavedSongs(next);
  };

  // ── Project save / load / delete (v2: salvataggio unico e atomico) ────────
  const commitProjectSave = (project, replacing = null) => {
    const next = replacing !== null
      ? savedProjects.map(p => p.id === replacing ? { ...project, id: replacing } : p)
      : [...savedProjects, project];
    writeProjects(next);
    setSavedProjects(next);
    setProjectSaveName("");
    setShowProjectSaveForm(false);
    showMelodicToastMsg(`Progetto "${project.name}" salvato`);
  };

  const handleProjectSave = () => {
    const name = projectSaveName.trim() || `PROJECT ${savedProjects.length + 1}`;
    const premium = isPremiumUnlocked();
    const limit   = premium ? PROJECT_LIMIT_PREMIUM : PROJECT_LIMIT_FREE;
    const nameLower = name.toLowerCase();
    const dupIdx  = savedProjects.findIndex(p => p.name.toLowerCase() === nameLower);

    if (dupIdx === -1 && savedProjects.length >= limit) {
      showMelodicToastMsg(`Limite ${savedProjects.length}/${limit}${!premium ? " — sblocca Premium per 10" : ""}`);
      return;
    }

    initEngines?.();
    const seq = sequencer?.current;
    if (!seq) { showMelodicToastMsg("Motore non pronto"); return; }
    syncAllBanksToSeq(seq);

    const base = seq.buildProjectObject({ padAutomation });
    // Override dei campi UI-owned: se il motore è appena nato dentro questo
    // handler, gli effect che di norma lo sincronizzano (swing, songMode,
    // synthState…) non sono ancora girati — lo stato React è la verità.
    base.transport        = { bpm: Math.round(bpm), swing, subdivision };
    base.songMode         = songMode;
    base.songSlots        = songSlots.map(s => ({ ...s }));
    base.trackMix         = trackMix.map(m => ({ ...m }));
    base.globalSynthState = synthState ? { ...synthState } : base.globalSynthState;

    const now = new Date();
    const savedAt = `${String(now.getDate()).padStart(2,"0")}/${String(now.getMonth()+1).padStart(2,"0")} ${String(now.getHours()).padStart(2,"0")}:${String(now.getMinutes()).padStart(2,"0")}`;
    const project = { version: 2, id: String(Date.now()), name, savedAt, ...base };

    if (dupIdx !== -1) {
      setPendingProjectOverwrite({ project, replacingId: savedProjects[dupIdx].id });
      setShowProjectSaveForm(false);
      setShowProjectOverwriteConfirm(true);
      return;
    }
    commitProjectSave(project);
  };

  const handleProjectOverwriteConfirm = () => {
    if (!pendingProjectOverwrite) return;
    commitProjectSave(pendingProjectOverwrite.project, pendingProjectOverwrite.replacingId);
    setPendingProjectOverwrite(null);
    setShowProjectOverwriteConfirm(false);
  };

  const doLoadProject = (project) => {
    initEngines?.();
    const seq = sequencer?.current;
    if (!seq) { showMelodicToastMsg("Motore non pronto"); return; }

    // Kit factory PRIMA di loadProject: allinea activeDrumKit in App, poi i
    // params custom del progetto (applicati da loadProject) vincono.
    if (project.drums?.kitName) onLoadDrumKit?.(project.drums.kitName);

    if (!seq.loadProject(project)) {
      showMelodicToastMsg("Progetto non valido");
      return;
    }

    // ── Stato React allineato al motore ──
    const t = project.transport ?? {};
    onBpmChange?.(t.bpm ?? bpm);
    setSwing(t.swing ?? 0);
    const sub = t.subdivision ?? 16;
    setSubdivision(sub);

    // Ricostruzione grids/stepLens/metas dal formato compatto [midi, step, len]
    const nextGrids = emptyAllGrids();
    const nextLens  = emptyAllStepLens();
    const nextMetas = emptyAllMetas();
    nextMetas.forEach(bk => bk.forEach(m => { m.numSteps = sub; }));
    for (const [biStr, data] of Object.entries(project.synthBanks ?? {})) {
      const bi = parseInt(biStr, 10);
      if (!(bi >= 0 && bi < NUM_BANKS)) continue;
      (data.notes ?? []).forEach((list, tr) => {
        if (tr >= NUM_TRACKS || !Array.isArray(list)) return;
        for (const [midi, step, len] of list) {
          if (!(midi >= MIDI_MIN && midi <= MIDI_MAX) || !(step >= 0 && step < 32)) continue;
          nextGrids[bi][tr][midi - MIDI_MIN][step] = true;
          nextLens[bi][tr][midi - MIDI_MIN][step] = len ?? 0.5;
        }
      });
      (data.metas ?? []).forEach((m, tr) => {
        if (tr >= NUM_TRACKS || !m) return;
        nextMetas[bi][tr] = {
          presetName:  m.presetName ?? "---",
          presetState: m.presetState ?? null,
          numSteps:    m.numSteps ?? sub,
        };
      });
    }
    setAllGrids(nextGrids);
    setAllStepLens(nextLens);
    setAllMetas(nextMetas);

    setTrackMix((project.trackMix ?? defaultTrackMix()).map(m => ({
      volume: m?.volume ?? 1, pan: m?.pan ?? 0, mute: !!m?.mute, solo: !!m?.solo,
    })));
    setSongSlots((project.songSlots ?? []).map(s => ({ ...s })));
    setSongMode(!!project.songMode);
    setSynthBank(0);

    // Pad automation: replace per tutte le 32 bank (null = azzera)
    for (let bi = 0; bi < NUM_BANKS; bi++) {
      onLoadBankPadAutomation?.(bi, project.synthBanks?.[bi]?.padAutomation ?? null);
    }

    // Synth globale (per le tracce "GLOBAL"): applica al pannello SYNTH via App
    if (project.globalSynthState) onLoadGlobalSynthState?.(project.globalSynthState);

    // Il motore è appena stato popolato da loadProject: il sync di massa al
    // primo Play sovrascriverebbe con gli stessi dati — non serve.
    sequencerSyncedRef.current = true;
    showMelodicToastMsg(`Progetto "${project.name}" caricato`);
  };

  const handleProjectLoad = (project) => {
    setShowProjectModal(false);
    setPendingProjectLoad(project);
    setShowProjectLoadConfirm(true);
  };

  const handleProjectDelete = (id) => {
    const next = savedProjects.filter(p => p.id !== id);
    writeProjects(next);
    setSavedProjects(next);
  };

  // ── Project file export / import (.nova-project.json) ─────────────────────
  // Il progetto salvato vive solo in localStorage (si perde se si disinstalla
  // l'app e non si sposta su un altro dispositivo): export/import da file
  // permettono backup e condivisione. Il formato è lo stesso oggetto Project v2
  // salvato in localStorage.
  const handleProjectExport = async (project) => {
    try {
      const safe = String(project.name ?? "nova-project").replace(/[^\w\-]+/g, "_").slice(0, 60) || "nova-project";
      const blob = new Blob([JSON.stringify(project)], { type:"application/json" });
      await Exporter.saveBlob(blob, `${safe}.nova-project.json`);
      showMelodicToastMsg(`Progetto "${project.name}" esportato`);
    } catch (err) {
      console.error("Project export:", err);
      showMelodicToastMsg("Errore esportazione progetto");
    }
  };

  const handleProjectFileImport = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      if (file.size > 8 * 1024 * 1024) throw new Error("file troppo grande");
      const obj = JSON.parse(await file.text());
      const valid = obj && typeof obj === "object" && !Array.isArray(obj) &&
        obj.version === 2 && obj.synthBanks && typeof obj.synthBanks === "object" &&
        obj.transport && typeof obj.transport === "object";
      if (!valid) throw new Error("formato non riconosciuto");
      const name = String(obj.name ?? file.name.replace(/\.json$/i, "")).slice(0, 60) || "IMPORTATO";
      setShowProjectModal(false);
      // Stesso flusso del LOAD: conferma di sostituzione totale, poi doLoadProject.
      // Non viene salvato in automatico (nessun conflitto col limite di slot).
      setPendingProjectLoad({ ...obj, id: String(Date.now()), name });
      setShowProjectLoadConfirm(true);
    } catch (err) {
      console.error("Project import:", err);
      setShowProjectModal(false);   // il toast sta sotto la modale: chiudila per mostrarlo
      showMelodicToastMsg("File progetto non valido");
    }
  };

  // ── Import MIDI ───────────────────────────────────────────────────────────
  const midiFileRef = useRef(null);

  const handleImportMIDI = async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      const buf   = await file.arrayBuffer();
      const banks = Exporter.fromMIDI(buf);   // array di bank
      const seq   = sequencer?.current;
      const count = Math.min(banks.length, NUM_BANKS);

      // Aggiorna allGrids e allStepLens per ogni bank
      setAllGrids(prev =>
        prev.map((bk, bi) =>
          bi < count
            ? banks[bi].grids.map(tg => tg.map(row => [...row]))
            : bk
        )
      );
      setAllStepLens(prev =>
        prev.map((bk, bi) =>
          bi < count
            ? banks[bi].stepLens.map(tl => tl.map(row => [...row]))
            : bk
        )
      );

      // Carica ogni bank nel sequencer
      if (seq) {
        for (let bi = 0; bi < count; bi++) {
          const { grids, stepLens, drumPattern } = banks[bi];
          for (let t = 0; t < NUM_TRACKS; t++) {
            seq.clearMelodicTrackAt(bi, t);
            for (let step = 0; step < 32; step++) {
              const notes = [];
              for (let ni = 0; ni < MIDI_RANGE; ni++) {
                if (grids[t][ni]?.[step])
                  notes.push({ note: ni + MIDI_MIN, vel: 0.8, len: stepLens[t][ni]?.[step] ?? 0.5, active: true });
              }
              if (notes.length) seq.setMelodicStepAt(bi, t, step, notes);
            }
          }
          seq.clearDrumPattern?.(bi);
          for (let step = 0; step < drumPattern.length; step++) {
            for (const [id, val] of Object.entries(drumPattern[step] ?? {})) {
              if (val > 0) seq.setDrumStep?.(bi, step, id, val);
            }
          }
        }
        // Riporta il bank attivo al primo
        seq.setActiveSynthBank(0);
      }

      // Aggiunge uno slot Song per ogni bank importato (max 16)
      setSongSlots(
        banks.slice(0, Math.min(count, 16)).map((_, bi) => ({
          drumBank:  bi,
          synthBank: bi,
          reps:      1,
        }))
      );

      setSynthBank(0);
      showMelodicToastMsg(`MIDI importato: ${count} bank`);
    } catch (err) {
      console.error("MIDI import:", err);
      showMelodicToastMsg("Errore importazione MIDI");
    }
  };

  // ── ChordPanel setTrackGrid ────────────────────────────────────────────────
  const setChordTrackGrid = (newGrid) => {
    const bank  = synthBankRef.current;
    const track = activeTrackRef.current;
    setAllGrids(prev =>
      prev.map((bk, bi) => {
        if (bi !== bank) return bk;
        return bk.map((tg, ti) => ti === track ? newGrid : tg);
      })
    );
  };

  // ── Derivati ───────────────────────────────────────────────────────────────
  const curMeta      = allMetas[synthBank][activeTrack];
  const curGrid      = allGrids[synthBank][activeTrack];
  const numSteps     = curMeta.numSteps;
  const curStep      = trackSteps[activeTrack];
  const curStepLens  = allStepLens[synthBank][activeTrack];
  const stepHasNote  = (step) => curGrid.some(row => row[step]);
  // Rappresentante per l'etichetta di durata nell'header: con note impilate a
  // lunghezze diverse mostra quella della prima riga attiva (dall'acuto al
  // grave, coerente con l'ordine di disegno delle righe) — solo un'anteprima,
  // ogni riga mostra comunque la propria barra alla lunghezza vera.
  const stepLenForHeader = (step) => {
    for (let ni = MIDI_RANGE - 1; ni >= 0; ni--) {
      if (curGrid[ni]?.[step]) return curStepLens[ni]?.[step] ?? 0.5;
    }
    return 0.5;
  };

  // Per la riga noteIdx: per ogni step, quante celle deve occupare la barra
  // se è un inizio-nota (>=1), -1 se è "coperto" da una barra iniziata prima
  // sulla stessa riga, 0 se vuoto. Ogni riga legge la propria colonna di
  // lunghezze (curStepLens[noteIdx]) — le note impilate sullo stesso step ma
  // su righe diverse hanno durate indipendenti. Se dragPreview punta a questa
  // riga, lo step trascinato usa la lunghezza live invece di quella salvata —
  // ricalcolando comunque coveredUntil da lì, altrimenti le celle appena
  // "inghiottite" dall'allungamento live resterebbero renderizzate come vuote.
  // Cache degli spans per riga: `rowSpans` è chiamato 128 volte a ogni render
  // (una per riga) e ogni chiamata scandisce 32/64 step. La maggior parte dei
  // render NON cambia la griglia (scroll della pagina, highlight del playback
  // step, cambio tab attivo), quindi ricalcolare tutto da capo è puro spreco.
  // La cache è un numero di versione sul riferimento di curGrid/curStepLens/
  // dragPreview + un array di spans già calcolati: quando nulla di ciò che
  // alimenta il calcolo è cambiato, riusa gli array esistenti. curStep cambia
  // ad ogni tick del sequencer: NON invalida la cache (è un puro highlight).
  const spansCacheRef = useRef({ version: 0, curGrid, curStepLens, dragPreview, spans: new Map() });
  if (spansCacheRef.current.curGrid !== curGrid
      || spansCacheRef.current.curStepLens !== curStepLens
      || spansCacheRef.current.dragPreview !== dragPreview) {
    spansCacheRef.current = { version: spansCacheRef.current.version + 1, curGrid, curStepLens, dragPreview, spans: new Map() };
  }
  const spansCache = spansCacheRef.current;

  const rowSpans = (noteIdx) => {
    const cached = spansCache.spans.get(noteIdx);
    if (cached) return cached;
    const row      = curGrid[noteIdx];
    const lens     = curStepLens[noteIdx];
    const override = (dragPreview && dragPreview.noteIdx === noteIdx) ? dragPreview : null;
    const spans = new Array(numSteps).fill(0);
    let coveredUntil = 0;
    for (let step = 0; step < numSteps; step++) {
      if (step < coveredUntil) { spans[step] = -1; continue; }
      if (!row?.[step]) continue;
      const span = (override && override.step === step)
        ? override.span
        : Math.min(stepsFromQuarters(lens?.[step], subdivision), maxSpanFrom(row, step));
      spans[step] = span;
      coveredUntil = step + span;
    }
    spansCache.spans.set(noteIdx, spans);
    return spans;
  };


  const bankHasNotes = (bi) =>
    allGrids[bi].some(tg => tg.some(row => row.some(Boolean)));

  const trackHasNotes = (ti) =>
    allGrids[synthBank][ti].some(row => row.some(Boolean));

  // Stile pulsante generico
  const mkBtn = (active, col, extra = {}) => ({
    borderRadius:6, cursor:"pointer", fontFamily:FONT, fontWeight:700,
    fontSize:12, letterSpacing:"0.06em", textTransform:"uppercase",
    background: active ? `${col}22` : "transparent",
    border:`1px solid ${active ? col : C.line}`,
    color: active ? col : C.dim,
    ...extra,
  });

  return (
    <div ref={scrollContainerRef} style={{
      height:"100%", overflowY:"auto", padding:"10px 10px 20px",
      fontFamily:FONT,
    }}>

      {/* ── ChordPanel overlay ── */}
      <ChordPanel
        visible={showChord}
        onClose={() => setShowChord(false)}
        trackGrid={curGrid}
        setTrackGrid={setChordTrackGrid}
        activeTrack={activeTrack}
        synthBank={synthBank}
        sequencer={sequencer}
      />

      {/* ── Preset modal ── */}
      <PresetModal
        visible={showPreset}
        onClose={() => setShowPreset(false)}
        trackIdx={activeTrack}
        bankIdx={synthBank}
        onSelect={handlePresetSelect}
      />

      {/* ── Melodic pattern modal ── */}
      <MelodicPatternModal
        visible={showMelodicModal}
        kits={melodicKits}
        onClose={() => setShowMelodicModal(false)}
        onLoad={handleMelodicLoadKit}
        onDelete={handleMelodicDeleteKit}
      />

      {/* ── Song list modal ── */}
      {showSongModal && (
        <SongListModal
          songs={savedSongs}
          onLoad={handleSongLoad}
          onDelete={handleSongDelete}
          onClose={() => setShowSongModal(false)}
        />
      )}

      {/* ── Project list modal ── */}
      {showProjectModal && (
        <ProjectListModal
          projects={savedProjects}
          onLoad={handleProjectLoad}
          onDelete={handleProjectDelete}
          onExport={handleProjectExport}
          onImportFile={handleProjectFileImport}
          onClose={() => setShowProjectModal(false)}
        />
      )}

      {/* ── Project overwrite confirm ── */}
      {showProjectOverwriteConfirm && pendingProjectOverwrite && (
        <div style={{
          position:"fixed", inset:0, background:"rgba(0,0,0,0.72)",
          zIndex:450, display:"flex", alignItems:"center", justifyContent:"center",
        }}>
          <div style={{
            background:C.bg, border:`1.5px solid ${C.teal}`, borderRadius:14,
            padding:"20px 22px", maxWidth:300, width:"90%", fontFamily:FONT,
          }}>
            <p style={{ fontSize:13, color:C.text, margin:0, lineHeight:1.5 }}>
              Esiste già un progetto chiamato <strong>"{pendingProjectOverwrite.project.name}"</strong>.
              <br/>Sovrascriverlo?
            </p>
            <div style={{ display:"flex", gap:8, marginTop:16 }}>
              <button onClick={handleProjectOverwriteConfirm} style={{
                flex:1, background:"#E8621A", border:"none", borderRadius:8,
                padding:"9px", cursor:"pointer",
                fontFamily:FONT, fontWeight:800, fontSize:12,
                color:"#fff", textTransform:"uppercase", letterSpacing:"0.08em",
              }}>Sovrascrivi</button>
              <button onClick={() => { setShowProjectOverwriteConfirm(false); setPendingProjectOverwrite(null); }} style={{
                flex:1, background:"none", border:`1.5px solid ${C.line}`,
                borderRadius:8, padding:"9px", cursor:"pointer",
                fontFamily:FONT, fontWeight:700, fontSize:12,
                color:C.dim, textTransform:"uppercase", letterSpacing:"0.08em",
              }}>Annulla</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Project load confirm (replace totale) ── */}
      {showProjectLoadConfirm && pendingProjectLoad && (
        <div style={{
          position:"fixed", inset:0, background:"rgba(0,0,0,0.72)",
          zIndex:450, display:"flex", alignItems:"center", justifyContent:"center",
        }}>
          <div style={{
            background:C.bg, border:`1.5px solid ${C.teal}`, borderRadius:14,
            padding:"20px 22px", maxWidth:300, width:"90%", fontFamily:FONT,
          }}>
            <p style={{ fontSize:13, color:C.text, margin:0, lineHeight:1.5 }}>
              Pattern, song, preset e drum correnti verranno sostituiti.
              <br/>Caricare <strong>"{pendingProjectLoad.name}"</strong>?
            </p>
            <div style={{ display:"flex", gap:8, marginTop:16 }}>
              <button onClick={() => {
                doLoadProject(pendingProjectLoad);
                setShowProjectLoadConfirm(false);
                setPendingProjectLoad(null);
              }} style={{
                flex:1, background:"#E8621A", border:"none", borderRadius:8,
                padding:"9px", cursor:"pointer",
                fontFamily:FONT, fontWeight:800, fontSize:12,
                color:"#fff", textTransform:"uppercase", letterSpacing:"0.08em",
              }}>Carica</button>
              <button onClick={() => { setShowProjectLoadConfirm(false); setPendingProjectLoad(null); }} style={{
                flex:1, background:"none", border:`1.5px solid ${C.line}`,
                borderRadius:8, padding:"9px", cursor:"pointer",
                fontFamily:FONT, fontWeight:700, fontSize:12,
                color:C.dim, textTransform:"uppercase", letterSpacing:"0.08em",
              }}>Annulla</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Song overwrite confirm ── */}
      {showSongOverwriteConfirm && pendingSongOverwrite && (
        <div style={{
          position:"fixed", inset:0, background:"rgba(0,0,0,0.72)",
          zIndex:450, display:"flex", alignItems:"center", justifyContent:"center",
        }}>
          <div style={{
            background:C.bg, border:`1.5px solid ${C.teal}`, borderRadius:14,
            padding:"20px 22px", maxWidth:300, width:"90%", fontFamily:FONT,
          }}>
            <p style={{ fontSize:13, color:C.text, margin:0, lineHeight:1.5 }}>
              Esiste già una song chiamata <strong>"{pendingSongOverwrite.song.name}"</strong>.
              <br/>Sovrascriverla?
            </p>
            <div style={{ display:"flex", gap:8, marginTop:16 }}>
              <button onClick={handleSongOverwriteConfirm} style={{
                flex:1, background:"#E8621A", border:"none", borderRadius:8,
                padding:"9px", cursor:"pointer",
                fontFamily:FONT, fontWeight:800, fontSize:12,
                color:"#fff", textTransform:"uppercase", letterSpacing:"0.08em",
              }}>Sovrascrivi</button>
              <button onClick={() => { setShowSongOverwriteConfirm(false); setPendingSongOverwrite(null); }} style={{
                flex:1, background:"none", border:`1.5px solid ${C.line}`,
                borderRadius:8, padding:"9px", cursor:"pointer",
                fontFamily:FONT, fontWeight:700, fontSize:12,
                color:C.dim, textTransform:"uppercase", letterSpacing:"0.08em",
              }}>Annulla</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Song load confirm (unsaved changes) ── */}
      {showSongLoadConfirm && pendingSongLoad && (
        <div style={{
          position:"fixed", inset:0, background:"rgba(0,0,0,0.72)",
          zIndex:450, display:"flex", alignItems:"center", justifyContent:"center",
        }}>
          <div style={{
            background:C.bg, border:`1.5px solid ${C.teal}`, borderRadius:14,
            padding:"20px 22px", maxWidth:300, width:"90%", fontFamily:FONT,
          }}>
            <p style={{ fontSize:13, color:C.text, margin:0, lineHeight:1.5 }}>
              L'arrangement corrente verrà sostituito.
              <br/>Caricare <strong>"{pendingSongLoad.name}"</strong>?
            </p>
            <div style={{ display:"flex", gap:8, marginTop:16 }}>
              <button onClick={() => {
                doLoadSong(pendingSongLoad);
                setShowSongLoadConfirm(false);
                setPendingSongLoad(null);
              }} style={{
                flex:1, background:"#E8621A", border:"none", borderRadius:8,
                padding:"9px", cursor:"pointer",
                fontFamily:FONT, fontWeight:800, fontSize:12,
                color:"#fff", textTransform:"uppercase", letterSpacing:"0.08em",
              }}>Carica</button>
              <button onClick={() => { setShowSongLoadConfirm(false); setPendingSongLoad(null); }} style={{
                flex:1, background:"none", border:`1.5px solid ${C.line}`,
                borderRadius:8, padding:"9px", cursor:"pointer",
                fontFamily:FONT, fontWeight:700, fontSize:12,
                color:C.dim, textTransform:"uppercase", letterSpacing:"0.08em",
              }}>Annulla</button>
            </div>
          </div>
        </div>
      )}

      {/* ── PIANO ROLL ── */}
      <div style={{ background:C.sec, border:`1px solid ${C.line}`, borderRadius:8, overflow:"hidden" }}>

        {/* LEN picker */}
        <div style={{
          display:"flex", alignItems:"center", gap:3,
          padding:"6px 8px", borderBottom:`1px solid ${C.line}`,
        }}>
          <span style={{
            color:C.dim, fontSize:12, fontWeight:700, fontFamily:FONT,
            letterSpacing:"0.08em", flexShrink:0, marginRight:2,
          }}>LEN</span>
          {NOTE_LEN_OPTIONS.map(o => (
            <button key={o.val} onClick={() => setSelectedLen(o.val)} style={{
              flex:1, padding:"4px 0", borderRadius:4, fontSize:12, fontWeight:700,
              fontFamily:FONT, cursor:"pointer",
              background: selectedLen === o.val ? `${lenColor(o.val)}28` : "transparent",
              border:`1px solid ${selectedLen === o.val ? lenColor(o.val) : C.line}`,
              color: selectedLen === o.val ? lenColor(o.val) : C.dim,
            }}>{o.label}</button>
          ))}
        </div>

        <div ref={rollRef} style={{
          maxHeight:380, overflowY:"auto",
          // Scroll a 60fps su device lenti: promuove il layer del piano roll in
          // modo che lo scrolling venga compositato senza ri-paint/ri-layout
          // delle 128 righe a ogni frame. Costo: un layer in più (memoria GPU
          // modesta), azzerato appena il contenuto non scorre più.
          willChange:"scroll-position",
          overscrollBehavior:"contain",
        }}>


          {/* Header step numbers + length indicators */}
          <div style={{
            display:"flex", paddingLeft:34, paddingTop:4, paddingBottom:3,
            position:"sticky", top:0, background:C.sec, zIndex:2,
            borderBottom:`1px solid ${C.line}`,
          }}>
            {Array.from({ length:numSteps }, (_,i) => (
              <div key={i} style={{
                flex:1, textAlign:"center", fontFamily:FONT,
                background: i===curStep ? `${C.accent}33` : "transparent",
                borderRadius:2, transition:"background 0.05s",
                display:"flex", flexDirection:"column", alignItems:"center",
              }}>
                <span style={{ fontSize:11, fontWeight:700,
                  color: i%4===0 ? C.accent : C.dim }}>{i+1}</span>
                <span style={{
                  fontSize:11, lineHeight:"1.1", fontWeight:600,
                  color: stepHasNote(i) ? lenColor(stepLenForHeader(i)) : "transparent",
                }}>{lenLabel(stepLenForHeader(i))}</span>
              </div>
            ))}
          </div>

          {/* Track/bank indicator */}
          <div style={{
            padding:"4px 10px", background:`${C.accent}0e`,
            borderBottom:`1px solid ${C.line}22`,
            display:"flex", alignItems:"center", gap:7,
          }}>
            <span style={{ color:C.accent, fontSize:12, fontWeight:800,
              fontFamily:FONT, letterSpacing:"0.08em" }}>T{activeTrack+1}</span>
            <span style={{ color:C.dim, fontSize:12 }}>·</span>
            <span style={{ color:C.teal, fontSize:12, fontWeight:700,
              fontFamily:FONT, letterSpacing:"0.06em" }}>BANK {synthBank+1}</span>
            {curMeta.presetName !== "---" && (
              <>
                <span style={{ color:C.dim, fontSize:12 }}>·</span>
                <span style={{ color:C.teal, fontSize:12, fontWeight:600, fontFamily:FONT }}>
                  {curMeta.presetName}
                </span>
              </>
            )}
            {!curGrid.some(row => row.some(Boolean)) && (
              <span style={{ color:C.dim, fontSize:12, fontFamily:FONT }}>— vuota</span>
            )}
          </div>

          {/* Note rows */}
          <div style={{ padding:"3px" }}>
            {Array.from({ length:MIDI_RANGE }, (_,ri) => {
              const noteIdx = MIDI_RANGE - 1 - ri;
              const midi    = noteIdx + MIDI_MIN;
              const name    = midiName(midi);
              const isC     = midi % 12 === 0;
              const isSharp = SHARP_SET.has(midi % 12);
              const rowBg   = isC ? `${C.accent}12` : isSharp ? "#DDDAD0" : "transparent";

              return (
                <div key={noteIdx} style={{
                  display:"flex", alignItems:"center", marginBottom:1,
                  background:rowBg, borderRadius:1,
                }}>
                  <div style={{
                    width:32, flexShrink:0, textAlign:"right", paddingRight:4,
                    fontFamily:FONT, fontSize:11,
                    color: isC ? C.accent : isSharp ? C.dim : `${C.text}99`,
                    fontWeight: isC ? 800 : 600,
                  }}>{name}</div>

                  <div style={{
                    display:"grid",
                    gridTemplateColumns:`repeat(${numSteps},1fr)`,
                    gap:1, flex:1,
                  }}>
                    {(() => {
                      const spans = rowSpans(noteIdx);
                      return Array.from({ length:numSteps }, (_,step) => {
                        if (spans[step] === -1) return null; // coperto dalla barra di una nota precedente
                        const span   = spans[step] > 0 ? spans[step] : 1;
                        const active = spans[step] > 0;
                        const isCur  = active ? (curStep >= step && curStep < step + span) : step === curStep;
                        return (
                          <div key={step}
                            onPointerDown={e => handleCellPointerDown(e, noteIdx, step, span, active)}
                            style={{
                              gridColumn: `span ${span}`,
                              height:14, borderRadius:2, cursor:"pointer", touchAction:"none",
                              transition:"background 0.04s",
                              background: active
                                ? (isSharp ? "#3333CC" : C.accent)
                                : isCur
                                  ? `${C.teal}28`
                                  : isC
                                    ? `${C.accent}14`
                                    : "#E8E3DA",
                              outline: active ? `1px solid ${isSharp?"#3333CC":C.accent}88` : "none",
                            }}
                          />
                        );
                      });
                    })()}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* ── TRACK SELECTOR ── */}
      <div style={{
        background:C.sec, border:`1px solid ${C.line}`, borderRadius:8,
        padding:"10px 10px", marginBottom:8,
      }}>
        {/* T1–T4 tabs */}
        <div style={{ display:"flex", gap:5, marginBottom:10 }}>
          {Array.from({ length:NUM_TRACKS }, (_,t) => {
            const isActive = activeTrack === t;
            const meta     = allMetas[synthBank][t];
            const hasNotes = trackHasNotes(t);
            return (
              <button
                key={t}
                onClick={() => changeTrack(t)}
                style={{
                  flex:1, borderRadius:7, cursor:"pointer",
                  background: isActive ? `${C.accent}18` : C.sec,
                  border:`2px solid ${isActive ? C.accent : C.line}`,
                  padding:"8px 4px 6px",
                  display:"flex", flexDirection:"column", alignItems:"center", gap:3,
                  boxShadow: hasNotes && !isActive ? `0 0 4px ${C.accent}44` : "none",
                }}
              >
                <span style={{
                  fontSize:14, fontFamily:FONT, fontWeight:800, letterSpacing:"0.1em",
                  color: isActive ? C.accent : C.dim,
                }}>T{t+1}</span>
                <span style={{
                  fontSize:11, fontFamily:FONT, fontWeight:600,
                  color: meta.presetName !== "---" ? C.teal : C.dim,
                  maxWidth:"100%", overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap",
                }}>
                  {meta.presetName === "---" ? "GLOBAL" : meta.presetName.slice(0, 8)}
                </span>
              </button>
            );
          })}
        </div>

        {/* Controlli traccia attiva */}
        <div style={{ display:"flex", gap:5, alignItems:"center", flexWrap:"wrap" }}>
          <span style={{ color:C.dim, fontSize:12, fontWeight:700, letterSpacing:"0.08em" }}>STEPS</span>
          {[16, 32].map(n => (
            <button key={n} onClick={() => setTrackNumSteps(n)} style={{
              background: numSteps===n ? C.accent : C.sec,
              color:      numSteps===n ? "#fff" : C.dim,
              border:`1px solid ${numSteps===n ? C.accent : C.line}`,
              borderRadius:5, padding:"5px 10px", fontSize:12, fontWeight:700,
              fontFamily:FONT, cursor:"pointer",
            }}>{n}</button>
          ))}

          <div style={{ width:1, height:16, background:C.line }}/>

          {/* Preset button */}
          <button
            onClick={() => setShowPreset(true)}
            style={{
              background: curMeta.presetName !== "---" ? `${C.teal}18` : C.sec,
              border:`1px solid ${curMeta.presetName !== "---" ? C.teal : C.line}`,
              borderRadius:5, padding:"5px 10px", fontSize:12, fontWeight:700,
              fontFamily:FONT, color:C.teal, cursor:"pointer",
            }}
          >
            ◈ {curMeta.presetName === "---" ? "GLOBAL" : curMeta.presetName.slice(0, 9)}
          </button>

          <div style={{ flex:1 }}/>

          <button onClick={clearTrack} style={mkBtn(false, C.dim, { padding:"5px 9px" })}>CLR</button>
          <button onClick={copyTrack}  style={mkBtn(true, C.teal, { padding:"5px 9px" })}>CPY</button>
          <button onClick={pasteTrack} disabled={!trackClipboard}
            style={mkBtn(!!trackClipboard, C.teal, {
              padding:"5px 9px",
              cursor: trackClipboard ? "pointer" : "not-allowed",
              opacity: trackClipboard ? 1 : 0.4,
            })}>PST</button>

          {/* CHORD */}
          <button onClick={() => setShowChord(true)} style={{
            background: showChord ? `${C.teal}22` : C.sec,
            border:`1.5px solid ${C.teal}`,
            borderRadius:6, padding:"6px 11px", fontSize:12,
            fontFamily:FONT,
            fontWeight:700, letterSpacing:"0.08em", textTransform:"uppercase",
            color:C.teal, cursor:"pointer",
            display:"flex", alignItems:"center", gap:5,
          }}>
            <svg viewBox="0 0 16 16" fill="none" stroke={C.teal} strokeWidth="1.5"
              strokeLinecap="round" width={13} height={13}>
              <circle cx="8" cy="8" r="3"/>
              <path d="M8 1v2M8 13v2M1 8h2M13 8h2M3.05 3.05l1.41 1.41M11.54 11.54l1.41 1.41M3.05 12.95l1.41-1.41M11.54 4.46l1.41-1.41"/>
            </svg>
            CHORD
          </button>
        </div>

        {/* SAV / PATTERNS row */}
        <div style={{ display:"flex", gap:5, alignItems:"center", marginTop:6 }}>
          {showMelodicSaveForm ? (
            <>
              <input
                ref={melodicSaveInputRef}
                type="text"
                placeholder="Nome pattern…"
                value={melodicSaveName}
                onChange={e => setMelodicSaveName(e.target.value)}
                onKeyDown={e => {
                  if (e.key === "Enter") handleMelodicConfirmSave();
                  if (e.key === "Escape") setShowMelodicSaveForm(false);
                }}
                autoFocus
                style={{
                  flex:1, background:C.sec, border:`1px solid ${C.teal}`,
                  borderRadius:6, padding:"6px 10px", color:C.text,
                  fontSize:12, fontFamily:FONT, outline:"none",
                }}
              />
              <button onClick={handleMelodicConfirmSave} style={{
                background:`${C.teal}22`, border:`1px solid ${C.teal}`,
                borderRadius:6, padding:"6px 12px", fontSize:12, fontWeight:700,
                fontFamily:FONT, color:C.teal, cursor:"pointer",
              }}>OK</button>
              <button onClick={() => { setShowMelodicSaveForm(false); setMelodicSaveName(""); }} style={{
                background:"transparent", border:`1px solid ${C.line}`,
                borderRadius:6, padding:"6px 10px", fontSize:12, fontWeight:700,
                fontFamily:FONT, color:C.dim, cursor:"pointer",
              }}>✕</button>
            </>
          ) : (
            <>
              <button onClick={() => setShowMelodicSaveForm(true)} style={mkBtn(false, C.teal, { padding:"5px 10px" })}>SAV</button>
              <button
                onClick={() => setShowMelodicModal(true)}
                style={{
                  ...mkBtn(false, C.teal, { padding:"5px 10px" }),
                  display:"flex", alignItems:"center", gap:5,
                }}
              >
                PATTERNS
                {melodicKits.length > 0 && (
                  <span style={{
                    background:C.teal, color:"#fff", borderRadius:10,
                    fontSize:10, fontWeight:800, padding:"1px 5px", lineHeight:"1.4",
                  }}>{melodicKits.length}</span>
                )}
              </button>
              <div style={{ flex:1 }}/>
              {/* IMPORTA MIDI */}
              <input
                ref={midiFileRef}
                type="file"
                accept=".mid,.midi"
                style={{ display:"none" }}
                onChange={handleImportMIDI}
              />
              <button
                onClick={() => midiFileRef.current?.click()}
                style={mkBtn(false, C.accent, { padding:"5px 10px" })}
              >IMPORTA MIDI</button>
            </>
          )}
        </div>
      </div>

      {/* ── TRANSPORT ── */}
      <div ref={transportRef} style={{
        background:C.sec, border:`1px solid ${C.line}`, borderRadius:10,
        padding:"10px 12px", marginBottom:10,
      }}>
        {analyser && (
          <div style={{ marginBottom:8 }}>
            <VuMeter analyser={analyser} height={7}/>
          </div>
        )}

        <div style={{ display:"flex", gap:8, alignItems:"center", marginBottom:10 }}>
          {/* Play/Stop */}
          <button onPointerDown={playing ? stop : play} style={{
            width:52, height:44, borderRadius:8,
            background: playing ? `${C.accent}18` : C.sec,
            border:`2px solid ${playing ? C.accent : C.line}`,
            color: playing ? C.accent : C.dim,
            fontSize:20, cursor:"pointer",
          }}>{playing ? "■" : "▶"}</button>

          {/* BPM */}
          <div style={{ flex:1 }}>
            <div style={{ display:"flex", justifyContent:"space-between", marginBottom:3 }}>
              <span style={{ color:C.dim, fontSize:12, fontWeight:700, letterSpacing:"0.08em" }}>BPM</span>
              <EditableValue
                value={bpm} min={40} max={240} precision={0}
                onCommit={v => onBpmChange?.(Math.round(v))}
                style={{ color:C.accent, fontSize:14, fontWeight:800 }}
              />
            </div>
            <input type="range" min={40} max={240} step={1} value={Math.round(bpm)}
              onChange={e => onBpmChange?.(Number(e.target.value))}
              style={{ width:"100%", accentColor:C.accent }}/>
          </div>

          {/* TAP tempo */}
          <button onPointerDown={handleTap} style={{
            width:44, height:44, borderRadius:8,
            background:C.sec, border:`2px solid ${C.line}`,
            color:C.dim, fontSize:11, fontWeight:800,
            letterSpacing:"0.05em", cursor:"pointer",
          }}>TAP</button>

          {/* Beat LED */}
          <div style={{
            width:10, height:10, borderRadius:"50%", flexShrink:0,
            background: beatFlash ? C.accent : C.line,
            boxShadow: beatFlash ? `0 0 6px ${C.accent}` : "none",
            transition:"background 0.05s, box-shadow 0.05s",
          }}/>

          {/* SWING */}
          <div style={{ flex:1 }}>
            <div style={{ display:"flex", justifyContent:"space-between", marginBottom:3 }}>
              <span style={{ color:C.dim, fontSize:12, fontWeight:700, letterSpacing:"0.08em" }}>SWING</span>
              <EditableValue
                value={swing} min={0} max={0.66}
                onCommit={setSwing}
                format={v => `${Math.round(v * 100)}%`}
                style={{ color:C.teal, fontSize:14, fontWeight:800 }}
              />
            </div>
            <input type="range" min={0} max={0.66} step={0.01} value={swing}
              onChange={e => setSwing(Number(e.target.value))}
              style={{ width:"100%", accentColor:C.teal }}/>
          </div>
        </div>

        {/* SUBDIV selector */}
        <div style={{ display:"flex", alignItems:"center", gap:4, marginBottom:10, flexWrap:"wrap" }}>
          <span style={{
            color:C.dim, fontSize:12, fontWeight:800, letterSpacing:"0.1em",
            fontFamily:FONT, textTransform:"uppercase", flexShrink:0, minWidth:52,
          }}>SUBDIV</span>
          {SUBDIV_VALUES.map(n => (
            <button key={n} onClick={() => handleSubdivChange(n)} style={{
              flex:1, minWidth:0, padding:"5px 0", borderRadius:5,
              fontFamily:FONT, fontSize:12, fontWeight:700, cursor:"pointer",
              background: subdivision === n ? `${C.teal}28` : "transparent",
              border:`1px solid ${subdivision === n ? C.teal : C.line}`,
              color: subdivision === n ? C.teal : C.dim,
              transition:"all 0.1s",
            }}>{n}</button>
          ))}
        </div>

        {/* Mode toggle */}
        <div style={{ display:"flex", gap:4, marginBottom:8 }}>
          {["PATTERN","SONG"].map(m => {
            const active = songMode ? m==="SONG" : m==="PATTERN";
            return (
              <button key={m} onClick={() => setSongMode(m==="SONG")} style={{
                flex:1, padding:"7px 0", borderRadius:6, cursor:"pointer",
                background: active ? `${C.teal}22` : "transparent",
                border:`1px solid ${active ? C.teal : C.line}`,
                color: active ? C.teal : C.dim,
                fontFamily:FONT, fontSize:12, fontWeight:700, letterSpacing:"0.1em",
              }}>{m}</button>
            );
          })}
        </div>

        {/* Synth bank row */}
        <div style={{ display:"flex", gap:5, alignItems:"center", flexWrap:"wrap", marginBottom:6 }}>
          <span style={{ color:C.dim, fontSize:12, fontWeight:700, letterSpacing:"0.08em",
            minWidth:30 }}>SYNTH</span>
          {Array.from({ length:NUM_BANKS }, (_,i) => (
            <button key={i} onClick={() => changeBank(i)} style={{
              width:28, height:28, borderRadius:6,
              background: synthBank===i ? C.teal : C.sec,
              color:      synthBank===i ? "#fff" : C.dim,
              border:`1px solid ${synthBank===i ? C.teal : C.line}`,
              fontSize:12, fontWeight:800, fontFamily:FONT, cursor:"pointer",
              boxShadow: bankHasNotes(i) ? `0 0 4px ${C.teal}88` : "none",
            }}>{i+1}</button>
          ))}
        </div>

        {/* Drum bank 2×8 */}
        <div>
          <span style={{ color:C.dim, fontSize:12, fontWeight:700, letterSpacing:"0.08em",
            display:"block", marginBottom:4 }}>DRUM</span>
          {[0, 8].map(rowStart => (
            <div key={rowStart} style={{ display:"flex", gap:3,
              marginBottom: rowStart === 0 ? 3 : 0 }}>
              {Array.from({ length:8 }, (_, i) => i + rowStart).map(idx => (
                <button key={idx} onClick={() => onDrumBankChange?.(idx)} style={{
                  flex:1, height:26, borderRadius:5,
                  background: drumBank===idx ? C.accent : C.sec,
                  color:      drumBank===idx ? "#fff" : C.dim,
                  border:`1px solid ${drumBank===idx ? C.accent : C.line}`,
                  fontSize:12, fontWeight:800, fontFamily:FONT, cursor:"pointer",
                }}>{idx+1}</button>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* ── PROJECT (salvataggio unico: pattern + song + preset + drum) ── */}
      <div style={{
        background:C.sec, border:`1px solid ${C.line}`, borderRadius:8,
        padding:"10px 10px", marginBottom:10,
      }}>
        <div style={{ display:"flex", gap:5, alignItems:"center" }}>
          <span style={{ color:C.teal, fontSize:13, fontWeight:800,
            letterSpacing:"0.1em", textTransform:"uppercase", flexShrink:0 }}>PROJECT</span>
          {showProjectSaveForm ? (
            <>
              <input
                ref={projectSaveInputRef}
                value={projectSaveName}
                onChange={e => setProjectSaveName(e.target.value)}
                onKeyDown={e => {
                  if (e.key === "Enter") handleProjectSave();
                  if (e.key === "Escape") { setShowProjectSaveForm(false); setProjectSaveName(""); }
                }}
                placeholder="NOME PROGETTO..."
                style={{
                  flex:1, minWidth:0, background:C.sec, border:`1.5px solid ${C.teal}`,
                  borderRadius:7, padding:"6px 10px",
                  fontFamily:FONT, fontWeight:700, fontSize:12,
                  letterSpacing:"0.06em", textTransform:"uppercase",
                  color:C.text, outline:"none",
                }}
              />
              <button onClick={handleProjectSave} style={{
                flexShrink:0, background:`${C.teal}22`, border:`1.5px solid ${C.teal}`,
                borderRadius:7, padding:"6px 11px",
                fontFamily:FONT, fontWeight:800, fontSize:16, color:C.teal,
                cursor:"pointer", lineHeight:1,
              }}>✓</button>
              <button onClick={() => { setShowProjectSaveForm(false); setProjectSaveName(""); }} style={{
                flexShrink:0, background:"none", border:`1.5px solid ${C.line}`,
                borderRadius:7, padding:"6px 9px",
                fontFamily:FONT, fontWeight:700, fontSize:16, color:C.dim,
                cursor:"pointer", lineHeight:1,
              }}>✕</button>
            </>
          ) : (
            <>
              <span style={{ color:C.dim, fontSize:11, fontWeight:600, flex:1,
                overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>
                tutto in un click: pattern, song, preset, drum
              </span>
              <button
                onClick={() => { setProjectSaveName(""); setShowProjectSaveForm(true); setTimeout(() => projectSaveInputRef.current?.focus(), 50); }}
                style={{
                  flexShrink:0, background:`${C.accent}18`, border:`1.5px solid ${C.accent}66`,
                  borderRadius:6, padding:"4px 10px", fontSize:11, fontWeight:800,
                  fontFamily:FONT, color:C.accent, cursor:"pointer", letterSpacing:"0.08em",
                  textTransform:"uppercase",
                }}>SALVA</button>
              <button
                onClick={() => setShowProjectModal(true)}
                style={{
                  flexShrink:0, background:`${C.teal}18`, border:`1.5px solid ${C.teal}66`,
                  borderRadius:6, padding:"4px 10px", fontSize:11, fontWeight:800,
                  fontFamily:FONT, color:C.teal, cursor:"pointer", letterSpacing:"0.08em",
                  textTransform:"uppercase", display:"flex", alignItems:"center", gap:4,
                }}>
                PROGETTI
                {savedProjects.length > 0 && (
                  <span style={{
                    background:C.teal, color:"#fff", borderRadius:10,
                    fontSize:10, fontWeight:800, padding:"1px 5px", lineHeight:1.4,
                  }}>{savedProjects.length}</span>
                )}
              </button>
            </>
          )}
        </div>
      </div>

      {/* ── SONG ARRANGEMENT ── */}
      {songMode && (
        <div style={{
          background:C.sec, border:`1px solid ${C.line}`, borderRadius:8,
          padding:"10px 10px", marginBottom:8,
        }}>
          {/* Header row */}
          <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom: showSongSaveForm ? 6 : 8 }}>
            <span style={{ color:C.teal, fontSize:13, fontWeight:800,
              letterSpacing:"0.1em", textTransform:"uppercase" }}>SONG ARRANGEMENT</span>
            {playing && curSongSlot >= 0 ? (
              <span style={{ color:C.accent, fontSize:12, fontWeight:700, letterSpacing:"0.06em" }}>
                ▶ SLOT {curSongSlot+1} · D{(songSlots[curSongSlot]?.drumBank ?? 0)+1} M{(songSlots[curSongSlot]?.synthBank ?? 0)+1}
              </span>
            ) : (
              <div style={{ display:"flex", gap:5 }}>
                <button
                  onClick={() => { setSongSaveName(""); setShowSongSaveForm(v => !v); setTimeout(() => songSaveInputRef.current?.focus(), 50); }}
                  style={{
                    background:`${C.accent}18`, border:`1.5px solid ${C.accent}66`,
                    borderRadius:6, padding:"4px 10px", fontSize:11, fontWeight:800,
                    fontFamily:FONT, color:C.accent, cursor:"pointer", letterSpacing:"0.08em",
                    textTransform:"uppercase",
                  }}>SAV</button>
                <button
                  onClick={() => setShowSongModal(true)}
                  style={{
                    background:`${C.teal}18`, border:`1.5px solid ${C.teal}66`,
                    borderRadius:6, padding:"4px 10px", fontSize:11, fontWeight:800,
                    fontFamily:FONT, color:C.teal, cursor:"pointer", letterSpacing:"0.08em",
                    textTransform:"uppercase", display:"flex", alignItems:"center", gap:4,
                  }}>
                  SONGS
                  {savedSongs.length > 0 && (
                    <span style={{
                      background:C.teal, color:"#fff", borderRadius:10,
                      fontSize:10, fontWeight:800, padding:"1px 5px", lineHeight:1.4,
                    }}>{savedSongs.length}</span>
                  )}
                </button>
              </div>
            )}
          </div>

          {/* Inline save form */}
          {showSongSaveForm && !playing && (
            <div style={{ display:"flex", gap:5, alignItems:"center", marginBottom:8 }}>
              <input
                ref={songSaveInputRef}
                value={songSaveName}
                onChange={e => setSongSaveName(e.target.value)}
                onKeyDown={e => {
                  if (e.key === "Enter") handleSongSave();
                  if (e.key === "Escape") { setShowSongSaveForm(false); setSongSaveName(""); }
                }}
                placeholder="NOME SONG..."
                style={{
                  flex:1, background:C.sec, border:`1.5px solid ${C.teal}`,
                  borderRadius:7, padding:"6px 10px",
                  fontFamily:FONT, fontWeight:700, fontSize:12,
                  letterSpacing:"0.06em", textTransform:"uppercase",
                  color:C.text, outline:"none",
                }}
              />
              <button onClick={handleSongSave} style={{
                flexShrink:0, background:`${C.teal}22`, border:`1.5px solid ${C.teal}`,
                borderRadius:7, padding:"6px 11px",
                fontFamily:FONT, fontWeight:800, fontSize:16, color:C.teal,
                cursor:"pointer", lineHeight:1,
              }}>✓</button>
              <button onClick={() => { setShowSongSaveForm(false); setSongSaveName(""); }} style={{
                flexShrink:0, background:"none", border:`1.5px solid ${C.line}`,
                borderRadius:7, padding:"6px 9px",
                fontFamily:FONT, fontWeight:700, fontSize:16, color:C.dim,
                cursor:"pointer", lineHeight:1,
              }}>✕</button>
            </div>
          )}

          <div style={{ maxHeight:200, overflowY:"auto" }}>
            {songSlots.map((slot, i) => {
              const isActive = playing && curSongSlot === i;
              return (
                <div key={i} style={{
                  display:"flex", alignItems:"center", gap:5, marginBottom:5,
                  background: isActive ? `${C.teal}18` : C.sec,
                  border:`1px solid ${isActive ? C.teal : C.line}`,
                  borderRadius:6, padding:"6px 8px",
                  transition:"background 0.1s, border-color 0.1s",
                }}>
                  <span style={{ color:C.dim, fontSize:12, fontWeight:700,
                    width:18, textAlign:"right", flexShrink:0 }}>{i+1}</span>

                  <button onClick={() => changeSongSlotDrumBank(i, ((slot.drumBank ?? 0)+1)%16)} style={{
                    background:`${C.accent}15`, border:`1px solid ${C.accent}66`,
                    borderRadius:4, padding:"3px 7px", fontSize:12, fontWeight:700,
                    fontFamily:FONT, color:C.accent, cursor:"pointer",
                  }}>D:{(slot.drumBank ?? 0)+1}</button>

                  <button onClick={() => changeSongSlotSynthBank(i, ((slot.synthBank ?? 0)+1)%32)} style={{
                    background:`${C.teal}15`, border:`1px solid ${C.teal}66`,
                    borderRadius:4, padding:"3px 7px", fontSize:12, fontWeight:700,
                    fontFamily:FONT, color:C.teal, cursor:"pointer",
                  }}>M:{(slot.synthBank ?? 0)+1}</button>

                  <span style={{ color:C.dim, fontSize:14, fontWeight:700 }}>×</span>

                  <button onClick={() => changeSongSlotReps(i, Math.max(1, slot.reps-1))} style={{
                    background:C.sec, border:`1px solid ${C.line}`,
                    borderRadius:4, width:26, height:26, fontSize:16,
                    fontFamily:FONT, color:C.dim, cursor:"pointer", padding:0, lineHeight:1,
                  }}>−</button>
                  <span style={{ color:C.text, fontSize:13, fontWeight:700,
                    minWidth:18, textAlign:"center" }}>{slot.reps}</span>
                  <button onClick={() => changeSongSlotReps(i, Math.min(32, slot.reps+1))} style={{
                    background:C.sec, border:`1px solid ${C.line}`,
                    borderRadius:4, width:26, height:26, fontSize:16,
                    fontFamily:FONT, color:C.dim, cursor:"pointer", padding:0, lineHeight:1,
                  }}>+</button>

                  <div style={{ flex:1 }}/>
                  <button onClick={() => removeSongSlot(i)} style={{
                    background:"transparent", border:"none",
                    color:C.red, fontSize:18, cursor:"pointer", padding:"0 2px", lineHeight:1,
                  }}>×</button>
                </div>
              );
            })}

            {songSlots.length === 0 && (
              <div style={{ color:C.dim, fontSize:12, textAlign:"center",
                padding:"10px 0", fontWeight:600 }}>
                Aggiungi slot per creare la song
              </div>
            )}
          </div>

          {songSlots.length < 16 && (
            <button onClick={addSongSlot} style={{
              marginTop:6, width:"100%", padding:"7px 0",
              background:"transparent", border:`1px dashed ${C.line}`,
              borderRadius:6, color:C.dim, fontSize:12, fontWeight:700,
              fontFamily:FONT, cursor:"pointer", letterSpacing:"0.08em",
            }}>+ AGGIUNGI SLOT</button>
          )}
        </div>
      )}

      {/* ── MIX T1–T4 ── */}
      <div style={{ background:C.sec, border:`1px solid ${C.line}`, borderRadius:8, padding:"10px 10px", marginBottom:8 }}>
        <div style={{ display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:4 }}>
          {Array.from({ length:NUM_TRACKS }, (_,t) => {
            const m = trackMix[t];
            return (
              <div key={t} style={{
                background:C.bg, border:`1px solid ${activeTrack===t ? C.accent+"88" : C.line}`,
                borderRadius:6, padding:"6px 5px", display:"flex", flexDirection:"column", gap:4,
              }}>
                <div style={{ textAlign:"center", fontFamily:FONT, fontWeight:800,
                  fontSize:12, letterSpacing:"0.08em",
                  color: activeTrack===t ? C.accent : C.dim }}>T{t+1}</div>

                {/* Volume */}
                <div>
                  <div style={{ display:"flex", justifyContent:"space-between", marginBottom:2 }}>
                    <span style={{ color:C.dim, fontSize:11, fontWeight:700, fontFamily:FONT }}>VOL</span>
                    <EditableValue
                      value={m.volume} min={0} max={1}
                      onCommit={v => handleTrackVolume(t, v)}
                      format={v => Math.round(v * 100)}
                      style={{ color:C.accent, fontSize:11, fontWeight:700, fontFamily:FONT }}
                    />
                  </div>
                  <input type="range" min={0} max={1} step={0.01} value={m.volume}
                    onChange={e => handleTrackVolume(t, parseFloat(e.target.value))}
                    style={{ width:"100%", accentColor:C.accent }}
                  />
                </div>

                {/* Pan */}
                <div>
                  <div style={{ display:"flex", justifyContent:"space-between", marginBottom:2 }}>
                    <span style={{ color:C.dim, fontSize:11, fontWeight:700, fontFamily:FONT }}>PAN</span>
                    <EditableValue
                      value={m.pan} min={-1} max={1}
                      onCommit={v => handleTrackPan(t, v)}
                      format={v => v === 0 ? "C" : v > 0 ? `R${Math.round(v*100)}` : `L${Math.round(-v*100)}`}
                      style={{ color:C.teal, fontSize:11, fontWeight:700, fontFamily:FONT }}
                    />
                  </div>
                  <input type="range" min={-1} max={1} step={0.02} value={m.pan}
                    onChange={e => handleTrackPan(t, parseFloat(e.target.value))}
                    style={{ width:"100%", accentColor:C.teal }}
                  />
                </div>

                {/* Mute / Solo */}
                <div style={{ display:"flex", gap:3 }}>
                  <button onClick={() => handleTrackMute(t)} style={{
                    flex:1, padding:"4px 0", borderRadius:4, fontSize:12, fontWeight:800,
                    fontFamily:FONT, cursor:"pointer",
                    background: m.mute ? `${C.red}33` : "transparent",
                    border:`1px solid ${m.mute ? C.red : C.line}`,
                    color: m.mute ? C.red : C.dim,
                  }}>M</button>
                  <button onClick={() => handleTrackSolo(t)} style={{
                    flex:1, padding:"4px 0", borderRadius:4, fontSize:12, fontWeight:800,
                    fontFamily:FONT, cursor:"pointer",
                    background: m.solo ? `${C.accent}33` : "transparent",
                    border:`1px solid ${m.solo ? C.accent : C.line}`,
                    color: m.solo ? C.accent : C.dim,
                  }}>S</button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div style={{ textAlign:"center", color:C.dim, fontSize:12, fontWeight:600,
        marginTop:10, letterSpacing:"0.08em", textTransform:"uppercase" }}>
        TAP CELLA · T1–T4 TRACCE · CHORD · ◈ PRESET · SUBDIV · SONG MODE
      </div>

      <SeqToast msg={melodicToast}/>

      {/* ── Overlay Play/Stop espanso ──────────────────────────────────────────
          Aperto dal mini badge REC/PLAY (App.jsx, accanto alla freccia Motion
          Pad). Riusa `playing`/`play`/`stop`/`bpm`/`onBpmChange`, già la stessa
          fonte di verità del pannello TRANSPORT qui sotto — nessuna logica
          audio duplicata, solo una versione più grande e comoda da toccare.
          Tap fuori dal riquadro (backdrop) o sulla × lo richiude. */}
      {overlayOpen && !transportVisible && (
        <div
          onClick={() => onCloseOverlay?.()}
          style={{
            position:"fixed", inset:0, zIndex:1000,
            background:"rgba(0,0,0,0.55)",
            display:"flex", alignItems:"center", justifyContent:"center",
            padding:20,
          }}>
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background:C.panel, border:`2px solid ${C.line}`, borderRadius:16,
              padding:"18px 22px 22px", width:"min(300px, 88vw)",
              boxShadow:"0 12px 40px rgba(0,0,0,0.45)",
              display:"flex", flexDirection:"column", alignItems:"center", gap:16,
            }}>
            <div style={{ display:"flex", justifyContent:"space-between",
              alignItems:"center", width:"100%" }}>
              <span style={{ fontFamily:FONT, fontWeight:800, fontSize:13,
                letterSpacing:"0.1em", color:C.text, textTransform:"uppercase" }}>
                {playing ? "IN RIPRODUZIONE" : "SEQUENCER FERMO"}
              </span>
              <button onClick={() => onCloseOverlay?.()} aria-label="Chiudi"
                style={{
                  background:"transparent", border:"none", cursor:"pointer",
                  fontSize:22, lineHeight:1, color:C.dim, padding:4,
                }}>×</button>
            </div>

            <button onPointerDown={playing ? stop : play} style={{
              width:88, height:88, borderRadius:"50%",
              background: playing ? `${C.accent}22` : C.sec,
              border:`3px solid ${playing ? C.accent : C.line}`,
              color: playing ? C.accent : C.dim,
              fontSize:36, cursor:"pointer",
              display:"flex", alignItems:"center", justifyContent:"center",
            }}>{playing ? "■" : "▶"}</button>

            <div style={{ width:"100%" }}>
              <div style={{ display:"flex", justifyContent:"space-between", marginBottom:4 }}>
                <span style={{ color:C.dim, fontSize:12, fontWeight:700,
                  letterSpacing:"0.08em", fontFamily:FONT }}>BPM</span>
                <EditableValue
                  value={bpm} min={40} max={240} precision={0}
                  onCommit={v => onBpmChange?.(Math.round(v))}
                  style={{ color:C.accent, fontSize:15, fontWeight:800, fontFamily:FONT }}
                />
              </div>
              <input type="range" min={40} max={240} step={1} value={Math.round(bpm)}
                onChange={e => onBpmChange?.(Number(e.target.value))}
                style={{ width:"100%", accentColor:C.accent }}/>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
