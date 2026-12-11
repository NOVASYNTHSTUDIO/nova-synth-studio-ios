/**
 * NOVA — BytebeatOfflineEngine.js
 *
 * Bounce OFFLINE di una formula Bytebeat in WAV con qualità piena (44.1 kHz
 * di default) su un OfflineAudioContext DEDICATO: stesso pattern di isolamento
 * di BounceRender.js applicato al Bytebeat Lab.
 *
 * ISOLAMENTO TOTALE dal realtime: il render non tocca alcun nodo audio vivo.
 * Il contesto offline è creato da zero e muore con la funzione; il grafo live
 * di AudioEngine (bus bytebeat, Leslie, catena finale, destination condiviso)
 * non viene mai letto né modificato. Zero regressioni possibili sul percorso
 * realtime — stessa filosofia di BounceRender ("solo dati, mai nodi vivi").
 *
 * GENERAZIONE SICURA, MAI IN TIMEOUT: i campioni sono prodotti da un Web
 * Worker dedicato e TERMINABILE (stesso schema di BytebeatEngine.js), non dal
 * thread audio. Una formula patologica (es. ciclo infinito) blocca al più il
 * worker: viene terminata, la parte restante del buffer viene riempita di
 * silenzio e il bounce COMPLETA SEMPRE con la durata richiesta. Nessun errore
 * "timeout" / "ciclo infinito": al peggio si esporta un WAV con coda di
 * silenzio. Il thread principale non viene mai bloccato (il worker gira su un
 * thread separato) e il thread audio del contesto offline resta libero.
 *
 * RENDER MASTER OFFLINE: i campioni generati (completi di eventuale silenzio)
 * passano in un OfflineAudioContext dedicato con la catena master del live
 * (trim 0.7 → master → limiter → clip brickwall) per applicare in modo
 * deterministico limiting/clipping identici al percorso reale, poi WAV via
 * Exporter. La durata esatta richiesta è garantita: il buffer di lavoro ha
 * lunghezza rate × durationSeconds (con il rate effettivo del contesto).
 *
 * DETERMINISMO: stesso codice + stesso rate + stessa durata → stesso buffer,
 * campione per campione (il contatore t riparte da 0). La catena master è
 * quella del live, quindi ampiezza e timbro restano coerenti col suonato.
 *
 * GRAFO OFFLINE:
 *   Worker (formula, campioni) → AudioBuffer → trim 0.7 → master → limiter
 *                                              → clip(brickwall) → destination
 *
 * LIMITAZIONI: la Leslie e gli effetti a valle del bus bytebeat live non
 * vengono ricostruiti (come in BounceRender); il bounce esce pulito dal
 * master. `rate` può essere arrotondato dal browser a un sample rate
 * supportato: il risultato riporta il rate effettivo. Durate lunghe (minuti)
 * richiedono memoria proporzionale (buffer Float32 in RAM).
 */

import { Exporter } from "./Exporter.js";
import { makeMasterClipCurve } from "./AudioEngine.js";
import { validateFormula } from "./BytebeatPresets.js";

// ── Costanti ────────────────────────────────────────────────────────────────
const DEFAULT_FILENAME = "nova-bytebeat-bounce.wav";

// Trim di sorgente: stesso valore del gain interno di BytebeatEngine (0.7),
// così il bounce suona alla stessa ampiezza del bytebeat live.
const SOURCE_GAIN = 0.7;

// Attesa massima per la compilazione della formula nel worker. Se la formula
// è bloccata a t=0 (ciclo infinito) NON si lancia un errore: si termina il
// worker e si esporta un WAV di silenzio. Solo gli errori immediati di
// sintassi vengono riportati all'utente.
const COMPILE_TIMEOUT_MS = 1500;

// Guardia di RECUPERO per ogni batch di campioni: se il worker non risponde
// entro questo tempo viene terminato e il resto del buffer resta in silenzio.
// Non è un errore né un timeout del bounce: garantisce che il render COMPLETI
// sempre, qualsiasi formula ci sia.
const GEN_BLOCK_TIMEOUT_MS = 10000;

// Timeout dei fogli di condivisione dell'export BYTE: se la chiamata non si
// chiude (es. navigator.share che nel WebView non apre il foglio), il timeout
// forza il fallback invece di lasciare la UI ferma al 100%.
const SHARE_TIMEOUT_MS = 10000;

