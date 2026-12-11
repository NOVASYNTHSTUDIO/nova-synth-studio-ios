# Riepilogo Tecnico — Motore di Sintesi NOVA

*(riscritto integralmente rileggendo il codice sorgente riga per riga — nessun contenuto copiato dalla versione precedente del file)*

---

## 1. OSCILLATORI

Il synth ha **3 oscillatori principali (OSC1/OSC2/OSC3) + 1 SUB + 1 NOISE**, tutti nella stessa voce polifonica (`SynthEngine.js`).

| Osc | Parametro wave | Parametro mix | Parametro detune | Pan | Attivo |
|---|---|---|---|---|---|
| OSC1 | `osc1Wave` | `osc1Mix` | — (nessun detune, è il carrier) | `osc1Pan` | `osc1Active` |
| OSC2 | `osc2Wave` | `osc2Mix` | `osc2Detune` | `osc2Pan` | `osc2Active` |
| OSC3 | `osc3Wave` | `osc3Mix` | `osc3Detune` | `osc3Pan` | `osc3Active` |
| SUB | fisso `"Sine"` | `subMix` | — (fisso freq×0.5) | — | `subActive` |
| NOISE | — (rumore filtrato) | `noiseMix` | — | — | — |

**Waveform disponibili** (stringa esatta da usare in `oscNWave`):
- Standard (`WAVE_TYPES` in `SynthPresets.js` → mappate su `OscillatorNode` nativo): `"Sine"`, `"Triangle"`, `"Saw"`, `"Square"`
- Wavetable (9, via `PeriodicWave`, definite in `SynthEngine.js` come coppie armoniche `[n, ampiezza]`): `"Organ"`, `"Clavinet"`, `"Brass"`, `"Vocal_Aah"`, `"Vocal_Ooh"`, `"Bell"`, `"PWM"`, `"DigitalSaw"`, `"SoftSine"`
- `waveType(name)` fa fallback silenzioso su `"sawtooth"` se il nome non è né standard né wavetable
- ⚠️ `"Pulse"` è un'opzione della UI (`WaveSelect` in `SynthPanel.jsx`, array `WAVES_STD`) ma **non ha una entry propria** né in `WAVE_TYPES` né in `WAVETABLE_DEFS` — se selezionato, cade nel fallback `"sawtooth"` (verificato leggendo `waveType()`)

