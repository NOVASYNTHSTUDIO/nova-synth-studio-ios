# Analisi statica backlog — 5 bug noti

**Data:** 2026-07-13 · **Base:** commit `6bc3479` (versionCode 39) + working tree
**Metodo:** sola lettura del codice, nessuna modifica applicata. Ogni sezione: sintomo → causa esatta (file:riga) → proposta di fix concreta.

---

## 1. LFO→Filter: il filtro per-traccia (sequencer) non si comporta come il filtro live

### Stato: il bug storico documentato è superato — il problema reale è un altro

La tech reference (§19 punto 1) descrive il bug come "i trackSynths non ricevono mai `applyState()` e il loro LFO non è mai collegato al filtro". **Entrambe le cose non sono più vere nel codice attuale:**

- `AudioEngine._ensureTrackSynth` (AudioEngine.js:363-378) collega l'LFO di ogni synth di traccia al filtro: `synth.getLFOFilterNode().connect(this._fx.filterNode.frequency)` (riga 374, con commento che dichiara l'intento).
- `AudioEngine.trackNoteOn` (righe 380-402) chiama `synth.applyState(state ?? {})` **ad ogni nota** (riga 400), che innesca `SynthEngine._applyLFO(state)` (SynthEngine.js:514 → 535): con `lfoTarget==="Filter"` il gain diventa `depth*3000` (riga 556). La catena è formalmente completa.

### Causa reale: un solo filtro globale condiviso da 5 SynthEngine

Il routing delle tracce è `SynthEngine[t] → trackGain[t] → trackPan[t] → FX.inputNode` (AudioEngine.js:111-124): tutte le tracce e il synth live confluiscono nella **stessa** `SynthEffects`, quindi nello **stesso** `filterNode` (chain `input → filter → EQ → preFX`, SynthEffects.js:84-106). Da qui quattro comportamenti divergenti dal live:

1. **Il cutoff di base della traccia è ignorato.** Il Sequencer passa a `trackNoteOn` lo state per-traccia (`meta.presetState ?? this._synthState`, Sequencer.js:316), ma quello state arriva solo al `SynthEngine` di traccia (oscillatori, envelope, LFO) — **mai a `SynthEffects.applyState`**, che è chiamata esclusivamente dal percorso live (`App.setParam → engRef.applyState → _fx.applyState`). Risultato: `filterCutoff`/`filterResonance`/`filterType` del preset di traccia non hanno alcun effetto; le note della traccia passano nel filtro con i valori del preset del tab SYNTH. Né potrebbe essere diversamente senza rompere il live: se `trackNoteOn` chiamasse `_fx.applyState(state)`, sovrascriverebbe il filtro per tutti.
2. **Le modulazioni LFO si sommano sullo stesso AudioParam.** Fino a 5 `lfoFiltG` (live + 4 tracce) connessi a `filterNode.frequency` — le connessioni multiple a un AudioParam si sommano. Un LFO di traccia con target Filter modula il filtro anche per le note live e per le altre tracce; se live e traccia hanno entrambi target Filter, le profondità si cumulano con fasi indipendenti.
3. **Gli LFO di traccia girano anche nei silenzi.** Gli oscillatori LFO sono free-running e sempre collegati via gate (SynthEngine.js:90-106): una traccia che ha suonato anche una sola nota con `lfoTarget:"Filter"` continua a muovere il filtro condiviso finché un `trackNoteOn` successivo con state diverso non riporta `lfoFiltG.gain` a 0.
4. **Il filter envelope è solo live ma lo subiscono tutti.** `AudioEngine._triggerVoice` (righe 211-231) fa `cancelScheduledValues` + rampe su `filterNode.frequency` solo per le note live/arp; le note delle tracce non lo innescano mai, ma lo subiscono quando suona una nota live in contemporanea (e il `cancelScheduledValues` cancella ogni automazione in corso).

### Proposta di fix

