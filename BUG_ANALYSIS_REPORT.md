# NOVA Synth — Analisi bug noti (2026-07-10)

Analisi statica del codice (nessuna modifica, nessuna build, nessun test su device).
Riferimenti a file e righe verificati sul working tree corrente (commit `57c35e7`).

**Avvertenza generale — build vecchie in cache**: il service worker (Workbox)
serve il bundle *precedente* al primo avvio dopo un aggiornamento (verificato
sul device nella sessione Phaser di oggi). Tre dei bug elencati (#3, #4, #6)
risultano **già corretti nel sorgente attuale**: prima di riaprirli, verificare
che il device stia eseguendo davvero l'ultima build (chiudere e riaprire l'app
due volte dopo l'install).

---

## 1. LFO→Filter non funziona sul sequencer

### Causa radice (alta confidenza)
Il collegamento LFO→filtro per i synth di traccia **esiste** ed è corretto
(`AudioEngine._ensureTrackSynth`, `AudioEngine.js:356`), e ad ogni nota il
sequencer sincronizza lo stato LFO del synth di traccia
(`trackNoteOn` → `synth.applyState(state)`, `AudioEngine.js:382` →
`SynthEngine._applyLFO`, `SynthEngine.js:552`: gain = `lfoDepth * 3000` Hz).

Il problema è **su cosa** modula: tutti i synth di traccia condividono il
filtro della chain live (`SynthEffects.filterNode`), ma la **frequenza base**
di quel filtro viene impostata SOLO dallo stato del tab SYNTH
(`SynthEffects.applyState`, `SynthEffects.js:704-707`:
`30 * 700^filterCutoff`). Il preset assegnato alla traccia
(`meta.presetState`, `Sequencer.js:316`) non passa MAI per
`SynthEffects.applyState`: `trackNoteOn` chiama solo `SynthEngine.applyState`
(pan, FX per-osc, LFO — non il filtro).

Conseguenza numerica: con il preset live di default (`filterCutoff: 1.0`,
`SynthPresets.js:46`) la base è ~20 kHz; l'LFO di traccia aggiunge al massimo
±3000 Hz → modulazione tra 17 e 20 kHz, **percettivamente inudibile**. Un
preset di traccia con LFO→Filter funziona live proprio perché lì il SUO
`filterCutoff` (basso) viene applicato alla base; sul sequencer la base resta
quella del preset live.

Aggravante: i 4 synth di traccia + il synth live collegano tutti il proprio
`lfoFiltG` allo **stesso** AudioParam → le modulazioni si sommano tra loro
(fase e profondità incontrollate) quando più tracce hanno LFO→Filter.

### Soluzioni
- **(A) Filtro per-traccia** — inserire un BiquadFilter dedicato per traccia
  (`SynthEngine[t] → trackFilter[t] → trackGain[t]`), applicato dal
  presetState della traccia a ogni `trackNoteOn`, con l'LFO della traccia
  collegato al SUO filtro. Da decidere se le tracce debbano poi *bypassare*
  il filtro condiviso (altrimenti doppio filtraggio con la chain live).
  **Rischio: medio-alto** (routing, +4 nodi, interazione col filter envelope
  live che fa `cancelScheduledValues` sul filtro condiviso,
  `AudioEngine.js:224`).
- **(B) Base-follow minimale** — a ogni `trackNoteOn`, se il presetState di
  traccia ha `lfoTarget:"Filter"`, riallineare la base del filtro condiviso al
  `filterCutoff` della traccia. Semplice ma sporca: l'ultimo trigger vince e
  il tab SYNTH "vede" il filtro muoversi da solo. **Rischio: medio** (regressioni
  sul suono live mentre il sequencer gira).
- **(C) Documentare la limitazione** — le tracce condividono il filtro live;
  workaround utente: abbassare il cutoff nel tab SYNTH. **Rischio: nullo**,
  ma il bug resta.

Consiglio: (A) in una sessione dedicata, con (C) come tampone immediato.

---

## 2. Drum bank mismatch: 32 nel motore, 8 a runtime, 16 in UI

### Stato reale nel codice attuale
- **Motore**: `DrumEngine.js:186` — `NUM_BANKS = 32` (storage).
- **UI**: `DrumPanel.jsx:30` — `NUM_BANKS = 16` (griglia 2×8); il formato kit
  salvato esige esattamente 16 pattern (`DrumPanel.jsx:89,415`).
- **Runtime**: il clamp a 8 bank (`Math.min(7, …)`) è **già stato corretto**:
  `Sequencer.setActiveBank` ora clampa a 15 (`Sequencer.js:105`, col commento
  che documenta il vecchio bug "playback sempre sul bank 8").

### Incoerenze residue (verificate)
1. `Sequencer.setSongSlots` clampa `drumBank` a **31** (`Sequencer.js:397`),
   e in song mode `_activeBank` viene assegnato **direttamente** dallo slot
   senza passare dal clamp di `setActiveBank` (`Sequencer.js:196` e `:269`) →
   uno slot può indirizzare i bank 16–31: suonano sempre vuoti e la UI non può
   né vederli né editarli.
2. `DrumEngine.exportPatterns/importPatterns` serializza tutti i 32 bank
   (`DrumEngine.js:507-509`): payload doppio del necessario nei progetti
   salvati, e `importPatterns` non valida la forma del JSON.
3. `CLAUDE.md` dichiara "8 drum pattern banks" — documentazione obsoleta.

### Soluzioni
- **(A) Normalizzare a 16 ovunque** — costante condivisa, storage DrumEngine a
  16, clamp song-slot a 15, migrazione import (accettare sia 16 sia 32 bank
  troncando). **Rischio: medio** (persistenza: progetti già salvati con 32
  bank vanno importati senza perdere i primi 16 — il formato è un array, il
  truncate è sicuro, ma va testato l'import di kit vs progetti).
- **(B) Solo chirurgia dei clamp** — song-slot a 15 (`Sequencer.js:397` e
  assegnazioni dirette `:196/:269`) + aggiornare CLAUDE.md. Lo storage 32
  resta come capacità inerte. **Rischio: basso**.

Consiglio: (B) subito, (A) solo se si vuole pulizia definitiva.

---

## 3. Arpeggiatore: bypassa velocity e filter envelope

### Stato: RISOLTO nel sorgente attuale (da verificare su device)
Il bug descritto è esattamente quello documentato e corretto in
`AudioEngine.js:90-101`: i callback dell'Arpeggiator ora passano per
`_triggerVoice/_releaseVoice` (`AudioEngine.js:205-245`), che applicano sia la
velocity sia il filter envelope, come le note live. L'Arpeggiator inoltre
conserva la velocity REALE di ogni tasto (`_heldVelocities`,
`Arpeggiator.js:17-18`, usata in `_buildSequence`, `:80-85`) anche
nell'espansione per ottave.

### Residui trovati durante l'analisi
1. **Knob VEL quasi inerte**: `arpVel` (SynthPanel.jsx:1144) scrive
   `arp.velocity`, che però è solo il *fallback* quando manca la velocity
   reale (`Arpeggiator.js:80`) — cioè quasi mai. O il knob diventa uno
   *scaler* (`vel * arpVel`), o va rimosso. **Rischio fix: basso**.
2. **Timing con `setTimeout`** (`Arpeggiator.js:142-157`): jitter udibile su
   Android sotto carico, e possibile race del gate: il timeout di note-off
   dello step N può scattare DOPO il note-on dello step N+1 sulla stessa nota
   (unica nota tenuta, rate 1/32) e spegnerla subito (`this._lastNote === midi`
   è vero anche per la nuova istanza). Fix robusto: scheduling ad-anticipo
   sul clock audio come fa il Sequencer. **Rischio fix: medio** (riscrittura
   del tick).
3. **Hold + Arp**: il pedale/pulsante Hold non sostiene l'arpeggio (l'arp
   ferma tutto quando `_heldNotes` si svuota, `Arpeggiator.js:56-63`) —
   feature gap, non regressione.
4. **Hold + Arp: i knob mossi durante l'arpeggio non si sentono** (trovato
   2026-07-11, NON RISOLTO — solo analisi, nessun fix applicato). Causa:
   `AudioEngine._lastState` viene aggiornato SOLO da `noteOn()`
   (`AudioEngine.js:187`), mai da `applyState()` (`AudioEngine.js:271-278`,
   chiamato da ogni `setParam`/knob). Le note dell'arpeggio passano da
   `_triggerVoice`/`_releaseVoice` (`AudioEngine.js:209-245`), che leggono
   `this._lastState` — quindi ad ogni step dell'arpeggio (ogni 60-250ms)
   ri-applicano ai nuovi oscillatori i parametri VECCHI (osc mix/detune/ADSR/
   filterEnvAmount), e se `filterEnvAmount > 0` sovrascrivono esplicitamente
   `this._fx.filterNode.frequency` col `filterCutoff` vecchio, cancellando
   l'update live appena fatto dal knob. Su nota normale (non arpeggiata) il
   problema non c'è perché `noteOn` non viene richiamato durante l'hold.
   Fix suggerito (non applicato): aggiornare anche `_lastState` dentro
   `applyState()`, es. `this._lastState = { ...this._lastState, ...state }`
   in testa al metodo. **Rischio fix: basso**, ma non verificato.

