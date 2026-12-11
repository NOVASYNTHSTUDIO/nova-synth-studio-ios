# NOVA — Stato sessione 2026-06-24

## File modificati

| File | Cosa è cambiato |
|---|---|
| `src/engine/SynthEffects.js` | Nuovi FX: Stereo Widener, Shimmer Reverb. Tweaks Leslie/Chorus. |
| `src/engine/MultiTrackRecorder.js` | `playAllSynced()`, bus vol/pan, setter mix in tempo reale |
| `src/engine/Sequencer.js` | Bank da 8 → 32, clamp aggiornati |
| `src/engine/DrumEngine.js` | `NUM_BANKS` da 16 → 32 |
| `src/engine/Exporter.js` | `fromMIDI()` restituisce array di bank invece di oggetto singolo |
| `src/panels/SequencerPanel.jsx` | `NUM_BANKS` 8 → 32, `handleImportMIDI` riscritta per multi-bank |
| `src/panels/RecorderPanel.jsx` | Stato registrazione da App, fase derivata, blocchi mixer VOL/PAN, unico PLAY |
| `src/App.jsx` | `isRecording`, `voiceAnalyser`, `handleRecStart`, `handleRecStop` |

---

## Valori attuali di tutti i parametri in SynthEffects.js

### Nodi — valori iniziali (costruttore)

| Nodo | Proprietà | Valore iniziale |
|---|---|---|
| `masterGain` | gain | 0.85 |
| `leslieTremGain` | gain | 1 |
| `leslieTremLFO` | frequency | 0 Hz |
| `leslieTremDepth` | gain | 0 |
| `leslieVibDelay` | delayTime | 0.02 s |
| `leslieVibLFO` | frequency | 0 Hz |
| `leslieVibDepth` | gain | 0 |
| `inputGain` | gain | 1 |
| `filterNode` | type / frequency / Q | lowpass / 18000 Hz / 0.1 |
| `eqLow` | type / frequency / gain | lowshelf / 250 Hz / 0 dB |
| `eqMid` | type / frequency / Q / gain | peaking / 1000 Hz / 1 / 0 dB |
| `eqHigh` | type / frequency / gain | highshelf / 4000 Hz / 0 dB |
| `preFX` | gain | 1 |
| `chorusDelay` | delayTime | 0.003 s |
| `chorusLFO` | frequency | 0.5 Hz |
| `chorusLFOG` | gain | 0.002 |
| `chorusSend` | gain | 0 |
| `chorusWet` | gain | 0 |
| `distInGain` | gain | 3 (pre-gain distorsione) |
| `distSend` | gain | 0 |
| `distWet` | gain | 0 |
| `echoDelay` | delayTime | 0.35 s |
| `echoFB` | gain | 0.35 |
| `echoSend` | gain | 0 |
| `echoWet` | gain | 0 |
| `multiSend` | gain | 0 |
| `multiWet` | gain | 0 |
| `taps[0..3]` | delayTime | 0.25 / 0.50 / 0.75 / 1.00 s |
| `tapGains[0..3]` | gain | 1 / 0.65 / 0.42 / 0.27 |
| `reverbSend` | gain | 0 |
| `reverbWet` | gain | 0 |
| `reverbPreDly` | delayTime | 0.02 s |
| `_combFBs[0..3]` | gain | 0.6 (tutti) |
| `combMix` | gain | 0.25 |
| `allpass[0]` | type / frequency / Q | allpass / 2400 Hz / 1 |
| `allpass[1]` | type / frequency / Q | allpass / 5800 Hz / 1 |
| `flangerDelay` | delayTime | 0.005 s |
| `flangerLFO` | frequency | 0.5 Hz |
| `flangerLFOG` | gain | 0.003 |
| `flangerFB` | gain | 0.6 |
| `flangerSend` | gain | 0 |
| `flangerWet` | gain | 0 |
| `stereoSend` | gain | 0 |
| `stereoWet` | gain | 0 |
| `stereoDelay` | delayTime | 0.00002 s (0.02 ms) |
| `stereoPanL` | pan | 0 |
| `stereoPanR` | pan | 0 |
| `shimmerSend` | gain | 0 |
| `shimmerWet` | gain | 0 |
| `shimmerFB` | gain | 0.4 (fisso) |
| `shimmerFilter` | type / frequency / gain | highshelf / 3000 Hz / +8 dB |
| `shimmerDly1` | delayTime | 0.1 s |
| `shimmerDly2` | delayTime | 0.15 s |

