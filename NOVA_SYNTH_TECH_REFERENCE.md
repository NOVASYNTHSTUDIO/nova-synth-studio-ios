# NOVA — Riferimento Tecnico Completo

*(riscritto integralmente il 2026-07-05 rileggendo il codice sorgente riga per riga — copre motore di sintesi, arpeggiatore, sequencer, song mode, drum kit, preset, recording, MIDI, performance mode e struttura UI. Versione precedente conservata in `NOVA_SYNTH_TECH_REFERENCE_OLD_2026-07-05.md`)*

*(aggiornamento incrementale 2026-07-06 — sola verifica del diff non ancora committato rispetto a `39b5e30`: nuovo Motion Pad (`components/MotionPad.jsx` + `engine/padAutomation.js`), nuovo motore Vocoder (`engine/VocoderEngine.js`, ancora senza UI), rebuild completo del rotore "Phasing" in `LeslieEngine.js` (doppio rotore HORN/DRUM con crossover), vibrato "swell" (`lfoDelay`/`lfoFadeTime`), modalità monofonica/legato (`monophonic`), target LFO "Filter" riabilitato in UI, estrazione di `Icon.jsx`/`Keyboard.jsx` in `src/components/`, rimozione del Pitch Wheel, spostamento della bottom bar da `SynthPanel.jsx` ad `App.jsx`, e normalizzazione di `filterEnvSustain` in diversi preset factory. Solo le sezioni toccate da questo diff sono state aggiornate qui sotto — il resto del documento riflette ancora lo stato verificato il 2026-07-05.)*