**Range parametri (verificati in `SynthEngine.js`/`SynthPanel.jsx`, nessun clamp nel motore oltre a quanto indicato):**
- `oscNMix`: 0–1 knob UI, nessun clamp nel motore (un valore soglia `> 0.001` decide se l'oscillatore viene generato per nota)
- `oscNDetune` (solo OSC2/OSC3): knob UI −1..+1 (= ±50 cent, formula `freq × 2^(detune×50/1200)`), il motore non clampa — un preset può scrivere qualsiasi numero (es. `osc2Detune:24` = +1 ottava esatta)
- `oscNPan`: knob UI −1..+1 (`StereoPannerNode`), persistente per-oscillatore, non per-voce
- `oscNActive`: booleano, default `true`

**Per-oscillatore, FX aggiuntivi** (mini-chain `OscFX` in `SynthEffects.js`, uno per OSC1/2/3, non per SUB/NOISE — chain: `input → filter(lowpass) → driveNode(waveshaper) → dry+chorus → output`):
- `oscNFilterFreq` (0–1): 0 = bypass (20kHz), altrimenti log `200 × 40^v` Hz (200Hz–8000Hz)
- `oscNDrive` (0–1): overdrive (waveshaper tanh, k=1+amount×50; <0.01 = bypass, curva `null`)
- `oscNChorusDepth` (0–1): chorus dedicato per osc, depth×0.008s di sweep sul delay time, wet = depth×0.7
- `oscNChorusRate`: non esposto in UI (default 0.5), formula interna `0.1 + value×4` Hz
- ⚠️ `state[oscNFilterType]` viene letto e passato a `OscFX.setParam("filterType", ...)` in `SynthEngine.applyState()`, ma `OscFX.setParam()` **non ha un case `"filterType"`** — la chiamata non fa nulla (no-op silenzioso). Non c'è comunque un controllo UI per questo parametro, quindi non è raggiungibile dall'utente: plumbing morto, non causa problemi pratici.

**FM Synthesis** (separata dagli oscillatori additivi normali, verificata in `SynthEngine.noteOn()`):
- Si attiva quando `fmAmount > 0.001` — OSC2 smette di essere additivo e diventa **modulante della frequenza di OSC1** (carrier)
- `fmAmount` (0–100): profondità, β = `amount/100 × 2` (indipendente da frequenza/ratio); peak deviation = β × freq_modulante
- `fmRatio` (0.5–8, continuo nel motore): freq modulante = freq_carrier × ratio
- `fmEnvelope` (0–100): la profondità FM decade nel tempo con `setTargetAtTime`, `tc = 0.02 + (1 - fmEnvelope/100) × 1.5` secondi (0.02s a 100 → decadimento rapido "a campana", 1.52s a 0 → nessun decadimento pratico)
- `fmFeedback` (0–100): auto-modulazione del modulante, `feedGain = (fmFeedback/100) × freqModulante × 0.5`, instabile/metallico ad valori alti
- Se `fmAmount ≤ 0.001`: OSC2 torna al comportamento additivo normale (usa `osc2Detune`)
- Anche in modalità FM, OSC2 esce anche come layer audio udibile se `osc2Mix > 0.001` (oltre a modulare OSC1)

**NOISE Oscillator** (generato per-voce in `SynthEngine.js`, non è un nodo FX permanente):
- Rumore bianco/rosa (Paul Kellett pink noise algorithm) generato in un `AudioBuffer` di 2s per ogni nota quando `noiseMix > 0.001`
- Passa attraverso un `BiquadFilterNode` bandpass: `frequency = freq_nota × (1 + noiseTune)`, `Q = noiseQ`
- `noiseColor` (0=white, 1=pink): crossfade lineare tra i due segnali
- `noiseTune`: ⚠️ nessun clamp nel motore, nessun controllo UI dedicato, nessun preset factory lo usa — range sicuro non confermato
- Usa l'envelope **globale** (`attack/hold/decay/sustain/decay2/sustain2/release`), non ha stage propri
- Gain reale in uscita = `noiseMix × 0.4`

---

## 2. ENVELOPE

**7 stage**, nome esatto per ciascun oscillatore (prefisso `oscN`) + SUB (prefisso `sub`) + globale (nessun prefisso), verificati in `SynthEngine.mkEnv()`:

| Stage | Globale | OSC1 | OSC2 | OSC3 | SUB |
|---|---|---|---|---|---|
| Attack | `attack` | `osc1Attack` | `osc2Attack` | `osc3Attack` | `subAttack` |
| Hold | *(nessuno)* | `osc1Hold` | `osc2Hold` | `osc3Hold` | *(usa `hold` globale)* |
| Decay | `decay` | `osc1Decay` | `osc2Decay` | `osc3Decay` | `subDecay` |
| Sustain | `sustain` | `osc1Sustain` | `osc2Sustain` | `osc3Sustain` | `subSustain` |
| Decay2 | *(nessuno)* | `osc1Decay2` | `osc2Decay2` | `osc3Decay2` | *(usa `decay2` globale)* |
| Sustain2 | *(nessuno)* | `osc1Sustain2` | `osc2Sustain2` | `osc3Sustain2` | *(usa `sustain2` globale)* |
| Release | `release` | `osc1Release` | `osc2Release` | `osc3Release` | `subRelease` |

**Relazione per-OSC ↔ globale**: ogni stage per-OSC fa fallback sul globale se non specificato: `st[oscKey] ?? st.globale ?? default`. Il globale è quindi sia un fallback sia i valori effettivi usati da SUB e NOISE (NOISE usa letteralmente `attack/hold/decay/sustain/decay2/sustain2/release`, non ha chiavi proprie).

**Clamp reali applicati in `mkEnv()` (indipendenti da cosa scrive il preset — solo minimi, MAI un massimo):**
- Attack: minimo **0.003s**
- Hold: minimo 0, nessun massimo
- Decay: minimo **0.003s**
- Sustain: nessun clamp (moltiplica il volume di picco, tipicamente 0–1)
- Decay2: valore 0–1 → **scalato ×5 internamente** → secondi reali 0–5s
- Sustain2: fallback al livello di sustain (per-OSC) o a `sustain2` globale
- Release: minimo **0.02s**

**⚠️ Range UI esteso a 10s con curva cubica (aggiornamento rispetto a versioni precedenti del synth)** — verificato in `SynthPanel.jsx`, componente `ADSRLever`:
- ATK/HLD/DEC/REL: slider UI con `max={10}` (10 secondi), **non più limitati a 1s**
- SUS/DC2/SU2: slider UI con `max` di default `1` (lineari, 0–1, comportamento invariato)
- **Curva cubica** quando `max > 1` (quindi solo su ATK/HLD/DEC/REL): `toPos(v) = cbrt(v/max)` per mappare il valore alla posizione del drag, `fromPos(pos) = pos³ × max` per il percorso inverso — spalma i valori piccoli (es. 0.05–0.2s, dove serve precisione) su più corsa del drag, comprimendo l'alto del range (verso 10s). Quando `max ≤ 1` (SUS/DC2/SU2) la curva resta lineare (comportamento pre-esistente invariato).
- **Slider indipendenti**: ogni `ADSRLever` normalizza la propria visualizzazione sul proprio `max` (`visualRatio = value/max`), **non esiste più un `displayMax` condiviso** tra le leve di un gruppo — il valore audio non cambia, cambia solo come viene visualizzato/trascinato ciascuno slider, indipendentemente dagli altri della stessa fila.
- Il motore (`mkEnv`) non impone alcun massimo: un preset scritto a mano può usare valori anche oltre 10s, la UI a 10s è solo il range comodo di drag.

---

## 3. FILTRO

Un **unico filtro globale post-oscillatori** in `SynthEffects.js` (non uno per-oscillatore — quelli sono gli `OscFX.filterFreq` separati, vedi sezione 1).

- `filterCutoff` (0–1): `cutFreq = 30 × 700^cut`, clampato a max 20000Hz → range reale ~30Hz–20kHz (stessa formula per tutti i tipi di filtro)
- `filterResonance` (0–1): mappatura di `Q` **dipendente dal tipo** (vedi sotto)
- **`filterType`** (stringa, default `"lowpass"`) — ⚠️ **aggiornamento**: il filtro ora supporta 4 modalità, non solo lowpass. Valori: `"lowpass"` | `"highpass"` | `"bandpass"` | `"notch"` — nomi = `BiquadFilterNode.type` nativi, usati direttamente, impostati dinamicamente ad ogni `applyState()`. Default `"lowpass"` per non alterare il suono di nessun preset esistente che non specifica il campo.
  - **Lowpass** (default): rolloff verso l'alto, suono caldo/scuro alzando il cutoff
  - **Highpass**: rolloff verso il basso, rimuove i bassi → suoni sottili/aerei
  - **Bandpass**: isola una banda centrata sul cutoff → effetto "telefono/vocale"
  - **Notch**: rimuove una banda centrata sul cutoff, lascia passare il resto → scava un "buco" spettrale
  - **Mappatura Q**: per `lowpass`/`highpass`, `Q = resonance × 22` (Q=0 = nessuna risonanza, stato valido). Per `bandpass`/`notch`, `Q = 0.3 + resonance × 19.7` — rimappato perché Q=0 non ha un corrispettivo musicale sensato per questi due tipi (banda/notch infinitamente larghi, rischio di artefatti numerici sul biquad)
- Selettore UI: 4 pulsanti LP/HP/BP/NOTCH nella Section FILTER di `SynthPanel.jsx`

**Filter Envelope** (separato dall'envelope di ampiezza, implementato in `AudioEngine.js` — `noteOn`/`noteOff`, non in `SynthEffects`/`SynthEngine`):
- `filterEnvAmount`: se >0, modula temporaneamente `filterNode.frequency` ad ogni nota (attack→peak→sustain durante il noteOn, ritorno al base durante il noteOff)
- `filterEnvAttack`: fallback `attack` globale, min 0.003s
- `filterEnvDecay`: fallback `decay` globale, min 0.003s
- `filterEnvSustain` (0–1): livello di cutoff a cui si stabilizza dopo il decay, come frazione di `filterCutoff` base
- Funziona identicamente con **qualsiasi** `filterType` (modula solo `.frequency`, mai `.type`/`.Q`) — nessuna modifica necessaria per la compatibilità col filtro multi-modalità

⚠️ **Discrepanza verificata**: il filtro base (`SynthEffects.applyState`) usa `cutToHz = 30 × 700^c`. Il filter envelope (`AudioEngine.js`) usa **una formula diversa**: `cutToHz = 80 × 800^c`. Due funzioni con lo stesso ruolo ma coefficienti diversi — il picco/sustain del filter envelope non sono calcolati sulla stessa curva del cutoff base.

---

## 4. EQ

3 bande fisse (`BiquadFilterNode`), sempre attive in serie dopo il filtro. Invariato.

| Parametro | Tipo nodo | Frequenza fissa | Range valore |
|---|---|---|---|
| `eqLow` | lowshelf | 250 Hz | 0–1 → `knobToDb(v) = (v−0.5)×24` → **−12dB…+12dB** |
| `eqMid` | peaking (Q=1) | 1000 Hz | stesso mapping, −12…+12dB |
| `eqHigh` | highshelf | 4000 Hz | stesso mapping, −12…+12dB |

`0.5` = 0dB (neutro) per tutte e tre. `knobToDb` è definita in `SynthPresets.js`.

---

## 5. LFO

Un solo LFO globale **per istanza di `SynthEngine`** (quindi uno per traccia melodica, non condiviso), implementato in `SynthEngine.js`.

- `lfoRate` (0.01–20 Hz UI): frequenza di oscillazione/scatto
- `lfoDepth` (0–1): profondità, mappata diversamente per target
- `lfoTarget` (`"Off"` | `"Pitch"` | `"Filter"` nel motore — **"Filter" nascosto in UI**, vedi ⚠️ sotto): cosa modula
  - **Pitch**: `lfoPitchG.gain = depth × 600` (cents), collegato al `detune` di ogni oscillatore per-voce (incluso il modulante FM)
  - **Filter**: `lfoFiltG.gain = depth × 3000` (Hz), collegato a `filterNode.frequency` in `SynthEffects.js` (via `getLFOFilterNode()`, connesso una volta in `AudioEngine.init()`)
  - **Off**: entrambi i gain a 0
- **`lfoWave`** (`"Sine"` default | `"S&H"`) — forma d'onda della sorgente di modulazione:
  - **Sine** (default, invariato): `lfoOsc`, un `OscillatorNode` sine, oscillazione fluida
  - **Sample & Hold**: sorgente alternativa `lfoSHSrc` (`ConstantSourceNode`), il cui `.offset` viene "scattato" a un nuovo valore casuale in [-1,+1] ogni ciclo di `lfoRate` Hz tramite `setInterval` + `setValueAtTime` (nessuna rampa — stesso principio già usato per il Pitch Shifter in `SynthEffects.js`). Applicato a Pitch dà bleep/salti di intonazione robotici stile "Berlin School"
  - **Architettura sorgente**: `lfoOsc` e `lfoSHSrc` sono **sempre entrambi collegati** a `lfoFiltG`/`lfoPitchG` tramite due gate dedicati (`lfoSineGate`, `lfoSHGate`, gain 0 o 1) — `_applyLFO()` cambia solo il gain dei gate in base a `lfoWave`, mai la topologia dei collegamenti (nessun `connect()`/`disconnect()` dinamico)
  - Default `"Sine"` → nessun preset esistente cambia comportamento

⚠️ **Bug noto, NON risolto — target "Filter" temporaneamente nascosto in UI**: il pulsante "Filter" è stato rimosso dalla Section LFO in `SynthPanel.jsx` (restano solo **"Off"** e **"Pitch"**, entrambi funzionanti) perché l'LFO **non modula udibilmente il filtro**, nonostante il gain di `lfoFiltG` si calcoli correttamente in base a `lfoDepth` (verificato via log a runtime). Diagnosi effettuata in sessione: `this.filterNode` in `SynthEffects.js` è creato una sola volta (`_buildChain()`), mai ricreato al cambio di `filterType` o al caricamento preset; un test diretto (`filterNode.frequency.value = 100`) sul riferimento raggiungibile da `getLFOFilterNode().connect(...)` ha reso il suono ovattato, confermando che è il nodo giusto e realmente nel percorso audio attivo. La causa esatta per cui la modulazione via `lfoFiltG` non arrivi ad essere udibile resta **da determinare** — punto aperto per una sessione dedicata. `App.jsx.loadPreset()` forza nel frattempo un fallback `lfoTarget:"Filter" → "Off"` per qualunque preset che lo imposti. Il codice di `lfoFiltG`/`filterNode`/`_applyLFO` non è stato toccato/rimosso.

**Il filtro globale (sezione 3 — `filterCutoff`, `filterResonance`, `filterType`) NON è interessato da questo problema**: funziona normalmente in tutti i preset, indipendentemente dall'LFO.

---

## 6. EFFETTI (`SynthEffects.js`)

Catena fissa: `input → filter → EQ → preFX →` (tutti gli FX in parallelo dal send `preFX`) `→ masterGain →` softSat sempre nel dry path prima del masterGain `→ leslieTremGain/leslieVibDelay (Leslie tremolo+vibrato) → masterGain → LeslieEngine ("Phasing", classe separata) → analyser → destination`. Il **Tremolo** (nuovo) modula `masterGain.gain` in serie, quindi agisce sull'intero mix (dry + tutti gli FX).

Per ogni effetto: nome preset-key, range, come si scrive in `SynthPresets.js`.

| Effetto | Mix/send | Altri parametri | Range/formula | Note |
|---|---|---|---|---|
| **Chorus** | `chorus` (0–1) | `chorusRate` (Hz, assegnato diretto non rampato), `chorusDepth` (0–1, ×0.005 sweep) | wet = send = `chorus` | — |
| **Distortion** | `distortionMix` (0–1) | `distortionDrive` (0–1, gain=1+drive×8) | wet = mix×0.7 | waveshaper, curva soft/hard clip a seconda di drive |
| **Delay/Echo** | `delayMix` (0–1) | `delayTime` (0.01–2s UI), `delayFeedback` (0–0.95 UI, clampato max 0.92 nel motore) | — | singolo delay + feedback |
| **Multitap Delay** | `multiTapMix` (0–1) | `multiTapBPM` (40–240), `multiTapTaps` (1–4) | wet=mix×0.5 | 4 tap a beat×(1,2,3,4), gain decrescente 0.65^i |
| **Reverb (Plate/BigPlate)** | `reverbMix` (0–1) | `reverbType` (`"plate"`\|`"bigplate"` — verificato: nessuna differenza di formula tra i due nel codice attuale), `reverbDecay` (0–1), `reverbPreDelay` (0–0.1s) | wet=mix×0.6 | 4 comb + 2 allpass, limiter anti-larsen |
| **Flanger** | `flangerMix` (0–1) | `flangerRate` (0.1–10Hz UI, assegnato diretto non rampato), `flangerDepth` (0–1, ×0.004) | feedback = mix×0.65 (fisso) | — |
| **Frequency Shifter** ⭐ | `freqShiftMix` (0–1) | `freqShiftAmount` (Hz, −1000…+1000, "coarse", curva cubica bipolare nel drag UI), `freqShiftFine` (Hz, −10…+10, "fine", lineare, default 0) | send=wet=mix | SSB approssimato: due carrier in quadratura (sin/cos via `PeriodicWave`, stessa fase iniziale → 90° costanti a ogni frequenza) + 4 allpass in cascata (261/850/2500/7300 Hz) come pseudo-Hilbert. Shift audio effettivo = **`freqShiftAmount + freqShiftFine`**. Diverso dal Pitch Shifter: sposta tutte le componenti dello stesso valore assoluto in Hz (non in rapporto armonico) → suono metallico/dissonante. Knob principale in UI (`SynthPanel.jsx`, `fsShiftToPos`/`fsShiftFromPos`) usa `Math.cbrt`/cubo per dare più risoluzione vicino a 0 Hz |
| **Phaser** ⭐ | `phaserMix` (0–1) | `phaserRate` (0.01–10 Hz), `phaserDepth` (0–1, ×400Hz di escursione LFO), `phaserFeedback` (0–1, ×0.7) | send=wet=mix | 6 allpass in cascata (basi 300/550/900/1400/2100/3200 Hz) modulati dallo stesso LFO (offset in Hz sommato a ogni frequenza base). Feedback in loop indipendente dal mix (come il Flanger). Diverso dal Flanger (delay modulato): notch spettrali mobili, carattere "psichedelico" |
| **Tremolo** ⭐ | `tremoloMix` (0–1, agisce anche da depth) | `tremoloRate` (0.01–20 Hz), `tremoloWave` (0=sine,1=triangle,2=square) | — | AM di ampiezza applicata **in serie su `masterGain`** (unico tra gli FX: non è un send/wet parallelo). Formula: `masterGain.gain = volume×(1−mix/2) + LFO×(volume×mix/2)`, oscilla tra `volume×(1−mix)` e `volume` (mai sopra il volume nominale). A `tremoloMix=0` bypass identico al comportamento pre-esistente. Diverso dall'Auto-Pan (che modula il pan, non il volume) |
| **Leslie (tremolo+vibrato)** | `leslieMode` (0=OFF,1=SLOW,2=FAST) | `leslieDepth` non usato qui (solo dal "Phasing") | rate [0, 0.85, 6.0] Hz, depth [0, 0.18, 0.28], rampa accel/decel tc=1.2s (FAST) / 1.8s (altri) | **Interno a `SynthEffects`**, tremolo modula `leslieTremGain` (bias 1.0→0.72 quando attivo, tc=0.8s) inserito in serie nel dry path prima del masterGain; vibrato modula `leslieVibDelay` (Doppler, depth×0.00016 ≈3 cents di picco a FAST, tc=0.4s per l'ampiezza) — dettagli in sezione 7 |
| **"Phasing" (LeslieEngine)** | stesso `leslieMode` | `leslieDepth` (0–1, default 0.7) | rate [0, 1.4, 6.0] Hz, depth = mode===0?0:0.4×leslieDepth, stessa rampa tc | **Classe separata** `LeslieEngine.js`, applicata **dopo** `masterGain` (autopan stereo puro). Stesso `leslieMode` guida entrambi i sistemi — dettagli in sezione 7 |
| **Stereo Widener** | `stereoWidth` (0–1) | — | pan ±width | Haas delay 0.02ms fisso |
| **Shimmer Reverb** | `shimmerAmount` (0–0.6 clampato) | — | wet = amount×0.4 | 3 delay paralleli (0.08/0.13/0.21s) + lowpass 3500Hz + limiter, nessun feedback loop |
| **Ring Modulator** | `ringMix` (0–1) | `ringFreq` (1–2000Hz) | — | carrier sine, moltiplicazione audio-rate via modulazione del `.gain` |
| **Wavefolder** | `wavefoldMix` (0–1) | `wavefoldAmount` (0–1) | inGain = 1+amount×3 | folds = 1+amount×5, waveshaper triangolo ripetuto |
| **Granular Freeze** | `granularMix` (0–1) | `granularFreeze` (0–0.97 UI → FB reale `0.30+freeze×0.42`, max 0.72) | wet=mix×0.5 | 4 loop delay sfasati (0.08/0.13/0.19/0.27s) + lowpass 2500Hz + limiter |
| **Comb Filter** | `combMix` (0–1) | `combFreq` (20–2000Hz), `combFeedback` (0–0.98) | — | delay 1/freq secondi + feedback |
| **Pitch Shifter** | `pitchMix` (0–1) | `pitchShift` (−12…+12 semitoni interi) | — | dual-delay crossfade, non perfetto |
| **Bit Crusher** | `bitMix` (0–1) | `bitDepth` (1–16, arrotondato) | — | waveshaper quantizzato |
| **Auto-Pan** | `autoPanMix` (0–1) | `autoPanRate` (0.01–20Hz), `autoPanDepth` (0–1) | — | modula il **pan**, non l'ampiezza (diverso dal Tremolo) |
| **Formant Filter** | `formantMix` (0–1) | `formantVowel` (0–4: A,E,I,O,U) | wet=mix×0.8 | 3 bandpass paralleli (F1/F2/F3) per vocale |
| **Noise Oscillator** | `noiseMix` (0–1) | `noiseColor` (0=white,1=pink), `noiseQ` (0.1–5), `noiseTune` (⚠️ nessun range confermato) | gain reale=mix×0.4 | **Non è un effetto FX**, generato per-voce in `SynthEngine.js` (vedi sezione 1) |
| **Soft Saturation** | *(sempre attivo, non ha un mix/send)* | `softSatAmount` (0–1) | compensazione volume = 1−amount×0.15 | Non bypassabile, nel dry path fisso |

⭐ = aggiunti in questa sessione.

**Come si applica un effetto in un preset**: basta aggiungere le chiavi come proprietà piatte nell'oggetto passato a `P(name, {...})` — nessuna struttura annidata, tutto lo stato è un unico oggetto flat mergiato su `DEFAULTS`.

### 6.1 — Automazione ciclica per-parametro (8 knob "CYCLE")

Sistema che fa oscillare automaticamente, in loop triangolare, 8 parametri specifici tra 0 e il valore del rispettivo knob principale — senza bisogno di un LFO dedicato per ciascuno. Implementato in `SynthEffects.js`.

| # | Effetto → parametro | State key del ciclo | Knob "tetto" esistente |
|---|---|---|---|
| 1 | Soft Saturation → AMOUNT | `softSatMixCycle` | `softSatAmount` |
| 2 | Stereo Widener → WIDTH | `widenerMixCycle` | `stereoWidth` |
| 3 | Frequency Shifter → MIX | `freqShiftMixCycle` | `freqShiftMix` |
| 4 | Phaser → MIX | `phaserMixCycle` | `phaserMix` |
| 5 | Phaser → RATE | `phaserRateCycle` | `phaserRate` |
| 6 | Comb Filter → FREQ | `combFreqCycle` | `combFreq` |
| 7 | Wavefolder → MIX | `wavefolderMixCycle` | `wavefoldMix` |
| 8 | Wavefolder → FOLD | `wavefolderFoldCycle` | `wavefoldAmount` |

**Comportamento**: ogni state key del ciclo è la **durata del ciclo completo in secondi** (salita+discesa insieme) — `0` = OFF (default, comportamento identico a prima), range utile **0.5–30s**. Quando attivo (>0), il parametro sale da 0 al valore corrente del suo knob principale ("tetto") e riscende, in loop continuo triangolare. Il tetto è sempre letto **live**: se lo cambi durante l'automazione, cambia solo l'ampiezza del triangolo, non la sua fase — nessun glitch.

**Implementazione tecnica**: un unico `setInterval` condiviso (~30ms, `_tickCycles()`), che ad ogni tick calcola per ciascuno degli 8 parametri attivi `fase = (ctx.currentTime % durataCiclo) / durataCiclo` → triangolo `0→1→0`, moltiplicato per il tetto corrente, e lo applica **riusando le stesse righe già presenti in `applyState()`** per quel parametro (stesso `setTargetAtTime`, stesse chiamate `_setSoftSatCurve`/`_setWavefoldCurve` per i due parametri che agiscono su una curva WaveShaper anziché un AudioParam puro). Nessuno stato di fase da tracciare: deriva sempre dall'orologio audio (`ctx.currentTime`), quindi nessun drift. Quando il ciclo è attivo, la riga corrispondente in `applyState()` viene **saltata** (gate condizionale `if (!(state.xxxCycle > 0))`) per evitare che i due meccanismi scrivano in conflitto sullo stesso AudioParam; a ciclo OFF il comportamento è verificato identico a prima dell'introduzione del sistema.

⚠️ **Caso particolare Comb Filter FREQ**: il ciclo usa un **floor di sicurezza a 20Hz** (il minimo già documentato in UI per questo parametro) invece di scendere fino a 0Hz letterale, perché `combDelay.delayTime = 1/combFreq` darebbe `1/0 = Infinity` con un valore realmente nullo. Phaser RATE invece cicla fino a vero 0Hz senza problemi, perché per un `OscillatorNode.frequency` 0Hz è semplicemente "fermo", non un valore invalido.

**UI**: un knob "CYCLE" (o "MIX CYCLE"/"RATE CYCLE"/"FOLD CYCLE" dove il knob principale non è ambiguo) accanto al knob principale in ciascuna delle Section coinvolte, con curva cubica monopolare (`cycleToPos`/`cycleFromPos` in `SynthPanel.jsx`, stesso principio di `fsShiftToPos`/`fsShiftFromPos`) per dare precisione ai tempi brevi: posizione 0 = OFF esatto, posizione >0 mappa cubicamente su 0.5–30s. Il display mostra `"OFF"` o `"X.Xs"`.

---

## 7. LESLIE / PHASING — riscritto verificando ogni valore nel codice attuale

Il "Leslie" di NOVA è in realtà **due sistemi indipendenti**, entrambi guidati dallo stesso parametro `leslieMode` (0=OFF, 1=SLOW, 2=FAST), ma con implementazioni, nodi e persino frequenze/rampe **diverse** tra loro. Non sono la stessa cosa duplicata: sono due effetti distinti che simulano aspetti diversi di un altoparlante Leslie rotante reale.

### 7.1 — Sistema 1: Tremolo + Vibrato (`SynthEffects.js`, interno alla chain FX)

Inserito **in serie nel dry path**, prima del `masterGain` (quindi colora anche il segnale che non passa dagli altri FX in parallelo):

- **Tremolo** (modulazione di ampiezza): `leslieTremLFO` (oscillatore sine) → `leslieTremDepth` (gain) → modula `leslieTremGain.gain` (nodo inserito in serie nel dry path)
  - Rate per mode `[0, 1, 2]` → **`[0, 0.85, 6.0]` Hz**
  - Depth per mode `[0, 1, 2]` → **`[0, 0.18, 0.28]`**
  - Bias (livello medio del gain quando il tremolo è attivo): `leslieTremGain.gain` target = **1.0 quando OFF**, **0.72 quando SLOW/FAST**, rampato con `tc = 0.8s`
  - La rampa di rate/depth usa `tc = 1.2s` se il mode target è FAST, altrimenti `tc = 1.8s` (accelerazione più rapida verso FAST, decelerazione più lenta tornando a SLOW/OFF — impostato per simulare l'inerzia meccanica di un rotore reale)
  - La rampa della **depth** (non del rate) usa invece un `tc` fisso di **0.4s**, indipendente da quale sia il mode target

- **Vibrato** (modulazione Doppler via delay): `leslieVibLFO` (oscillatore sine, frequenza = rate del tremolo ×1.03) → `leslieVibDepth` (gain) → modula `leslieVibDelay.delayTime` (delay di 20ms base, in serie nel dry path dopo il tremolo)
  - Depth reale = `targetDepth × 0.00016` — costante calibrata per dare **~3 cents esatti di picco** a FAST (depth 0.28, frequenza vibrato ≈6.18Hz — commento nel codice riporta il calcolo: `k = (0.03·ln2)/(12·0.28·2π·6.18) ≈ 0.0001594`, arrotondato a 0.00016)
  - Stessa rampa di rate/depth del tremolo (tc 1.2s/1.8s per il rate, tc 0.4s per la depth)

- `leslieDepth` (il knob "DEPTH" nella Section PHASING della UI) **NON influenza questo sistema** — la depth del tremolo/vibrato è fissa per mode ([0, 0.18, 0.28]), non scalata da `leslieDepth`

### 7.2 — Sistema 2: "Phasing" (`LeslieEngine.js`, classe separata)

Applicato **dopo** il `masterGain` di `SynthEffects` (la chain FX del synth si collega all'`inputNode` di `LeslieEngine`, che è quindi l'ultimo stadio prima dell'analyser/destination). Effetto: **autopan stereo puro** (modula solo il pan, non tremolo/vibrato).

- `_lfo` (oscillatore sine) → `_lfoDepth` (gain) → modula `_panner.pan`
- Rate per mode `[0, 1, 2]` → **`[0, 1.4, 6.0]` Hz** (SLOW è **più veloce** qui — 1.4Hz — rispetto al tremolo del Sistema 1 che usa 0.85Hz: sono calibrati indipendentemente, non è un errore ma una scelta di design separata verificata nel codice)
- Depth: `mode === 0 ? 0 : 0.4 × leslieDepth` — **qui `leslieDepth` (0–1, default 0.7) ha effetto reale**, scala linearmente l'ampiezza del pan (max ±0.4×leslieDepth)
- Stessa logica di rampa: `tc = 1.2s` se il mode target è FAST, altrimenti `tc = 1.8s`, applicata sia a rate che a depth con lo stesso `tc` (a differenza del Sistema 1 che usa un `tc` separato per la depth)

### 7.3 — Controllo dai preset vs controllo "live"

Ci sono **due percorsi distinti** per pilotare `leslieMode`, entrambi presenti in `SynthPanel.jsx`:

1. **Section "PHASING"** (nella lista FX, dentro l'editor preset): 3 pulsanti OFF/SLOW/FAST che chiamano `setParam("leslieMode", mode)` — questo **scrive nello stato del preset** (persistito, salvabile), e da lì `AudioEngine.applyState()` aggiorna sia `this._fx` (Sistema 1) sia `this._leslie` (Sistema 2) tramite il normale flusso `applyState`.
2. **Controlli "LIVE"** (in fondo al pannello, vicino alla tastiera): due pulsanti — uno **ON/OFF** (icona `power`, label "LES") e uno **SLOW/FAST** (icona `phasing`, mostra lo stato corrente) — che chiamano `setLeslieLive(mode)` → `AudioEngine.setLiveLeslieMode(mode)`. Questo metodo pilota **direttamente** `this._fx.setLeslie(m)` e `this._leslie.setMode(m)` **senza** passare da `setParam`/`dispatch` — quindi **non modifica e non persiste** lo stato del preset salvato (`leslieMode` nel preset resta quello che era). Un `useEffect` in `SynthPanel.jsx` sincronizza lo stato visivo dei pulsanti live (`liveLeslieOn`/`liveLeslieSpeed`) leggendo `s.leslieMode` ogni volta che il preset cambia — ma è una sincronizzazione a senso unico (preset → UI live), agire sui pulsanti live non scrive indietro nel preset.

⚠️ **Nota**: `AudioEngine.init()` esegue `this._synth.leslieVibratoGain = this._leslie.vibratoDepthGain;` — ma `LeslieEngine` **non espone alcuna proprietà `vibratoDepthGain`** (le sue proprietà sono `mode`, `_depth`, `inputNode`, `outputNode`, `_panner`, `_lfo`, `_lfoDepth`, tutte verificate leggendo `LeslieEngine.js`). Questa assegnazione risulta quindi sempre `undefined`, e `leslieVibratoGain` non viene mai letto in `SynthEngine.js` — codice morto/vestigiale, verificato non influente sull'audio attuale.

---

## 8. STRUTTURA DI UN PRESET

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

Un preset è `P(name, obj) = { name, ...obj }`. Qualsiasi chiave omessa prende il valore da `DEFAULTS` (`SynthPresets.js`) tramite `merge(DEFAULTS, preset)`. Nessun campo è obbligatorio tranne `name`. **`P()` e `merge()` non clampano/validano nulla** — qualsiasi numero scritto passa diretto al motore (es. `oscNDetune` oltre ±1 per trasposizioni di ottava).

Elenco completo dei campi possibili: tutte le chiavi di `DEFAULTS` — osc1/2/3 × wave/mix/detune/pan/filterFreq/drive/chorusDepth/chorusRate, envelope globale e per-osc/sub, LFO (rate/depth/target/wave), filtro (cutoff/resonance/type), EQ, tutti gli effetti della sezione 6, on/off oscillatori, Leslie (mode/depth), pitch bend, FM, filter envelope, portamento.

---

## Punti da verificare / bug noti (non risolti in questa sessione)

1. `reverbType` (`"plate"` vs `"bigplate"`) è letto in `applyState` ma **non ha alcuna differenza di formula** nel codice attuale — il valore è salvato ma non usato per cambiare i coefficienti del comb.
2. `leslieVibratoGain` (assegnato in `AudioEngine.js` da `this._leslie.vibratoDepthGain`, proprietà inesistente su `LeslieEngine`) è sempre `undefined` e non viene mai letto in `SynthEngine.js` — codice morto, non influente.
3. `noiseTune`: nessun knob UI, nessun clamp nel motore, nessun preset factory lo usa — range sicuro non confermato.
4. Waveform `"Pulse"` (presente nella UI `WaveSelect`) non ha una entry in `WAVE_TYPES` né `WAVETABLE_DEFS` — cade nel fallback `"sawtooth"` di `waveType()`.
5. `oscNFilterType` (per-oscillatore): lo stato viene letto e passato a `OscFX.setParam()`, ma quest'ultimo non ha un case `"filterType"` — no-op silenzioso. Nessun controllo UI lo espone, quindi non è raggiungibile dall'utente.
6. **LFO target "Filter" non funzionante** (vedi sezione 5) — nascosto in UI, diagnosi parziale già effettuata, causa esatta ancora da determinare.