---

### `applyState()` — formule di calcolo per ogni FX

| FX | Parametro state | Formula applicata |
|---|---|---|
| Master | `volume` | `masterGain.gain = volume ?? 0.85` |
| Filter | `filterCutoff` | `freq = 30 × 700^cut`, clamp 20000 Hz |
| Filter | `filterResonance` | `Q = res × 22` |
| EQ | `eqLow/Mid/High` | `knobToDb(v)` → −12…+12 dB |
| Chorus | `chorus` | `chorusSend = chorusWet = chMix` |
| Chorus | `chorusRate` | `chorusLFO.frequency = rate` (assegnazione diretta) |
| Chorus | `chorusDepth` | `chorusLFOG.gain = depth × 0.005` |
| Distortion | `distortionMix` | `distSend = dMix`, `distWet = dMix × 0.7` |
| Distortion | `distortionDrive` | `distInGain.gain = 1 + drive × 8` |
| Echo | `delayMix` | `echoSend = echoWet = dlyMix` |
| Echo | `delayTime` | `echoDelay.delayTime = delayTime ?? 0.35` (TC 0.05) |
| Echo | `delayFeedback` | `echoFB.gain = min(fb, 0.92)` |
| Multi-tap | `multiTapMix` | `multiSend = mtMix`, `multiWet = mtMix × 0.5` |
| Multi-tap | `multiTapBPM` | `tapDelay[i] = (60/BPM) × (i+1)` |
| Multi-tap | `multiTapTaps` | `tapGains[i] = 0.65^i se i < active, else 0` |
| Reverb | `reverbMix` | `reverbSend = rvMix`, `reverbWet = rvMix × 0.6` |
| Reverb | `reverbDecay` | `combFB = fbBase + decay×(0.95−fbBase)` (plate: fbBase=0.62, bigplate: 0.82) |
| Reverb | `reverbPreDelay` | `reverbPreDly.delayTime = preDelay ?? 0.02` (TC 0.05) |
| Flanger | `flangerMix` | `flangerSend = flangerWet = flMix`, `flangerFB = flMix × 0.65` |
| Flanger | `flangerRate` | `flangerLFO.frequency = rate` (assegnazione diretta) |
| Flanger | `flangerDepth` | `flangerLFOG.gain = depth × 0.004` |
| Leslie | `leslieMode` | vedi sezione dedicata sotto |
| Stereo Widener | `stereoWidth` | `stereoSend = stereoWet = w`, `panL = −w`, `panR = +w` |
| Shimmer | `shimmerAmount` | `shimmerSend = sh`, `shimmerWet = sh × 0.5` |

---

### `_applyLeslie(mode)` — valori per modo

| Proprietà | OFF (0) | SLOW (1) | FAST (2) |
|---|---|---|---|
| `targetRate` (Hz) | 0 | 0.85 | 6.0 |
| `targetDepth` | 0 | 0.18 | 0.28 |
| `rampTC` (s) | 2.5 | 2.5 | 0.8 |
| `leslieVibDepth` multiplier | — | `depth × 0.004` | `depth × 0.004` |
| `leslieTremGain` bias | 1.0 | 0.72 | 0.72 |
| vibLFO frequency | `rate × 1.03` | 0.8755 Hz | 6.18 Hz |
| `depthTC` | 0.4 | 0.4 | 0.4 |
| bias rampTC | 0.8 | 0.8 | 0.8 |

---

### Costanti architetturali cambiate oggi

| Costante | File | Valore precedente | Valore attuale |
|---|---|---|---|
| `NUM_BANKS` (melodic) | `Sequencer.js` | 8 | 32 |
| `NUM_BANKS` (drum) | `DrumEngine.js` | 16 | 32 |
| `NUM_BANKS` (UI) | `SequencerPanel.jsx` | 8 | 32 |
| clamp `setActiveSynthBank` | `Sequencer.js` | `min(7,…)` | `min(31,…)` |
| clamp `setSongSlots synthBank` | `Sequencer.js` | `min(7,…)` | `min(31,…)` |
| clamp `setSongSlots drumBank` | `Sequencer.js` | `min(7,…)` | `min(31,…)` |
