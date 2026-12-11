# PERFORMANCE AUDIT — NOVA Synth

**Analisi diagnostica del crackle/glitch audio su hardware di fascia bassa**
Target di riferimento: Oppo A77 5G — MediaTek Helio G37, 6GB RAM, Android WebView

Data audit: 2026-07-07
Metodo: analisi statica del codice sorgente (nessuna build, nessuna modifica, nessun profiling live sul dispositivo — vedi [Limiti del metodo](#0-limiti-del-metodo))
Punto di partenza confermato dall'utente: il crackle è presente **fin dal primo commit (`a3cc19c`)** → è strutturale, non una regressione introdotta di recente.

---

## Indice

0. [Limiti del metodo](#0-limiti-del-metodo)
1. [Riepilogo per chi non programma](#1-riepilogo-per-chi-non-programma)
2. [Censimento del grafo audio](#2-censimento-del-grafo-audio)
3. [Costo per-nota (SynthEngine.noteOn)](#3-costo-per-nota-synthenginenoteon)
4. [Catena effetti master](#4-catena-effetti-master)
5. [Scheduling e timing](#5-scheduling-e-timing)
6. [AudioContext e configurazione Capacitor/WebView](#6-audiocontext-e-configurazione-capacitorwebview)
7. [Carico sul main thread](#7-carico-sul-main-thread)
8. [Memoria e Garbage Collection](#8-memoria-e-garbage-collection)
9. [Confronto con le best practice Web Audio](#9-confronto-con-le-best-practice-web-audio)
10. [Piano di ottimizzazione](#10-piano-di-ottimizzazione)

---

## 0. Limiti del metodo

Questa analisi è stata condotta **solo leggendo il codice sorgente**, senza eseguire build, senza modificare file, e senza un profiler collegato al dispositivo reale (vincolo esplicito della missione). Questo significa:

- Tutti i conteggi di nodi audio, timer e listener sono **verificati riga per riga nel codice** (non stimati a occhio), ma la loro **traduzione in "quanto CPU consumano davvero" sul MediaTek Helio G37 non è misurata**, solo dedotta da come funziona il Web Audio API in generale.
- Non è stato possibile catturare una traccia Chrome DevTools Performance dal dispositivo reale, né un profilo `chrome://tracing`, né i contatori `AudioContext.baseLatency`/`outputLatency` a runtime.
- Non è stato possibile verificare se il MediaTek Helio G37 assegna il rendering Web Audio a un thread ad alta priorità nel WebView di sistema (dipende dalla build Android/Chromium del device, non dal codice NOVA).
- Le sezioni seguenti sono quindi una **mappa esatta di dove il codice fa più lavoro del necessario**, non una misura di "quanti millisecondi" ogni problema costa. Il piano d'azione finale è ordinato per plausibilità d'impatto secondo le best practice Web Audio standard, non per dati di profiling.

---

## 1. Riepilogo per chi non programma

NOVA è un sintetizzatore che, dietro le quinte, costruisce un "impianto audio virtuale" fatto di decine di componenti digitali (oscillatori, filtri, effetti) collegati tra loro come cavi in uno studio di registrazione. Il problema del crackle non ha **una causa sola**: sono più abitudini di progettazione, tutte ragionevoli singolarmente, che sommate diventano troppo pesanti per un telefono economico.

In breve, i 4 problemi più importanti trovati:

1. **L'app accende un "impianto audio" enorme fin dal primo tocco, anche se non suoni niente.** Il motore di sintesi principale e i 4 motori delle tracce del sequencer (usati solo se apri quella sezione) partono TUTTI insieme al primo avvio e restano accesi per sempre. Contiamo **44 oscillatori che girano in continuazione**, giorno e notte, anche a schermo fermo e in silenzio — un po' come tenere accesi 44 piccoli motorini che vibrano sempre, anche col motore dell'auto spento.

2. **Gli effetti "spenti" non sono davvero spenti.** Riverbero, coro, granular freeze, phaser, e una ventina di altri effetti sono sempre collegati e sempre in funzione, anche quando la manopola è a zero — semplicemente il loro output viene silenziato all'ultimo passaggio. È come lasciare accesi tutti gli elettrodomestici di casa e spegnere solo la spina della corrente in uscita: consumano lo stesso.

3. **Ogni nota che suoni crea e distrugge decine di componenti da zero.** Non c'è un "magazzino" di voci pronte da riusare: ogni volta che premi un tasto, l'app costruisce oscillatori e inviluppi nuovi di zecca, e quando la nota finisce li butta via. Su un telefono potente non si nota, su un telefono debole questo "crea-e-butta-via" continuo costringe il sistema a fermarsi ogni tanto per fare pulizia (la "garbage collection"), ed è in quei momenti che si sente il crick-crack.

4. **La schermata si ridisegna troppo spesso mentre suoni.** Quando il sequencer suona, l'interfaccia grafica si aggiorna fino a 40 volte al secondo per illuminare il passo attivo — e lo fa ridisegnando un pannello enorme (quasi 2000 righe di interfaccia) invece di aggiornare solo il puntino che si accende. Questo lavoro extra sulla parte "grafica" del telefono ruba tempo alla parte "audio", che su un telefono debole non ha margine da perdere.

La buona notizia: **nessuno di questi problemi richiede di riscrivere il sintetizzatore da zero.** Il capitolo finale ([Piano di ottimizzazione](#10-piano-di-ottimizzazione)) elenca interventi concreti, a partire da alcuni "quick win" (poche righe, rischio bassissimo, effetto potenzialmente grande) fino a interventi più profondi da valutare con calma.

---

## 2. Censimento del grafo audio

### 2.1 Chi crea cosa, e quando

| Componente | Istanze create | Quando | Nodi always-on per istanza | Oscillatori/ConstantSource always-on |
|---|---|---|---|---|
| `SynthEngine` (synth principale) | 1 | al primo touch (`initEngines`) | ~34 | 6 |
| `SynthEngine` (traccia sequencer ×4) | **4** | al primo touch, **insieme** al synth principale — non quando si apre il tab SEQ | ~34 ciascuno | 6 ciascuno |
| `SynthEffects` (FX master synth) | 1 | al primo touch | ~148 | 10 |
| `LeslieEngine` ("Phasing", sempre nel percorso finale) | 1 | al primo touch | ~16 | 4 |
| `DrumEngine` (voci drum, no oscillatori permanenti) | 1 | al primo touch | ~13 | 0 |
| FX drum (`_buildDrumFx` in `AudioEngine.js`) | 1 | al primo touch | ~14 | 0 |
| `VocoderEngine` (nessuna UI ancora, grafo costruito ma scollegato) | 1 | al primo touch | ~67 | 0 |
| `AnalyserNode` | 1 | al primo touch | 1 | 0 |

**Totale nodi permanenti nel grafo appena l'utente tocca un tasto per la prima volta, prima ancora di suonare una nota:**
circa **430 nodi Web Audio**, di cui **44 sono oscillatori/ConstantSource che girano ininterrottamente** dal primo tocco alla chiusura dell'app (mai fermati, mai messi in pausa — vedi `SynthEngine.js` costruttore, `SynthEffects.js:_buildChain`, `LeslieEngine.js` costruttore).

Questo è il dato più importante dell'intero audit: **il costo non dipende da quante note suoni**. Esiste già, fisso, dal primo secondo.

### 2.2 Perché 4 SynthEngine "fantasma"

`AudioEngine.init()` (righe 95-112) crea le 4 SynthEngine delle tracce sequencer in un loop, **sempre**, indipendentemente dal fatto che l'utente apra mai il tab SEQ:

```js
for (let i = 0; i < 4; i++) {
  const gain = this._ctx.createGain();
  const pan  = this._ctx.createStereoPanner();
  gain.connect(pan); pan.connect(this._fx.inputNode);
  const synth = new SynthEngine(this._ctx, gain);   // ← altri ~34 nodi, altri 6 oscillatori
  ...
}
```

Ogni `SynthEngine`, anche a riposo, porta con sé (dal suo stesso costruttore):
- `pitchBendSrc` (ConstantSource, avviato)
- `lfoOsc` + `lfoSHSrc` (Oscillator + ConstantSource, avviati)
- 3× `OscFX` (uno per OSC1/2/3), ciascuno con un proprio `chorusLFO` (Oscillator, avviato) + filtro + waveshaper + 2 delay + gain vari

Quindi **avere la feature "4 tracce sequencer" costa 24 oscillatori always-on e ~136 nodi permanenti**, anche per un utente che userà NOVA solo come tastiera dal vivo e non aprirà mai il sequencer.

### 2.3 Diagramma testuale della catena master

```
SynthEngine (synth principale)
  OSC1 → OscFX ─┐
  OSC2 → OscFX ─┼→ panner → SynthEffects.inputGain
  OSC3 → OscFX ─┘

SynthEngine (traccia 1..4)
  OSC1/2/3 → OscFX → panner → trackGain[i] → trackPan[i] ─┐
                                                             ├→ SynthEffects.inputGain
                                                (×4 tracce) ─┘

SynthEffects.inputGain
  → filterNode (lowpass) → eqLow → eqMid → eqHigh → preFX
       │
       ├─ softSat (SEMPRE in linea, dry path) → leslieTremGain → leslieVibDelay → masterGain
       ├─ chorus        (send/wet, sempre connesso)     ─┐
       ├─ distortion    (send/wet, sempre connesso)      │
       ├─ echo/delay    (send/wet, sempre connesso)      │
       ├─ multi-tap ×4  (send/wet, sempre connesso)      │
       ├─ plate reverb  (4 comb + 2 allpass, sempre conn)│
       ├─ flanger       (send/wet, sempre connesso)      ├→ masterGain
       ├─ stereo widener(send/wet, sempre connesso)      │
       ├─ shimmer reverb(3 delay + limiter, sempre conn) │
       ├─ ring modulator(send/wet, sempre connesso)      │
       ├─ wavefolder    (send/wet, sempre connesso)      │
       ├─ granular freeze (4 loop FB, sempre connesso)   │
       ├─ comb filter   (send/wet, sempre connesso)      │
       ├─ pitch shifter (2 delay, sempre connesso)       │
       ├─ bit crusher   (send/wet, sempre connesso)      │
       ├─ auto-pan      (send/wet, sempre connesso)      │
       ├─ formant filter(3 bandpass, sempre connesso)    │
       ├─ frequency shifter (4 allpass + 2 osc, sempre)  │
       └─ phaser        (6 allpass, sempre connesso)    ─┘

masterGain → LeslieEngine.inputNode
  → crossover (4 biquad) → ramo HORN (delay+pan+2 LFO) ─┐
                          → ramo DRUM (delay+pan+2 LFO) ─┴→ outputNode
  → AnalyserNode → ctx.destination

DrumEngine (12 voci sintetizzate, nodi creati per-hit)
  → drumGain[id] → masterGain (drum) → AudioEngine._buildDrumFx (reverb leggero fisso)
  → LeslieEngine.inputNode (STESSO Leslie del synth — i drum passano da lì anche loro)

VocoderEngine (costruito ma non collegato finché non attivato da codice — nessuna UI)
```

**Osservazione chiave:** ogni singolo ramo con l'etichetta "sempre connesso" nella catena `SynthEffects` gira per ogni singolo sample audio prodotto, **indipendentemente dal fatto che il relativo mix sia a 0**. Approfondito al [capitolo 4](#4-catena-effetti-master).

### 2.4 Scenario peggiore realistico

Ipotesi: 8 voci sul synth principale (`MAX_VOICES = 8`, `SynthEngine.js:62`, valore hardcoded — vedi [5.3](#53-il-performance-mode-attuale-non-fa-quasi-nulla)), 4 tracce sequencer ciascuna potenzialmente fino a 8 voci proprie (stesso hardcap, ogni traccia ha il proprio `SynthEngine` indipendente), drum in pattern veloce, tutti gli FX master "accesi":

| Sorgente | Nodi per singola unità (preset più pesante) | Moltiplicatore | Totale |
|---|---|---|---|
| Voce synth principale (OSC1+FM+OSC3+SUB+noise) | ~18 nodi + 1 buffer noise da 2s | ×8 | 144 nodi + 8 buffer |
| Voce per traccia sequencer | ~18 nodi | fino a ×32 (4 tracce × 8 voci) | fino a 576 nodi |
| Hit CYMBAL (il drum più pesante: 6 osc+6 filtro+6 env+noise) | 21 nodi | ogni colpo, ripetuto ad ogni step con hi-hat/cymbal | variabile, potenzialmente decine/sec |
| Grafo permanente (§2.1) | — | — | ~430 nodi fissi |

Nel caso limite (poco realistico ma tecnicamente raggiungibile: accordo pieno su 4 tracce + synth + batteria veloce) si superano **facilmente i 1000 nodi Web Audio attivi simultaneamente**, sommati a 44 oscillatori always-on e a decine di creazioni/distruzioni di nodi al secondo. Anche uno scenario "normale" da performance live (poche note, drum a 120bpm) mantiene comunque il pavimento fisso di ~430 nodi / 44 oscillatori, che è già di per sé il problema strutturale principale su hardware debole.

---

## 3. Costo per-nota (SynthEngine.noteOn)

### 3.1 Preset più leggero (solo OSC1, niente FM/OSC2/OSC3/SUB/noise)

Da `SynthEngine.js:155-420`, per una singola `noteOn`:

- 1 `AudioOscillatorNode` (OSC1)
- 1 `GainNode` (ampMul dell'oscillatore, dentro `mkOsc`)
- 1 `GainNode` (inviluppo ADSR, dentro `mkEnv`)
- Chiamate di scheduling: `gain.setValueAtTime` ×1, `gain.linearRampToValueAtTime` ×2-4 (attack/hold/decay/decay2), `osc.frequency.setValueAtTime`/`exponentialRampToValueAtTime` se c'è portamento
- **Totale: 3 nodi, ~4-6 chiamate di scheduling**

### 3.2 Preset più pesante (FM attivo + OSC2 audibile + OSC3 + SUB + noise)

- OSC1 (carrier): osc + ampGain + envGain = 3 nodi
- Percorso FM: modOsc + feedGain (se `fmFeedback>0`) + fmDepthGain = fino a 3 nodi, + inviluppo OSC2 audibile (ampGain+envGain) = 2 nodi → fino a 5 nodi
- OSC3: osc + ampGain + envGain = 3 nodi
- SUB: osc + ampGain + envGain = 3 nodi
- NOISE (`noiseMix > 0`): `BufferSource` + `BiquadFilter` (bandpass) + `envGain` + `noiseGain` = 4 nodi, **più la generazione di un `AudioBuffer` nuovo di 2 secondi** (vedi [8.1](#81-il-problema-più-costoso-buffer-di-rumore-rigenerato-ad-ogni-nota))
- **Totale: fino a ~18 nodi e 15-20+ chiamate di scheduling per una singola nota**, ripetuto per ognuna delle 8 voci disponibili.

### 3.3 Voice pooling: **ASSENTE — punto critico confermato**

`SynthEngine._getFreeVoice()` (righe 127-132) trova uno "slot" voce libero (oggetto di stato: `{index, midiNote, active, startTime, envs, oscs}`), ma **quello slot non contiene nodi audio riutilizzabili** — è solo un segnaposto. Ad ogni `noteOn`, `mkOsc()` e `mkEnv()` chiamano sempre `A.createOscillator()` / `A.createGain()` da zero (righe 243, 256, 268, 290, 305, 316, 337, 391, 395, 400, e fallback riga 412). Alla fine della nota, `_killOscs()` (righe 145-153) chiama `.stop()` + `.disconnect()` su tutto, e i nodi diventano garbage da raccogliere.

Questo è l'opposto del **voice pooling** (pattern standard: N catene di nodi pre-costruite e mai distrutte, riusate a turno, dove `noteOn` si limita a riprogrammare `frequency`/`gain` sui nodi esistenti). L'assenza di pooling è il secondo problema strutturale più importante dell'audit, insieme al grafo always-on del capitolo 2.

---

## 4. Catena effetti master

### 4.1 Vero bypass vs bypass finto

**Nessuno** dei ~20 effetti in `SynthEffects.js` viene mai scollegato (`.disconnect()`) quando il mix è a zero. Il pattern universale nel file è: `send.gain = mix` e `wet.gain = mix`, entrambi rampati verso 0 — ma i nodi `send`→(catena DSP)→`wet` restano **fisicamente connessi e continuano a processare audio silenzioso**. Un vero bypass richiederebbe scollegare `preFX` dal `send` dell'effetto quando `mix === 0` e ricollegarlo solo quando serve.

### 4.2 Tabella completa — costo CPU stimato per tipo di DSP

| Effetto | Sempre connesso? | Nodi | Oscillatori propri | Costo CPU stimato | Note |
|---|---|---|---|---|---|
| Soft Saturation | ✅ sempre nel dry path (non è nemmeno un "send", è in serie) | 3 | 0 | Basso (waveshaper 4x oversample) | Non ha nemmeno un knob per bypassarlo davvero: è sempre nel percorso principale |
| Filtro + EQ 3 bande | ✅ | 5 | 0 | Basso (biquad) | Necessario, non ottimizzabile senza perdere la funzione |
| Chorus | ✅ | 4 + 1 LFO | 1 | Basso | |
| Distortion | ✅ | 4 | 0 | Basso-medio (waveshaper 4x) | |
| Echo/Delay | ✅ | 4 | 0 | Basso | |
| Multi-tap Delay ×4 | ✅ | 10 | 0 | Medio (4 delay paralleli sempre attivi) | |
| **Plate Reverb** | ✅ | 15 | 0 | **Alto** (4 comb + 2 allpass in feedback, sempre a regime) | Uno dei più pesanti anche a mix=0 |
| Flanger | ✅ | 5 + 1 LFO | 1 | Basso-medio | |
| Stereo Widener | ✅ | 5 | 0 | Basso | |
| **Shimmer Reverb** | ✅ | 7 | 0 | **Alto** (3 delay + `DynamicsCompressor`, il compressore è tra i nodi più costosi del Web Audio API) | |
| Ring Modulator | ✅ | 3 + 1 LFO | 1 | Basso | |
| Wavefolder | ✅ | 4 | 0 | Basso-medio (waveshaper 4x) | |
| **Granular Freeze** | ✅ | 19 | 0 | **Molto alto** (4 loop di feedback indipendenti + `DynamicsCompressor` limiter) | Il più pesante dell'intera catena, sempre attivo anche silenzioso |
| Comb Filter | ✅ | 4 | 0 | Basso | |
| Pitch Shifter | ✅ | 6 | 0 | Basso (ma **anche un `setInterval(16ms)` sempre attivo quando shift≠0** — vedi §5) | |
| Bit Crusher | ✅ | 3 | 0 | Basso (waveshaper senza oversample) | |
| Auto-Pan | ✅ | 4 + 1 LFO | 1 | Basso | |
| Formant Filter | ✅ | 8 | 0 | Basso-medio (3 bandpass paralleli) | |
| Frequency Shifter | ✅ | 8 + 2 osc | 2 | Medio (4 allpass in cascata + 2 oscillatori in quadratura) | |
| **Phaser** | ✅ | 10 + 1 LFO | 1 | **Alto** (6 allpass in cascata + feedback loop, sempre a regime) | |
| Tremolo | ✅ | 1 + 1 LFO (=masterGain stesso) | 1 | Trascurabile | |
| **Leslie/Phasing** (fuori da SynthEffects, ma nel percorso finale di TUTTO — synth e drum) | ✅ sempre, anche a `leslieMode=0` | 16 | 4 | **Alto** (crossover 4 biquad + 2 rami delay/pan modulati, sempre nel segnale anche a OFF) | A "OFF" i LFO restano a rate 0, ma il segnale passa comunque per crossover + delay + panner |

**I 4 effetti più costosi (Plate Reverb, Shimmer Reverb, Granular Freeze, Phaser) sono responsabili della maggior parte del costo CPU fisso della catena — e sono sempre attivi indipendentemente dal preset caricato.** Un preset "pianoforte pulito, niente FX" paga esattamente lo stesso costo di CPU per questi nodi di un preset "pad ambient con tutto acceso".

### 4.3 Automazione ciclica sempre in esecuzione

`SynthEffects._cycleTimer = setInterval(() => this._tickCycles(), 30)` (riga 503) gira **ogni 30ms per tutta la vita dell'app**, valutando 8 parametri ciclabili ad ogni tick — costo per singolo tick basso, ma è un ulteriore timer JS che compete con lo scheduler del sequencer sul main thread, aggiunto al carico generale.

---

## 5. Scheduling e timing

### 5.1 Sequencer — corretto dopo il fix look-ahead recente

Il fix applicato in sessione precedente (`Sequencer._fireStep` con `startTime`/`stopTime` assoluti passati a `trackNoteOn`/`trackNoteOff`) resta intatto e non è stato toccato in questo audit, come richiesto. Lo scheduler resta un pattern look-ahead standard (`LOOKAHEAD_MS=25`, `SCHEDULE_AHEAD=0.1`).

### 5.2 Arpeggiator — **ancora schedulazione naive a `setTimeout`**

`Arpeggiator.js` (`_tick()`, righe 106-148) **non** usa il clock dell'`AudioContext`: incatena `setTimeout` reali (wall-clock) per passare da uno step all'altro (`this._timer = setTimeout(() => { ...; this._tick(); }, stepDuration)`), e schedula il note-off con un altro `setTimeout` separato (`noteDuration`). Ogni tick chiama `AudioEngine.noteOn`/`noteOff` in tempo reale, cioè **senza mai passare un `startTime` esplicito** (`AudioEngine.js:178`: `this._synth?.noteOn(midi, state, safeVelocity)` — nessun quarto argomento, quindi `SynthEngine.noteOn` userà il default `this.ctx.currentTime` nel momento esatto in cui il timer JS scatta).

Questo significa che l'arpeggiatore **eredita esattamente lo stesso problema che il Sequencer aveva prima del fix look-ahead**: se il main thread è occupato (es. da un re-render pesante, vedi §7), il timer dell'arpeggiatore arriva in ritardo e la nota parte visibilmente/udibilmente fuori tempo, con costruzione nodi Web Audio (niente pooling, §3.3) che avviene nello stesso istante di stress del thread principale — un secondo, indipendente punto di innesco per il crackle, non coperto dal fix precedente.

### 5.3 DrumEngine — cleanup basato su wall-clock, non su AudioContext time

`DrumEngine._env()` (riga 264) programma il disconnect del nodo con:
```js
setTimeout(() => { try { g.disconnect(); } catch(e) {} }, (attack + decay + 0.1) * 1000);
```
Questo timer parte dal momento **reale** in cui `_env()` viene chiamata (cioè quando `Sequencer._fireStep()` esegue, ora **sincrono** dentro il ciclo di schedulazione look-ahead), non dal tempo audio `t` a cui il colpo è effettivamente programmato. Dato che `_fireStep` può programmare un colpo fino a `SCHEDULE_AHEAD = 0.1s` (100ms) **nel futuro**, il margine di sicurezza di `+0.1s` nel calcolo del timeout normalmente copre questo scarto — ma è un margine implicito, mai stato pensato per convivere col nuovo scheduling sincrono, e in casi limite (BPM molto alto, decay molto corti) il disconnect potrebbe arrivare più vicino alla fine reale del suono di quanto pensato originariamente. Non è la causa primaria del crackle, ma è un effetto collaterale non documentato dell'interazione tra il fix Sequencer e DrumEngine, degno di test mirato.

### 5.4 Altri timer sempre attivi indipendenti dall'audio in corso

| Timer | File | Intervallo | Sempre attivo? |
|---|---|---|---|
| `_cycleTimer` (automazione FX ciclica) | `SynthEffects.js:503` | 30ms | Sì, per tutta la vita di `SynthEffects` |
| `_pitchTimer` (pitch shifter) | `SynthEffects.js:612` | 16ms | Solo quando `pitchShift ≠ 0`, ma nessun limite su quante volte può essere riavviato |
| `_shTimer` (LFO Sample & Hold) | `SynthEngine.js:521` | dipende da `lfoRate` (min 8ms) | Solo quando `lfoWave === "S&H"`, ×5 istanze SynthEngine indipendenti se attivo su più tracce |
| `_schedule` (Sequencer, look-ahead) | `Sequencer.js:239` | 25ms | Solo durante playback |
| `_tick`/timer step (Arpeggiator) | `Arpeggiator.js:142` | variabile (BPM/rate) | Solo con arp attivo |
| MotionPad poll | `MotionPad.js:250` | vedi §7.3 | Sempre montato quando tab è SYNTH o SEQ |

Nessuno di questi, singolarmente, è "pesante" — ma sono tutti timer JavaScript indipendenti in esecuzione sullo stesso event loop del main thread che deve anche gestire React, tocco schermo, e la costruzione/distruzione di nodi audio per ogni nota. Su un SoC debole a 8 core Cortex-A53 (Helio G37, nessun core "big"), la somma di questi micro-interruzioni frequenti è un fattore di contesa reale.

---

## 6. AudioContext e configurazione Capacitor/WebView

### 6.1 `latencyHint` non specificato — probabile causa diretta

```js
// AudioEngine.js:41
this._ctx = new (window.AudioContext || window.webkitAudioContext)();
```

Nessuna opzione passata al costruttore. Per specifica Web Audio, questo equivale a `latencyHint: "interactive"` di default — che richiede al sistema operativo/hardware **il buffer più piccolo possibile**, per minimizzare la latenza da tocco a suono. È la scelta giusta per una tastiera reattiva su hardware potente, mà è **la scelta più rischiosa per il crackle su un SoC debole**: un buffer piccolo lascia pochissimo margine di tempo al sistema per completare ogni blocco audio prima che serva il prossimo, e se in quel margine c'è un re-render React o una creazione di nodi (vedi §3, §7), il buffer "salta" → click/crackle udibile.

Questo è probabilmente **il singolo intervento a rapporto costo/beneficio più alto di tutto l'audit**: un solo parametro, nessuna modifica architetturale, e agisce esattamente sul sintomo riportato dall'utente.

### 6.2 `sampleRate` — corretto, nessun intervento necessario

Non viene forzato un `sampleRate` esplicito: l'`AudioContext` usa il sample rate nativo del dispositivo, che è la scelta giusta (forzare un sample rate diverso da quello nativo obbliga il sistema a un resampling continuo, ulteriore costo CPU). Nessun problema qui.

### 6.3 `capacitor.config.json` — nessuna configurazione audio-specifica

```json
{
  "appId": "com.vibraniam.novasynth",
  "appName": "NOVA Synth",
  "webDir": "dist",
  "android": { "backgroundColor": "#111114" },
  "plugins": { "SplashScreen": { "launchShowDuration": 0 } }
}
```

Non c'è alcun flag relativo a `androidScheme`, `webContentsDebuggingEnabled`, o tuning del WebView. `AndroidManifest.xml` non specifica `android:hardwareAccelerated` (di default `true` su Android moderno, quindi non è un problema) e non ha altre ottimizzazioni WebView-specifiche. Non essendoci nulla di esplicitamente sbagliato qui, questa non è una causa primaria — ma è anche un'area dove non è stato fatto nulla per aiutare hardware debole (es. nessun controllo su `chrome://flags`-equivalenti lato Capacitor per forzare compositing ottimizzato).

### 6.4 Il Performance Mode attuale non fa quasi nulla

Verifica incrociata con `PerformanceMode.js` e i chiamanti:

```js
// AudioEngine.js:256-265
setPerformanceMode(level) {
  ...
  this._synth?.setMaxVoices?.(config.maxVoices);   // ← setMaxVoices NON ESISTE su SynthEngine: no-op silenzioso
  if (level === "ECO") {
    this._fx?.setParam?.({ shimmerAmount: 0, granularMix: 0 });  // ← SynthEffects NON ha un metodo setParam: no-op silenzioso
  }
}
```

- `SynthEngine` **non definisce mai** `setMaxVoices` → la chiamata con `?.()` è un no-op silenzioso. Il numero di voci resta fisso a `MAX_VOICES = 8` (costante hardcoded, `SynthEngine.js:62`) **in tutte le modalità**, ECO incluso.
- `SynthEffects` **non ha un metodo `setParam`** (esiste solo su `OscFX`, altra classe, con firma incompatibile) → altro no-op silenzioso.
- `PERFORMANCE_LEVELS[level].sampleRate` e `.bufferSize` (definiti in `PerformanceMode.js:6,16,26`) **non vengono mai letti da nessuna parte del codice** — sono dati morti, mai passati al costruttore di `AudioContext`.
- `disableEffects` (array per-livello) **non viene mai letto** da nessun'altra parte del codice oltre alla sua definizione.

**Conclusione verificata: cambiare ECO/STANDARD/PRO oggi non modifica in alcun modo il comportamento del motore audio.** L'unico effetto reale rimasto (dopo il rollback di sessione) è puramente estetico (colore/etichetta nell'header). Questo spiega perché il crackle non cambia sostanzialmente cambiando modalità: **non c'è nulla, oggi, che la modalità ECO stia effettivamente riducendo lato audio.**

---

## 7. Carico sul main thread

### 7.1 `Knob.jsx` — un listener globale per ogni manopola, sempre attivo

```js
// Knob.jsx:22-41
useEffect(() => {
  const move = (e) => {
    if (!drag.current) return;   // early-return, ma la funzione VIENE COMUNQUE CHIAMATA
    ...
  };
  window.addEventListener("mousemove", move);
  window.addEventListener("touchmove", move, { passive: false });
  ...
}, []);
```

Ogni singola istanza di `Knob` registra il proprio listener su `window`, per tutta la durata del montaggio del componente — **non solo mentre viene trascinata**. `SynthPanel.jsx` da solo contiene **84 istanze di `<Knob>`** (verificato via conteggio diretto nel file). Questo significa che **ogni singolo evento `touchmove`/`mousemove` su tutto lo schermo, mentre si trascina una sola manopola (o il Motion Pad, o si scrolla il pannello), fa scattare 84 chiamate di funzione indipendenti**, 83 delle quali fanno immediatamente `return` ma comunque consumano un ciclo di dispatch evento + chiamata funzione ciascuna. Su un SoC debole, con più pannelli aperti/montati nel tempo, questo è overhead reale e facilmente evitabile.

### 7.2 `SequencerPanel.jsx` — fino a 5 re-render per singolo step del sequencer

Verificato incrociando `Sequencer.js` e `SequencerPanel.jsx`:

```js
// Sequencer.js:_fireStep — ogni step, mentre suona
setTimeout(() => this.onStep?.(masterStep), 0);                    // 1 macrotask separata
...
for (let t = 0; t < NUM_MEL_TRACKS; t++) {
  setTimeout(() => this.onTrackStep?.(t, trackStep), 0);           // 4 macrotask separate, una per traccia
  ...
}
```

```js
// SequencerPanel.jsx:493-494
seq.onStep      = (s) => setMasterStep(s);
seq.onTrackStep = (t, s) => setTrackSteps(prev => { ... });
```

Ogni `setTimeout(..., 0)` è una **macrotask separata**: React 18 esegue il batching automatico solo per aggiornamenti sincroni nello stesso tick, non tra callback di timer distinti. Questo significa che **ogni singolo step del sequencer durante il playback genera fino a 5 re-render separati** (1 per `masterStep` + 4 per `trackSteps`, uno per traccia) del componente `SequencerPanel.jsx`, che è **1789 righe, zero `React.memo`/`useMemo`/`useCallback`** (verificato: 0 occorrenze nel file). A 120 BPM con subdivisione 16, uno step dura ~125ms → fino a **40 re-render completi al secondo** di un pannello enorme, esattamente mentre l'audio deve restare fluido.

### 7.3 `MotionPad.jsx` — polling continuo mentre il tab SYNTH/SEQ è aperto

```js
// MotionPad.jsx:250
const iv = setInterval(() => {
  const seq = sequencer?.current;
  setCurrentBank(seq?.getActiveSynthBank?.() ?? 0);   // setState ad ogni tick
  const isActive = !!seq && seq.isPlaying() && recordingRef.current;
  setArmed(isActive);                                  // setState ad ogni tick
  ...
}, ...);
```

Il Motion Pad è montato ogni volta che il tab è `SYNTH` o `SEQ` (`App.jsx:544`), e il suo polling gira **indipendentemente dal fatto che il sequencer stia suonando o l'utente stia toccando il pad** — genera almeno 2 `setState` per tick, per tutta la durata in cui l'utente resta sui tab principali dell'app (cioè quasi sempre). Nota positiva: il codice mostra già consapevolezza del problema in altri punti (commento su "Throttle sugli aggiornamenti audio da pointermove", riga 43-46) — il throttling su `setParam` durante il drag esiste già ed è una buona pratica applicata correttamente lì.

### 7.4 `Waveform.jsx` / `VuMeter.jsx` — costo strutturale, presente fin da `a3cc19c`

Dopo il rollback della sessione precedente, questi due componenti sono tornati al comportamento originale: loop `requestAnimationFrame` sempre attivo, `fftSize` fisso a 1024, nessuno skip di frame. Questo è **esattamente il comportamento del primo commit** — coerente con l'osservazione dell'utente che il crackle è strutturale fin dall'inizio. Non è la causa principale (è un costo relativamente piccolo e isolato, un canvas 2D ridisegnato ~60 volte al secondo), ma si somma agli altri punti di questo capitolo nello stesso momento (mentre si suona, il canvas del synth panel è quasi sempre visibile).

### 7.5 Pannelli non memoizzati — quadro generale

| File | Righe | `React.memo`/`useMemo`/`useCallback` nel corpo del rendering |
|---|---|---|
| `SynthPanel.jsx` | 1960 | Praticamente assente (1 solo `useCallback`, per la selezione performance mode) |
| `SequencerPanel.jsx` | 1789 | 0 occorrenze |
| `RecorderPanel.jsx` | 809 | non verificato in dettaglio, presumibilmente analogo |

Qualunque `setState` che tocca lo stato di `App.jsx` o dei pannelli attivi (inclusi quelli innocui come il colore del tema, il conteggio note attive, ecc.) causa la ri-esecuzione dell'intera funzione di rendering del pannello corrente — centinaia/migliaia di elementi JSX ricalcolati anche se il DOM finale cambia di una sola manopola.

---

## 8. Memoria e Garbage Collection

### 8.1 Il problema più costoso: buffer di rumore rigenerato ad ogni nota

```js
// SynthEngine.js:376-390 — dentro noteOn(), SOLO SE noiseMix > 0.001
const bufSize = A.sampleRate * 2;                                  // es. 88200 campioni a 44.1kHz
const noiseBuffer = A.createBuffer(1, bufSize, A.sampleRate);      // nuova allocazione, ogni nota
const data = noiseBuffer.getChannelData(0);
for (let i = 0; i < bufSize; i++) {                                 // 88200 iterazioni, ogni nota
  const white = Math.random() * 2 - 1;
  // Pink noise (Paul Kellett algorithm) — 6 variabili di stato aggiornate per campione
  ...
}
```

Ogni volta che una nota con `noiseMix > 0` parte (anche solo una voce su 8), l'app alloca un buffer audio di 2 secondi **da zero** e lo riempie con un algoritmo di pink noise campione per campione, **sul thread principale, in modo sincrono, dentro la stessa chiamata che costruisce la nota**. Il buffer viene scartato al rilascio della voce. Per confronto diretto: `DrumEngine._makeNoiseBuf()` fa la stessa cosa **una sola volta nel costruttore** e riusa lo stesso buffer per tutti i colpi (`DrumEngine.js:214-215,237-251`) — la soluzione corretta esiste già nel codebase, semplicemente non è stata applicata a `SynthEngine`.

Questo è probabilmente **il singolo evento più costoso in assoluto tra tutti quelli censiti in questo audit**, quando si verifica: un'allocazione di ~350KB (88200 float32) più un loop CPU-bound di 88200 iterazioni, tutto sincrono, potenzialmente ripetuto 8 volte se 8 voci con rumore partono vicine nel tempo (es. un accordo).

### 8.2 Creazione/distruzione nodi per nota, senza pooling (richiamo da §3.3)

Ogni nota crea fino a ~18 nodi Web Audio nuovi e li distrugge al rilascio. Il Garbage Collector di V8/Chromium (motore del WebView Android) deve occuparsi di questi oggetti — su un dispositivo con RAM limitata e CPU debole, i cicli di GC possono introdurre pause percepibili se coincidono con il rendering audio, è un pattern GC-notoriamente problematico per audio real-time (raccomandazione standard: pre-allocare, mai allocare nel hot path).

### 8.3 `MultiTrackRecorder` — sottografo effimero per ogni playback in Recorder

`_buildVoiceMixFX()` (righe 351-392) costruisce ~18 nodi (EQ 8 bande + reverb) **da zero ad ogni** chiamata a `playAllSynced()` o `mixdown()`. `stopPlayback()` (righe 245-256) azzera solo i riferimenti JS (`this._liveVoiceEQNodes = null`) senza chiamare esplicitamente `.disconnect()` sui nodi — si affida alla garbage collection automatica del grafo Web Audio quando le sorgenti si fermano. Non è un hot path (solo su interazione utente nel tab REC, non durante la riproduzione normale), quindi impatto basso, ma è un pattern da correggere se si interviene comunque su questo file.

### 8.4 Curve WaveShaper rigenerate — impatto minore

`_setSoftSatCurve`, `_setDistCurve`, `_setWavefoldCurve`, `_setBitCrushCurve` (in `SynthEffects.js`) allocano un nuovo `Float32Array` (256-1024 elementi) ogni volta che il parametro corrispondente cambia — chiamate da `applyState()`, quindi al massimo alla frequenza con cui l'utente muove una manopola FX, non un hot path continuo. Impatto minore, citato per completezza.

---

## 9. Confronto con le best practice Web Audio

| Problema riscontrato | Best practice standard | Applicabile a |
|---|---|---|
| Nessun voice pooling, nodi creati/distrutti per nota | **Voice pooling**: N voci pre-costruite, mai distrutte, riprogrammate a runtime (`.frequency.value`, `.gain.value`) invece di ricreate | `SynthEngine.js` |
| Effetti "muti" ma sempre connessi | **True bypass**: `.disconnect()` il ramo dell'effetto quando il mix è 0, `.connect()` solo quando torna sopra soglia | `SynthEffects.js`, `LeslieEngine.js` |
| DSP custom pesante su nodi nativi generici (reverb via comb+allpass manuali, granular via loop di delay) | **AudioWorkletNode** per DSP custom: gira su thread audio dedicato, non contende con main thread/GC come i grafi di nodi nativi molto ramificati | Reverb, Granular, Phaser (i più pesanti) |
| Buffer rumore rigenerato per nota | **Pre-allocazione**: costruire risorse pesanti (buffer, curve) una volta sola e riusarle | `SynthEngine.js` (noise oscillator) |
| `latencyHint` non specificato | **Latency hint esplicito**, adattivo al profilo hardware rilevato | `AudioEngine.js` |
| Tutte le tracce sequencer istanziate sempre, anche se il sequencer non è mai aperto | **Lazy initialization**: costruire sotto-sistemi pesanti solo quando servono davvero | `AudioEngine.init()` |
| Aggiornamenti UI a frequenza di step/frame senza memoizzazione | **Batching + memoizzazione mirata**: isolare lo stato ad alta frequenza (playhead) in un componente piccolo e memoizzato, non nel pannello intero | `SequencerPanel.jsx` |
| Listener globali per-istanza sempre attivi | **Listener singolo condiviso** (event delegation) con "chi sta trascinando" gestito da un solo controller invece di N listener indipendenti | `Knob.jsx` |
| Performance Mode che non modifica nulla di reale nel motore audio | **Adaptive quality**: i livelli di qualità devono agire su parametri realmente misurabili (polifonia, DSP attivi, refresh rate UI) | `PerformanceMode.js` + tutti i punti di aggancio sopra |

---

## 10. Piano di ottimizzazione

Ordinato per rapporto impatto/rischio. **"Impatto stimato" è una valutazione qualitativa basata su best practice, non una misura**, per i motivi spiegati nel [capitolo 0](#0-limiti-del-metodo).

### 🟢 Quick win (rischio bassissimo, 1 sessione ciascuno)

| # | Intervento | File coinvolti | Rischio regressione | Impatto stimato sul crackle |
|---|---|---|---|---|
| QW1 | Aggiungere `latencyHint: "playback"` (o un valore numerico target, es. `0.05`–`0.1`) alla creazione dell'`AudioContext` | `AudioEngine.js` (riga 41) | Basso — aumenta la latenza percepita di qualche decina di ms, da validare che resti accettabile per suonare dal vivo | **Alto** — agisce direttamente sul margine di sicurezza del buffer audio, il meccanismo più diretto collegato al sintomo "crackle" |
| QW2 | Precalcolare il buffer di rumore **una sola volta per istanza `SynthEngine`** (come già fa `DrumEngine._makeNoiseBuf`), invece che ad ogni `noteOn` | `SynthEngine.js` (righe 374-407) | Basso — stesso identico output audio, cambia solo quando viene allocato il buffer | **Alto** per i preset che usano il noise oscillator (elimina l'allocazione+loop più pesante di tutto l'audit) |
| QW3 | Non costruire le 4 `SynthEngine` delle tracce sequencer in `AudioEngine.init()`: costruirle **lazy**, alla prima `trackNoteOn`/apertura del tab SEQ | `AudioEngine.js` (righe 95-112), `Sequencer.js` (chiamate a `trackNoteOn`) | Medio-basso — serve gestire con cura il caso "prima nota traccia arriva prima che il synth esista" | **Alto** per chi usa NOVA come tastiera live senza mai aprire il sequencer (elimina 24 oscillatori always-on e ~136 nodi permanenti) |
| QW4 | Rendere il Motion Pad polling (`setInterval`) attivo solo quando il sequencer sta effettivamente suonando, non sempre mentre il tab è SYNTH/SEQ | `MotionPad.jsx` (riga ~250) | Basso | Medio |
| QW5 | Disattivare esplicitamente i 8 timer di automazione ciclica di `SynthEffects` (`_cycleTimer`) quando nessun `*Cycle` param è attivo, invece di girare sempre ogni 30ms | `SynthEffects.js` (riga 503, `_tickCycles`) | Basso | Basso-medio |

### 🟡 Interventi medi (refactor localizzato, richiedono più attenzione/test)

| # | Intervento | File coinvolti | Rischio regressione | Impatto stimato |
|---|---|---|---|---|
| M1 | True bypass per i 4 effetti più pesanti (Plate Reverb, Shimmer Reverb, Granular Freeze, Phaser): `.disconnect()`/`.connect()` reale quando il mix passa la soglia 0↔>0, invece di solo `gain=0` | `SynthEffects.js` | Medio — serve gestire con cura i transienti di connect/disconnect a runtime senza click udibili (fade prima di disconnect) | Alto per preset "puliti" senza quegli effetti attivi |
| M2 | Portare l'arpeggiatore sullo stesso modello look-ahead già usato dal Sequencer (schedulare `noteOn`/`noteOff` con `startTime` assoluto invece di `setTimeout` puro) | `Arpeggiator.js`, `AudioEngine.js` (righe 84-87, 171-214) | Medio — stessa classe di modifica già fatta con successo sul Sequencer, pattern noto | Medio-alto per chi usa l'arpeggiatore |
| M3 | Isolare l'highlight dello step attivo del sequencer (`masterStep`/`trackSteps`) in un componente React piccolo e `memo`izzato, separato dal resto di `SequencerPanel`, così il re-render ad ogni step non tocca le 1789 righe del pannello | `SequencerPanel.jsx` | Medio — richiede identificare con cura cosa dipende da `masterStep`/`trackSteps` senza rompere altri comportamenti | Alto durante il playback del sequencer |
| M4 | Sostituire il listener globale per-istanza di `Knob.jsx` con un singolo controller condiviso (un solo listener su `window`, un registro di "chi sta trascinando ora") | `Knob.jsx`, tutti i pannelli che usano `<Knob>` | Medio — tocca un componente usato ovunque, serve un test regressivo ampio su tutte le manopole | Medio |
| M5 | Aggiungere `React.memo`/`useCallback` mirati su `SynthPanel.jsx`/`SequencerPanel.jsx` per le sotto-sezioni che non dipendono dallo stato che cambia più spesso | `SynthPanel.jsx`, `SequencerPanel.jsx` | Medio-alto — file molto grandi, il refactor va fatto a piccoli passi e testato ad ogni passo | Medio-alto, cumulativo con M3 |

### 🔴 Interventi strutturali (refactor profondo, da pianificare con calma)

| # | Intervento | File coinvolti | Rischio regressione | Impatto stimato |
|---|---|---|---|---|
| S1 | **Voice pooling completo** in `SynthEngine`: N voci pre-costruite (oscillatori+inviluppi sempre esistenti), `noteOn` riprogramma invece di ricreare | `SynthEngine.js` (riscrittura sostanziale di `noteOn`/`noteOff`/`_getFreeVoice`) | Alto — è il cuore della sintesi, ogni preset/automazione/routing va riverificato | **Molto alto** — elimina la causa radice del pattern "crea-distruggi" per ogni nota |
| S2 | Migrare gli effetti DSP più pesanti (reverb, granular, phaser) su **AudioWorkletNode** invece di grafi di nodi nativi molto ramificati | `SynthEffects.js` | Alto — richiede scrivere processor JS separati, gestire compatibilità WebView Android, testare estesamente su device reale | Alto, ma è l'intervento con il ritorno più lento (settimane, non ore) |
| S3 | Vera architettura "quality tier" per il Performance Mode (vedi §10.1 sotto), che tocca motore audio, catena FX, e refresh UI in modo coordinato | Tutti i file coinvolti nei punti sopra | Alto — è un intervento trasversale, va coordinato con S1/M1/M3 per essere davvero efficace | Alto, ma solo se implementato DAVVERO (non come oggi) |

### 10.1 Come dovrebbe funzionare un Performance Mode reale

Oggi ECO/STANDARD/PRO non fa nulla di misurabile (vedi [6.4](#64-il-performance-mode-attuale-non-fa-quasi-nulla)). Una versione reale dovrebbe agganciarsi esattamente ai punti individuati in questo audit:

| Modalità | Polifonia | Effetti master | LFO/automazione | Refresh UI |
|---|---|---|---|---|
| **ECO** | Limitare `MAX_VOICES` davvero (es. 4 invece di 8) — richiede aggiungere un vero `setMaxVoices()` a `SynthEngine.js` che tagli `_voices.length`, non solo la chiamata no-op esistente in `AudioEngine.js:261` | True bypass (§M1) forzato per Reverb/Shimmer/Granular/Phaser indipendentemente dal mix salvato nel preset | `_cycleTimer` (`SynthEffects.js:503`) e `_pitchTimer`/`_shTimer` con intervallo raddoppiato o disattivati | `Waveform`/`VuMeter` disattivati (già progettato e poi rollbackato in sessione precedente — riutilizzabile una volta risolte le cause reali del crackle, così l'A/B test torna significativo) |
| **STANDARD** | `MAX_VOICES` a un valore intermedio (es. 6) | True bypass solo per Granular Freeze (il più pesante in assoluto) | Intervalli normali | `Waveform` a `fftSize` ridotto + refresh dimezzato |
| **PRO** | `MAX_VOICES = 8` (comportamento attuale) | Nessun bypass forzato | Intervalli normali | Refresh pieno (comportamento attuale) |

Punti di aggancio precisi nel codice:
- `SynthEngine.js:62` — `MAX_VOICES` deve diventare un valore di istanza (`this._maxVoices`), non una costante di modulo, con un metodo `setMaxVoices(n)` reale che tronca `this._voices` (o comunque limita `_getFreeVoice()`).
- `AudioEngine.js:261` — la chiamata già esiste (`this._synth?.setMaxVoices?.(config.maxVoices)`): una volta che il metodo esiste davvero su `SynthEngine`, questa riga inizia a funzionare senza altre modifiche.
- `AudioEngine.js:262-264` — la chiamata a `this._fx?.setParam?.(...)` va sostituita con dei veri metodi di bypass su `SynthEffects` (dipendenza diretta da M1).
- `SynthEffects.js:503` (`_cycleTimer`) e `SynthEngine.js:521` (`_shTimer`) — vanno esposti dei setter di "risparmio energetico" che AudioEngine possa richiamare da `setPerformanceMode()`.
- `Waveform.jsx`/`VuMeter.jsx` — il lavoro di questa sessione (poi rollbackato su richiesta, perché testato in condizioni dove non poteva ancora fare la differenza dato che il resto del motore non rispondeva al Performance Mode) **torna riutilizzabile** una volta implementati gli agganci reali sopra: a quel punto un A/B ECO/PRO tornerebbe a misurare qualcosa di vero.

**Ordine di implementazione consigliato per S3**: prima QW1-QW3 (bassissimo rischio, alto impatto, testabili singolarmente sul device reale per isolare quanto ciascuno pesa davvero), poi M1+M3 (le due leve più significative rimaste), solo alla fine collegarle a un Performance Mode reale — costruire la "modalità" sopra fondamenta che già di per sé funzionano è più sicuro che costruirla prima e sperare che aiuti.
