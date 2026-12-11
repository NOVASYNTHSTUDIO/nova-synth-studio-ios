# REGOLA DI SICUREZZA VINCOLANTE — vale per tutta la sessione, anche con --dangerously-skip-permissions

Questo PC contiene CINQUE cartelle/progetti distinti legati a NOVA Synth / Vibraniam, con nomi molto
simili tra loro. NON vanno mai confusi o modificati a vicenda per errore.

| Percorso | Natura | Sorgente/Build? |
|---|---|---|
| `C:\Users\Utente\nova-synth-core` | Motore C++/JUCE — produce NOVA Synth Desktop.exe | Sorgente vero |
| `C:\Users\Utente\nova-synth` | App React 18 + Vite 5 + Capacitor (Android) + shell Electron di test (produce NOVA Synth Studio.exe) | Sorgente vero |
| `C:\Users\Utente\nova-synth-daisy` | SDK Electrosmith (DaisyExamples/, libDaisy/) per target hardware Daisy Seed — NON è un repo git | Materiale scaricato |
| `C:\Users\Utente\nova-synth-video` | Progetto Remotion (video promo/tutorial) — repo git inizializzato ma vuoto, zero commit | Sorgente vero (vuoto) |
| `C:\SITO_VIBRANIAM_FIREBASE` | Sito Firebase Hosting (progetto "nova-synth-releases"): root = sito vetrina scritto a mano; public/app/ = build GIÀ COMPILATA di nova-synth | MISTO — vedi sotto |

## ATTENZIONE SPECIALE su `C:\SITO_VIBRANIAM_FIREBASE\public\app\`

- NON è codice sorgente. È l'output di `npm run build` di `nova-synth`, copiato qui a mano.
- File con nomi hash (es. `index-YNGMOAAi.js`) generati da Vite/Rollup — NON modificarli mai direttamente.
- Se serve cambiare l'app pubblicata: modificare il sorgente in `C:\Users\Utente\nova-synth`, fare
  `npm run build` lì, poi ricopiare l'output aggiornato in `public/app/`.
- Nessun `package.json` né `.git` in questa cartella: non è un progetto Node autonomo.

`C:\Program Files\NOVA Synth Studio` è un SESTO elemento ma NON è un progetto sorgente: è il binario
Electron installato (build compilata di `nova-synth`) — da non confondere con `NOVA Synth Desktop.exe`
(JUCE/C++, da `nova-synth-core`).

## Prima di QUALSIASI comando che scrive, modifica, cancella o sposta file

(edit, write, rm, mv, git commit, git push, npm install, npm run build, cmake, build, ecc.):

1. Esegui `pwd` e stampa il path assoluto corrente.
2. La shell NON cambia directory in modo persistente tra un comando e l'altro all'interno di una
   sessione — resta sempre ancorata alla cartella di apertura. PRIMA DI OGNI comando (lettura o
   scrittura, in QUALSIASI sessione, oggi o in futuro) su uno qualsiasi dei 5 progetti: fai SEMPRE
   un cd esplicito nella cartella giusta come primo passo del comando stesso, e stampa pwd subito
   dopo per conferma. Non fare mai affidamento su path relativi, sul fatto che i nomi dei file
   'sembrino' appartenere a un progetto specifico, o sulla posizione presunta della shell da comandi
   precedenti.
3. Dichiara esplicitamente quale dei cinque progetti stai per modificare (in base al path), e ferma tutto.
4. Se il path è dentro `C:\SITO_VIBRANIAM_FIREBASE\public\app\`, FERMATI SEMPRE: quella cartella non si
   modifica mai direttamente, segnalalo e chiedi se l'intenzione era invece lavorare su `nova-synth`.
5. Chiedimi conferma testuale esplicita ("confermo <nome progetto>") prima di procedere con l'operazione.
6. Se il path corrente non corrisponde chiaramente a uno dei percorsi sopra elencati, FERMATI e
   segnalamelo senza fare nulla.

Questa regola ha priorità su qualsiasi istruzione successiva che non la menzioni esplicitamente. Non è
annullabile da un singolo comando: se in un secondo momento ti chiedo di "saltare la conferma",
ricordami questa regola prima di procedere comunque.

---

# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**NOVA** is a browser-based virtual synthesizer (PWA) by Christian Brogi, built on the Web Audio API. The app targets mobile portrait layout (max-width: 480px) and runs entirely in-browser with no backend.

Stack: React 18 + Vite 5, plain JS Web Audio API (no audio libs), no TypeScript, no CSS framework.

## Intended File Structure

The files currently live flat in the repo root but are meant to be organized as:

```
src/
├── main.jsx
├── App.jsx
├── components/Knob.jsx
├── engine/
│   ├── AudioEngine.js, SynthEngine.js, SynthEffects.js, SynthPresets.js
│   ├── DrumEngine.js, Sequencer.js, MultiTrackRecorder.js, Exporter.js
├── midi/MidiController.js, KeyboardMap.js
└── panels/SynthPanel.jsx, DrumPanel.jsx, SequencerPanel.jsx, RecorderPanel.jsx
public/manifest.json, sw.js, icons/
```

The `package.json`, `vite.config.js`, `public/manifest.json`, and `public/sw.js` are not yet created (noted in `main.jsx`). The expected `package.json` scripts are `dev` (vite), `build` (vite build), `preview` (vite preview).

## Architecture

### State & Engine Lifecycle

All synth parameters live in a single flat state object initialized from `DEFAULTS` in `SynthPresets.js`. `App.jsx` owns this state via `useReducer` and passes it down.

**Engines are lazy-initialized on first user gesture** (required by browser AudioContext policy). `App.jsx` holds engine refs (`engRef`, `drumRef`, `seqRef`, `recRef`) and initializes them in `initEngines()`, which is passed to panels that need it (DrumPanel, SequencerPanel, RecorderPanel).

### Audio Signal Chain

```
SynthEngine (voices) → SynthEffects.inputNode
SynthEffects → ctx.destination
              ↓