**Filtro per-traccia** (fix architetturale, il solo che rende il comportamento identico al live):
- Inserire un `BiquadFilter` dedicato: `SynthEngine[t] → trackFilter[t] → trackGain[t] → trackPan[t] → FX.inputNode`, creato in `_ensureTrackSynth`.
- Spostare la connessione LFO: `synth.getLFOFilterNode().connect(trackFilter[t].frequency)` invece del filtro condiviso (riga 374).
- In `trackNoteOn`, dopo `synth.applyState(state)`, pilotare `trackFilter[t]` da `state.filterCutoff/filterResonance/filterType` riusando la formula di `SynthEffects.applyState` (`cutToHz`, SynthEffects.js:~705) — **non** quella del filter envelope in AudioEngine (`80×800^c`), che è già incoerente con la prima (tech ref §19 punto 2).
- Costo: 4 BiquadFilter in più, trascurabile. Il filtro condiviso resta per il synth live, invariato.
- Fuori scope dichiarato: il filter envelope per le note di traccia (richiederebbe replicare la logica di `_triggerVoice` in `trackNoteOn` sul filtro di traccia — possibile secondo passo, non necessario per chiudere questo bug).

Alternativa minimale (regressiva, sconsigliata): scollegare gli LFO delle tracce dal filtro condiviso e dichiarare LFO→Filter non supportato sulle tracce — elimina i sintomi 2-3 ma rinuncia alla feature e non risolve 1.

---

## 2. Hold: il pedale MIDI CC64 non sincronizza lo stato UI del pulsante

### Causa esatta

- `MidiController.js:142-143`: CC64 → `this.onHold?.(value >= 64)` — corretto.
- `App.jsx:294`: `midi.onHold = setHold;` dove `setHold` (App.jsx:238) è `engRef.current?.setHold(on, synthRef.current)` — **solo engine**.
- Il pulsante HOLD invece passa da `toggleHold` (App.jsx:257-267), che fa **tre** cose: `setHoldOn(next)` (stato React → UI), `setHold(next)` (engine), e su disattivazione filtra `activeNotes` per spegnere l'evidenziazione dei tasti sostenuti solo da Hold (riga 264-266).

Via pedale, quindi: l'engine sostiene le note ma `holdOn`/`holdOnRef` restano `false`. Conseguenze osservabili:
- il pulsante HOLD non si accende;
- `noteOff` (App.jsx:219, `if (!holdOnRef.current)`) spegne l'evidenziazione del tasto al rilascio del dito anche se la nota continua a suonare — incoerenza visiva;
- i due stati possono divergere in modo confusionario: pedale premuto (engine ON, UI OFF) e poi tap sul pulsante → `next = !holdOn = true` → l'utente che voleva spegnere riattiva ciò che è già attivo.

### Proposta di fix

Unificare in `App.jsx` un'unica funzione sorgente-di-verità:

```js
const applyHold = useCallback((next) => {
  setHoldOn(next);
  setHold(next);                       // engine (vedi anche punto 3)
  if (!next) {
    setActiveNotes(p => new Set([...p].filter(m => pressedNotesRef.current.has(m))));
  }
}, [setHold]);

const toggleHold = () => applyHold(!holdOnRef.current);
// nell'useEffect MIDI:
midi.onHold = applyHold;               // + applyHold nelle dependencies
```

Nessuna modifica a `MidiController.js` né all'engine: il bug è interamente nel cablaggio di `App.jsx:294`.

---

## 3. Hold: attivarlo prima di suonare qualsiasi nota è un no-op

### Causa esatta

Gli engine sono lazy-init al primo gesto (`initEngines`, App.jsx:155-175), invocato da `noteOn` (riga 208), `handleRecStart` (riga 178), ecc. — **non** da `toggleHold`.

- `setHold` (App.jsx:238) usa `engRef.current?.setHold(...)`: con `engRef.current === null` l'optional chaining rende la chiamata un no-op silenzioso.
- `toggleHold` accende comunque la UI (`setHoldOn(true)`).
- Quando poi arriva la prima nota, `initEngines()` costruisce tutto con hold spento (`SynthEngine._holdEnabled = false`, SynthEngine.js:126; `Arpeggiator.holdEnabled = false`) e **non riapplica mai** `holdOn`: le righe 155-175 fanno `applyState`/`setSynthState`/analyser, nessun `setHold`.

Risultato: pulsante acceso, engine spento — le note non vengono sostenute finché l'utente non fa toggle off/on. Lo stesso vale per il CC64 arrivato prima dell'init (punto 2).