// Limiti per i passi del salvataggio Capacitor: mai lasciare la UI in attesa
// oltre questi valori (in alcuni WebView le promise possono non chiudersi).
const B64_TIMEOUT_MS   = 5000;
const WRITE_TIMEOUT_MS = 10000;

// Rate del contenitore WAV esportato: i WebView Android non aprono i dialog di
// salvataggio/condivisione nativi per WAV a basso sample rate (8000/11025 Hz),
// mentre i 44100 Hz funzionano sempre. Il buffer viene upsamplato a questo
// rate (sample hold) SOLO in fase di export: il render resta al rate scelto.
const EXPORT_RATE = 44100;

// Dimensione dei blocchi prodotti dal worker e dei batch richiesti dal main.
const BLOCK_SIZE   = 4096;
const BATCH_BLOCKS = 256;            // 1.048.576 campioni (~4 MB) per messaggio
const MIN_RATE = 8000;
const MAX_RATE = 96000;
const MIN_DURATION_SEC = 0.05;
const MAX_DURATION_SEC = 300;        // fino a 5 minuti di bounce

// ── Sorgente del Web Worker di generazione ──────────────────────────────────
// Stesso schema di BytebeatEngine.js: la formula è compilata SOLO qui dentro,
// i global di rete/storage sono azzerati, i campioni arrivano a blocchi via
// postMessage. Il worker è TERMINABILE: una formula che si impianta viene
// uccisa e il bounce prosegue in silenzio.
const _WORKER_SRC = `
"use strict";

// Riferimento catturato PRIMA dell'indurimento (come in BytebeatEngine).
const __post = self.postMessage.bind(self);

// Indurimento del contesto del worker: niente DOM/window di base, ma i global
// di rete/storage vanno azzerati comunque (un worker di base fetch ce l'ha).
(function harden() {
  const banned = [
    "fetch", "XMLHttpRequest", "WebSocket", "EventSource", "importScripts",
    "indexedDB", "caches", "navigator", "location", "BroadcastChannel",
    "SharedWorker", "Worker", "createImageBitmap", "open", "sessionStorage",
    "localStorage", "Notification", "reportError",
  ];
  for (const k of banned) {
    try { self[k] = undefined; } catch (e) {}
    try { delete self[k]; } catch (e) {}
  }
})();

let fn = null;
let mode = "float";
let t = 0;
let blockSize = 4096;

self.onmessage = function (e) {
  const msg = e.data || {};

  if (msg.cmd === "init") {
    mode      = msg.mode === "8bit" ? "8bit" : "float";
    t         = msg.t >>> 0;
    blockSize = msg.blockSize > 0 ? msg.blockSize : 4096;
    try {
      fn = new Function("t", "return (" + msg.code + ");");
      // Prova a freddo: intercetta errori di sintassi e quelli che scattano
      // subito, prima di avviare la generazione.
      fn(0);
      __post({ type: "ready" });
    } catch (err) {
      fn = null;
      __post({ type: "error", message: String((err && err.message) || err) });
    }
  } else if (msg.cmd === "gen") {
    if (!fn) { __post({ type: "error", message: "Formula non compilata." }); return; }
    const blocks = Math.max(1, (msg.blocks >>> 0) || 1);
    const out = new Float32Array(blocks * blockSize);
    for (let i = 0; i < out.length; i++) {
      let v = 0;
      // try dentro il ciclo: una formula che tira per certi valori di t deve
      // produrre silenzio su quel campione, non fermare la generazione.
      try { v = fn(t); } catch (err) { v = 0; }
      if (mode === "8bit") {
        out[i] = (Number.isFinite(v) ? (v & 255) : 128) / 128 - 1;
      } else {
        out[i] = Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0;
      }
      t++;
    }
    __post({ type: "chunk", samples: out }, [out.buffer]);
  }
};
`;

/** Crea il worker dal sorgente stringa (Blob URL): nessun file da gestire. */
function createWorker() {
  const url = URL.createObjectURL(
    new Blob([_WORKER_SRC], { type: "application/javascript" })
  );
  const worker = new Worker(url);
  URL.revokeObjectURL(url);   // il worker ha già caricato lo script
  return worker;
}

