# Analisi statica — Bug Granular Freeze (nessun cambiamento udibile)

**Data:** 2026-07-13 · **File analizzato:** `src/engine/SynthEffects.js` (+ riferimenti in `AudioEngine.js`, `PerformanceMode.js`, `SynthPanel.jsx`, `SynthPresets.js`)
**Sintomo:** muovendo i knob MIX e FREEZE non si sente alcuna differenza, in nessuna combinazione.
**Vincolo:** solo analisi, nessuna modifica al codice.

---

## 1. Implementazione (SynthEffects.js righe 274-301)

Topologia costruita nel costruttore:

```
preFX ──→ granSend (gain=0) ──→ [4 × loop di delay sfasati] ──→ granWet (gain=0) ──→ granLimiter ──→ masterGain
```

Ogni loop `i` (tempi 0.08 / 0.13 / 0.19 / 0.27 s):

```
granSend → delay(d) → lowpass 2500Hz(lp) → feedbackGain(fb=0.55) → torna in d   (anello)
                d ──→ tapGain(g=0.18) ──→ granWet
```

- `granSend.gain` iniziale **0** (effetto muto finché applyState non lo alza) — riga 279
- `granWet.gain` iniziale **0** — riga 280
- `g` (tap di uscita per loop) **fisso 0.18**, mai toccato da applyState — riga 292 (commento: "era 0.25, abbassato")
- `lp` in loop a **2500 Hz** (commento: "era 6000") — riga 293
- `granLimiter`: compressor threshold −6dB, ratio 20 — righe 281-286

## 2. Collegamento nella catena — VERIFICATO OK

Tutte le connessioni sono fatte una volta sola nel costruttore (righe 294-301) e **non esistono
disconnect** su nessun nodo granular in tutto il file. `preFX` è il punto di send comune a tutti
gli FX (riga 99) e riceve segnale da `input → filter → eqLow → eqMid → eqHigh → preFX` (riga 101-106).
Il routing è identico per struttura a quello di Comb/BitCrusher/Wavefolder che funzionano.

**Conclusione: il nodo È collegato. Nessun bug di connect/disconnect.**

## 3. applyState() — VERIFICATO OK (i valori vengono applicati)

Righe 810-818, sezione **incondizionata** (nessuna guardia `*Cycle` — granular non è in `_cycleDefs`,
righe 485-511, quindi l'automazione ciclica non può sovrascriverlo):

```js
const granMix = clamp01(state.granularMix ?? 0);
const granRaw = clamp01(state.granularFreeze ?? 0.85);
const granFB  = 0.30 + granRaw * 0.42;          // range effettivo 0.30–0.72
ramp(this.granSend.gain, granMix);              // send  = mix
ramp(this.granWet.gain,  granMix * 0.5);        // wet   = mix/2
this._granLoops.forEach(l => ramp(l.fb.gain, granFB));
```

- Chiavi di stato corrette e coerenti con la UI: `SynthPanel.jsx:1816-1819` scrive `granularMix` /
  `granularFreeze`, `DEFAULTS` li definisce (`SynthPresets.js:71`). Nessun mismatch di nomi.
- `applyState` non ha early-return prima della riga 810 (solo `if (!this._built) return;` a riga 666).

**Conclusione: Mix e Freeze vengono letti e applicati ai nodi giusti. Nessun parametro "letto ma mai applicato".**

## 4. Causa più probabile del sintomo: effetto matematicamente quasi inudibile

Il bug non è di wiring né di applyState: è di **budget di gain**. Livello del primo echo rispetto
al dry (che resta sempre a piena ampiezza sul percorso parallelo):

```
echo = granSend(=mix) × g(0.18) × granWet(=mix × 0.5)
```

| granularMix | livello echo vs dry |
|---|---|
| 1.00 (massimo) | 0.18 × 0.5 = **0.09 → ≈ −21 dB** |
| 0.50 | 0.045 × 0.5 → ≈ −33 dB |
| 0.30 (preset tipici) | ≈ −37 dB |

- Un segnale a −21 dB **sotto il dry non attenuato**, per di più filtrato lowpass a 2500 Hz, è
  psicoacusticamente mascherato — sullo speaker di un telefono è di fatto inudibile. A mix
  parziale (i preset usano 0.3-0.7) si scende sotto −30 dB.
- Il knob **FREEZE** è compresso nel range feedback **0.30–0.72** (riga 815, commento "max 0.72,
  mai oltre"). Un vero freeze richiede fb ≈ 1.0: a 0.72, con il lowpass 2500 Hz dentro l'anello che
  attenua ulteriormente ad ogni giro, la coda muore in ~1-2 s. Girare il knob cambia solo la durata
  di una coda già sepolta a −21 dB → nessuna differenza percepibile.
- Nota storica (commenti righe 277, 291-293, 812-815): i valori originali erano fb=0.85, g=0.25,
  lp=6000 Hz. Le riduzioni anti-larsen successive (fb→0.55 default/0.72 max, g→0.18, lp→2500,
  wet dimezzato con `× 0.5`) hanno **cumulativamente neutralizzato l'effetto**. Ogni singola
  riduzione era plausibile; la combinazione lo rende inudibile.

Il `granLimiter` (threshold −6 dB) è irrilevante a questi livelli: il segnale non lo raggiunge mai.

## 5. Bug secondari trovati durante l'analisi (non causa del sintomo, ma da sistemare)

1. **`AudioEngine.setPerformanceMode` riga 319** — kill-switch ECO rotto:
   `this._fx?.setParam?.({ shimmerAmount: 0, granularMix: 0 })`.
   `SynthEffects` **non ha un metodo `setParam`** (l'unico `setParam(name, value)` del file, riga
   1074, appartiene alla classe `OscFX`). L'optional chaining `?.` fa fallire la chiamata in
   silenzio → in modalità ECO granular e shimmer NON vengono realmente azzerati. In più, anche se
   il metodo esistesse, la firma è `(name, value)` mentre qui viene passato un oggetto.
2. **`PerformanceMode.js` riga 21** — `STANDARD.disableEffects: ["granular"]` è configurazione
   aspirazionale mai letta (il commento alle righe 8-10 conferma che solo "phaser" è collegato).
   Non disattiva nulla, quindi non è la causa del sintomo — ma è fuorviante per chi legge.

## 6. Direzione di fix suggerita (NON applicata)

- Alzare il tap `g` per-loop (es. 0.35-0.4) e/o togliere il dimezzamento `granMix * 0.5` sul wet,
  compensando il rischio larsen con il limiter già presente (oggi di fatto inutilizzato).
- Estendere il range del FREEZE verso l'alto (es. 0.30–0.95): sotto 0.9 non esiste percezione di
  "freeze". Il lowpass in-loop a 2500 Hz già impedisce il larsen incontrollato ad alto feedback;
  eventualmente rialzarlo a 4-5 kHz per una texture meno ovattata.
- Sistemare il kill-switch ECO (punto 5.1) con una chiamata reale, es. un metodo dedicato in
  SynthEffects sul modello di `setPhaserBypassed`.
- Verifica consigliata su device via CDP: loggare `granSend.gain.value` / `granWet.gain.value`
  dopo il ramp per confermare che i valori arrivino (attesi: mix e mix/2), poi A/B con `g`
  temporaneamente a 0.5 per conferma acustica della diagnosi.