### Proposta di fix

Due interventi complementari, entrambi in `App.jsx`:

1. **`toggleHold` inizializza gli engine**, coerente con `noteOn` (riga 208 fa già `initEngines().noteOn(...)`): dentro `applyHold` (punto 2), sostituire `setHold(next)` con `initEngines().setHold(next, synthRef.current)` **solo nel percorso da pulsante** — il tap è un user gesture valido per creare l'AudioContext.
2. **`initEngines` riapplica lo stato Hold pendente** (copre il caso CC64 pre-init, dove chiamare `initEngines` dal callback MIDI è sconsigliato — un messaggio Web MIDI può non contare come user activation e l'AudioContext partirebbe `suspended`): dopo `eng.applyState(synthRef.current)` (riga 172), aggiungere `if (holdOnRef.current) eng.setHold(true, synthRef.current);`.

Con (1)+(2) il pulsante funziona sempre, e il pedale premuto prima dell'init viene onorato al primo init reale.

---

## 4. Performance Mode: `this._fx?.setParam?.()` è un no-op — cosa doveva fare e come implementarlo

### Causa esatta

`AudioEngine.setPerformanceMode` (AudioEngine.js:316-318):

```js
if (level === "ECO") {
  this._fx?.setParam?.({ shimmerAmount: 0, granularMix: 0 });
}
```

`SynthEffects` **non ha alcun metodo `setParam`**: l'unico `setParam(name, value)` del file appartiene alla classe `OscFX` (SynthEffects.js, ~riga 1078 — mini-chain per-oscillatore, tutt'altro oggetto). L'optional chaining `?.` maschera l'assenza → no-op silenzioso. Errore doppio: anche se il metodo esistesse con quella firma, riceve un oggetto invece di `(name, value)`.

**Intento originale**: in ECO, azzerare Shimmer Reverb e Granular Freeze (percepiti come gli effetti più costosi).

**Perché un one-shot sarebbe comunque sbagliato anche se funzionasse**: `SynthEffects.applyState` riapplica `shimmerAmount` (righe 894-897) e `granularMix` (sezione ~810-819) dallo state ad **ogni** cambio knob — qualunque azzeramento one-shot verrebbe annullato dal primo `setParam` dell'utente. Serve un flag persistente con guardia dentro `applyState`, cioè esattamente il pattern già implementato e collaudato per il Phaser:

- `setPhaserBypassed(bypassed)` (SynthEffects.js:994-1006): flag `_phaserBypassed`, rampa a 0 di send/wet/feedback su bypass, e su un-bypass `this.applyState(this._lastState)` per ripristinare il mix del preset corrente;
- guardia in `applyState` (righe 919-926): `if (!this._phaserBypassed) { ...ramp send/wet/fb... }` — i knob non riaccendono l'effetto mentre è bypassato.

### Proposta di fix

In `SynthEffects`, replicare il pattern per i due effetti (o generalizzarlo):

```js
setShimmerBypassed(b) {
  const next = !!b;
  if (next === this._shimmerBypassed) return;
  this._shimmerBypassed = next;
  const now = this.ctx.currentTime;
  if (next) {
    this.shimmerSend.gain.setTargetAtTime(0, now, 0.02);
    this.shimmerWet.gain.setTargetAtTime(0, now, 0.02);
  } else this.applyState(this._lastState);
}
setGranularBypassed(b) {   // stesso schema su granSend/granWet
  ...                       // (i 4 loop si svuotano da soli: feedback < 1)
}
```

E in `applyState`: sezione Shimmer → `if (!this._shimmerBypassed) { ...righe 895-897... }`; sezione Granular → `if (!this._granularBypassed) { ...ramp granSend/granWet... }` (la rampa di `granFB` può restare fuori: innocua a send 0).

In `AudioEngine.setPerformanceMode`: **eliminare** il blocco `if (level === "ECO") ... setParam ...` e sostituirlo con le chiamate pilotate da `disableEffects` (vedi punto 5, stessa soluzione). Aggiornare anche `PERFORMANCE_AUDIT.md`/tech ref §16 che documentano il no-op.

---

## 5. Performance Mode: `STANDARD.disableEffects: ["granular"]` non è mai letto — dove andrebbe collegato