// ── Export WAV dedicato (sezione BYTE, isolato dal Recorder) ────────────────
// Queste funzioni NON toccano Exporter.downloadWAV/saveBlob (usati dal tab
// REC, che resta invariato e funzionante): il bounce BYTE ha il proprio flusso
// di salvataggio/condivisione, sempre BOUNDED da timeout per non bloccare la
// UI al 100% né nascondere il bottone.

/**
 * Race con timeout: se `promise` non si chiude entro `ms`, risolve con
 * `fallbackValue`. Evita che lo share sheet lasci la UI ferma al 100%.
 */
async function _withTimeout(promise, ms, fallbackValue) {
  let timer = null;
  try {
    // await: il finally (clearTimeout) gira SOLO a promise risolta, mai
    // prima — altrimenti il timer verrebbe annullato all'istante.
    return await Promise.race([
      promise,
      new Promise((resolve) => { timer = setTimeout(() => resolve(fallbackValue), ms); }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Converte un Blob in un File con nome (per navigator.share / canShare). */
function _blobToFile(blob, filename) {
  return new File([blob], filename, {
    type: blob.type || "application/octet-stream",
    lastModified: Date.now(),
  });
}

/** Blob → base64 (per @capacitor/filesystem). */
function _blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload  = () => resolve(reader.result.split(",")[1]);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

/**
 * Prova navigator.share con File (bounded, mai in hang).
 * @returns {Promise<boolean>} true se il flusso è gestito; false = fallback.
 */
async function _shareWavFile(blob, filename) {
  try {
    if (typeof navigator === "undefined") return false;
    if (typeof navigator.share !== "function" || typeof navigator.canShare !== "function") return false;
    let file;
    try {
      file = _blobToFile(blob, filename);
      if (!navigator.canShare({ files: [file] })) return false;
    } catch (err) {
      return false;   // condivisione di file non supportata
    }
    return await _withTimeout(
      navigator.share({
        files: [file],
        title: "Bytebeat Bounce",
        text:  "WAV export",
      }).then(
        () => true,
        (err) => {
          // L'utente ha chiuso il foglio: flusso gestito, niente fallback.
          if (err?.name === "AbortError") return true;
          console.warn("[BytebeatOffline] navigator.share non riuscito, fallback.", err);
          return false;
        }
      ),
      SHARE_TIMEOUT_MS,
      false
    );
  } catch (err) {
    console.warn("[BytebeatOffline] navigator.share errore imprevisto.", err);
    return false;
  }
}

/** Download classico <a download> (solo dove non c'è share). */
function _anchorDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Upsample nearest-neighbor (sample hold) verso EXPORT_RATE (44100 Hz).
 * Nei WebView Android i file WAV a basso sample rate (es. 8000 Hz) non aprono
 * i dialog di salvataggio/condivisione nativi, mentre i 44100 Hz funzionano
 * sempre. Ogni campione viene "tenuto" sui frame 44.1k, preservando gli step
 * 8-bit (timbro autentico). Ritorna lo stesso buffer se già a 44100 o sopra.
 */
function _upsampleForExport(buffer) {
  const srcRate = buffer?.sampleRate ?? 0;
  if (!srcRate || srcRate >= EXPORT_RATE) return buffer;
  const src = buffer.getChannelData(0);
  if (!src || src.length === 0) return buffer;
  const ratio = EXPORT_RATE / srcRate;
  const dstLen = Math.max(1, Math.round(src.length * ratio));
  const dst = new Float32Array(dstLen);
  const last = src.length - 1;
  for (let i = 0; i < dstLen; i++) {
    dst[i] = src[Math.min(last, Math.floor(i / ratio))];
  }
  return {
    numberOfChannels: 1,
    length: dstLen,
    sampleRate: EXPORT_RATE,
    getChannelData: () => dst,
  };
}

/**
 * Esporta la WAV del bounce BYTE:
 *  1. Android nativo (Capacitor): Filesystem + plugin Share — percorso
 *     affidabile nel WebView (il file resta su disco anche se il foglio si
 *     chiude), bounded, mai in hang.
 *  2. Browser/desktop: navigator.share con File (bounded), poi download
 *     classico <a download>.
 * Non lancia MAI per problemi di condivisione: al peggio il file è su disco
 * (Android) o parte l'anchor (desktop). Ritorna il percorso su Android.
 */
async function exportBytebeatWAV(buffer, filename) {
  let blob;
  try {
    blob = Exporter.toWAV(buffer);
  } catch (err) {
    console.warn("[BytebeatOffline] Conversione WAV fallita.", err);
    throw new Error("Conversione WAV non riuscita. Riprova.");
  }

  // 1. Android nativo (Capacitor): percorso affidabile nel WebView.
  //    La WAV va scritta in Directory.Cache (scrivibile su TUTTE le versioni
  //    Android senza permessi; Documents/ExternalStorage sono bloccati da
  //    Scoped Storage) e condivisa tramite l'URI nativo risolto con
  //    Filesystem.getUri: il plugin Share non accetta path grezzi.
  if (typeof window !== "undefined" && window.Capacitor?.isNativePlatform?.()) {
    try {
      const { Filesystem, Directory } = await import("@capacitor/filesystem");
      const { Share } = await import("@capacitor/share");
      // Ogni passo è BOUNDED: mai lasciare la UI ferma al 100%.
      const base64 = await _withTimeout(_blobToBase64(blob).then(b => b, () => null), B64_TIMEOUT_MS, null);
      if (!base64) throw new Error("base64 non generato");
      const written = (await _withTimeout(
        Filesystem.writeFile({
          path: filename,
          data: base64,
          directory: Directory.Cache,
        }).then(r => r, () => null),
        WRITE_TIMEOUT_MS,
        null
      )) ?? {};
      if (!written.uri) throw new Error("file non scritto");
      // URI nativo (content://) richiesto da Share per Scoped Storage.
      const uriResult = (await _withTimeout(
        Filesystem.getUri({ path: filename, directory: Directory.Cache }).then(r => r, () => null),
        WRITE_TIMEOUT_MS,
        null
      )) ?? {};
      if (!uriResult.uri) throw new Error("URI non risolto");
      // Share best-effort e BOUNDED: il file è già su disco (cache).
      await _withTimeout(
        Share.share({ title: "Bytebeat Bounce", text: "WAV export", url: uriResult.uri }).then(() => {}, () => {}),
        SHARE_TIMEOUT_MS,
        null
      );
      return `cache/.../${filename}`;
    } catch (err) {
      console.warn("[BytebeatOffline] Percorso Capacitor fallito, retry Web Share.", err);
    }
    // Nel WebView l'anchor <a download> non apre nulla: se nemmeno
    // navigator.share gestisce il flusso, si segnala un errore pulito invece
    // di fallire in silenzio (la UI mostra l'errore e ripristina il bottone).
    if (await _shareWavFile(blob, filename)) return null;
    throw new Error("Salvataggio WAV non riuscito su Android. Riprova.");
  }

  // 2. Browser/desktop: navigator.share con File (bounded), poi download.
  if (await _shareWavFile(blob, filename)) return null;
  try {
    _anchorDownload(blob, filename);
    return null;
  } catch (err) {
    console.warn("[BytebeatOffline] Download anchor fallito.", err);
    throw new Error("Salvataggio WAV non riuscito. Riprova.");
  }
}

/**
 * Bounce OFFLINE di una formula Bytebeat in WAV.
 *
 * La formula viene validata (blocklist), compilata in un Web Worker terminabile
 * e valutata campione per campione: la UI non si blocca mai e il bounce
 * COMPLETA SEMPRE (al peggio con silenzio), senza errori di timeout.
 *
 * @param {string} bytebeatCode  espressione in una sola variabile `t` (come il live)
 * @param {object} [opts]
 * @param {string}  [opts.mode="float"]       "float" | "8bit" (conversione come il live)
 * @param {number}  [opts.rate=44100]         sample rate del contesto offline
 * @param {number}  [opts.durationSeconds=10] durata del render (t parte da 0)
 * @param {string}  [opts.filename="nova-bytebeat-bounce.wav"] nome del file WAV
 * @param {Function}[opts.onProgress]         callback (0..1)
 * @returns {Promise<{buffer, duration, sampleRate, path}>}
 */
export async function bounceBytebeat(bytebeatCode, {
  mode = "float",
  rate = 44100,
  durationSeconds = 10,
  filename = DEFAULT_FILENAME,
  onProgress = null,
} = {}) {

  // ── 1. Validazione e sanificazione (prima barriera, deterministica) ───────
  if (typeof bytebeatCode !== "string" || !bytebeatCode.trim()) {
    throw new Error("BytebeatOffline: formula vuota.");
  }
  const check = validateFormula(bytebeatCode);
  if (!check.ok) throw new Error(`BytebeatOffline: ${check.reason}`);

  const safeMode = mode === "8bit" ? "8bit" : "float";
  const safeRate = Number.isFinite(Number(rate)) && Number(rate) > 0
    ? Math.min(MAX_RATE, Math.max(MIN_RATE, Math.round(Number(rate))))
    : 44100;
  const safeDur = Number.isFinite(Number(durationSeconds)) && Number(durationSeconds) > 0
    ? Math.min(MAX_DURATION_SEC, Math.max(MIN_DURATION_SEC, Number(durationSeconds)))
    : 10;

  // ── 2. Contesto offline isolato (nessun nodo live) ────────────────────────
  let ctx;
  try {
    // Costruito con una lunghezza provvisoria: si legge poi il rate effettivo
    // che il browser ha assegnato e, se diverso da quello richiesto, si
    // ricrea con la lunghezza ESATTA per durationSecondsRequested.
    ctx = new OfflineAudioContext(1, Math.max(1, Math.round(safeRate * safeDur)), safeRate);
  } catch (err) {
    throw new Error(`BytebeatOffline: sample rate ${safeRate} Hz non supportato dal browser.`);
  }
  const actualRate = ctx.sampleRate;
  const length = Math.max(1, Math.round(actualRate * safeDur));
  if (ctx.length !== length) {
    ctx = new OfflineAudioContext(1, length, actualRate);
  }

  // Catena master speculare al percorso live del bytebeat (BytebeatEngine →
  // bus → finalLimiter → finalClip) e a BounceRender: trim sorgente → master
  // → limiter → clip(brickwall). NESSUN nodo condiviso con AudioEngine.
  const sourceGain = ctx.createGain();
  sourceGain.gain.value = SOURCE_GAIN;

  const master = ctx.createGain();
  master.gain.value = 1;

  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -1;
  limiter.knee.value      = 6;
  limiter.ratio.value     = 20;
  limiter.attack.value    = 0.003;
  limiter.release.value   = 0.1;

  const clip = ctx.createWaveShaper();
  clip.oversample = "2x";
  clip.curve = makeMasterClipCurve();

  sourceGain.connect(master);
  master.connect(limiter);
  limiter.connect(clip);
  clip.connect(ctx.destination);

  // Buffer di lavoro della lunghezza ESATTA richiesta (già azzerato: se la
  // formula si blocca subito, il silenzio è già pronto).
  const buffer = ctx.createBuffer(1, length, actualRate);
  const data = buffer.getChannelData(0);

  // ── 3. Generazione campioni in un worker TERMINABILE ──────────────────────
  // La formula viene compilata ed eseguita SOLO qui. Se si blocca, il worker
  // viene ucciso e il resto del buffer resta in silenzio: nessun errore.
  let worker = null;
  try {
    worker = createWorker();
  } catch (err) {
    console.warn("[BytebeatOffline] Worker non disponibile: bounce in silenzio.", err);
  }

  if (worker) {
    // Handshake di compilazione: risposta "ready" (ok) o "error" (sintassi).
    const initResult = await new Promise((resolve) => {
      const timer = setTimeout(() => resolve({ ok: false, reason: "timeout" }), COMPILE_TIMEOUT_MS);
      worker.onmessage = (e) => {
        const m = e.data || {};
        if (m.type === "ready") { clearTimeout(timer); resolve({ ok: true }); }
        else if (m.type === "error") { clearTimeout(timer); resolve({ ok: false, reason: "compile", message: m.message }); }
      };
      worker.onerror = () => { clearTimeout(timer); resolve({ ok: false, reason: "worker" }); };
      worker.postMessage({ cmd: "init", code: bytebeatCode, mode: safeMode, t: 0, blockSize: BLOCK_SIZE });
    });

    if (!initResult.ok) {
      try { worker.terminate(); } catch (e) {}
      worker = null;
      if (initResult.reason === "compile") {
        // Errore immediato dell'utente (es. sintassi): lo si segnala. Non è un
        // timeout: la formula non può essere compilata, punto.
        throw new Error(`BytebeatOffline: ${initResult.message}`);
      }
      // Ciclo infinito a t=0 o worker non partito: silenzio, il bounce procede.
      console.warn("[BytebeatOffline] Formula bloccata o worker non partito: WAV in silenzio.");
    } else {
      const generated = await generateBlocks(worker, data, length, onProgress);
      if (generated < length) {
        // Formula bloccata a metà generazione: il resto è già silenzio.
        data.fill(0, generated);
        console.warn(`[BytebeatOffline] Formula bloccata dopo ${generated} campioni: resto in silenzio.`);
      }
    }
  }

  // ── 4. Render master offline (mai codice utente sul thread audio) ─────────
  // Il buffer è completo (campioni + eventuale silenzio): il render passa solo
  // dalla catena master deterministica — non può bloccarsi ed è IDENTICO per
  // ogni modalità (8-bit/float) e rate (8000/44100/…). Niente suspend/resume:
  // il progresso arriva già dalla generazione (0..0.9), qui si chiude a 1.
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.connect(sourceGain);
  src.start(0);

  const rendered = await ctx.startRendering();
  onProgress?.(1);

  // ── 5. WAV (export dedicato sezione BYTE) ────────────────────────────────
  //  Il salvataggio/condivisione è ISOLATO dal tab REC (Exporter.downloadWAV
  //  non viene usato qui). Il buffer renderizzato al rate scelto (es. 8000 Hz)
  //  viene UPSAMPLED a 44100 Hz prima di generare il file: nei WebView Android
  //  i WAV a basso sample rate non aprono i dialog nativi, i 44100 Hz sì.
  //  Il sample hold preserva il timbro 8-bit; sempre bounded, mai UI al 100%.
  const exportBuffer = _upsampleForExport(rendered);
  const path = await exportBytebeatWAV(exportBuffer, filename);
  return {
    buffer: exportBuffer,
    duration: exportBuffer.length / exportBuffer.sampleRate,
    sampleRate: exportBuffer.sampleRate,
    path,
  };
}

/**
 * Richiede al worker i campioni a batch e li copia nel buffer di lavoro.
 * Se il worker si blocca (ciclo infinito) lo termina e restituisce il numero
 * di campioni generati: il chiamante riempie il resto con silenzio.
 * Non rifiuta mai: il bounce deve SEMPRE completare.
 * @returns {Promise<number>} campioni scritti in `data`
 */
async function generateBlocks(worker, data, length, onProgress) {
  const batchSamples = BLOCK_SIZE * BATCH_BLOCKS;
  let offset = 0;
  while (offset < length) {
    const need   = Math.min(batchSamples, length - offset);
    const blocks = Math.ceil(need / BLOCK_SIZE);
    const samples = await requestBlockBatch(worker, blocks);
    if (!samples) return offset;               // worker ucciso: stop, resto silenzio
    const n = Math.min(need, samples.length);
    data.set(samples.subarray(0, n), offset);
    offset += n;
    if (typeof onProgress === "function") {
      onProgress(Math.min(0.9, (offset / length) * 0.9));
    }
  }
  return offset;
}

/**
 * Chiede un batch di campioni al worker con una guardia di RECUPERO: se il
 * batch non arriva entro GEN_BLOCK_TIMEOUT_MS il worker viene terminato e si
 * restituisce null (silenzio). Non è mai un errore del bounce.
 * @returns {Promise<Float32Array|null>}
 */
function requestBlockBatch(worker, blocks) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (samples) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(samples);
    };
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { worker.terminate(); } catch (e) {}
      resolve(null);
    }, GEN_BLOCK_TIMEOUT_MS);
    worker.onmessage = (e) => {
      const m = e.data || {};
      if (m.type === "chunk" && m.samples) finish(m.samples);
    };
    worker.onerror = () => finish(null);
    worker.postMessage({ cmd: "gen", blocks });
  });
}

export default bounceBytebeat;



