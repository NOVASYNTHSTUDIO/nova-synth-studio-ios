# PHASER — Diagnosi CONCLUSA (sessione 2026-07-10, sera)

## Risoluzione: erano DUE bug sovrapposti, entrambi corretti

### Bug 1 (motore, storico): loop di feedback senza DelayNode — GIÀ CORRETTO
`SynthEffects.js` chiudeva il ciclo `phaserInput → 6 allpass → phaserFB → phaserInput`
senza DelayNode; la spec Web Audio muta l'intero ciclo (conta la topologia, non il
gain). Fix: `phaserFB → phaserFBDelay (DelayNode 3ms) → phaserInput`. Confermato
offline (harness `node-web-audio-api`: diff wet 0% → 98.6%) **e ora anche su
device** (vedi sotto).

### Bug 2 (UI, causa del "muto su device"): knob MIX fuori schermo
La riga del pannello PHASER ha **6 knob** (MIX, RATE, DEPTH, FEEDBACK, MIX CYCLE,
RATE CYCLE) da 52px + gap 12 = **372px**, in un contenitore da **~258px** sui
telefoni con viewport 320 CSS px. Con `justifyContent:"center"` e senza wrap,
l'overflow è simmetrico: **MIX finiva a x=-64..0 (invisibile e intoccabile)** e
RATE CYCLE a x=316..380 (4px visibili). Misurato via CDP sul device reale.

Conseguenza: l'utente "alzava il mix" ma stava muovendo RATE (il primo knob
visibile). `state.phaserMix` restava 0 → `sendGain=wetGain=0` → silenzio,
**coerente e corretto** da parte del motore. I log `[PHASER]` (~400 righe di
sessione reale) mostravano depth/rate/feedback che cambiavano e `mix=0` fisso:
questa era la firma del bug.

**Fix applicato** (`SynthPanel.jsx`, riga knob Phaser): `flexWrap:"wrap"` →
2 file da 3 knob, tutti visibili e raggiungibili. Le altre righe FX hanno max
4 knob (244px) ed entrano nei 258px: nessun altro pannello affetto.

## Verifiche fatte su device (Android, build release, CDP via
`webContentsDebuggingEnabled` temporaneo — flag già rimosso)

1. **Perf mode**: `localStorage["nova_performance_mode"] = "PRO"`, `bypassed=false`
   → il bypass ECO non c'entrava.
2. **Audio test live** (gain forzati a 1 via CDP, 2 note suonate, AnalyserNode
   sul ramo wet): input RMS stabile ~0.25, **wet RMS 0.20–0.51 oscillante con
   l'LFO** → il phaser SUONA sul device. Niente problema "frequenze negative"
   WebView: ipotesi scartata, nessun workaround necessario.
3. **Dopo il fix layout**: DOM check (MIX a x=50, tutto on-screen), drag reale
   del knob MIX → `mix` 0→1.00 e `sendGain/wetGain` che seguono (0.044→0.678→1).
   Catena UI→stato→motore→gain integra.

## Pulizia fatta
- Rimosso `console.log` diagnostico `[PHASER]` da `SynthEffects.applyState`.
- Rimossa esposizione debug `window.__novaAudio/__novaFx` da `AudioEngine.js`.
- Rimosso `webContentsDebuggingEnabled` da `capacitor.config.json`.
- versionCode → 33 (build finale con fix).

## Issue APERTE (separate dal Phaser)
- **Leslie-live vs applyState**: qualsiasi knob riapplica `state.leslieMode` del
  preset, spegnendo il Leslie acceso coi pulsanti LIVE (che non scrivono nel
  preset). NON toccare `LeslieEngine.js` (dual-rotor): richiesta esplicita.
- Nota operativa: il service worker (Workbox) serve il bundle precedente al primo
  avvio dopo un `install -r` → per vedere subito una nuova build, chiudere e
  riaprire l'app una seconda volta.