### Causa esatta

`PerformanceMode.js` definisce `disableEffects` per i 3 livelli: ECO `["shimmer","granular","reverb_hall","phaser"]` (riga 11), STANDARD `["granular"]` (riga 21), PRO `[]` (riga 33). Il commento alle righe 8-10 ammette esplicitamente che solo `"phaser"` è collegato.

I **soli due consumatori** di `disableEffects` in tutto `src/` leggono esclusivamente `"phaser"`:
- `AudioEngine.setPerformanceMode` riga 315: `this._fx?.setPhaserBypassed?.((config.disableEffects ?? []).includes("phaser"))`;
- `AudioEngine.init` righe 88-90: stesso pattern, applica il bypass del livello salvato all'avvio (fix sopravvissuto al revert di Fase 2).

`"granular"`, `"shimmer"` e `"reverb_hall"` non sono cercati da nessuna parte: `grep` negativo su tutto `src/` fuori da `PerformanceMode.js` stesso.

### Dove collegarlo

Esattamente nei **due** punti che oggi gestiscono il phaser — mai uno solo, altrimenti il livello salvato non viene onorato al riavvio (era il bug del commit revertato `24250c7`):

```js
// helper condiviso in AudioEngine
_applyEffectBypasses(config) {
  const off = config.disableEffects ?? [];
  this._fx?.setPhaserBypassed?.(off.includes("phaser"));
  this._fx?.setShimmerBypassed?.(off.includes("shimmer"));   // punto 4
  this._fx?.setGranularBypassed?.(off.includes("granular")); // punto 4
}
// chiamato sia da init() (livello salvato, righe 85-90) sia da setPerformanceMode()
```

`"reverb_hall"` non ha corrispettivo implementabile: il reverb non è bypassabile per-profilo (esiste un solo banco comb/allpass ritonato via `REVERB_TYPE_PROFILES`). Entry aspirazionale da **rimuovere** dalla config o ridefinire (es. `"reverb"` intero con un `setReverbBypassed`, oppure forzare `reverbType:"plate"` in ECO — decisione da prendere, non implementarla implicitamente).

### ⚠️ Decisione di prodotto prima di cablare

`STANDARD` è il livello di default per la maggioranza dei device (`detectPerformanceLevel`: `cores>=4 && memory>=3`, PerformanceMode.js:39-45). Collegare `disableEffects` così com'è **spegnerebbe il Granular Freeze appena reso udibile** (fix versionCode 36-37, vedi `GRANULAR_FREEZE_ANALYSIS.md`) per quasi tutti gli utenti — l'entry `["granular"]` in STANDARD risale a quando l'effetto era considerato pesante e comunque inudibile. Raccomandazione: nello **stesso commit** che cabla la lettura, togliere `"granular"` da `STANDARD.disableEffects` (lasciarlo solo in ECO), idealmente dopo una misura reale del costo CPU dei 4 loop (4 delay + biquad + 2 gain: sulla carta leggeri — il costo dichiarato non è mai stato misurato).

---

## Riepilogo priorità suggerite

| # | Bug | Impatto utente | Sforzo fix | Note |
|---|---|---|---|---|
| 3 | Hold pre-init no-op | Alto (primo gesto tradito) | Basso (2 righe in App.jsx) | fix insieme al 2 |
| 2 | CC64 non sincronizza UI | Medio (solo utenti con pedale) | Basso (refactor applyHold) | fix insieme al 3 |
| 4 | setParam no-op | Basso oggi (solo ECO) | Medio (2 setter + 2 guardie) | prerequisito del 5 |
| 5 | disableEffects non letto | Basso oggi | Basso (dopo il 4) | ⚠️ decisione prodotto su STANDARD |
| 1 | Filtro condiviso tracce | Medio (feature incoerente) | Alto (filtro per-traccia) | architetturale, da pianificare |

---

## 6. Preset USER invisibili nel selettore preset di traccia (tab SEQ)

**Aggiunto 2026-07-14** (scoperto testando la migrazione insert per-traccia).

### Sintomo