---

## 4. Vocoder: dry signal raddoppia a mix 0

### Stato: RISOLTO by-design nel sorgente attuale
`VocoderEngine._buildGraph` non ha NESSUN passthrough dry interno — il
commento a `VocoderEngine.js:144-151` documenta esplicitamente questo caso
("a mix=0 il dry arriverebbe DUE volte…"): l'uscita trasporta **solo** le
bande sommate × mix (`_sumBus → _wetGain → outputGain`,
`VocoderEngine.js:152-156`). A mix 0 il contributo è zero; il dry del synth
viaggia una volta sola per la sua via normale (`masterGain → leslie.inputNode`).
Anche i connect/disconnect sono idempotenti con flag di stato
(`VocoderEngine.js:82-86, 224-255`), quindi nemmeno toggle ripetuti di VOC ON
possono duplicare connessioni.

Il sintomo osservato veniva quasi certamente da una versione precedente (o da
una build in cache, vedi avvertenza in testa). **Azione: solo ri-verifica su
build aggiornata; nessun fix necessario.**

---

## 5. Vocoder: non udibile nei test pratici (REC → VOC ON → parlare)

Il wiring è effettivamente corretto (carrier `fx.masterGain`,
`AudioEngine.js:69-72`; modulatore attaccato in `handleRecStart`,
`App.jsx:188` → `MultiTrackRecorder.getVoiceInputNode`,
`MultiTrackRecorder.js:421`). Le cause probabili sono di **livello segnale**,
in ordine di sospetto:

