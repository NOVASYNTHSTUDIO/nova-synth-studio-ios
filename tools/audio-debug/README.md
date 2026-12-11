# Strumenti di diagnosi audio su device Android

Script Node (nessuna dipendenza: usano il `WebSocket` nativo, richiedono Node ≥ 22) per
ispezionare il grafo Web Audio della build **release** installata sul telefono, tramite il
protocollo CDP. Vivono fuori da `src/`, quindi non entrano nel bundle Vite e non hanno
alcun effetto sull'app.

Nati dall'indagine del 23/08/2026 sul crepitio Android. Non sono codice di produzione:
servono a misurare, non a correggere.

## Due strade per arrivare al device

### A — dev server (default dal 25/08/2026)

**Dal 23/08/2026 sera il sideload locale non è più possibile:** sul telefono è installata
la build firmata da **Google Play**, e Play App Signing la ri-firma con la chiave di
Google, quindi un APK firmato in locale non avrà mai firma compatibile
(`INSTALL_FAILED_UPDATE_INCOMPATIBLE`). Disinstallare per fare spazio cancella il
localStorage: 8 slot preset utente, `nova_projects`, i kit del sequencer,
`nova_founder_status`.

Si misura quindi servendo l'app dal PC e aprendola in **Chrome sul telefono**. Stesso
hardware, stesso Chromium, stesso AudioTrack — ma **non** è la WebView di Capacitor, il
che va tenuto presente se un sintomo non si riproduce.

```sh
npm run dev -- --host
ADB=/d/ANDROIDSTUDIO_CHRISTIANBROGI/platform-tools/adb.exe
$ADB reverse tcp:5173 tcp:5173          # il telefono raggiunge il PC su localhost
# sul telefono: Chrome -> http://localhost:5173
$ADB forward tcp:9222 localabstract:chrome_devtools_remote
curl -s http://localhost:9222/json      # -> webSocketDebuggerUrl della scheda
```

Il vantaggio decisivo: **`webContentsDebuggingEnabled` resta `false`**. Quel flag riguarda
solo la WebView di Capacitor, quindi con questa strada non c'è alcun rischio di spedirlo
per errore su Play, e ogni modifica JS è visibile con un reload invece che con una
ricompilazione.

### B — build release nella WebView (solo se serve la WebView vera)

1. `capacitor.config.json` → `"webContentsDebuggingEnabled": true`
   (**rimettere a `false` prima di qualsiasi build destinata a Play**).