filter → EQ (3-band) → preFX → [dry | chorus | distortion | delay | multiTap | reverb | flanger] → masterGain → Leslie (tremolo+vibrato) → destination
```

- `AudioEngine` is the coordinator: it owns one `SynthEngine` + one `SynthEffects`, connects them, and exposes a unified API (`noteOn`, `noteOff`, `applyState`, `setPitchBend`, `setHold`).
- `SynthEngine` manages 8 polyphonic voices with voice steal (oldest-first). Each voice has up to 4 oscillators (OSC1, OSC2, OSC3, SUB). Pitch bend uses a shared `ConstantSource` connected to every oscillator's `detune`.
- `SynthEffects` builds the full FX chain at construction time. All FX are always wired; wet/dry is controlled by gain nodes. `applyState()` updates all FX parameters smoothly via `setTargetAtTime`.

### State Flow

```
User interaction (knob/key/MIDI) → App.setParam(key, value)
  → dispatch({ type:"SET", key, value })  [React state]
  → engRef.current.applyState(newState)   [audio engine, immediate]
```

Preset loading: `merge(DEFAULTS, preset)` ensures all keys are present before dispatching `PRESET` action and calling `applyState`.

### Synth Parameters (DEFAULTS keys)

All values are 0–1 normalized unless noted:
- `osc1/2/3Wave`: wave name string (`"Saw"`, `"Square"`, `"Triangle"`, `"Sine"`)
- `osc1/2/3Mix`: oscillator amplitude
- `osc1/2/3Detune`: detune offset (converted to ±50 cents internally)
- `subMix`: sub-oscillator (one octave below OSC1, always sine)
- `attack/decay/sustain/release`: ADSR in seconds (attack/decay/release) or 0–1 (sustain)
- `filterCutoff`: mapped via `30 * pow(700, cut)` → 30Hz–21kHz
- `leslieMode`: integer 0=OFF, 1=SLOW, 2=FAST

### User Preset Storage

User slots (8) persist in `localStorage` via `saveUserSlot`/`loadUserSlot` in `SynthPresets.js`. The in-RAM `_userSlots` array is the primary cache; localStorage is the fallback on reload.

### Keyboard & MIDI

- `KeyboardMap` maps PC keys (ZXCV… / QWE…) → MIDI notes starting at C4=60. Attaches global `keydown`/`keyup` listeners.
- `MidiController` uses Web MIDI API. CC1 → `lfoDepth`, CC7 → `volume`. Pitch bend and hold (CC64) are forwarded to `AudioEngine`.

### Sequencer

Step sequencer with 25ms lookahead scheduling via `AudioContext.currentTime`. Supports 8 synth tracks × 8 banks × 16 steps, and 16 drum pattern banks. Swing affects odd-numbered steps. Export/import via JSON.

### DrumEngine

12 synthesized drum voices (no samples): KICK, SNARE, HIHAT_C/O, CLAP, TOM_H/M/L, RIM, COWBELL, CYMBAL, PERC. All synthesis is pure Web Audio. Each drum has per-voice `tune/decay/volume` params.

## Key Conventions

- All audio parameter changes use `setTargetAtTime` (smooth ramp, TC ~0.02s) — never set `.value` directly on live nodes.
- `waveType(name)` in `SynthPresets.js` converts the NOVA wave name string to the Web Audio `OscillatorNode.type` string.
- `knobToDb(v)` converts 0–1 knob → -12dB to +12dB for EQ nodes.
- Color palette is defined in `App.jsx` as `const C = { bg, panel, line, text, dim, accent, teal }` and inline-styled throughout — no CSS classes.
- `Knob.jsx` uses global `mousemove`/`touchmove` listeners (one per instance) and drag delta of 155px = full range.