1. **AEC del microfono (specifico device)** — `initVoiceTrack` chiede
   `echoCancellation: true, noiseSuppression: true`
   (`MultiTrackRecorder.js:279`). Sul telefono il carrier (synth/sequencer)
   esce dallo **speaker**: l'echo canceller lo riconosce come eco e SOPPRIME
   il mic proprio mentre il carrier suona — cioè esattamente quando il vocoder
   potrebbe produrre output. È la causa più coerente col sintomo "wiring
   giusto ma silenzio". Test rapido: provare con le cuffie (niente eco
   acustico → AEC inerte); fix: `echoCancellation: false` (+ eventualmente
   `noiseSuppression: false`) quando il vocoder è attivo. **Rischio: basso**
   (ma peggiora la traccia VOCE registrata se il mic serve a entrambi:
   valutare stream separato o constraint dinamico).
2. **Guadagno wet strutturalmente basso** — catena per banda:
   bandpass Q=5 sul mic → rettificatore → lowpass 25 Hz → makeup ×4
   (`VocoderEngine.js:42-44`): con parlato tipico l'inviluppo per banda è
   ~0.01–0.1 → gain di banda 0.04–0.4; il carrier a sua volta è già filtrato
   da un bandpass Q=5. Con 10 bande log-spaziate 100–8000 Hz il rapporto tra
   centri è ~1.63× ma la banda a Q=5 è solo ~f/5: **gran parte dello spettro
   cade nei buchi tra le bande** (doppio filtraggio, mod+carrier). Risultato:
   wet 10–20 dB sotto il dry. Fix: Q ≈ 1.5–2.5 (banda ≈ spaziatura), makeup
   più alto o normalizzazione sull'uscita (`outputGain` > 1), eventuale
   compressione dell'inviluppo. **Rischio: basso** (parametri, non topologia)
   ma richiede taratura a orecchio/misura.