*(aggiornamento incrementale 2026-07-06, seconda passata — sessione di lavoro successiva, commit `85b7956`/`21d5bb7`: (1) nuovo pannello **MIX VOCE** in REC — EQ grafico 8 bande (peaking, ±12dB) + reverb aggiuntivo sulla sola traccia VOCE, applicato in modo non-distruttivo solo in preview (`playAllSynced`) e in export (`mixdown`), mai sul buffer/take originale registrato — vedi §14; (2) fix del reverb SYNTH: `reverbType` ora differenzia realmente `plate`/`bigplate`/`hall`/`room` (prima erano identici, vedi §6/§19 punto 8, ora risolto) e `reverbDecay` rimappato su un range di feedback udibile fino a 0.94 (prima clampato 0.30–0.45); (3) fix zipper noise: `SynthEngine._applyLFO()` usava assegnazione diretta `.value=` su nodi audio-rate live (oscillatore LFO, gate Sine/S&H, `lfoPitchG`/`lfoFiltG` — la modulazione LFO→Filtro) — ora tutti rampati con `setTargetAtTime` (vedi §5); (4) throttle 25ms sugli aggiornamenti audio (non sul feedback visivo) del Motion Pad in `MotionPad.jsx`, per ridurre la frequenza di chiamata di `applyState()` durante il trascinamento. Verificato solo per lettura statica del codice e build; **nessun test audio/ascolto eseguito in questa sessione** (nessun tool audio/browser disponibile nell'ambiente di lavoro).)*

*(aggiornamento incrementale 2026-07-18 — sessione "Stato stabile v47" (commit `10e2268` + una modifica non committata su `SynthEngine.js`): (1) `DRUMS_META` unificato in `src/drumsMeta.js`, nuova palette stile 909, chiave `color` (prima duplicato in due file con chiavi diverse, `color` in `DrumEngine.js` e `col` in `DrumPanel.jsx`) — vedi §12.1/§17; (2) nuovo buffer adattivo Live/Stabile (`AudioEngine.probeLatencyMode()`/`switchBufferMode()`, `SettingsPanel.jsx`) — vedi §16; (3) fix nota bloccata al cambio tab (`App.jsx`) — vedi §17; (4) fix `osc1Detune`, parametro morto mai letto dal motore, ora funzionante + manopola aggiunta in UI — vedi §2.1; (5) Mix/Detune di OSC1/2/3 ora aggiornabili in tempo reale su nota già suonante (`_updateLiveOscParams`, non ancora committato) — vedi §2.1; (6) bug "latenza nota isolata vs accordo" confermato causa hardware/sistema Android (test comparativo con shell Electron desktop a latenza vicina a zero) — vedi §19 punto 16; (7) audit di conferma — Vocoder, Arpeggiatore, 15 pattern drum di fabbrica, Song save/load, envelope 7-stadi, Flanger/Frequency Shifter/Phaser/Tremolo: tutti presenti e funzionanti, nessuna regressione trovata — vedi §19 punto 17; (8) `webContentsDebuggingEnabled` in `capacitor.config.json` riportato a `false` (era `true` per debug CDP) — vedi §17. Verificato per lettura statica del codice + build; nessun test audio/ascolto sistematico in questa sessione oltre al confronto latenza del punto 6.)*

*(correzione 2026-07-19 — **il Vocoder HA una UI funzionante**, confermata con test diretto dall'utente: sezione **VOCODER** in fondo alla scheda SYNTH (`SynthPanel.jsx`, ultima `Section` dopo TREMOLO, si raggiunge scorrendo), con toggle VOC ON/OFF e knob MIX. Introdotta nel commit `57c35e7` del 2026-07-10. Le affermazioni "motore-only, nessuna UI" che comparivano in §1 e §19 (punti 13 e 17 — incluso l'"audit di conferma" del 2026-07-18, che su questo punto era errato già al momento della scrittura) sono state corrette qui sotto. Restano veri: nessuna preset key/stato persistito (lo stato UI è `useState` locale al pannello) e pilotaggio del motore via `window.__novaVocoder`.)*

---

## Indice

1. [Introduzione e architettura generale](#1-introduzione-e-architettura-generale)
2. [Motore di sintesi](#2-motore-di-sintesi)
   - 2.1 Oscillatori
   - 2.2 Envelope (7 stadi)
   - 2.3 Velocity
   - 2.4 Portamento / Glide
   - 2.5 FM Synthesis
   - 2.6 Noise Oscillator
   - 2.7 Modalità monofonica/legato (release-cut)
3. [Filtro multi-modo e Filter Envelope](#3-filtro-multi-modo-e-filter-envelope)
4. [EQ](#4-eq)
5. [LFO](#5-lfo)
6. [Effetti (`SynthEffects.js`)](#6-effetti-syntheffectsjs)
7. [Automazione ciclica (CYCLE)](#7-automazione-ciclica-8-knob-cycle)
8. [Leslie / Rotary Speaker](#8-leslie--rotary-speaker)
9. [Arpeggiatore](#9-arpeggiatore)
   - 9.1 Hold + Arpeggiatore
10. [Sequencer](#10-sequencer)
11. [Song Mode](#11-song-mode)
12. [Drum Kit System](#12-drum-kit-system)
13. [Sistema Preset (FACTORY / FACTORY_PREMIUM)](#13-sistema-preset-factory--factory_premium)
14. [Recording System](#14-recording-system)
15. [MIDI](#15-midi)
16. [Performance Mode](#16-performance-mode)
17. [Struttura UI](#17-struttura-ui)
18. [Struttura di un preset](#18-struttura-di-un-preset)
19. [KNOWN ISSUES](#19-known-issues)
20. [Quick Reference](#20-quick-reference)

---

## 1. Introduzione e architettura generale

NOVA è un synth/workstation browser-based (PWA + build Android via Capacitor) scritto in React 18 + Vite 5, Web Audio API pura (nessuna libreria audio, nessun sample per la batteria). Non c'è backend: tutto lo stato persistente (preset utente, song, sblocco premium) vive in `localStorage`.

**Moduli principali e chi li istanzia:**

| Modulo | File | Istanziato da |
|---|---|---|
| Coordinatore audio | `AudioEngine.js` | `App.jsx` (`engRef`, lazy su primo gesture utente) |
| Voce polifonica | `SynthEngine.js` | `AudioEngine` (1 istanza principale + 4 `trackSynths` per il sequencer) |
| Catena FX | `SynthEffects.js` | `AudioEngine` (1 sola istanza, condivisa) |
| Rotary speaker "Phasing" | `LeslieEngine.js` | `AudioEngine` |
| Vocoder (motore + UI in scheda SYNTH) | `VocoderEngine.js` | `AudioEngine` (`this._vocoder`, costruito in `init()`) |
| Arpeggiatore | `Arpeggiator.js` | `AudioEngine` |
| Batteria sintetizzata | `DrumEngine.js` | `SequencerPanel.jsx` (`initEngines()`) |
| Sequencer/Song Mode | `Sequencer.js` | `SequencerPanel.jsx` (`initEngines()`) |
| Registrazione multi-traccia | `MultiTrackRecorder.js` | `RecorderPanel.jsx`/`App.jsx` |
| Export audio/MIDI | `Exporter.js` | statico, chiamato da `RecorderPanel.jsx`/`SequencerPanel.jsx` |
| MIDI live | `MidiController.js` | `App.jsx` |
| Tastiera PC | `KeyboardMap.js` | `App.jsx` |
| Motion Pad (XY performance) | `components/MotionPad.jsx` + `engine/padAutomation.js` | `App.jsx` (bottom bar, tab SYNTH/SEQ) |
| Tier free/premium | `premiumStatus.js` | `SynthPanel.jsx`, `SynthPresets.js` |
| Performance profile | `PerformanceMode.js` | `AudioEngine.js`, `App.jsx` |
| Modalità buffer Live/Stabile | `latencyMode.js` | persistenza in `localStorage`; probe/switch in `AudioEngine.js`; UI in `SettingsPanel.jsx` |

**Punto architetturale chiave verificato in questa sessione**: `AudioEngine.applyState()` (`AudioEngine.js:220-222`) propaga lo stato **solo** a `this._synth` (synth principale) e `this._fx`. **Non propaga mai** ai 4 `this._trackSynths[]` usati dal Sequencer per le tracce melodiche — questo ha conseguenze dirette sul funzionamento dell'LFO per le tracce sequenziate (vedi §5 e §19).

Non esiste un modulo `SongMode.js` dedicato: la Song Mode è distribuita tra `Sequencer.js` (avanzamento a runtime) e `SequencerPanel.jsx` (persistenza/UI) — vedi §11.

`AudioEngine.init()` costruisce anche un `VocoderEngine` (`this._vocoder`), con **carrier** = `this._fx.masterGain` (l'unico nodo che somma dry+tutti gli FX del synth) e **uscita** instradata su `this._leslie.inputNode`. Il **modulatore** (microfono) non è disponibile al costruttore: arriva più tardi via `AudioEngine.attachVocoderModulator(node)`, chiamato da `App.jsx` subito dopo `MultiTrackRecorder.getVoiceInputNode()` (segnale mic pulito pre-dry/delay/reverb della voice FX chain). **(Corretto 2026-07-19)** La UI **esiste** dal commit `57c35e7` (2026-07-10): sezione **VOCODER** in fondo alla scheda SYNTH (`SynthPanel.jsx`), toggle VOC ON/OFF + knob MIX, che pilota il motore proprio attraverso `window.__novaVocoder` (`setVocoderEnabled(bool)`, `setVocoderMix(0-1)`), esposto in `init()` solo se `window` esiste. Manca invece ancora una **preset key/stato persistito**: lo stato UI è locale al pannello. Vedi §19 punto 13.

**Fix gain staging (sessione versionCode 38)** — analisi statica (nessuna modifica al codice) trovò due problemi che seppellivano l'effetto anche a mix alto: `ENVELOPE_MAKEUP_GAIN=4` troppo basso (l'inviluppo estratto dal modulatore, dopo bandpass Q=5 + raddrizzatore + lowpass 25Hz, arrivava a soli 0.03-0.06, quindi il `bandGain` del carrier restava a 0.1-0.25 anche a voce forte) e nessuna attenuazione del carrier dry (il synth diretto arrivava sempre a piena ampiezza per la sua via esistente `masterGain→leslie.inputNode`, indipendente dal mix del vocoder). Fix: (1) `ENVELOPE_MAKEUP_GAIN` 4→**20**; (2) nuovo nodo `_dryDuck` che, quando il vocoder è `enabled`, **sostituisce reversibilmente** l'arco diretto `carrierSource→destination` con `carrierSource→_dryDuck(gain=1−mix)→destination` (gestito da `_routeDry()`/`_unrouteDry()`, idempotenti con flag `_dryRouted`, richiamati anche da `setCarrierSource`/`setDestination`/`destroy`) — a mix alto il synth diretto si abbassa in proporzione invece di seppellire il segnale vocoded. Non tocca `masterGain.gain` (pilotato da `applyState` per volume/tremolo, non duckabile direttamente). All'epoca di quel fix il motore era ancora senza UI; la sezione VOCODER nella scheda SYNTH è arrivata poi col commit `57c35e7` del 2026-07-10 — vedi §19 punto 13.

---

## 2. Motore di sintesi

### 2.1 Oscillatori

**3 oscillatori principali (OSC1/OSC2/OSC3) + 1 SUB + 1 NOISE**, tutti nella stessa voce polifonica (`SynthEngine.js`).

| Osc | Parametro wave | Parametro mix | Parametro detune | Pan | Attivo |
|---|---|---|---|---|---|
| OSC1 | `osc1Wave` | `osc1Mix` | `osc1Detune` (fix 2026-07-18, vedi sotto) | `osc1Pan` | `osc1Active` |
| OSC2 | `osc2Wave` | `osc2Mix` | `osc2Detune` | `osc2Pan` | `osc2Active` |
| OSC3 | `osc3Wave` | `osc3Mix` | `osc3Detune` | `osc3Pan` | `osc3Active` |
| SUB | fisso `"Sine"` | `subMix` | — (fisso freq×0.5) | — | `subActive` |
| NOISE | — (rumore filtrato) | `noiseMix` | — | — | — |

**Waveform disponibili** (stringa esatta in `oscNWave`):
- Standard (`WAVE_TYPES` in `SynthPresets.js` → `OscillatorNode` nativo): `"Sine"`, `"Triangle"`, `"Saw"`, `"Square"`
- Wavetable (9, via `PeriodicWave`, coppie armoniche `[n, ampiezza]` in `SynthEngine.js`): `"Organ"`, `"Clavinet"`, `"Brass"`, `"Vocal_Aah"`, `"Vocal_Ooh"`, `"Bell"`, `"PWM"`, `"DigitalSaw"`, `"SoftSine"`
- `waveType(name)` fa fallback silenzioso su `"sawtooth"` se il nome non è né standard né wavetable
- ⚠️ `"Pulse"` è un'opzione UI (`WaveSelect`, array `WAVES_STD`) ma non ha entry propria in `WAVE_TYPES`/`WAVETABLE_DEFS` — cade nel fallback `"sawtooth"`

**Range parametri** (nessun clamp nel motore oltre a quanto indicato):
- `oscNMix`: 0–1, soglia `>0.001` decide se l'oscillatore viene generato per nota
- `oscNDetune`: −1..+1 (= ±50 cent, `freq × 2^(detune×50/1200)`), nessun clamp — un preset può scrivere `osc2Detune:24` (= +1 ottava esatta). **OSC1 incluso da questa sessione** (vedi fix sotto) — prima era un parametro morto, letto da `DEFAULTS`/preset ma mai applicato dal motore.
- `oscNPan`: −1..+1 (`StereoPannerNode`), per-oscillatore
- `oscNActive`: booleano, default `true`

**Per-oscillatore, FX aggiuntivi** (mini-chain `OscFX` in `SynthEffects.js`, uno per OSC1/2/3, non per SUB/NOISE: `input → filter(lowpass) → driveNode(waveshaper) → dry+chorus → output`):
- `oscNFilterFreq` (0–1): 0 = bypass (20kHz), altrimenti `200 × 40^v` Hz (200Hz–8000Hz)
- `oscNDrive` (0–1): waveshaper tanh, k=1+amount×50; <0.01 = bypass
- `oscNChorusDepth` (0–1): depth×0.008s sweep, wet = depth×0.7
- `oscNChorusRate`: non esposto in UI (default 0.5), `0.1 + value×4` Hz
- ⚠️ `state[oscNFilterType]` viene letto e passato a `OscFX.setParam("filterType", ...)`, ma quest'ultimo non ha un case `"filterType"` — no-op silenzioso, nessun controllo UI lo espone

**FM Synthesis** — vedi §2.5. **Noise Oscillator** — vedi §2.6.

**Fix `osc1Detune` (sessione 2026-07-18)** — `osc1Detune` era definito in `DEFAULTS`/preset ma **mai letto** in `SynthEngine.js`: OSC1 (carrier) suonava sempre alla frequenza esatta della nota, mentre OSC2/OSC3 applicavano correttamente il proprio detune. Fix in entrambi i percorsi (pooled `_programVoice` e legacy, quest'ultimo comunque senza chiamanti — vedi §16/Quick Ref): `f1 = freq × 2^(osc1Detune×50/1200)`, **disattivato in FM mode** (quando `fmAmount>0.001`, coerente con `osc2Detune` già ignorato dal modulante in quel caso — il carrier in FM resta alla frequenza esatta). Manopola DETUNE aggiunta al blocco OSC1 in `SynthPanel.jsx` (`detuneKey="osc1Detune"`, prima `null` — nessun controllo UI esisteva, motivo per cui il bug non era mai stato notato).

**Aggiornamento in tempo reale di Mix/Detune su nota già suonante (sessione 2026-07-18, non ancora committato)** — prima, `osc1/2/3Mix` e `osc1/2/3Detune` (come tutti i parametri per-voce) venivano letti **solo** al `noteOn` (`_programVoice`): muovere le manopole durante il sustain di una nota tenuta (Hold o normale) non aveva alcun effetto sulla nota già suonante, si sentiva solo alla nota successiva. Nuovo metodo `SynthEngine._updateLiveOscParams(state)`, chiamato da `applyState()` subito dopo i pan per-oscillatore: itera le voci del pool con `state==="active"` (esclude `"releasing"`/`"free"`) e applica `setTargetAtTime` (TC 0.02s, stessa costante di filtro/chorus/pan) su `amp.gain` (mix) e `osc.frequency` (detune, ricalcolato dal `midiNote` della voce). Un flag per-voce `fmActive`, congelato al `noteOn`, evita di applicare il detune live a una voce partita in FM (coerente col fix sopra). Limite noto: un oscillatore muto al `noteOn` (mix=0 o `Active=false`) non "entra" a metà nota alzando il MIX in tempo reale — il suo envelope resta congelato a 0, nessun aggiornamento lo riattiva prima del prossimo `noteOn`. Il **Noise Oscillator non è incluso** in questo aggiornamento — `noiseMix`/`noiseColor`/`noiseQ` restano `SOLO AL PROSSIMO NOTEON`, stesso limite di prima, mai risolto.

### 2.2 Envelope (7 stadi)

Nome esatto per ogni oscillatore (prefisso `oscN`) + SUB (prefisso `sub`) + globale (nessun prefisso), verificati in `SynthEngine.mkEnv()`:

| Stage | Globale | OSC1 | OSC2 | OSC3 | SUB |
|---|---|---|---|---|---|
| Attack | `attack` | `osc1Attack` | `osc2Attack` | `osc3Attack` | `subAttack` |
| Hold | *(nessuno)* | `osc1Hold` | `osc2Hold` | `osc3Hold` | *(usa `hold` globale)* |
| Decay | `decay` | `osc1Decay` | `osc2Decay` | `osc3Decay` | `subDecay` |
| Sustain | `sustain` | `osc1Sustain` | `osc2Sustain` | `osc3Sustain` | `subSustain` |
| Decay2 | *(nessuno)* | `osc1Decay2` | `osc2Decay2` | `osc3Decay2` | *(usa `decay2` globale)* |
| Sustain2 | *(nessuno)* | `osc1Sustain2` | `osc2Sustain2` | `osc3Sustain2` | *(usa `sustain2` globale)* |
| Release | `release` | `osc1Release` | `osc2Release` | `osc3Release` | `subRelease` |

Ogni stage per-OSC fa fallback sul globale: `st[oscKey] ?? st.globale ?? default`. NOISE usa letteralmente le chiavi globali, non ha stage propri.

**Clamp reali in `mkEnv()`** (solo minimi, mai un massimo):
- Attack: min **0.003s** · Hold: min 0 · Decay: min **0.003s**
- Sustain: nessun clamp (0–1 tipico) · Decay2: 0–1 → ×5 → 0–5s reali
- Sustain2: fallback al sustain per-OSC o a `sustain2` globale · Release: min **0.02s**

**Range UI a 10s con curva cubica** (`SynthPanel.jsx`, `ADSRLever`): ATK/HLD/DEC/REL hanno `max=10`, curva cubica (`toPos=cbrt(v/max)`, `fromPos=pos³×max`) per dare precisione ai valori piccoli. SUS/DC2/SU2 restano lineari 0–1. Il motore non impone alcun massimo: solo la UI limita comodamente il drag a 10s.

### 2.3 Velocity

Catena verificata: `App.jsx:135` (`noteOn(midi, velocity=0.8)`) → `AudioEngine.js:153` (`noteOn(midi, state, velocity=0.8)`, sanificata con `safeVelocity`: fallback 0.8 se NaN/Infinity/≤0) → `SynthEngine.js:154/173` (stessa sanificazione).

**Unico effetto reale**: `SynthEngine.js:174` — `vol = (st.volume ?? 0.85) * safeVelocity`, scala linearmente il volume di picco di **tutti** gli envelope della voce (osc1/2/3/sub/noise condividono lo stesso `vol`, `mkEnv` righe 192-201).

**Nessuna modulazione di filtro/timbro da velocity**: il filter envelope (`AudioEngine.js:162-177`) legge solo `state.filterEnvAmount`, mai `velocity`.

Non risulta normalizzazione MIDI 0-127→0-1 nei file esaminati (`AudioEngine.js`/`SynthEngine.js`): il chiamante decide la scala (`App.jsx` usa default 0.8, range 0–1 presunto).

Sistemi di velocity **indipendenti**:
- `Arpeggiator.js:14` usa una velocity **fissa** (default 0.8, settabile da UI `setArp("velocity", v)`) — quando l'arp è attivo, la velocity reale della pressione tasto viene **ignorata**.
- `DrumEngine.js:271-273` — `trigger(drumId, velocity=1, time)`, clampata `[0.01, 1]`, indipendente dal synth.

### 2.4 Portamento / Glide

State key: `portamento` (default `0`, `SynthPresets.js:80`). UI: knob in `SynthPanel.jsx:2277-2281`.

**Comportamento legato**, non monofonico forzato: `SynthEngine.js:169-172` — se `portamento > 0.001` **e** esiste una nota precedente (`this._lastMidi`), calcola `freqPrev`; altrimenti attacco diretto (nessun glide).

**Formula**: rampa esponenziale, `o.frequency.exponentialRampToValueAtTime(freq, now + portamento)` (riga 211) — `portamento` **è direttamente il tempo in secondi della rampa**, non un time-constant. Applicata identicamente al carrier e al modulante FM (riga 243).

**Interazione con la polifonia**: `_lastMidi` (riga 368) è **singolo, condiviso da tutte le voci** dell'istanza `SynthEngine` — il glide parte sempre dall'ultima nota suonata in assoluto su quello strumento, non da una nota "logicamente collegata". Con accordi, ogni nuova voce fa glide dalla nota immediatamente precedente nella sequenza di trigger — comportamento tipo glide monofonico esteso alla polifonia, non un vero portamento per-voce.

Non esiste un campo `portamentoMode` (mono/legato/sempre): è sempre attivo se `portamento>0.001`, su ogni nota. Ogni istanza `SynthEngine` (principale + 4 `trackSynths`) ha il proprio `_lastMidi` indipendente — il glide non salta tra tracce diverse del sequencer.

### 2.5 FM Synthesis

Separata dagli oscillatori additivi, in `SynthEngine.noteOn()`:
- Si attiva quando `fmAmount > 0.001` — OSC2 smette di essere additivo e diventa **modulante della frequenza di OSC1** (carrier)
- `fmAmount` (0–100): β = `amount/100 × 2`; peak deviation = β × freq_modulante
- `fmRatio` (0.5–8): freq modulante = freq_carrier × ratio
- `fmEnvelope` (0–100): la profondità FM decade con `setTargetAtTime`, `tc = 0.02 + (1 - fmEnvelope/100) × 1.5` secondi
- `fmFeedback` (0–100): auto-modulazione del modulante, `feedGain = (fmFeedback/100) × freqModulante × 0.5`
- Se `fmAmount ≤ 0.001`: OSC2 torna additivo normale (usa `osc2Detune`)
- Anche in FM, OSC2 resta udibile come layer se `osc2Mix > 0.001`

### 2.6 Noise Oscillator

Generato per-voce in `SynthEngine.js`, non è un nodo FX permanente:
- Rumore bianco/rosa (Paul Kellett) in un `AudioBuffer` di 2s per nota quando `noiseMix > 0.001`
- Passa per `BiquadFilterNode` bandpass: `frequency = freq_nota × (1 + noiseTune)`, `Q = noiseQ`
- `noiseColor` (0=white, 1=pink): crossfade lineare
- ⚠️ `noiseTune`: nessun clamp nel motore, nessun controllo UI dedicato, nessun preset factory lo usa
- Usa l'envelope **globale** (7 stadi), non ha stage propri
- Gain reale in uscita = `noiseMix × 0.4`

### 2.7 Modalità monofonica/legato (release-cut)

**Nuovo in questa sessione.** State key `monophonic` (booleano, default `false` — invariato per ogni preset esistente che non la imposta). Implementata in `SynthEngine.js`, non in `AudioEngine.js`.

- Ogni voce che entra in release naturale viene tracciata in `this._releasingVoices` (array per-istanza `SynthEngine`, quindi per-synth: principale e ciascuno dei 4 `trackSynths` hanno la propria lista indipendente), con `{ envs, oscs, releaseEnd, timeoutId }`.
- In `noteOn()`, se `st.monophonic === true` **e** `_releasingVoices` non è vuoto: per ogni voce ancora in release (`now < rv.releaseEnd`) fa `gain.cancelAndHoldAtTime(now)` + `linearRampToValueAtTime(0.0001, now+FADE)` con **`FADE = 0.06s`** (dentro il range 50-80ms richiesto), poi pulizia osc via `_killOscs` dopo `FADE+0.1s`.
- Se `monophonic` è `false` (default) o non ci sono voci in release, il comportamento è **identico a prima**: release naturale fino a `maxRel+0.15s`, nessuna voce viene mai chiusa in anticipo.
- Non è un vero "mono mode" (non limita la polifonia in generale, non c'è `portamentoMode`): agisce solo sulla **coda di release** delle note precedenti quando arriva una nuova nota, per evitare che due note legate si sovrappongano audibilmente in coda — tipico comportamento orchestrale (fiati/archi solisti).
- **Preset factory che la usano** (verificato in `SynthPresets.js`): `FLUTE`, `OBOE`, `VIOLIN SOLO` (compare due volte in `FACTORY`, stesso nome). `OBOE` è stato riscritto in questa sessione insieme all'introduzione della modalità: attack/release portati da ~0.04s/0.18s a **0.5s/2.5s** (swell da fiato legato), aggiunto `lfoDelay:2.8`+`lfoFadeTime:1.5` (vedi §5), `stereoWidth`/`shimmerAmount`, reverb `hall`.

**Vibrato "swell" collegato (`lfoDelay`/`lfoFadeTime`)** — vedi §5, stessa sessione, spesso usato insieme a `monophonic` sugli stessi preset fiati/archi ma è una feature indipendente (si applica anche senza `monophonic`).

---

## 3. Filtro multi-modo e Filter Envelope

Un **unico filtro globale post-oscillatori** in `SynthEffects.js` (diverso dagli `OscFX.filterFreq` per-oscillatore, §2.1).

- `filterCutoff` (0–1): `cutFreq = 30 × 700^cut`, clamp max 20000Hz
- `filterResonance` (0–1): mappatura `Q` dipendente dal tipo
- `filterType` (default `"lowpass"`): `"lowpass"` | `"highpass"` | `"bandpass"` | `"notch"` — nomi = `BiquadFilterNode.type` nativi
  - **Lowpass**: caldo/scuro alzando il cutoff · **Highpass**: rimuove i bassi · **Bandpass**: effetto "telefono" · **Notch**: buco spettrale
  - Mappatura Q: lowpass/highpass → `Q = resonance × 22`; bandpass/notch → `Q = 0.3 + resonance × 19.7`
- Selettore UI: 4 pulsanti LP/HP/BP/NOTCH in `SynthPanel.jsx`

**Filter Envelope** (in `AudioEngine.js`, non in `SynthEffects`/`SynthEngine`):
- `filterEnvAmount`: se >0, modula temporaneamente `filterNode.frequency` ad ogni nota
- `filterEnvAttack`/`filterEnvDecay`: fallback su `attack`/`decay` globali, min 0.003s
- `filterEnvSustain` (0–1): livello di cutoff a cui si stabilizza, come frazione del `filterCutoff` base
- Funziona identicamente con qualunque `filterType` (modula solo `.frequency`)
- **Non riceve mai `velocity`** (§2.3) — nessuna modulazione velocity→filtro

⚠️ **Discrepanza confermata ancora presente**: `SynthEffects.applyState` usa `cutToHz = 30 × 700^c`; il filter envelope in `AudioEngine.js` usa **`cutToHz = 80 × 800^c`** — due formule diverse per lo stesso ruolo, il picco/sustain del filter envelope non è sulla stessa curva del cutoff base.

---

## 4. EQ

3 bande fisse (`BiquadFilterNode`), sempre attive in serie dopo il filtro.

| Parametro | Tipo nodo | Frequenza fissa | Range valore |
|---|---|---|---|
| `eqLow` | lowshelf | 250 Hz | `knobToDb(v)=(v−0.5)×24` → −12dB…+12dB |
| `eqMid` | peaking (Q=1) | 1000 Hz | stesso mapping |
| `eqHigh` | highshelf | 4000 Hz | stesso mapping |

`0.5` = 0dB (neutro). `knobToDb` definita in `SynthPresets.js`.

---

## 5. LFO

Un solo LFO globale **per istanza di `SynthEngine`** (quindi uno per synth principale, uno indipendente per ciascuno dei 4 `trackSynths` del sequencer — vedi discrepanza sotto).

- `lfoRate` (0.01–20 Hz): frequenza
- `lfoDepth` (0–1): profondità
- `lfoTarget` (`"Off"` | `"Pitch"` | `"Filter"`) — **da questa sessione "Filter" è di nuovo selezionabile in UI**: `SynthPanel.jsx` ora itera `["Off","Pitch","Filter"]` (prima solo `["Off","Pitch"]`), e `App.jsx.loadPreset` **non fa più** il fallback `lfoTarget:"Filter"→"Off"` che prima veniva applicato ad ogni caricamento preset. Vedi il bug aggiornato sotto.
  - **Pitch**: `lfoPitchG.gain = depth × 600` (cents), collegato al `detune` di ogni oscillatore per-voce (incluso modulante FM)
  - **Filter**: `lfoFiltG.gain = depth × 3000` (Hz) — collegamento reale approfondito sotto
  - **Off**: entrambi i gain a 0
- `lfoWave` (`"Sine"` default | `"S&H"`): **Sine** = `lfoOsc` (oscillatore sine); **Sample & Hold** = `lfoSHSrc` (`ConstantSourceNode`), `.offset` scattato a valore random ogni ciclo via `setInterval`+`setValueAtTime`. I due sorgenti sono **sempre entrambi collegati** tramite due gate dedicati (`lfoSineGate`/`lfoSHGate`); `_applyLFO()` cambia solo il gain dei gate, mai la topologia.

**Fix zipper noise (sessione 2026-07-06)**: `_applyLFO()` assegnava `lfoOsc.frequency`, i due gate Sine/S&H e soprattutto `lfoPitchG.gain`/`lfoFiltG.gain` (la profondità di modulazione LFO→Filtro/Pitch) con `.value=` diretto — su nodi audio-rate sempre collegati e attivi, ogni cambio di LFO RATE/DEPTH (da knob o da Motion Pad, che li ha entrambi come target assegnabili) produceva un salto istantaneo, udibile come crepitio. Tutti e sei i punti ora usano `setTargetAtTime(v, now, 0.012)`. Nessun cambio di formula/comportamento a regime, solo eliminazione della discontinuità nella transizione.

### Vibrato "swell" (`lfoDelay`/`lfoFadeTime`) — nuovo in questa sessione

Due nuove state key in `DEFAULTS` (`SynthPresets.js`), entrambe default `0` = comportamento invariato per ogni preset esistente che non le imposta:
- `lfoDelay` (s): ritardo prima che il LFO inizi a modulare dopo il `noteOn`
- `lfoFadeTime` (s): tempo di fade-in lineare della depth una volta scaduto il delay

Implementato in `SynthEngine.noteOn()` (non in `_applyLFO()`/`applyState()`): se `lfoDelay>0.001` o `lfoFadeTime>0.001` **e** `lfoTarget` è `"Pitch"` o `"Filter"`, ad ogni nota il gain del target (`lfoPitchG`/`lfoFiltG`) viene azzerato (`cancelScheduledValues`+`setValueAtTime(0, now)`) e poi rampato al valore target (`depth×600` o `depth×3000`) dopo `lfoDelay`, con `linearRampToValueAtTime` su `lfoFadeTime` se >0, altrimenti scatto secco a `now+lfoDelay`. **Ritriggerato ad ogni `noteOn`**: essendo il LFO unico per istanza `SynthEngine` (non per-voce), ogni nuova nota riarma la rampa da capo — coerente con l'uso tipico (vibrato che entra dopo l'attacco di una nota tenuta), ma non è un vero LFO per-voce.

Usato in `VIOLIN SOLO` (`lfoDelay:1.0, lfoFadeTime:1.5`, preset presente due volte in `FACTORY` con lo stesso nome) e nel nuovo `OBOE` (`lfoDelay:2.8, lfoFadeTime:1.5`) — vedi §2.7.

### ⚠️ Stato aggiornato del bug "LFO → Filtro" (bug storico chiuso lato synth principale, ora *osservabile* lato sequencer)

Verificato che il collegamento **esiste ed è presente nel codice attuale**:
- `AudioEngine.js:72` — `this._synth.getLFOFilterNode().connect(this._fx.filterNode.frequency);`, eseguito una volta in `init()`
- `SynthEngine.js:449` calcola correttamente `lfoFiltG.gain.value = depth*3000` quando `lfoTarget==="Filter"`

Per il **synth principale** (tastiera/live), la modulazione LFO→Filtro è quindi sia calcolata sia collegata: il vecchio bug "mai collegato" **non descrive più correttamente il codice attuale**.

**Bug reale residuo, diverso da quello storico**: i **4 `trackSynths`** del sequencer (`AudioEngine.js:82-94`, usati da `trackNoteOn`/`trackNoteOff`) **non ricevono mai `applyState()`** — `AudioEngine.applyState()` (righe 220-222) chiama solo `this._synth?.applyState(state)` e `this._fx?.applyState(state)`, mai `this._trackSynths[i].applyState(...)`. Conseguenze:
- `_applyLFO()` non gira mai sui `trackSynths` → il loro `lfoFiltG.gain` resta fermo al valore d'inizializzazione (`0`, `SynthEngine.js:82`), qualunque sia `lfoTarget` nel preset/traccia
- Nessuno dei 4 `trackSynths` ha il proprio `getLFOFilterNode()` collegato a un filterNode (solo quello del synth principale è collegato)

**Cambio di impatto in questa sessione**: prima, il target "Filter" era nascosto e forzato a "Off" ovunque, quindi il bug residuo sui `trackSynths` non era mai osservabile. **Ora che "Filter" è selezionabile in UI**, un utente può assegnarlo a una traccia melodica del sequencer (via il preset caricato su quella synth bank) aspettandosi lo stesso comportamento della tastiera live — ma su quella traccia il filtro non si muoverà mai, perché il suo `trackSynth` non riceve mai `applyState()`. È quindi un'**incoerenza ora concretamente riscontrabile dall'utente** tra synth principale (funzionante) e tracce sequenziate (silenziosamente inerte), non più solo un dettaglio di codice. Non risulta un test audio eseguito in questa sessione (solo lettura statica del codice + del diff).

**Il filtro globale base (§3 — `filterCutoff`/`filterResonance`/`filterType`) non è mai interessato da questo problema**: funziona normalmente in tutti i preset, indipendentemente dall'LFO.

---

## 6. Effetti (`SynthEffects.js`)

Catena fissa: `input → filter → EQ → preFX →` (tutti gli FX in parallelo dal send `preFX`) `→ masterGain →` (softSat sempre nel dry path prima del masterGain) `→ leslieTremGain/leslieVibDelay (Leslie tremolo+vibrato) → masterGain → LeslieEngine ("Phasing") → analyser → destination`. Il **Tremolo** modula `masterGain.gain` in serie, quindi agisce sull'intero mix (dry + tutti gli FX).

| Effetto | Mix/send | Altri parametri | Range/formula | Note |
|---|---|---|---|---|
| **Chorus** | `chorus` (0–1) | `chorusRate` (Hz, diretto), `chorusDepth` (0–1, ×0.005 sweep) | wet=send=`chorus` | — |
| **Distortion** | `distortionMix` (0–1) | `distortionDrive` (0–1, gain=1+drive×8) | wet=mix×0.7 | waveshaper |
| **Delay/Echo** | `delayMix` (0–1) | `delayTime` (0.01–2s), `delayFeedback` (0–0.95 UI, clamp 0.92 motore) | — | singolo delay+feedback |
| **Multitap Delay** | `multiTapMix` (0–1) | `multiTapBPM` (40–240), `multiTapTaps` (1–4) | wet=mix×0.5 | 4 tap beat×(1,2,3,4), gain 0.65^i |
| **Reverb (Plate/BigPlate/Hall/Room)** | `reverbMix` (0–1) | `reverbType` (4 profili distinti, v. nota sotto), `reverbDecay` (0–1 UI, preset fino a 2.0), `reverbPreDelay` (0–0.1s) | wet=mix×0.9 | 4 comb + 2 allpass + damping lowpass, limiter |
| **Flanger** | `flangerMix` (0–1) | `flangerRate` (0.1–10Hz, diretto), `flangerDepth` (0–1, ×0.004) | feedback=mix×0.65 | — |
| **Frequency Shifter** | `freqShiftMix` (0–1) | `freqShiftAmount` (Hz, −1000…+1000, curva cubica UI), `freqShiftFine` (Hz, −10…+10) | send=wet=mix | SSB approssimato: 2 carrier in quadratura + 4 allpass pseudo-Hilbert. Shift = `freqShiftAmount+freqShiftFine` |
| **Phaser** | `phaserMix` (0–1) | `phaserRate` (0.01–10Hz), `phaserDepth` (0–1, ×400Hz), `phaserFeedback` (0–1, ×0.7) | send=wet=mix | 6 allpass in cascata, notch mobili |
| **Tremolo** | `tremoloMix` (0–1) | `tremoloRate` (0.01–20Hz), `tremoloWave` (0=sine,1=triangle,2=square) | — | AM in serie su `masterGain` |
| **Leslie (tremolo+vibrato)** | `leslieMode` (0/1/2) | — | rate [0,0.85,6.0]Hz, depth [0,0.18,0.28] | vedi §8 |
| **"Phasing" (LeslieEngine)** | stesso `leslieMode` | `leslieDepth` (0–1, default 0.7) | rate [0,1.4,6.0]Hz | vedi §8 |
| **Stereo Widener** | `stereoWidth` (0–1) | — | pan ±width | Haas delay 0.02ms |
| **Shimmer Reverb** | `shimmerAmount` (0–0.6 clamp) | — | wet=amount×0.4 | 3 delay paralleli, no feedback loop |
| **Ring Modulator** | `ringMix` (0–1) | `ringFreq` (1–2000Hz) | — | carrier sine, mod audio-rate |
| **Wavefolder** | `wavefoldMix` (0–1) | `wavefoldAmount` (0–1) | inGain=1+amount×3 | folds=1+amount×5 |
| **Granular Freeze** | `granularMix` (0–1) | `granularFreeze` (0–0.97 → FB 0.30+freeze×0.50, max pratico ~0.785/teorico 0.80 — era 0.42/0.72) | wet=mix×0.5 | 4 loop delay (tap gain per-loop **0.7**, era 0.18) + lowpass 2500Hz + limiter |
| **Comb Filter** | `combMix` (0–1) | `combFreq` (20–2000Hz), `combFeedback` (0–0.98) | — | delay 1/freq secondi |
| **Pitch Shifter** | `pitchMix` (0–1) | `pitchShift` (−12…+12 semitoni) | — | dual-delay crossfade |
| **Bit Crusher** | `bitMix` (0–1) | `bitDepth` (1–16) | — | waveshaper quantizzato |
| **Auto-Pan** | `autoPanMix` (0–1) | `autoPanRate` (0.01–20Hz), `autoPanDepth` (0–1) | — | modula il pan, non l'ampiezza |
| **Formant Filter** | `formantMix` (0–1) | `formantVowel` (0–4: A,E,I,O,U) | wet=mix×0.8 | 3 bandpass paralleli |
| **Noise Oscillator** | `noiseMix` (0–1) | `noiseColor`, `noiseQ`, `noiseTune` | gain=mix×0.4 | non è un FX, per-voce (§2.6) |
| **Soft Saturation** | *(sempre attivo)* | `softSatAmount` (0–1) | comp. volume=1−amount×0.15 | non bypassabile |

**Come si applica un effetto in un preset**: chiavi piatte nell'oggetto passato a `P(name,{...})` — nessuna struttura annidata, tutto lo stato è un unico oggetto flat mergiato su `DEFAULTS`.

**Fix calibrazione Granular Freeze (sessione versionCode 36-37)** — a MIX=1 il segnale wet usciva a `tapGain(0.18) × wetMult(0.5) = 0.09 ≈ −21dB` sotto il dry non attenuato: psicoacusticamente mascherato, inudibile su speaker di telefono (analisi completa in `GRANULAR_FREEZE_ANALYSIS.md`). Fix in due passi: (1) tap gain per-loop 0.18→**0.7** → a MIX=1 il wet esce a ~−9dB vs dry, percepibile; (2) range feedback ampliato da 0.30-0.72 a 0.30-0.785 (praticamente fino a 0.80 col clamp del knob), poi **ridotto da un primo tentativo a 0.86** dopo che a manopola quasi al massimo il suono mostrava un rigonfiamento progressivo (stesso sintomo larsen già visto storicamente a FB 0.85) — lowpass 2500Hz in-loop e `granLimiter` (compressor −6dB/ratio 20) restano invariati come protezione. Nessun controllo `SynthEffects.setParam` esiste ancora (vedi §16/§19 punto 4): il bypass `granularMix:0` in modalità ECO resta un no-op silenzioso, non toccato da questo fix.

**Fix `reverbType`/`reverbDecay` (sessione 2026-07-06)** — prima i 4 valori di `reverbType` usati dai preset (`plate`,`bigplate`,`hall`,`room`) producevano lo stesso identico suono (v. §19 punto 8, ora risolto). `_buildPlateReverb()` ora espone i riferimenti ai 4 comb-delay (`_combDelays`) oltre ai gain di feedback già esistenti (`_combFBs`), più un nuovo filtro di damping (`reverbDamp`, lowpass) inserito tra il 2° allpass e `reverbWet`. `applyState()` ritona questi nodi per tipo via `REVERB_TYPE_PROFILES` (`combScale` sui tempi comb, `apFreq` sulle frequenze dei 2 allpass, `dampHz` sul damping, `fbBoost` sommato al feedback) — `plate` resta il più breve/brillante, `hall` il più lungo/scuro, `room` il più corto/brillante, `bigplate` intermedio verso hall. `reverbDecay` ora mappa `combFB = clamp(0.3 + min(rvDecay,2)×0.5 + fbBoost, 0.15, 0.94)` (prima: clamp fisso 0.30–0.45 qualunque fosse il valore) — il knob (0–1) da solo copre già gran parte del range utile, i preset con `reverbDecay` fino a 2.0 (es. `"hall"`) raggiungono il tetto di sicurezza 0.94. `combMix` alzato 0.25→0.35 e `reverbWet` da `rvMix×0.6` a `rvMix×0.9` — meno attenuazione fissa, MIX e PRE-DELAY più percepibili su tutta la corsa.

---

## 7. Automazione ciclica (8 knob "CYCLE")

Sistema che fa oscillare automaticamente, in loop triangolare, 8 parametri tra 0 e il valore del rispettivo knob principale — implementato in `SynthEffects.js`.

| # | Effetto → parametro | State key ciclo | Knob "tetto" |
|---|---|---|---|
| 1 | Soft Saturation → AMOUNT | `softSatMixCycle` | `softSatAmount` |
| 2 | Stereo Widener → WIDTH | `widenerMixCycle` | `stereoWidth` |
| 3 | Frequency Shifter → MIX | `freqShiftMixCycle` | `freqShiftMix` |
| 4 | Phaser → MIX | `phaserMixCycle` | `phaserMix` |
| 5 | Phaser → RATE | `phaserRateCycle` | `phaserRate` |
| 6 | Comb Filter → FREQ | `combFreqCycle` | `combFreq` |
| 7 | Wavefolder → MIX | `wavefolderMixCycle` | `wavefoldMix` |
| 8 | Wavefolder → FOLD | `wavefolderFoldCycle` | `wavefoldAmount` |

**Comportamento**: ogni state key è la durata del ciclo completo in secondi (`0`=OFF, range utile 0.5–30s). Il "tetto" è letto **live**: cambiarlo durante l'automazione cambia solo l'ampiezza del triangolo, non la fase.

**Implementazione**: un unico `setInterval` condiviso (~30ms, `_tickCycles()`) calcola per ciascun parametro attivo `fase=(ctx.currentTime % durata)/durata` (triangolo 0→1→0) × tetto corrente, riusando le stesse righe di `applyState()`. Nessuno stato di fase tracciato manualmente (deriva sempre da `ctx.currentTime`, nessun drift). A ciclo attivo, la riga corrispondente in `applyState()` viene saltata (`if (!(state.xxxCycle>0))`).

⚠️ **Comb Filter FREQ** usa un floor di sicurezza a 20Hz (evita `1/0=Infinity`); Phaser RATE cicla fino a vero 0Hz senza problemi.

**UI**: knob "CYCLE" con curva cubica monopolare (`cycleToPos`/`cycleFromPos`), posizione 0 = OFF esatto, >0 mappa su 0.5–30s.

---

## 8. Leslie / Rotary Speaker

Il "Leslie" di NOVA è **due sistemi indipendenti**, entrambi guidati da `leslieMode` (0=OFF, 1=SLOW, 2=FAST), con implementazioni, nodi e frequenze/rampe **diverse**.

### 8.1 — Sistema 1: Tremolo + Vibrato (`SynthEffects.js`, interno alla chain FX)

Inserito **in serie nel dry path**, prima del `masterGain`:

- **Tremolo**: `leslieTremLFO` → `leslieTremDepth` → modula `leslieTremGain.gain`
  - Rate `[0,1,2]` → **`[0, 0.85, 6.0]` Hz** · Depth → **`[0, 0.18, 0.28]`**
  - Bias: target `1.0` OFF, `0.72` SLOW/FAST, rampa tc=0.8s
  - Rampa rate/depth: tc=1.2s verso FAST, tc=1.8s altrimenti (inerzia rotore); depth ha comunque tc fisso 0.4s
- **Vibrato**: `leslieVibLFO` (freq = rate tremolo ×1.03) → `leslieVibDepth` → modula `leslieVibDelay.delayTime` (base 20ms)
  - Depth reale = `targetDepth × 0.00016` (~3 cents di picco a FAST)
  - Stesse rampe del tremolo
- `leslieDepth` (knob "DEPTH" in PHASING) **non influenza questo sistema** — depth fissa per mode

### 8.2 — Sistema 2: "Phasing" (`LeslieEngine.js`, classe separata) — **rebuild completo in questa sessione**

Applicato **dopo** il `masterGain` di `SynthEffects` (ultimo stadio prima di analyser/destination). Prima era un autopan stereo puro a singolo LFO (`_lfo`→`_panner.pan`); ora è un **doppio rotore indipendente** che imita un Leslie fisico a due velocità di rotazione (corno alti + baffle/drum bassi), con Doppler vero (delay modulato) oltre al pan.

**Crossover**: Linkwitz-Riley 4° ordine (2 biquad in serie per ramo, stessa frequenza/Q su LP e HP → somma piatta in ampiezza), frequenza di taglio default **800Hz** (`CROSSOVER_FREQ_DEFAULT`, regolabile a runtime via `setCrossover(freq)`, clamp 100–8000Hz — **nessun chiamante lo invoca oggi**, vedi §19). `inputNode` si collega in parallelo a entrambi i rami LP/HP.

| Ramo | Rotore | Rate `[OFF,SLOW,FAST]` Hz | Pitch target (cent) | Pan depth | TC verso FAST | TC verso SLOW/OFF |
|---|---|---|---|---|---|---|
| **HORN** (alti, post-crossover HP) | leggero, veloce | `[0, 1.0, 11]` | 5 (`HORN_PITCH_TARGET_CENTS`) | 0.85 | 0.4s | 0.6s |
| **DRUM** (bassi, post-crossover LP) | pesante, lento | `[0, 0.68, 4.7]` | 3 (`DRUM_PITCH_TARGET_CENTS`) | 1.0 | 1.4s | 1.8s |

- Ogni ramo ha **2 LFO propri**: uno per il pitch (Doppler, modula `delayTime` di un `DelayNode` da 0.02s max) e uno per il pan (`StereoPannerNode.pan`). Il rate del pan-LFO è leggermente disallineato da quello del pitch-LFO dello stesso ramo (`×1.02` per HORN, `×0.97` per DRUM) — e i rate di HORN e DRUM non sono mai multipli esatti tra loro: la fase relativa **deriva continuamente** invece di sincronizzarsi, dando lo swirl caratteristico.
- **Depth Doppler ricavata dal target in cent, mai un delay fisso in ms**: `centsToDelayDepthSec(cents, rateHz) = (2^(cents/1200) - 1) / (2π × rateHz)`, ricalcolata ogni volta che rate o target cambiano — così lo shift di pitch percepito resta costante in cent indipendentemente dalla velocità corrente del rotore (bug storico noto: una depth fissa in ms dava cent molto diversi a rate diversi, es. un'ottava di sirena a FAST). `setPitchDepthCents(cents, rotor="both"|"horn"|"drum")` permette di ritarare i target — **anche questa non è chiamata da nessun `AudioEngine`/preset/UI oggi**, i valori restano quelli hardcoded sopra (vedi §19).
- `leslieDepth` (knob "DEPTH" in PHASING) **ha ancora effetto reale**: moltiplica sia la depth Doppler sia la depth di pan di entrambi i rami (`depthMul = mode===0 ? 0 : leslieDepth`).
- Rampe: TC diverso per rotore (HORN più svelto, DRUM più inerte, coerente con un rotore fisico più pesante) e diverso verso FAST vs SLOW/OFF — quattro combinazioni invece delle due uniformi di prima.
- `destroy()` ora ferma/scollega 4 oscillatori LFO (2 per ramo × 2 rami) invece di 1.

### 8.3 — Controllo preset vs "live"

Due percorsi distinti in `SynthPanel.jsx`:
1. **Section "PHASING"**: 3 pulsanti OFF/SLOW/FAST → `setParam("leslieMode", mode)` — scrive nello stato preset, persistito.
2. **Controlli "LIVE"**: pulsanti ON/OFF + SLOW/FAST → `setLeslieLive(mode)` → `AudioEngine.setLiveLeslieMode(mode)` → pilota direttamente `this._fx.setLeslie(m)`/`this._leslie.setMode(m)` **senza** passare da `setParam`/`dispatch` — non modifica né persiste lo stato del preset salvato. Sincronizzazione a senso unico (preset→UI live).

⚠️ `AudioEngine.init()` esegue `this._synth.leslieVibratoGain = this._leslie.vibratoDepthGain` — ma `LeslieEngine` non espone `vibratoDepthGain` — assegnazione sempre `undefined`, mai letta altrove — codice morto, non influente.

---

## 9. Arpeggiatore

File: `src/engine/Arpeggiator.js`. Istanziato **dentro `AudioEngine.js`** (non in `App.jsx`), con callback che passano SEMPRE dalla stessa logica delle note dirette (filter envelope incluso — vedi sotto):
```js
this._arp = new Arpeggiator(
  (midi, vel)   => this._triggerVoice(midi, vel),
  (midi, force) => this._releaseVoice(midi, force)
);
```
`_triggerVoice`/`_releaseVoice` sono gli stessi metodi usati dal percorso diretto `AudioEngine.noteOn/noteOff` — l'arp non chiama mai `SynthEngine` direttamente e non bypassa il filter envelope. Il secondo parametro `force` del callback di release è il meccanismo del fix Hold, vedi §9.1.

**5 modalità esatte** (stringa interna → label UI):

| Interna | Label | Comportamento |
|---|---|---|
| `"UP"` | UP | note held crescenti, espanse per ottave |
| `"DOWN"` | DN | come UP invertito |
| `"UPDOWN"` | UP↓ | UP+DOWN concatenati senza ripetere gli estremi |
| `"RANDOM"` | RND | pick casuale ripetuto dal pool espanso (non shuffle) |
| `"AS_PLAYED"` | PLAY | ordine di pressione tasti, **non espanso per ottave** |

**Parametri** (proprietà dirette dell'istanza, `setParam(key,value)` generico):
- `rate`: `"1/4"|"1/8"|"1/16"|"1/32"` → ms basato su `bpm` condiviso col sequencer
- `octaves`: 1–4 · `gate`: 0.1–1.0 (frazione della durata step usata come nota) · `swing`: 0–0.5 (logica invertita rispetto al Sequencer) · `velocity`: 0.1–1.0 fissa, usata solo come fallback — `_heldVelocities` preserva la velocity reale per nota (vedi anche §19, punto 6 ora segnato risolto)
- `enabled`: allo spegnimento fa `noteOff` dell'ultima nota (force=true, bypassa Hold) e **svuota** `_heldNotes`/`_sequence` — le note ancora fisicamente premute non vengono riprese se si riattiva senza ripremerle. Non tocca `holdEnabled` (resta quello che era).

**Scheduling**: `setTimeout` puro (non `AudioContext` clock) — soggetto a jitter del thread JS, a differenza del Sequencer.

**Integrazione**: quando `this._arp?.enabled` è true, `AudioEngine.noteOn/noteOff` (da tastiera/MIDI) vengono **deviati** all'arp invece che al synth diretto; l'arp richiama poi `_triggerVoice`/`_releaseVoice`. Il filter envelope (§3) **è applicato anche quando l'arp è attivo** (bug storico risolto, vedi anche §19 punto 7 ora segnato risolto).

⚠️ L'arpeggiatore agisce solo sul synth principale (`this._synth`), **non sulle 4 tracce melodiche del sequencer** — percorsi audio completamente separati.

### 9.1 — Hold + Arpeggiatore (fix versionCode 35-39)

**Sintomo prima del fix**: con Hold e Arp entrambi attivi, la nota tenuta premuta suonava **ferma** invece di arpeggiare, e al rilascio del tasto l'intero arpeggio **si fermava** invece di continuare in loop.

**Causa**: due sistemi ciechi l'uno rispetto all'altro. `SynthEngine._holdEnabled` intercettava **ogni** `noteOff`, compresi quelli generati internamente dal ciclo dell'arp (`_tick()` rilascia la nota precedente ad ogni step) — le voci non si rilasciavano mai tra uno step e l'altro. In più, `Arpeggiator.noteOff` (rilascio tasto fisico) svuotava incondizionatamente `_heldNotes` e chiamava `_stop()`, senza sapere che Hold era attivo.

**Fix, in due parti:**

1. **Flag `force` sui noteOff interni dell'arp** — distingue l'origine lungo tutta la catena:
   - `Arpeggiator._tick()` chiama `this.onNoteOff(midi, true)` per i release generati dal proprio ciclo (nota precedente, gate timeout, stop per note esaurite, `setEnabled(false)`); il pass-through con arp disabilitato (rilascio tasto diretto, non arpeggiato) resta **senza** `force` — Hold deve continuare a bloccarlo.
   - `AudioEngine._releaseVoice(midi, force=false)` inoltra il flag a `this._synth.noteOff(midi, state, undefined, force)`.
   - `SynthEngine.noteOff(midi, state, stopTime, force=false)`: guardia `if (this._holdEnabled && !force)` — i noteOff interni dell'arp (`force=true`) rilasciano **sempre** la voce anche con Hold attivo; solo i noteOff "reali" da rilascio tasto utente restano bloccati da Hold.

2. **Latch in `Arpeggiator.js`** — nuovo stato `holdEnabled` (bool) + `_physicalNotes` (`Set`, tasti fisicamente premuti in questo momento, separato da `_heldNotes` che alimenta la sequenza):
   - `noteOn`/`noteOff` aggiornano sempre `_physicalNotes`.
   - `noteOff`: se `this.enabled && this.holdEnabled`, fa **return immediato** dopo l'update di `_physicalNotes` — `_heldNotes` resta intatto, la sequenza continua a ciclare anche a tasto rilasciato.
   - Nuovo `setHold(enabled)`, chiamato da `AudioEngine.setHold(enabled, state)` (che ora notifica sia `this._synth.setHold(...)` sia `this._arp?.setHold(enabled)`): alla disattivazione filtra `_heldNotes` tenendo solo le note ancora in `_physicalNotes`, ricostruisce la sequenza, e se non resta nulla ferma l'arpeggio (`_stop()` + `onNoteOff(_lastNote, true)`).

**Comportamento risultante**: tasto giù con Hold+Arp attivi → le voci si alternano regolarmente tra gli step (niente più nota ferma); tasto rilasciato con Hold attivo → l'arpeggio continua in loop sulle note latched; Hold disattivato → l'arpeggio si ferma pulito, o si riduce ai soli tasti ancora fisicamente premuti se ce ne sono.

---

## 10. Sequencer

File: `src/engine/Sequencer.js` (v3.0). Istanziato in `SequencerPanel.jsx` (`new Sequencer(audioEngine, drumEngine)`), non in `App.jsx`.

**Pattern bank — valori attuali verificati**:
- Bank melodiche: **32** (`_melodicBanks`)
- Bank drum: `setActiveBank` clampa **`Math.min(7, bank)`** → solo **8 bank drum raggiungibili a runtime dal Sequencer**, nonostante `DrumEngine.js` definisca 32 bank reali e la UI di `SequencerPanel.jsx` mostri un selettore di **16** bank drum. Vedi §19 per il dettaglio del disallineamento a 3 livelli.

**Tracce melodiche**: `NUM_MEL_TRACKS = 4`, costante fissa.

**Subdivision**: valori validi `[2,3,4,5,6,7,8,12,16]` (`_masterSteps = subdivision×2`). `_applySubdivToAllTracks()` scrive lo stesso `numSteps` su tutte le 4 tracce di tutte le bank — cambiare la subdivisione globale sovrascrive tutte le tracce alla stessa lunghezza. La **polimetria** esiste comunque a livello di `trackMeta[b][t].numSteps` impostabile individualmente (range 1-64) — puoi avere 4 tracce di lunghezze diverse finché non tocchi la subdivisione globale.

**Struttura dati step melodico**: `_melodicBanks[bank][track][step] = [{note, vel, len, active}, ...]` — **array di note per step**: accordi/note sovrapposte sullo stesso step sono nativi. `len` = durata in beat (`NOTE_LENGTHS`). Non c'è un flag "accent" separato: l'accento è semplicemente `vel` più alta sullo step.

**Drum step**: `drumPattern[step][drumId] = val` (0 off, 1 normal, 2 accent) — 3 stati discreti, non velocity continua. `trigger(drumId, val===2 ? 1.0 : 0.75, time)`.

**Swing**: `_stepDuration()` — applicato solo agli step dispari master, moltiplica la durata per `(1+swing)`. `setSwing` clampa **0–0.66**.

**Scheduling**: lookahead classico, `LOOKAHEAD_MS=25`, `SCHEDULE_AHEAD=0.1`, clock su `ctx.currentTime` — `setTimeout` usato solo per il re-poll del loop, non per il timing delle note (a differenza dell'Arpeggiatore). Note-on/off per-nota schedulate con guard esplicito anti-doppio-attacco per note lunghe sovrapposte.

**Mute/Solo per traccia**: `_trackMix[t] = {volume, pan, mute, solo}` — step saltato se `mute` o (`anySolo && !mix.solo`).

---

## 11. Song Mode

Non esiste un file dedicato: dati "core" in `Sequencer.js`, persistenza/UI in `SequencerPanel.jsx`.

**Dati runtime** (`Sequencer.js`): `_songMode` (bool), `_songSlots = [{drumBank, synthBank, reps}]` (clamp: `drumBank`/`synthBank` 0-31, `reps` 1-32), `_songSlot`/`_songRep` (indici di avanzamento), callback `onSongSlotChange`.

**Avanzamento durante il playback**: ad ogni giro completo del master clock, se `_songMode` attivo: incrementa `_songRep`; quando raggiunge `reps` dello slot corrente, passa allo slot successivo (reset `_songRep=0`, aggiorna `_activeBank`/`_activeSynthBank`, notifica `onSongSlotChange`); se era l'ultimo slot, chiama `stop()`.

**Persistenza (tutta in `SequencerPanel.jsx`)**:
- `SONGS_KEY = "nova_saved_songs"` su `localStorage`, array JSON di oggetti song
- Limiti: `SONG_LIMIT_FREE=3`, `SONG_LIMIT_PREMIUM=20` — verificati in `handleSongSave()`, blocca il salvataggio oltre il limite (overwrite di song omonima consentito)
- Oggetto song salvato (`buildSongObject`): nome, bpm, swing, subdivision, drumKit, `songSlots`, dizionario `synthBanks` con **solo le bank effettivamente usate** dagli slot (ottimizzazione, non tutte le 32)
- `doLoadSong()` ripristina bpm/swing/subdivision/drumKit/songSlots e reimporta selettivamente le synth bank salvate
- Conferme UI: overwrite su nome duplicato, conferma di caricamento se ci sono modifiche non salvate
- Max **16 slot per song**, editing in Section "SONG ARRANGEMENT", toggle PATTERN/SONG mode
- Import MIDI multi-bank crea automaticamente uno slot Song per ogni bank importata (max 16), coerente con `Exporter.fromMIDI()` che restituisce un array di bank

⚠️ **Disallineamento aggiuntivo**: la UI di editing di uno slot Song cicla la synth bank con `%8` — può selezionare solo 8 delle 32 synth bank disponibili per uno slot di song, mentre il drum bank dello slot cicla `%16` (vedi §19 per il quadro completo a 3 livelli).

**Nessun conflitto Arpeggiatore↔Sequencer**: sono completamente indipendenti (l'arp intercetta solo `AudioEngine.noteOn/noteOff` verso il synth principale; il Sequencer chiama `trackNoteOn/trackNoteOff` sui 4 `trackSynths` separati). Suonare la tastiera con l'arp ON mentre il sequencer gira produce audio su due synth engine indipendenti senza interazione.

---

## 12. Drum Kit System

File: `src/engine/DrumEngine.js`, `src/engine/DrumPatternPresets.js`, `src/panels/DrumPanel.jsx`.

### 12.1 — Le 12 voci sintetizzate

Nessun sample: tutto Web Audio nativo, un metodo di sintesi dedicato per voce, tutte via helper `_env()` (gain node con attack lineare + decay esponenziale, floor 0.001, auto-disconnect).

| Voce | Sintesi |
|---|---|
| KICK | sine con pitch envelope `tune×3.5 → tune×0.5` + layer noise lowpass 180Hz (punch) |
| SNARE | triangle `tune×1.5 → tune×0.8` (tono) + noise bandpass `tune×5`/Q0.5 (wires) |
| HIHAT_C | noise highpass @`tune`, decay clampato max 0.055s |
| HIHAT_O | noise highpass @`tune` (decay pieno) + 2 square osc (`tune×1.3`,`tune×1.8`) shimmer |
| CLAP | 3 burst noise bandpass sovrapposti a offset 0/10/21ms |
| TOM_H/M/L | sine `tune×1.8 → tune×0.7` + noise body lowpass `tune×4` |
| RIM | noise highpass @`tune` + click sine `tune×0.8` (0.08s fisso) |
| COWBELL | 2 square distonici (`tune`, `tune×1.507`) ciascuno → bandpass proprio |
| CYMBAL | 6 square a rapporti `[1,1.483,1.932,2.546,2.734,3.583]×tune`, highpass `tune×0.8` + noise layer |
| PERC | sine `tune×2 → tune`, voce generica configurabile |

Il rumore è un unico `AudioBuffer` di 2s pre-generato al costruttore, riletto in loop per trigger (nessuna colorazione pink/white qui, a differenza del Noise Oscillator del synth, §2.6).

**Parametri per-voce**: `tune` (Hz base), `decay` (secondi), `volume` (0–1) — nessun clamp nel motore; solo `volume` ha effetto immediato (`setTargetAtTime`, tc 0.02s), `tune`/`decay` vengono letti al prossimo `trigger()`.

**Velocity**: `trigger(drumId, velocity=1, time)`, clampata `[0.01,1]`, moltiplica il peak gain per un fattore fisso hardcoded per-componente (es. KICK: `vel×0.95` tono + `vel×0.3` noise) — bilanciamento non esposto come parametro.

### 12.2 — Kit: 5 reali, 2 free + 3 premium

| Kit key | Nome | Descrizione | Free |
|---|---|---|---|
| `ELECTRONIC` | ELECTRONIC | "TR-909 Style" | ✅ |
| `ANALOG` | ANALOG | "TR-808 Style" | ✅ |
| `HIPHOP` | HIP HOP | "Boom Bap Style" | ❌ |
| `LATIN` | LATIN | "Conga & Timbales" | ❌ |
| `TECHNO` | TECHNO | "Hard & Industrial" | ❌ |

Ogni kit è un set completo di override per tutte le 12 voci, applicato con `loadKit(kitName)`. Default `_currentKit = "ELECTRONIC"`.

**Tier logic**: come per i preset (§13), `isPremiumUnlocked()` da `premiumStatus.js`. **UI padlock** in `DrumPanel.jsx`: `canSelect = kit.free || isPremium`; se non selezionabile, bottone `disabled`, opacity 0.5, testo `🔒 {nome}`.

### 12.3 — Pattern bank

**32 bank × 32 step** (`NUM_BANKS=32`, `NUM_STEPS=32`) — coerente col passaggio 16→32 documentato in `STATO_SESSIONE.md`. La UI (`DrumPanel.jsx`) supporta visualizzazione sia a 16 che 32 step (`is32`), ma lo storage è sempre 32.

Struttura: `_patterns[bank][step][drumId] = 0|1|2` (0 off, 1 hit, 2 accent). API: `getPattern/setPattern/setStep/getStep/toggleStep/clearPattern/copyPattern/exportPatterns/importPatterns` (JSON).

**`DrumPatternPresets.js`**: **15** groove di fabbrica (Rock, Pop, Jazz Swing, Bossa Nova, Samba, Funk, Disco, House, Techno, Hip Hop, Reggae, Blues Shuffle, Ballad, Metal, Afrobeat) — generati da `mkPat(sparse)` che espande una mappa sparsa in un array da 32 step (solo i primi 16 usati dai preset). Nessuna distinzione free/premium su questi.

### 12.4 — GM drum mapping (`Exporter.js`)

```
NOVA_TO_GM = { KICK:36, SNARE:38, HIHAT_C:42, HIHAT_O:46,
  CLAP:39, TOM_H:50, TOM_M:47, TOM_L:43,
  RIM:37, COWBELL:56, CYMBAL:49, PERC:63 }
```
`GM_TO_NOVA` è l'inverso. Numeri di nota standard General MIDI percussion map (canale 10). Export: canale 9 zero-based, velocity 127 se accent altrimenti 96. Import: nota fuori mappa → scartata silenziosamente; velocity MIDI ≥100 → accent.

### 12.5 — API principale `DrumEngine`

```js
constructor(ctx, destination)
trigger(drumId, velocity=1, time)
setParam(drumId, param, value) / getParam / getParams
getPattern(bank) / setPattern / setStep / getStep / toggleStep / clearPattern / copyPattern
exportPatterns() / importPatterns(json)
loadKit(kitName) / getCurrentKit()
getDrumList() / setMasterVolume(v) / destroy()
```

---

## 13. Sistema Preset (FACTORY / FACTORY_PREMIUM)

File: `src/engine/premiumStatus.js`, `src/engine/SynthPresets.js`, `src/panels/SynthPanel.jsx`.

**Struttura dati**: non un campo scritto a mano su ogni preset — flag `premium` applicato *a posteriori*:
```js
FACTORY.forEach(p => { if (_PREMIUM_NAMES.has(p.name)) p.premium = true; });
export const FACTORY_PREMIUM = FACTORY.filter(p => p.premium === true);
```
`_PREMIUM_NAMES` è un `Set` hardcoded di ~140 nomi preset (matching esatto per stringa), organizzato per categoria in commento (LEAD, PAD, BASS, KEYS, STRINGS, FX, VINTAGE, COMPLEX/EVOLVING, ABSYNTH, BELLS, PIANO, 6 sottogruppi "VIBRANIAM STRATOS").

### ⚠️ Lo sblocco premium è un flag locale, non un vero sistema di pagamento

`premiumStatus.js` espone:
```js
export function isPremiumUnlocked()    // → boolean
export function activateBetaCode(code) // → boolean
```
`isPremiumUnlocked()` ritorna `true` se `localStorage['nova_premium_unlocked']==='true'` **oppure** `localStorage['novaBetaTester']==='true'`. Nessuna chiamata di rete, nessuna verifica server-side, nessun SDK di pagamento nel codice ispezionato. La chiave `nova_premium_unlocked` non viene mai scritta da nessuna parte del codice — predisposta per un futuro flusso d'acquisto reale ma oggi irraggiungibile dall'utente. L'unico sblocco concreto oggi è il codice beta hardcoded `BETA_CODE = "NOVABETA2026"` (confronto case-insensitive/trim in `activateBetaCode()`), che scrive `novaBetaTester=true`.

**UI (padlock)** in `SynthPanel.jsx`: header Section PREMIUM mostra `⭐`/`🔒` e conteggio preset; se non premium, bottone **"SCOPRI PREMIUM"** presente ma **senza `onClick`** (placeholder decorativo per futuro paywall); sotto, input codice beta → `activateBetaCode()` → dopo 1.5s (`setTimeout`) imposta `isPremium=true` localmente senza reload. Lista preset: se premium, bottoni cliccabili con `⭐`; se non premium, `<div>` non cliccabile, opacity 0.5, `🔒` — nome visibile ma non selezionabile.

**Limite preset utente collegato allo stesso flag**: `canSavePreset()` — **10 slot se free, 100 se premium**. `saveUserNamedPreset(name,state)` lancia errore `err.limitReached=true` oltre il limite.

**Struttura preset** — vedi §18 per un esempio completo. `P(name,obj)={name,...obj}`, `merge(DEFAULTS,preset)` per completare i campi mancanti — nessun campo obbligatorio tranne `name`, nessun clamp/validazione su `P()`/`merge()`.

---

## 14. Recording System

File: `src/engine/MultiTrackRecorder.js`, `src/panels/RecorderPanel.jsx`, `src/engine/Exporter.js`.

**2 tracce totali** (non "2 tracce audio + microfono" come 3 elementi separati): **MASTER** (mix synth/sequencer) + **VOICE** (microfono).

1. **Master track**: registra `masterStream` (passato al costruttore). Supporta **clip multipli in sequenza** (`_clips: [{buffer,duration}]`).
2. **Voice track**: microfono via `getUserMedia({audio:{echoCancellation:true, noiseSuppression:true, autoGainControl:false}})`, **una sola take alla volta** (`_voiceTake`, sovrascritta ad ogni nuova registrazione).

**API principali**:
```js
// Master
startRecording() / stopRecording() / playAll() / playLastMasterClip()
stopPlayback() / getClips() / deleteClip(idx) / clearAll() / getTotalDuration()
// Voice
async initVoiceTrack() → bool   // richiede permesso mic, idempotente
startVoiceRecording() / stopVoiceRecording() / isVoiceRecording() / isVoiceMicReady()
getVoiceAnalyser() / getVoiceTake() / clearVoiceTake() / playVoiceTake()
setVoiceReverb / setVoiceDelay / setVoiceInputGain / setVoiceDelayTime
// Sincronizzato
async startRecordAll()   // master+voce avviate allo stesso ctx.currentTime
stopRecordAll() / isRecordingAll()
// Playback misto
playAllSynced()  // 2 bus indipendenti (Gain→Panner→destination), setter realtime
  setMasterVolume/setMasterPan/setVoiceVolume/setVoicePan (setTargetAtTime tc 0.02s)
// Export
async mixdown(opts?) → Promise<AudioBuffer>
  opts:{mode:'mix'|'master'|'voice', masterVol, masterPan, voiceVol, voicePan}
```

`mixdown()` usa un `OfflineAudioContext` stereo, ricostruisce gli stessi bus offline, con resampling automatico se il sample rate del buffer non combacia col contesto.

**Voice FX chain** (dedicata solo al microfono, separata dagli effetti del synth): dry + delay (send/feedback/wet, base 0.375s) + reverb (4 comb + 1 allpass, pre-delay 0.013s) → `outputGain(0.9)` → `MediaStreamDestination` (sorgente per `MediaRecorder` della voice track). Questa è la FX chain **di scena**, applicata al momento della registrazione — cotta nel buffer, immutabile dopo.

### Mix Voce — EQ 8 bande + reverb aggiuntivo (nuovo, sessione 2026-07-06)

Pannello collassabile "MIX VOCE" in `RecorderPanel.jsx` (default chiuso, visibile solo con una take voce presente): rifinitura **post-registrazione, non-distruttiva** della sola traccia VOCE, applicata esclusivamente in due punti — preview live (`playAllSynced()`) e mixdown/export (`mixdown()`) — mai sul `_voiceTake.buffer` originale né sulla FX chain di scena sopra descritta.

- **EQ grafico 8 bande**: `BiquadFilterNode` tipo `peaking`, frequenze fisse `VOICE_EQ_FREQS = [60,125,250,500,1000,2000,4000,8000]` Hz, ±12dB, in serie.
- **Reverb aggiuntivo**: rete comb+allpass indipendente (stesso pattern della voice FX chain di scena, ma duplicata in una funzione separata per non rischiare di toccare la registrazione), si **somma** al reverb di scena invece di sostituirlo.
- Costruite entrambe in un unico metodo condiviso `_buildVoiceMixFX(ctx)` che funziona identico su `AudioContext` (preview) e `OfflineAudioContext` (export) — stesse API dei nodi, garantisce coerenza automatica tra ascolto ed export finale.
- **API aggiunte** a `MultiTrackRecorder`: `setVoiceEQBand(index, db)`, `setVoiceMixReverbAmt(0-1)`, `resetVoiceMixFX()`, `getContext()` (espone `ctx` condiviso, usato dal pannello per calcolare la curva di risposta EQ senza toccare il grafo audio reale).
- **Curva di risposta EQ**: canvas nel pannello, disegnata via `BiquadFilterNode.getFrequencyResponse()` su 8 filtri "fantasma" (creati con `getContext()`, mai collegati al grafo — puro calcolo, corretto impostare `.value` diretto su questi perché non sono audibili, a differenza dei nodi reali della chain che seguono sempre `setTargetAtTime`).
- Bande EQ e reverb-mix si resettano insieme alla take voce (nuova registrazione o "Cancella e ricomincia").
- Non risulta test audio eseguito in questa sessione (solo lettura statica + build verificata).

**Export finale** (`Exporter.js`): il buffer di `mixdown()` va a `downloadWAV`/`downloadMP3`/`downloadFLAC`. WAV = encoding manuale (RIFF header scritto a mano, PCM 16/24/32-bit). MP3 via `lamejs` caricato dinamicamente da CDN a runtime. FLAC = WAV 24-bit. Esiste anche `downloadMIDI(sequencer, filename)` — esporta il **pattern** del Sequencer, non l'audio registrato.

**Nessuna dipendenza dal sistema premium**: `RecorderPanel.jsx` non chiama mai `premiumStatus.js` — un utente free ha accesso completo a registrazione ed export in tutti i formati.

---

## 15. MIDI

### 15.1 — Input live (`src/midi/MidiController.js`)

Web MIDI API, omni-mode, hot-plug via `statechange`. Callback: `onNoteOn(note,vel 0-1)`, `onNoteOff(note)`, `onPitchBend(-1..1)`, `onCC(cc,val 0-1)`, `onHold(bool)`, `onStatus(msg,type)`.

Parser `_onMessage()`:
- NoteOn 0x90 (vel=0→noteOff) · NoteOff 0x80 · Pitch Bend 0xE0 (14-bit)
- CC 0xB0: **CC1→onCC(1,·)** mod wheel, **CC7→onCC(7,·)** volume, **CC11→onCC(11,·)** expression, **CC64→onHold** sustain, **CC123/120→panic** (all notes/sound off), default→passthrough `onCC(note,val)`
- **Program Change 0xC0**: se `program<8`, chiama `onCC(-1, note)` con cc=-1 come sentinella "preset change" per selezionare i primi 8 preset factory
- `panic()` pubblico oltre al gestore CC123/120

### 15.2 — Import/Export file (`src/engine/Exporter.js`)

Libreria `midi-file` (`parseMidi`) usata solo per il parsing import; l'export è costruzione binaria manuale (Standard MIDI File Type 0).

- `toMIDI(sequencer, bpm=120)`: legge le 4 tracce melodiche via `sequencer.getSynthNote(track,step)` (canale 0) + drum pattern via `getActiveDrumBank()`/`getDrumPattern(bank)` (canale 9, mappatura GM §12.4). `TICKS_PER_BEAT=480`, tempo meta-event incluso.
- `fromMIDI(buffer)`: ritorna **array di bank** `[{grids, stepLens, drumPattern}, ...]`, 32 step/bank, `NUM_TRACKS=4`, distribuisce automaticamente le note su più bank se il file è più lungo di 32 step. Canale 9 → drum via `GM_TO_NOVA`; velocity≥100→hit accentato.
- Altri formati nello stesso file: `toWAV`/`toMP3` (lamejs da CDN)/`toFLAC` (=WAV 24-bit), `saveBlob()` con branch Capacitor/Android (`@capacitor/filesystem`) vs download browser.

### 15.3 — Tastiera PC (`src/midi/KeyboardMap.js`)

Mappa PC keys (ZXCV… / QWE…) → note MIDI partendo da C4=60. Listener globali `keydown`/`keyup`.

---

## 16. Performance Mode

File: `src/engine/PerformanceMode.js`. 3 livelli in `PERFORMANCE_LEVELS` (ECO/STANDARD/PRO), ciascuno con `maxVoices`, `sampleRate`, `bufferSize`, `disableEffects[]`, `oscFXEnabled`, `wavetableEnabled`. `detectPerformanceLevel()` sceglie in base a `navigator.hardwareConcurrency`/`deviceMemory`. Persistenza `localStorage["nova_performance_mode"]`.

### ⚠️ Consumo reale verificato — quasi tutta la configurazione è inerte

`AudioEngine.setPerformanceMode(level)` è l'**unico** punto che legge `PERFORMANCE_LEVELS`, e applica solo:
- `this._synth?.setMaxVoices?.(config.maxVoices)` — **ma `SynthEngine` non definisce alcun metodo `setMaxVoices`** (grep negativo su tutto `src/`) — optional chaining rende la chiamata un no-op silenzioso. La polifonia reale resta fissata a `MAX_VOICES = 8` hardcoded in `SynthEngine.js`, mai letta da `PerformanceMode.js`.
- Se `level==="ECO"`: forza `shimmerAmount:0, granularMix:0` via `this._fx.setParam()`.
- **`sampleRate`, `bufferSize`, `oscFXEnabled`, `wavetableEnabled`, `disableEffects` non sono letti da nessuna parte** del codice sorgente oltre alla definizione stessa — campi di configurazione morti/aspirazionali; l'`AudioContext` usa sempre il sample rate di default del browser.

Consumatori: `App.jsx` (`setPerfMode` state + `engRef.current.setPerformanceMode(level)`), `SynthPanel.jsx` (selettore 3 pulsanti ECO/STD/PRO, legge solo `.description` per il tooltip).

### Performance Mode — Fase 1 (sessione 2026-07-07): polifonia reale implementata

`SynthEngine.js` ora ha un vero `setMaxVoices(n)` (clamp `[1, MAX_VOICES]`) e una proprietà di istanza `_maxActiveVoices` che `_getFreeVoice()` rispetta (scansiona solo i primi `min(_voices.length, _maxActiveVoices)` slot invece di tutti gli 8) — non più no-op.

`AudioEngine.setPerformanceMode(level)` applica il limite sia al synth principale sia a `this._trackSynths.forEach(s => s?.setMaxVoices?.(...))`; le tracce lazy-init del sequencer (`_ensureTrackSynth`, vedi §10) ricevono il livello corrente subito alla costruzione, non solo se l'utente ritocca il selettore dopo che sono già state create.

Valori: **ECO = 4**, **STANDARD = 8**, **PRO = 8** (invariato rispetto al comportamento storico — `MAX_VOICES` hardcoded resta 8; `PerformanceMode.js` dichiarava in precedenza `PRO: 16`, mai stato il comportamento reale, corretto a 8 per coerenza). Vedi commit `85eedc1`.

**Fase 2 NON fatta, rimandata a un'altra sessione**: bypass reale (connect/disconnect fisico sul grafo audio, non solo `gain=0`) dei 4 effetti più pesanti — Plate Reverb, Shimmer Reverb, Granular Freeze, Phaser — quando attivo ECO. Il codice esistente `this._fx?.setParam?.({shimmerAmount:0, granularMix:0})` in `setPerformanceMode` resta un no-op silenzioso (`SynthEffects` non ha un metodo `setParam`) — vedi punto 4 di §19. Classificata rischio "medio" perché tocca connect/disconnect su un grafo audio live (serve una rampa a 0 prima dello scollegamento per evitare click) — dettagli in `PERFORMANCE_AUDIT.md` §10.

### Buffer adattivo Live/Stabile (nuovo, sessione 2026-07-18)

Nuovo modulo `src/engine/latencyMode.js`: persiste solo la preferenza (`nova_buffer_mode` = `"live"`|`"stabile"`) e l'ultimo risultato del benchmark (`nova_buffer_probe` = `{driftMs, recommended}`) in `localStorage` — **non applica nulla da solo**, l'aggancio è in `AudioEngine`.

- **`AudioEngine.init()`**: legge `getSavedBufferMode()` e sceglie `latencyHint` — `0.02` ("live") o `0.06` ("stabile", default se mai impostata).
- **`AudioEngine.probeLatencyMode()`** (static): crea un `AudioContext` **temporaneo e separato** (`latencyHint:0.02`, mai `this._ctx`) con un oscillatore inudibile (gain 0.0001) per tenere il render thread attivo, misura per 1.5s (scarto assestamento 300ms) il drift tra `ctx.currentTime` e `performance.now()` a campioni di 100ms; soglia **3.5ms** (~1 render quantum) decide `"live"` vs `"stabile"`. Va chiamato dentro un user gesture; il chiamante decide cosa fare del risultato.
- **`AudioEngine.switchBufferMode(mode)`**: ricostruisce l'`AudioContext` col nuovo `latencyHint` — fade-out 25ms di tutte le voci udibili (synth principale + 4 `trackSynths`) → `close()` del vecchio contesto → `destroy()` → `init()`. Guardia di rientranza (`_switching`) contro doppio tap. **Non tocca** Sequencer/DrumEngine/MultiTrackRecorder (oggetti esterni col vecchio ctx catturato) — la ricostruzione/riaggancio è responsabilità del chiamante (`App.handleSwitchBufferMode`), che ferma il sequencer prima e riapplica preset/Hold/Arp dopo.
- **UI**: `SettingsPanel.jsx` (popup, icona in `App.jsx`) — toggle LIVE/STABILE (chiama `onSwitchBufferMode`→`handleSwitchBufferMode`) + pulsante "Rifai il test" (richiama `probeLatencyMode()` e salva il risultato) + testo readout ultimo drift misurato.
- **Relazione col punto 16 di §19** (latenza `baseLatency` 0.061s misurata a suo tempo con `latencyHint:0.06` fisso): questo nuovo sistema rende quel valore **configurabile dall'utente** invece che hardcoded — non lo risolve algoritmicamente, sposta la scelta stabilità/reattività all'utente con un dato di misura reale (il benchmark) invece di un compromesso fisso.

---

## 17. Struttura UI

**Gerarchia da `App.jsx`**: root con `ThemeCtx.Provider`, tab bar (`TABS=["SYNTH","DRUMS","SEQ","REC"]`) che monta uno tra `SynthPanel`/`DrumPanel`/`SequencerPanel`/`RecorderPanel`. `ChordPanel` **non è una tab**: è un overlay montato dentro `SequencerPanel.jsx`, attivato da un bottone per editare accordi su una singola cella del pattern (props `trackGrid,setTrackGrid,activeTrack,synthBank,sequencer,visible,onClose`). Stato globale synth via `useReducer(synthReducer,...)` con action `SET`/`PRESET`.

**"Accordion"**: componente locale `Section({icon,title,accent,children,defaultOpen=true,style})` in `SynthPanel.jsx` — header cliccabile che toggla `open` (state locale), contenuto animato con transizione `max-height` (3000px↔0px, 0.3s ease). Ogni gruppo di controlli (OSC, ENV, FILTER, FX, ecc.) è una `<Section>`. Il browser preset ha un **secondo** pattern di collapse indipendente **per categoria** (`CATEGORY_ORDER.map`, state `openCats`/`toggleCat`) — stesso concetto, implementazione separata, non riusa `Section`.

**Componenti riusabili**:
- `Knob({label,value,min,max,onChange,fmt,sz=48,color})` — drag verticale globale (`mousemove`/`touchmove` su `window`), 155px = corsa piena, arco SVG 270° (-135°…+135°)
- `VuMeter({analyser,height=8})` — RMS+peak-hold da `AnalyserNode.getByteTimeDomainData`, aggiorna il DOM via ref (nessun re-render React), decadimento peak 0.003/frame
- `Waveform({analyser,height=80,active=true,style})` — visualizzatore 5 bande FFT (`getByteFrequencyData`), non uno scope tempo-reale classico: 5 sinusoidi la cui ampiezza/jitter è pilotata dall'energia per banda
- `Icon({name,size=16,color,style})` (**estratto da `SynthPanel.jsx` a `src/components/Icon.jsx` in questa sessione**, contenuto invariato) — libreria di icone SVG inline, ora importabile anche da `App.jsx`
- `Keyboard({octave,onNoteOn,onNoteOff,active})` (**estratto da `SynthPanel.jsx` a `src/components/Keyboard.jsx`**, logica identica: 2 ottave, velocity dalla posizione Y del tocco `0.3+relY×0.7`) — vive ora nella bottom bar persistente di `App.jsx`, non più dentro `SynthPanel`
- `MotionPad` (**nuovo, `src/components/MotionPad.jsx`**) — vedi paragrafo dedicato sotto

### Bottom bar — spostata da `SynthPanel.jsx` ad `App.jsx` (nuovo in questa sessione)

Prima la bottom bar (OCT±/HOLD/PORTA/Leslie live/Pitch Wheel/tastiera) viveva dentro `SynthPanel.jsx` e quindi spariva quando si cambiava tab. Ora `App.jsx` la possiede e la monta condizionalmente **solo sulle tab `SYNTH` e `SEQ`** (`DRUMS`/`REC` restano esattamente come prima, senza tastiera/pad) — così lo stato (ottava, hold, Leslie live, Motion Pad) sopravvive al passaggio tra SYNTH e SEQ, utile perché il Motion Pad deve poter registrare mentre si guarda il sequencer.

- **Il Pitch Wheel è stato rimosso** (era in `SynthPanel.jsx`, componente `PitchWheel`) — motivazione nel codice: "ridondante col Motion Pad", che può coprire lo stesso ruolo assegnando un asse a un parametro di pitch/filtro. `onPitchBend`/`setPitchBend` restano nel motore (MIDI pitch bend fisico invariato, §15), solo il controllo touch dedicato è sparito dalla UI.
- **Motion Pad** (`components/MotionPad.jsx`): pad XY stile Kaoss Pad/D-Beam sotto i controlli OCT/HOLD/PORTA/Leslie live, sopra la tastiera. Collassabile (bottone chevron, stato `motionPadOpen` in `App.jsx`, non persistito).
  - Ogni asse (X/Y) è assegnabile a **un solo parametro alla volta** da un elenco chiuso `MOTION_TARGETS` (filtro, EQ, LFO rate/depth, ~15 mix/rate di effetti, volume) — stesso principio del selettore target LFO.
  - Per asse, modalità **SPRING** (torna al centro al rilascio, valore ri-applicato) o **STICKY** (resta dove rilasciato) — preferenza locale al componente, non persistita.
  - **Registrazione quantizzata**: quando il Sequencer sta suonando (`isPlaying()`) e la modalità REC globale (`isRecording`, lo stesso stato di `RecorderPanel`/`MultiTrackRecorder`) è attiva, ad ogni cambio di step campiona X/Y e li scrive sullo step appena concluso — solo se il pad è stato toccato durante quello step (poll a 40ms su `sequencer.current`, non un secondo listener su `onStep`).
  - **Persistenza dei dati** (`padAutomation[bank] = {x:{target,values[32]}, y:{target,values[32]}}`, definita in `engine/padAutomation.js`): vive come stato React in `App.jsx` (**non** dentro il reducer `synth`, così sopravvive al cambio tab), indicizzata per synth bank. Passata a `SequencerPanel`/`MotionPad` via prop (`padAutomation`, `onPadAxisTarget`, `onPadStepValue`, `onLoadBankPadAutomation`). Persistita su `localStorage` **solo** quando l'utente salva un pattern (`SequencerPanel.handleMelodicConfirmSave`, nuovo campo `kit.bankPadAutomation`), non in streaming continuo. `sanitizeBankAutomation()` garantisce retrocompatibilità con i kit salvati prima dell'introduzione del Motion Pad (nessun campo → automazione vuota).
  - Nessuna striscia di automazione visuale sotto il pad (rimossa per un fix UI): resta solo un badge REC quando armato, con lo step corrente.
  - **Fix zipper noise (sessione 2026-07-06)**: `onPointerMove`→`updateFromEvent` chiamava `setParam()` (→ intera `applyState()`, ~40 parametri FX ricalcolati) su **ogni** evento nativo `pointermove`, senza limite — su touchscreen/mouse ad alto polling rate poteva arrivare a 60-120+ Hz. Aggiunto un throttle di 25ms sulla sola chiamata `applyAxis` (audio); l'aggiornamento visivo del pallino (`setPos`) resta ad ogni evento, invariato in fluidità percepita.

### Fix nota bloccata al cambio tab (nuovo, sessione 2026-07-18)

`App.jsx` — se l'utente cambia tab con un tasto della tastiera fisicamente premuto, il `<div>` del tasto viene smontato da React senza che scatti mai `pointerup`: il `noteOff` non veniva più chiamato e la voce restava agganciata in sustain per sempre nel pool. Fix: nuovo `useEffect` con dipendenze `[tab, noteOff]` il cui cleanup itera uno snapshot di `pressedNotesRef.current` (Set dei tasti fisicamente premuti) e chiama `noteOff` per ciascuno — eseguito esattamente alla transizione di tab, prima che il nuovo tab venga montato, imitando un `pointerup` naturale. Noop se nessun tasto è premuto; con Hold attivo il comportamento resta invariato (la voce viene comunque sostenuta, come da `SynthEngine._holdEnabled`).

### `DRUMS_META` unificato (nuovo, sessione 2026-07-18)

Prima duplicato in due file indipendenti con **chiavi diverse e palette diverse**: `DrumEngine.js` esportava `DRUMS` con chiave `color`, `DrumPanel.jsx` aveva un secondo array locale `DRUMS_META` con chiave `col` — stesse 12 voci, colori scollegati tra motore e UI pattern editor. Unificato in un unico file `src/drumsMeta.js` (`export const DRUMS_META`), chiave **`color`** (non più `col`), nuova palette stile drum machine anni 80/909 (rossi/arancio/ocra per KICK/SNARE/hi-hat, bronzi per i TOM, viola per PERC). `DrumEngine.js` ora fa `export const DRUMS = DRUMS_META` (alias), `DrumPanel.jsx` importa `DRUMS_META` direttamente e usa `d.color` ovunque (prima `d.col`).

**Tema** (`src/theme.js`): `LIGHT`/`DARK` con chiavi `bg,panel,sec,secHov,line,lineHi,text,dim,dimHi,accent,accentD,teal,tealD,red,yellow,wk,bk` via `ThemeCtx`/`useTheme()`. Palette light attuale: bg `#F5F0E8` (crema), accent `#E8621A` (arancio), teal `#006E5C`.

⚠️ La palette attuale **non combacia esattamente** con la descrizione "Roland light theme" registrata in una nota di sessione precedente — la struttura a due temi light/dark con provider React è confermata invariata, ma i valori esatti andrebbero riverificati contro quella nota se serve un confronto puntuale.

**`webContentsDebuggingEnabled` → `false`** (sessione 2026-07-18): `capacitor.config.json`, sezione `android`, riportato a `false` (era stato messo `true` per una sessione di debug via CDP su device). Va rimesso `true` manualmente per il prossimo giro di debug remoto su Android.

---

## 18. Struttura di un preset

Esempio reale (`MOOG LEAD`, primo preset factory):

```js
P("MOOG LEAD",{
  osc1Wave:"Saw",osc1Mix:1.0,osc1Detune:0,
  osc2Wave:"Square",osc2Mix:0.5,osc2Detune:0,
  osc3Wave:"Sine",osc3Mix:0.0,subMix:0.1,
  attack:0.01,decay:0.18,sustain:0.75,release:0.25,
  filterCutoff:0.72,filterResonance:0.25,
  eqLow:0.5,eqMid:0.6,eqHigh:0.5,
  chorus:0.0,delayMix:0.1,delayTime:0.3,delayFeedback:0.3,
  reverbMix:0.1,reverbType:"plate",reverbDecay:0.4,
  distortionMix:0.05,leslieMode:0,volume:0.85,
}),
```

Un preset è `P(name, obj) = { name, ...obj }`. Qualsiasi chiave omessa prende il valore da `DEFAULTS` (`SynthPresets.js`) tramite `merge(DEFAULTS, preset)`. Nessun campo obbligatorio tranne `name`. `P()`/`merge()` non clampano/validano nulla — qualsiasi numero scritto passa diretto al motore (es. `oscNDetune` oltre ±1 per trasposizioni di ottava).

Elenco completo dei campi possibili: tutte le chiavi di `DEFAULTS` — osc1/2/3 × wave/mix/detune/pan/filterFreq/drive/chorusDepth/chorusRate, envelope globale e per-osc/sub, velocity/portamento (impliciti, non salvati come stato per-nota), LFO (rate/depth/target/wave), filtro (cutoff/resonance/type), EQ, tutti gli effetti di §6, on/off oscillatori, Leslie (mode/depth), pitch bend, FM, filter envelope.

**Nuove chiavi in questa sessione** (`DEFAULTS`, entrambe innocue se omesse — default = comportamento invariato):
- `lfoDelay:0`, `lfoFadeTime:0` — vibrato "swell", vedi §5
- `monophonic:false` — release-cut legato, vedi §2.7

**Normalizzazione `filterEnvSustain`** su ~10 preset factory (LEAD/PAD/BASS vari con `filterEnvAmount>0`): reso esplicito `filterEnvSustain:0.3` dove prima la chiave era assente. `DEFAULTS.filterEnvSustain` era **già 0.3** prima di questa sessione, quindi via `merge(DEFAULTS, preset)` il valore effettivo a runtime **non cambia** — è una normalizzazione di esplicitezza/consistenza tra preset, non un fix comportamentale.

---

## 19. KNOWN ISSUES

Bug e comportamenti anomali verificati nel codice attuale (2026-07-05), con riferimento file/riga dove disponibile.

1. **LFO target "Filter" — bug storico superato per il synth principale, persiste (e ora è osservabile) per le tracce sequenziate.** Il collegamento `getLFOFilterNode()→filterNode.frequency` esiste (`AudioEngine.js:72`) e la formula è corretta (`SynthEngine.js:449`) per il synth principale. I 4 `trackSynths` del sequencer non ricevono mai `applyState()` (`AudioEngine.js:220-222` chiama solo `this._synth`/`this._fx`) → il loro LFO→Filtro resta sempre a gain 0, indipendentemente dal preset/traccia. **Aggiornamento di questa sessione**: il target "Filter" è stato riabilitato in UI (`SynthPanel.jsx`) e il fallback forzato `"Filter"→"Off"` in `App.jsx.loadPreset` è stato rimosso — quindi un utente può ora selezionarlo su una traccia del sequencer aspettandosi lo stesso comportamento della tastiera live, e non lo otterrà (incoerenza ora concretamente riscontrabile, prima solo teorica). **Da fare**: un test audio sul synth principale per confermare che il collegamento sia davvero udibile, e valutare se propagare `applyState()` ai `trackSynths` (o nascondere di nuovo "Filter" per le tracce sequenziate).

2. **Discrepanza di formula filtro base vs filter envelope.** `SynthEffects.applyState`: `cutToHz = 30×700^c`. `AudioEngine.js` (filter envelope): `cutToHz = 80×800^c`. Due funzioni per lo stesso ruolo con coefficienti diversi — il picco/sustain del filter envelope non è sulla stessa curva del cutoff base.

3. **Disallineamento drum bank a 3 livelli** (nuovo, trovato in questa sessione): `DrumEngine.js` immagazzina **32** bank drum reali; `Sequencer.setActiveBank()` clampa a **`Math.min(7, bank)`** → solo 8 bank riproducibili a runtime da Pattern/Song Mode; la UI del selettore drum bank in `SequencerPanel.jsx` mostra **16** bank; l'editing di uno slot Song cicla il drum bank con `%16` e la synth bank con `%8`. Risultato pratico: le bank drum 8-31 sono editabili e salvabili ma **non riproducibili** in sequencer/song; una synth bank oltre la 8ª non è selezionabile per uno slot di song anche se esiste ed è popolata.

4. ~~**Performance Mode — quasi tutta la configurazione è dead code.** Solo `shimmerAmount`/`granularMix` (forzati a 0 in ECO) hanno un effetto reale. `setMaxVoices` non esiste su `SynthEngine` (chiamata no-op via optional chaining) — la polifonia resta sempre `MAX_VOICES=8` hardcoded.~~ — **PARZIALMENTE RISOLTO (Fase 1, sessione 2026-07-07)**: `setMaxVoices` ora esiste ed è reale, la polifonia ECO/STANDARD/PRO è davvero limitata (vedi §16). **Resta dead code**: il bypass `shimmerAmount`/`granularMix` in ECO (ancora no-op, `SynthEffects.setParam` non esiste) e tutti gli altri campi — `sampleRate`, `bufferSize`, `oscFXEnabled`, `wavetableEnabled`, `disableEffects` — non sono letti da nessuna parte. Rimandato a Fase 2 (non ancora pianificata in dettaglio, vedi `PERFORMANCE_AUDIT.md`).

5. **Sistema premium — sblocco reale solo via codice beta hardcoded.** `BETA_CODE="NOVABETA2026"` in chiaro nel bundle client-side, nessuna verifica server-side. La chiave `nova_premium_unlocked` (pensata per un acquisto reale) non viene mai scritta da alcun flusso nel codice attuale — irraggiungibile dall'utente oggi. Il bottone "SCOPRI PREMIUM" in `SynthPanel.jsx` non ha `onClick` — placeholder inerte.

6. ~~**Arpeggiatore ignora la velocity reale della tastiera/MIDI.** Usa sempre `this.velocity` (default 0.8, impostabile solo da UI arp) per tutte le note generate, indipendentemente da come viene premuto il tasto.~~ — **NON PIÙ VERO nel codice attuale**: `Arpeggiator._heldVelocities` preserva la velocity reale per nota (`velOf()` in `_buildSequence`, `this.velocity` è solo fallback). Non risulta un fix databile in nessuna sessione documentata qui — probabile refactor non registrato prima di versionCode 34. Corretto in questa revisione (2026-07-13) dopo verifica statica del codice.

7. ~~**Arpeggiatore non applica il filter envelope.** Il ramo `if(this._arp?.enabled)` in `AudioEngine.js` bypassa la logica di filter envelope applicata nel percorso noteOn/noteOff diretto.~~ — **RISOLTO** (stessa situazione del punto 6: non databile con certezza, corretto in questa revisione). I callback dell'Arpeggiatore chiamano `_triggerVoice`/`_releaseVoice`, gli stessi metodi del percorso diretto — il filter envelope (§3) è applicato identicamente. Vedi §9.

8. ~~`reverbType` (`"plate"` vs `"bigplate"`) è letto in `applyState` ma non ha alcuna differenza di formula nel codice attuale~~ — **RISOLTO (sessione 2026-07-06)**: `_buildPlateReverb`/`applyState` ora ritonano comb-delay, allpass e un nuovo filtro di damping per tipo (`REVERB_TYPE_PROFILES`, 4 profili: `plate`/`bigplate`/`hall`/`room`), e `reverbDecay` mappa un range di feedback 0.30–0.94 (prima clampato 0.30–0.45 indipendentemente dal valore). Vedi §6. Non verificato ad ascolto in questa sessione, solo lettura statica del codice.

9. `leslieVibratoGain` (assegnato da `this._leslie.vibratoDepthGain`, proprietà inesistente su `LeslieEngine`) è sempre `undefined` e mai letto in `SynthEngine.js` — codice morto, non influente.

10. `noiseTune`: nessun knob UI, nessun clamp nel motore, nessun preset factory lo usa — range sicuro non confermato. **Invariato dopo l'audit del 2026-07-18** (punto 17 sotto).

11. Waveform `"Pulse"` (presente in `WaveSelect`) non ha entry in `WAVE_TYPES`/`WAVETABLE_DEFS` — cade nel fallback `"sawtooth"` di `waveType()`.

12. `oscNFilterType` (per-oscillatore): stato letto e passato a `OscFX.setParam()`, ma quest'ultimo non ha un case `"filterType"` — no-op silenzioso, non raggiungibile da UI.

13. **(Corretto 2026-07-19) `VocoderEngine` HA una UI dal commit `57c35e7` (2026-07-10) — le versioni precedenti di questo punto ("motore-only, non cablato in UI") erano obsolete; funzionamento confermato con test diretto dell'utente.** La sezione **VOCODER** sta in fondo alla scheda SYNTH (`SynthPanel.jsx`, ultima `Section` dopo TREMOLO, `defaultOpen:false`, si raggiunge scorrendo): toggle VOC ON/OFF + knob MIX (0–100%), che pilotano il motore via `window.__novaVocoder.setVocoderEnabled/setVocoderMix`. `AudioEngine` lo costruisce sempre (carrier=`masterGain`, destinazione=`leslie.inputNode`, modulatore agganciato in ritardo al mic voce). Restano veri e aperti: (a) **nessuna preset key/stato persistito** — lo stato UI è `useState` locale al pannello, si azzera al remount mentre il motore mantiene il suo (possibile disallineamento UI/motore); (b) sotto i controlli c'è un **readout DEBUG dichiarato temporaneo** nel codice (poll ogni 300ms di enabled/mix/modulator/carrier), ancora presente in produzione; (c) `window.__novaVocoder` resta assegnato anche in build di produzione (nessun guard oltre a `typeof window !== "undefined"`) — ora è il canale usato dalla UI stessa, non più solo superficie di debug.

14. **(Nuovo) API di ritaratura del rotore "Phasing" non raggiungibili da nessun chiamante.** `LeslieEngine.setPitchDepthCents(cents, rotor)` e `setCrossover(freq)` esistono e funzionano (ricalcolano rampe/depth correttamente), ma né `AudioEngine` né `SynthPanel.jsx` né alcun preset le invocano — i target Doppler (5¢ horn / 3¢ drum) e il crossover (800Hz) restano sempre ai valori hardcoded in `LeslieEngine.js`.

15. **(Invariato dopo il rebuild) `leslieVibratoGain` resta dead code.** `AudioEngine.init()` continua ad assegnare `this._synth.leslieVibratoGain = this._leslie.vibratoDepthGain` (righe 93/108) — `LeslieEngine` (nemmeno nella nuova versione a doppio rotore) espone una proprietà `vibratoDepthGain` — assegnazione sempre `undefined`, mai letta in `SynthEngine.js`. Vedi anche punto 9 (stesso bug, preesistente al rebuild).

16. **(Aggiornato, sessione 2026-07-18) Crackle strutturale — RISOLTO (QW1-QW5, 2026-07-07). Latenza fissa `baseLatency` — ora configurabile.** La serie di fix QW1-QW5 (analisi in `PERFORMANCE_AUDIT.md`, applicati nel commit `1f84f92`) ha eliminato il crackle strutturale presente fin dal primo commit su hardware debole — confermato con test diretto su Oppo A77 5G (MediaTek Helio G37). La latenza `baseLatency` (misurata **0.061s** con `latencyHint:0.06` fisso) non è più hardcoded: il nuovo **buffer adattivo Live/Stabile** (`AudioEngine.probeLatencyMode()`/`switchBufferMode()`, `SettingsPanel.jsx` — vedi §16 doc, sezione "Buffer adattivo") rende `latencyHint` scelto dall'utente (0.02 "live" / 0.06 "stabile") sulla base di un benchmark reale, invece che un compromesso fisso — non è una risoluzione algoritmica del trade-off stabilità/reattività, ma sposta la scelta all'utente con un dato di misura oggettivo. **Bug distinto, ora CHIUSO**: la latenza percepita diversamente tra una nota isolata e un accordo (più voci insieme) è stata **confermata causa hardware/sistema operativo Android**, non del codice — test decisivo con la stessa build eseguita nella shell Electron desktop (`electron/main.js`, nuovo in questa sessione, latenza di sistema vicina a zero) dove il sintomo non si riproduce. Nessuna ulteriore indagine lato codice pianificata per questo sintomo specifico.

17. **(Nuovo, sessione 2026-07-18) Audit di conferma funzionalità — nessuna regressione trovata.** Verifica mirata (lettura statica) su: Vocoder (motore presente; la nota "resta non cablato in UI" scritta in origine qui era **errata già al momento dell'audit** — la UI esisteva dal 2026-07-10, vedi punto 13 corretto), Arpeggiatore (5 modalità + fix Hold, §9, confermato integro), pattern drum di fabbrica (**15** groove in `DrumPatternPresets.js`, invariato, §12.3), Song save/load (`SequencerPanel.jsx`, §11, confermato integro), envelope a 7 stadi (§2.2, non 6 — la denominazione "6-stage" usata a volte in conversazione è imprecisa: Attack/Hold/Decay/Sustain/Decay2/Sustain2/Release sono 7 stadi nominali), Flanger/Frequency Shifter/Phaser/Tremolo (§6, tutti presenti e con parametri coerenti). Nessun codice modificato da questo punto — solo verifica.

---

## 20. Quick Reference

**Build**:
```
npm run dev       # vite dev server
npm run build     # vite build → dist/
npm run preview   # vite preview
npm run android    # build + cap sync android + apre Android Studio
```

**Dipendenze chiave** (`package.json`): React 18.3, Vite 5.4, `@capacitor/*` 8.x (wrapper Android), `midi-file` (parsing import MIDI). Nessuna libreria audio: tutto Web Audio API nativo.

**Path chiave**:
```
src/App.jsx                     stato globale, tab bar, lazy-init engine, bottom bar (OCT/HOLD/PORTA/Leslie live/Motion Pad/tastiera, solo tab SYNTH/SEQ)
src/engine/AudioEngine.js       coordinatore: synth principale + 4 trackSynths + FX + Leslie + Arp
src/engine/SynthEngine.js       voce polifonica (8 voci, MAX_VOICES hardcoded)
src/engine/SynthEffects.js      catena FX + filtro globale + automazione ciclica
src/engine/SynthPresets.js      DEFAULTS, FACTORY, FACTORY_PREMIUM, save/load slot utente
src/engine/LeslieEngine.js      "Phasing" — doppio rotore HORN/DRUM + crossover (rebuild 2026-07-06)
src/engine/VocoderEngine.js     banco filtri 10 bande; UI in fondo alla scheda SYNTH (SynthPanel.jsx)
src/engine/padAutomation.js     struttura dati automazione Motion Pad per bank/asse (nuovo)
src/engine/Arpeggiator.js       5 modalità, scheduling setTimeout
src/engine/Sequencer.js         pattern bank + Song Mode runtime
src/engine/DrumEngine.js        12 voci sintetizzate, 5 kit, 32 bank×32 step
src/engine/DrumPatternPresets.js  15 groove di fabbrica
src/engine/MultiTrackRecorder.js  MASTER + VOICE track, mixdown offline
src/engine/Exporter.js          WAV/MP3/FLAC/MIDI export, import MIDI, GM drum mapping
src/engine/PerformanceMode.js   ECO/STD/PRO (in gran parte dead config, vedi §16/§19)
src/engine/latencyMode.js       persistenza modalità buffer Live/Stabile + risultato probe (nuovo)
src/drumsMeta.js                DRUMS_META unificato, chiave `color`, palette stile 909 (nuovo)
src/engine/premiumStatus.js     tier free/premium via localStorage + codice beta
src/midi/MidiController.js      Web MIDI input live
src/midi/KeyboardMap.js         tastiera PC → note MIDI
src/panels/*.jsx                SynthPanel, DrumPanel, SequencerPanel, RecorderPanel, ChordPanel
src/panels/SettingsPanel.jsx    popup impostazioni: toggle buffer Live/Stabile + benchmark latenza (nuovo)
src/components/*.jsx            Knob, VuMeter, Waveform, Icon (estratto), Keyboard (estratto), MotionPad (nuovo)
src/theme.js                    LIGHT/DARK palette + ThemeCtx
```

**Convenzioni di naming**:
- State key per-oscillatore: prefisso `oscN` (N=1,2,3), es. `osc1Mix`, `osc2Detune`
- State key per-effetto: `<effetto>Mix` per il send/wet principale (es. `chorus`, `delayMix`, `reverbMix` — non sempre uniforme, alcuni non hanno suffisso `Mix`)
- State key ciclo automazione: `<parametro>Cycle` (es. `phaserMixCycle`)
- Costruttore preset: `P(name, {...state flat})`, mai annidato
- File `.bak`/`.backup`/`.bak2`.../`.backupù` sparsi in `src/`: copie di sicurezza manuali lasciate da sessioni precedenti, **non fanno parte del codice attivo** — ignorarli in ogni analisi futura (già escluse da questa sessione)