I preset utente salvati nel tab SYNTH (sia gli 8 slot rapidi USER sia i preset
con nome) non compaiono nella lista del selettore preset di traccia nel tab
SEQ — solo i factory. Con gli insert per-traccia ora funzionanti (bit/dist/
wf/ring dal preset di traccia) la limitazione pesa di più: l'utente non può
sequenziare un proprio suono.

### Causa esatta

`PresetModal` (SequencerPanel.jsx:108) costruisce la lista a righe 113-114
esclusivamente da `FACTORY`; l'import a riga 10 porta solo
`FACTORY, DEFAULTS, merge`. Nessuna delle due API utente di SynthPresets.js
viene letta:
- slot rapidi: `loadUserSlot`/`hasUserSlot` (righe 3355-3366, `nova_slot_<i>`)
- preset con nome: `getUserNamedPresets()` → `{id, name, state}` (righe 3306-3340)

### Proposta di fix

Aggiungere entrambe le sorgenti alla lista del modal (sezione "USER" sopra o
sotto i factory), attenzione alla forma dati: gli item FACTORY passano
l'oggetto intero come state a `onSelect`, i named devono passare `p.state`,
gli slot serve un nome sintetico ("USER n"). Refresh della lista a ogni
apertura del modal (i named hanno cache `_namedPresets` in RAM, già coerente).

| # | Bug | Impatto utente | Sforzo fix | Note |
|---|---|---|---|---|
| 6 | Preset USER invisibili in SEQ | Medio-alto (blocca sequencing di suoni propri) | Basso (lista modal + 2 import) | UI-only, nessun engine — **FIXATO** (f42d762, 2026-07-14) |

---

## 7. Comb Filter: tetto fisico ~375-460 Hz sulla risonanza (knob arriva a 2000 Hz)

**Aggiunto 2026-07-14** (scoperto via sonda CDP durante il debug del comb per-traccia — che si è rivelato NON essere un bug: i preset di test usavano `combFreqCycle`, che è automazione live-only per scope dichiarato della migrazione insert).

### Osservazione

Web Audio clampa il `delayTime` di un DelayNode dentro un ciclo di feedback a
minimo un render quantum (128 campioni). Il comb è `combSend → combDelay ↔
combFB → combWet` con `delayTime = 1/combFreq`, quindi la risonanza effettiva
non può superare `sampleRate/128`:
- device a 48 kHz (es. Oppo A77): **~375 Hz**
- context a 44.1 kHz: **~344 Hz**

Il knob FREQ arriva a 2000 Hz: da ~375 Hz in su il valore richiesto viene
silenziosamente clampato e l'effetto diventa una colorazione tenue e costante,
percepita come "nessun effetto". Vale **identico per il comb live e per quello
per-traccia** (stessa topologia); live il problema è mascherato dal CYCLE, il
cui sweep 20→FREQ passa quasi tutto il tempo sotto il tetto. Misura di
riferimento (CDP, 48 kHz): richiesta 440 Hz → param 2.27ms, rendering clampato
a 2.67ms.

### Opzioni di fix (decisione prodotto)

1. **Limitare il knob FREQ a ~340 Hz** (onesto, ma riduce il range dichiarato).
2. **Togliere il feedback dal path del delay corto** e ottenere le freq alte
   con una topologia feedforward (comb FIR) — cambia il carattere.