3. **Mascheramento del dry** — per design l'uscita vocoder si SOMMA al synth
   dry sempre udibile (commento `VocoderEngine.js:144-151`): anche a mix=1 il
   dry non si abbassa. Un vocoder "classico" sostituisce il carrier. Fix
   architetturale: quando enabled, attenuare il dry proporzionalmente al mix
   (es. gain di crossfade su `masterGain → leslie.inputNode`… che però è la
   via diretta di TUTTO il synth: serve un nodo di crossfade dedicato).
   **Rischio: medio** (tocca la via principale del synth).
4. **Vincoli d'uso non ovvi** — serve *contemporaneamente*: REC avviato (solo
   `handleRecStart` attacca il modulatore — VOC ON da solo non basta,
   `App.jsx:176-196`) e **note del synth che suonano** mentre si parla
   (carrier ≠ 0). Se nel test si parlava senza note tenute → silenzio atteso.
   Fix UX: attaccare il modulatore già a `initVoiceTrack`/arming mic, e un
   hint in UI ("suona una nota e parla"). **Rischio: basso**.

Percorso consigliato: misurare su device (CDP + AnalyserNode su
`outputGain`, stessa tecnica usata per il Phaser) per discriminare 1 vs 2,
poi tarare Q/makeup, poi decidere sul crossfade del dry.

---

## 6. Switch Hold: la nota perde l'evidenziazione arancione al rilascio

### Stato: RISOLTO nel sorgente attuale per il pulsante on-screen
La logica attuale fa esattamente ciò che il bug chiede:
- `App.noteOff` (`App.jsx:212-221`): con `holdOnRef.current` true NON rimuove
  la nota da `activeNotes` → il tasto resta arancione dopo il rilascio.
- `toggleHold` (`App.jsx:256-266`): allo spegnimento di Hold spegne solo i
  tasti non più fisicamente premuti (`pressedNotesRef`, `App.jsx:92-98`).
- `Keyboard.jsx:65,83` colora dal prop `active` — nessuno stato visuale locale
  che possa sovrascrivere.

Se il sintomo persiste sul device, prima causa da escludere: build in cache
(vedi avvertenza in testa).

### Buchi REALI trovati nello stesso flusso (da sistemare comunque)
1. **Hold via MIDI CC64 non sincronizza la UI**: `midi.onHold = setHold`
   (`App.jsx:293`) arma il motore ma NON aggiorna `holdOn`/`holdOnRef` → col
   pedale MIDI l'evidenziazione si spegne al rilascio (il bug esatto, ma solo
   via MIDI) e il pulsante Hold mostra lo stato sbagliato. Fix: far passare
   il CC64 da `toggleHold`/un setter condiviso. **Rischio: basso**.
2. **Hold attivato prima del primo suono è un no-op sul motore**:
   `setHold` usa `engRef.current?.` (`App.jsx:237`) — prima di `initEngines`
   non fa nulla; la UI resta "ON" ma il motore no (desync inverso: tasto
   arancione, suono che si spegne). Fix: ri-applicare `holdOn` al motore
   dentro `initEngines`. **Rischio: basso**.

---

## 7. Leslie-live vs applyState (qualsiasi knob spegne il Leslie LIVE)

### Stato: RISOLTO (sessione 2026-07-11, verificato su device)
Implementata la soluzione (A) qui sotto, in due passaggi:
1. Diff-based su `leslieMode` in `AudioEngine.applyState` (`AudioEngine.js:279-282`,
   nuovo campo `_lastAppliedLeslieMode`) e in `SynthEffects.applyState`
   (`SynthEffects.js:791-795`, nuovo campo `_lastAppliedLeslieMode`).
2. Lo stesso identico trattamento è stato poi esteso anche a `leslieDepth`
   in `AudioEngine.applyState` (`AudioEngine.js:283-286`, nuovo campo
   `_lastAppliedLeslieDepth`), che era rimasto fuori dal primo giro e veniva
   ancora riapplicato incondizionatamente ad ogni knob (`LeslieEngine.setDepth`
   → `_apply()`, ri-schedulava tutte le rampe horn/drum ad ogni chiamata).