2. Pipeline completa, obbligatoria ad ogni modifica JS — saltare i primi due passi produce
   un APK con codice vecchio e versionCode nuovo:
   `npm run build` → `npx cap sync android` → `gradlew.bat assembleRelease` → `adb install -r`
   (oggi l'ultimo passo fallisce: vedi la strada A).
3. Forward CDP. Il nome del socket contiene il **pid e cambia ad ogni riavvio dell'app**:

```sh
ADB=/d/ANDROIDSTUDIO_CHRISTIANBROGI/platform-tools/adb.exe
$ADB shell cat /proc/net/unix | tr -d '\r' | grep webview_devtools   # -> webview_devtools_remote_<pid>
$ADB forward tcp:9222 localabstract:webview_devtools_remote_<pid>
curl -s http://localhost:9222/json                                   # -> webSocketDebuggerUrl
```

`tr -d '\r'` non è un vezzo: senza, ogni `grep` sull'output di `adb shell` fallisce.

## Script

| Script | Uso |
|---|---|
| `cdp.mjs <ws> "<espr>"` | valuta un'espressione nella pagina e stampa il risultato JSON |
| `read-probes.mjs <ws>` | legge le sonde installate e aggrega il drift **in-page** (non trasferisce i campioni grezzi) |
| `cond.mjs <ws> <A\|B\|C>` | commuta i loop rAF: A = normali, B = loop vuoto senza disegno, C = idle totale |
| `worklet.mjs <ws>` | installa un AudioWorklet rilevatore di click sull'uscita del limiter |
| `renderload.mjs <ws> init` | patcha `connect()` e il costruttore di `AudioContext` **a inizio documento**, poi ricarica |
| `renderload.mjs <ws> measure <etichetta> [sec]` | misura una condizione d'uso: carico del thread audio, click, ricostruzioni del contesto |
| `fullscreen.mjs <ws> [sec]` | arma lo schermo intero al primo tocco: senza, la tastiera resta sotto il bordo visibile |
| `tocca.mjs <ws> [durataMs] [tasti]` | preme uno o più tasti via CDP e verifica che ne esca segnale — stimolo ripetibile |
| `risali.mjs <ws> [sec] [maxNodi] [maxProf] [idPartenza]` | risale la catena a monte del limiter, misurando dove nasce la discontinuità |
| `voci.mjs <ws> [sec] [busA] [busB]` | correla i glitch col ciclo di vita delle voci (attacco / rilascio / riuso) |

### `renderload.mjs` — misura del carico per condizione

Scritto il 25/08/2026 per l'indagine sul crepitio con sequencer + batteria + note live.
Restituisce tre grandezze insieme, perché nessuna da sola è conclusiva:

- **`renderCapacity`** — quanto del budget di ogni quanto è consumato, e `underrunRatio`.
  È l'unica misura che dice *"il thread audio non ce la fa"*. **Non è garantita su ogni
  Chromium**: viene sondata a runtime e, se assente, si ricade su un worklet che cronometra
  l'intervallo fra due `process()` consecutive. Il report dice sempre quale delle due è
  stata usata — non dare per scontata la disponibilità.
- **`clickDetector`** — legge il worklet di `worklet.mjs`. Carico basso *insieme a* salti di
  campione alti significa che il crepitio **non** è un underrun ma un bug nostro di gain o
  di scheduling. È la distinzione che decide dove cercare.
- **`ricostruzioniAudioContext`** — quanti contesti sono stati creati e chiusi dentro la
  finestra. Ricreare il contesto mentre si suona interrompe l'audio per definizione, a
  prescindere dal carico. Sospetto aperto dal 23/08: ~10 ricostruzioni contro 2-3
  commutazioni utente.

`init` va lanciato **una volta per sessione, prima di tutto**: installa la patch via
`Page.addScriptToEvaluateOnNewDocument` e ricarica, così il registro degli archi vede il
grafo dal primo `connect()`. Sostituisce il trucco di agosto di commutare la modalità
buffer per farsi catturare la catena.

Ordine di una sessione: `init` → tocca un tasto (i motori sono lazy-init) → `worklet.mjs`
→ un `measure <etichetta>` per ogni condizione, cambiando lo stato dell'app fra uno e
l'altro.

## Cose che è costato scoprire

- **`window.__novaVocoder.ctx` è l'AudioContext live.** È l'unico gancio esposto dall'app:
  da lì si arriva a tutto il resto senza aggiungere codice di debug al sorgente.
- **Per ottenere i riferimenti a tutti i nodi** (`masterGain`, `leslie`, `_finalLimiter` non
  sono globali, e Web Audio non permette di esplorare il grafo): patchare
  `AudioNode.prototype.connect` per registrare gli archi, poi **commutare la modalità buffer
  dalle impostazioni** — `switchBufferMode` chiude il contesto e ricostruisce l'intera
  catena, e la patch la cattura per intero.
- **Risolvere i nodi per contesto, mai per id**: ad ogni ricostruzione gli id vecchi puntano
  a contesti morti, e `connect()` fallisce con `InvalidAccessError`. Filtrare con
  `ref.context === ctx`.
- Verso `destination` arrivano **due** rami: il `_finalLimiter` e un `GainNode` a `0.0001`,
  che è l'oscillatore **keep-alive** di `SynthEngine` (inudibile, −80 dB) — non un bypass.
- `probeLatencyMode()` crea un AudioContext temporaneo di 3 nodi: compare nella cattura del
  grafo e non fa parte della catena vera.

## Limiti degli strumenti — non fidarsi dei loro silenzi

- **`AnalyserNode` ha due punti ciechi**: vede 2048 campioni ogni 50 ms (~15% dell'audio non
  è mai ispezionato) e **somma i canali in mono**, quindi un transiente su un solo canale è
  dimezzato e due in controfase si cancellano. Con stereo width e auto-pan in catena non è
  teoria. `worklet.mjs` esiste per questo: gira sul thread audio e vede ogni campione di
  entrambi i canali.
- **La misura del drift** (`performance.now()` vs `ctx.currentTime` ogni 100 ms) non risolve
  glitch sotto i ~10 ms: un'assenza di drift non dimostra l'assenza di dropout.
- **Trappola service worker**: dopo `install -r` il primo avvio serve il bundle precedente
  dalla cache Workbox. Verificare sempre che un simbolo nuovo esista davvero nella pagina
  prima di dare per buona una misura.