3. **Documentare e lasciare** (il range utile musicale del comb è comunque
   20-350 Hz; il CYCLE resta l'uso principale sopra quella soglia).

| # | Item | Impatto utente | Sforzo fix | Note |
|---|---|---|---|---|
| 7 | Comb: tetto ~375 Hz da clamp cicli | Basso (range alto del knob inefficace) | Da decidere (3 opzioni) | vale live E per-traccia, pre-esistente alla migrazione |

---

## 8. DRUMS_META duplicato in DrumPanel.jsx invece di importare DRUMS da DrumEngine.js

**Aggiunto 2026-07-15** (scoperto durante l'indagine sul mismatch 32/8/16 dei
drum bank — quel bug è stato fixato, questo è un rischio strutturale
correlato ma distinto, lasciato fuori scope).

### Sintomo potenziale (non ancora manifestato)

`DrumPanel.jsx:13-26` definisce `DRUMS_META`, una copia locale a mano dei 12
drum voice (id, nome breve, colore pad) — invece di importare `DRUMS` da
`DrumEngine.js:35-48`, che è la fonte di verità usata dal motore audio. Oggi
i due array coincidono (stessi 12 id, stesso ordine), quindi nessun sintomo
visibile. Il rischio è silente: se in futuro `DrumEngine.js` aggiunge,
rinomina o riordina una voce (es. un tredicesimo drum, o `TOM_H` rinominato),
`DrumPanel.jsx` non se ne accorge finché qualcuno non aggiorna anche
`DRUMS_META` a mano — pad con id inesistente (nessun suono) o voce nuova
del motore senza pad per suonarla.

### Causa

`DrumPanel.jsx` importa solo `DRUM_KITS` da `DrumEngine.js` (riga 7), non
`DRUMS`. `DRUMS_META` ha campi propri (`name` abbreviato per il pad, `col`
diverso da `color` di `DRUMS`) pensati per il rendering UI, non presenti
nell'array del motore — motivo probabile della duplicazione invece
dell'import diretto.

### Proposta di fix

Importare `DRUMS` da `DrumEngine.js` in `DrumPanel.jsx` e derivare
`DRUMS_META` da esso (`DRUMS.map(d => ({ id: d.id, name: <abbreviazione>, col: <mappa colore pad> }))`), mantenendo un'unica fonte per id e ordine mentre
nome breve/colore pad restano personalizzabili lato UI. Alternativa più
invasiva: aggiungere i campi UI (`shortName`, `padColor`) direttamente a
`DRUMS` in `DrumEngine.js` ed eliminare `DRUMS_META` del tutto.

| # | Item | Impatto utente | Sforzo fix | Note |
|---|---|---|---|---|
| 8 | DRUMS_META duplicato, non sincronizzato con DRUMS | Nullo oggi, alto se DrumEngine cambia voci | Basso (import + map) | rischio strutturale, non un bug attivo |

---

## 9. Song Mode: stepper banco synth limitato a %8 invece di %32

**Aggiunto 2026-07-15** (scoperto verificando l'indipendenza dei riferimenti
banco drum/synth nei song slot, subito dopo il fix del mismatch drum bank
32→16 — bug pre-esistente e distinto, non causato da quel fix).

### Sintomo

Ogni song slot ha `{ drumBank, synthBank, reps }`, due campi indipendenti
(nessun vincolo che debbano corrispondere numericamente). Fuori da Song Mode,
la riga "SYNTH" della UI principale (`SequencerPanel.jsx:1668`) espone e usa
correttamente tutti e 32 i banchi melodici (`NUM_BANKS=32`, riga 39, coerente
con `Sequencer.js:_melodicBanks` da 32 e `setActiveSynthBank` clamp 0-31).
Ma lo stepper "M:" dentro un song slot (riga 1800) può assegnare **solo i
banchi 1-8**: un utente che ha composto materiale nei banchi melodici 9-32
(pienamente raggiungibile e suonabile ovunque altrove nell'app) non può mai
richiamarli in un arrangiamento Song.

### Causa esatta

`SequencerPanel.jsx:1794` (drum, corretto): `changeSongSlotDrumBank(i, ((slot.drumBank ?? 0)+1)%16)` — coerente con `DrumEngine.NUM_BANKS=16`.
`SequencerPanel.jsx:1800` (synth, bug): `changeSongSlotSynthBank(i, ((slot.synthBank ?? 0)+1)%8)` — dovrebbe essere `%32`, non `%8`. Probabile refuso: il valore non è mai stato aggiornato quando i banchi synth sono stati portati a 32 (o copia-incolla del pattern drum con un valore intermedio mai corretto).

### Proposta di fix

`SequencerPanel.jsx:1800`: `%8` → `%32` (allineato a `NUM_BANKS` della riga 39, idealmente riusando la costante invece del letterale). Fix isolato, un carattere, nessun impatto su drum o su altre parti del Sequencer.

| # | Item | Impatto utente | Sforzo fix | Note |
|---|---|---|---|---|
| 9 | Song Mode: stepper synth bank limitato a 8/32 banchi | Alto per chi usa Song Mode con più di 8 banchi melodici | Minimo (1 valore, `%8`→`%32`) | pre-esistente, non causato dal fix drum bank di oggi |