`LeslieEngine.js` e i due pulsanti LIVE (`setLiveLeslieMode`/`setLeslie`) non
sono stati toccati in nessuno dei due passaggi.

Nota metodologica: al primo giro di test su device il fix è sembrato non
avere effetto — causa non il codice ma la nota trappola service worker
(`install -r` conserva la cache Workbox, primo avvio serve il bundle
precedente). Verificato chiudendo/riaprendo l'app due volte dopo l'install.

### Causa radice (certa)
`leslieMode` è in `DEFAULTS` (`SynthPresets.js:61`) quindi è SEMPRE presente
nello stato. Ogni `setParam` (qualsiasi knob, anche il MotionPad e i CC MIDI
1/7, `App.jsx:223-227,294-297`) chiama `engRef.applyState(fullState)`, che
riapplica il modo del preset in DUE punti:
- `AudioEngine.applyState` → `this._leslie.setMode(state.leslieMode)`
  (`AudioEngine.js:273-275`) — il dual-rotor "Phasing" (LeslieEngine);
- `SynthEffects.applyState` → `this._applyLeslie(state.leslieMode ?? 0)`
  (`SynthEffects.js:784-785`, implementazione `:941-966`) — tremolo/vibrato.

I pulsanti LIVE invece pilotano gli stessi due sistemi via
`setLiveLeslieMode` (`AudioEngine.js:263-267`) **senza scrivere nello stato**
(per design, `App.jsx:114-118,240`). Risultato: il primo knob toccato dopo
l'accensione LIVE ripristina il `leslieMode` del preset (tipicamente 0 = OFF)
→ il Leslie si ferma. Nessuna modifica necessaria a `LeslieEngine.js`.

### Soluzioni (tutte fuori da LeslieEngine.js)
- **(A) Applicazione diff-based** *(consigliata)* — `AudioEngine` memorizza
  `_lastAppliedLeslieMode`; in `applyState` applica il Leslie **solo se
  `state.leslieMode` è cambiato** rispetto all'ultima applicazione da stato.
  I knob (leslieMode invariato) non toccano più il Leslie; il load di un
  preset con modo diverso continua a funzionare. Stesso trattamento in
  `SynthEffects.applyState` (o farla governare da AudioEngine). Caso limite:
  preset nuovo con lo STESSO leslieMode del precedente non "riprende" il
  controllo dal LIVE — accettabile. **Rischio: basso**.
- **(B) Flag di override live** — `setLiveLeslieMode` setta
  `_liveLeslieOverride = mode`; `applyState` salta il Leslie finché l'override
  è attivo; il load preset lo azzera (via un flag esplicito su `loadPreset`,
  che oggi passa dallo stesso `applyState` — servirebbe distinguere i due
  percorsi, es. `applyState(state, {fromPreset:true})`). Semantica più
  chiara, un filo più invasiva. **Rischio: basso-medio**.
- **(C) I pulsanti LIVE scrivono nello stato** (`setParam("leslieMode", …)`) —
  minimo codice, ma cambia la semantica "non tocca il preset" (un SAVE slot
  dopo l'uso dei pulsanti salverebbe il modo live). **Rischio: basso** tecnico,
  **medio** di prodotto.

Nota collegata: `App.jsx:120-124` sincronizza i pulsanti LIVE da
`synth.leslieMode` — con (A) o (B) la UI resta coerente al load preset.

---

## 8. Voice pooling: valutazione di fattibilità

### Architettura attuale
Ogni `noteOn` costruisce da zero il grafo della voce: fino a ~10-14 nodi
(3 osc + sub + 2 noise source + gain per-osc + envelope per-osc + rami FM
condizionali, `SynthEngine.js:301-456`), con `connect` di pitchBend/LFO per
oscillatore (`:312-313`) e teardown differito via `setTimeout` + `_killOscs`
(`:490-494`). Gli slot voce (`_voices`, max 8, `SynthEngine.js:62,133`) sono
già pooling *logico* (steal oldest-first, `_getFreeVoice` `:169-178`);
Performance Mode limita solo quanti slot si usano (`setMaxVoices`,
`:142-144`).

### Cosa comporterebbe il pooling dei NODI audio
Vincolo Web Audio: `OscillatorNode.stop()` è one-shot — un oscillatore
poolato non si ferma mai, si azzera il suo envelope. Quindi:
- **Costo fisso**: 8 voci × ~6 sorgenti = ~48 sorgenti always-on **per
  istanza** di SynthEngine. Con la lazy-init attuale ci sono fino a 5 istanze
  (live + 4 tracce, `AudioEngine.js:109-116,345-360`) → ~240 sorgenti se le
  tracce si scaldano tutte. La lazy-init nasce proprio per evitare "24
  oscillatori always-on" (commento `AudioEngine.js:110-112`): il pooling
  pieno la vanifica.
- **Topologia variabile per nota**: FM on/off cambia il routing
  (osc2→frequency di osc1 vs additive, `SynthEngine.js:332-399`), noise
  on/off, wavetable vs tipo base, envelope per-osc con destinazioni diverse.
  Un pool deve preallocare il SUPERSET e gestire ogni variante coi gate —
  riscrittura sostanziale di `noteOn` con alto rischio di regressioni sonore
  (click ai retrigger, code di release, portamento, hold monofonico).
- **Interazione con Performance Mode**: in positivo, un pool permetterebbe a
  ECO di *spegnere davvero* le sorgenti oltre il limite (oggi il limite è solo
  logico). In negativo, ECO pagherebbe comunque il costo del pool della
  istanza live se non si ridimensiona dinamicamente.

### Raccomandazione
**Rischio: alto, beneficio: non dimostrato — rinviare.** Il crackle che
motivava l'idea risulta già risolto (commit `56b25aa`). Prima di qualsiasi
pooling: misurare su device (CDP) se i noteOn causano ancora spike (GC o
graph-build). Se servisse, percorsi incrementali a rischio decrescente di
beneficio ma crescente di sicurezza:
1. ridurre i nodi per nota nei casi comuni (già in parte condizionale);
2. pool dei soli GainNode/envelope (restartabili) mantenendo osc one-shot;
3. pool completo SOLO sull'istanza live, mai sulle tracce (preserva la
   lazy-init).

### Finding collegato (emerso dall'analisi, non in lista)
`AudioEngine.setPerformanceMode` chiama
`this._fx?.setParam?.({ shimmerAmount: 0, granularMix: 0 })`
(`AudioEngine.js:299`), ma **`SynthEffects` non ha un metodo `setParam`** (il
`setParam(name, value)` a `SynthEffects.js:1063` appartiene alla classe
`OscFX`) → l'optional chaining lo rende un no-op silenzioso: **ECO non azzera
shimmer/granular**. Era uno dei fix del commit revertito `24250c7`; da
reintrodurre in forma minimale (es. `this._fx?.applyState?.({...stato
corrente, shimmerAmount:0, granularMix:0})` o un metodo dedicato).

---

## Ordine di priorità consigliato

| # | Bug | Rischio fix | Note |
|---|-----|-------------|------|
| 1 | **#7 Leslie-live** | — | ✅ RISOLTO 2026-07-11 (diff-based su leslieMode + leslieDepth) |
| 2 | **#6 Hold — verifiche + CC64** | Basso | Prima verificare su build 33 (probabile falso positivo da cache); fix CC64/pre-init comunque utili |
| 3 | **#5 Vocoder udibilità** | Basso→medio | Prima misurare su device (cuffie per escludere AEC), poi Q/makeup, per ultimo il crossfade dry |
| 4 | **#1 LFO→Filter sequencer** | Medio-alto | Decisione architetturale (filtro per-traccia); nel frattempo documentare la limitazione |
| 5 | **#2 Drum bank** | Basso (opzione B) | Clamp song-slot + doc; normalizzazione completa solo se si vuole pulizia |
| 6 | **#3 Arp residui** | Basso→medio | Knob VEL (basso); scheduler su clock audio (medio) solo se il jitter è udibile |
| 7 | **#4 Vocoder doubling** | — | Solo ri-verifica su build aggiornata, poi chiudere |
| 8 | **#8 Voice pooling** | Alto | Rinviare; prima misure. Reintrodurre però subito il fix `setParam` ECO (finding collegato, rischio basso) |
