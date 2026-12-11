/**
 * NOVA — BytebeatEngine.js
 *
 * Esecuzione delle formule del Bytebeat Lab. Due differenze strutturali
 * rispetto al prototipo bytebeat-lab.html, entrambe volute:
 *
 *  1. SICUREZZA. Il prototipo faceva `new Function(formula)` nel thread
 *     principale, dove la formula vede DOM, window e l'eventuale bridge
 *     Capacitor. Qui la formula è compilata ed eseguita SOLO dentro un Web
 *     Worker, che di suo non ha DOM né window, e a cui vengono inoltre
 *     azzerati i global di rete/storage (un Worker, di base, `fetch` e
 *     `XMLHttpRequest` ce li ha eccome — v. _WORKER_SRC).
 *     Il worker riceve la formula testuale e il contatore t, restituisce solo
 *     campioni audio. Essendo un thread separato è anche TERMINABILE: una
 *     formula che si impianta non blocca l'app, la si uccide.
 *
 *  2. USCITA CONDIVISA. Niente AudioContext proprio: i blocchi vengono
 *     riprodotti nel contesto di AudioEngine, su un bus che entra dove entra
 *     la batteria — così la registrazione e l'export catturano il bytebeat
 *     insieme a tutto il resto.
 *
 * Il prezzo dell'isolamento è la latenza: il worker non può produrre un
 * campione alla volta in tempo reale (sarebbero decine di migliaia di messaggi
 * al secondo), quindi lavora a blocchi da ~100ms che il thread principale
 * accoda back-to-back. Avvio e stop hanno quindi un ritardo percepibile di
 * qualche decimo di secondo: è il compromesso scelto per non eseguire codice
 * non fidato nel thread audio condiviso.
 */

// ── Sorgente del worker ─────────────────────────────────────────────────────
// Vive come stringa e viene istanziato da un Blob URL: nessun file separato da
// gestire nella configurazione di build, e nessun percorso pubblico da cui il
// worker possa essere sostituito.
const _WORKER_SRC = `
"use strict";

// Riferimento catturato PRIMA dell'indurimento: subito dopo, il global sparisce
// anche per questo codice, ma la copia resta valida.
const __post = self.postMessage.bind(self);

// ── Indurimento del contesto in cui girerà la formula ─────────────────────
// Un Web Worker non ha DOM né window, ma ha rete e storage: senza questo
// giro, una formula incollata potrebbe fare fetch("...") e spedire fuori
// qualunque cosa. Alcuni di questi sono getter non scrivibili a seconda del
// browser, da cui i try/catch: quello che non si riesce a togliere resta
// comunque coperto dalla blocklist testuale in BytebeatPresets.js.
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
      // subito, prima di agganciare il worker alla catena audio.
      fn(0);
      __post({ type: "ready" });
    } catch (err) {
      fn = null;
      __post({ type: "error", message: String((err && err.message) || err) });
    }
    return;
  }

  if (msg.cmd === "gen") {
    if (!fn) return;
    const n = msg.blocks > 0 ? msg.blocks : 1;
    for (let b = 0; b < n; b++) {
      const out = new Float32Array(blockSize);
      for (let i = 0; i < blockSize; i++) {
        let v = 0;
        // try dentro il ciclo: una formula che tira per certi valori di t deve
        // produrre silenzio su quel campione, non fermare tutto il blocco.
        try { v = fn(t); } catch (err) { v = 0; }
        if (mode === "8bit") {
          out[i] = (Number.isFinite(v) ? (v & 255) : 128) / 128 - 1;
        } else {
          out[i] = Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0;
        }
        t++;
      }
      // Trasferimento (non copia) del buffer: zero allocazioni sprecate.
      __post({ type: "block", samples: out, t: t }, [out.buffer]);
    }
    return;
  }

  if (msg.cmd === "reset") { t = msg.t >>> 0; return; }
};
`;

// Durata di un blocco: tenuta costante in TEMPO, non in campioni, altrimenti a
// 8000 Hz un blocco da 4096 campioni durerebbe mezzo secondo (mezzo secondo di
// latenza) e a 44100 Hz un decimo.
const BLOCK_SECONDS   = 0.1;
// Quanto audio tenere schedulato davanti al playhead.
const TARGET_AHEAD    = 0.35;
// Attesa massima per la compilazione: oltre, la formula è considerata bloccata.
const COMPILE_TIMEOUT = 1500;
// Se durante la riproduzione non arriva un blocco per questo tempo, il worker
// si è impantanato (es. un ciclo infinito dentro la formula): lo si uccide.
const STARVE_TIMEOUT  = 2000;

export class BytebeatEngine {
  /**
   * @param ctx          AudioContext condiviso (AudioEngine.getContext())
   * @param destination  nodo su cui riversare l'uscita (AudioEngine.getBytebeatBus())
   */
  constructor(ctx, destination) {
    this._ctx     = ctx;
    this._dest    = destination;
    this._worker  = null;
    this._gain    = ctx.createGain();
    this._gain.gain.value = 0.7;
    if (destination) this._gain.connect(destination);

    this._playing   = false;
    this._rate      = 44100;
    this._blockSize = 4410;
    this._nextTime  = 0;
    this._sources   = new Set();
    this._pumpTimer = null;
    this._starveTimer = null;
    this._pending   = 0;

    // Ultimo blocco ricevuto, per l'oscilloscopio (lettura sola dal pannello)
    this._scope = new Float32Array(1024);
    this.onError = null;   // (messaggio) => void
    this.onScope = null;   // () => void, un colpo per blocco
    // (playing: boolean) => void — serve all'indicatore nell'header, che deve
    // sapere se il bytebeat suona anche a pannello BYTE non montato.
    this.onPlayingChange = null;
  }

  isPlaying()  { return this._playing; }
  getScope()   { return this._scope; }
  getT()       { return this._t ?? 0; }
  // Serve al pannello per accorgersi che il contesto è stato ricostruito
  // (switchBufferMode) e rifare il motore invece di suonare su nodi orfani.
  getContext() { return this._ctx; }

  setVolume(v) {
    const g = Math.max(0, Math.min(1, v));
    this._gain.gain.setTargetAtTime(g, this._ctx.currentTime, 0.02);
  }

  /**
   * Compila la formula nel worker e avvia la riproduzione.
   * La validazione della formula (blocklist) è responsabilità del CHIAMANTE:
   * qui si assume già passata — v. validateFormula in BytebeatPresets.js.
   * @returns Promise<{ ok: boolean, error?: string }>
   */
  async start({ code, mode = "float", rate = 44100, t = 0, anchorTime = null }) {
    this.stop();

    this._config    = { code, mode, rate };
    this._rate      = rate;
    this._blockSize = Math.max(256, Math.round(rate * BLOCK_SECONDS));
    this._t         = t;

    let worker;
    try {
      const url = URL.createObjectURL(new Blob([_WORKER_SRC], { type: "application/javascript" }));
      worker = new Worker(url);
      URL.revokeObjectURL(url);
    } catch (err) {
      return { ok: false, error: "Web Worker non disponibile in questo ambiente." };
    }
    this._worker = worker;

    const ready = await new Promise((resolve) => {
      const timer = setTimeout(() => {
        resolve({ ok: false, error: "La formula non ha risposto in tempo: probabile ciclo infinito." });
      }, COMPILE_TIMEOUT);

      worker.onmessage = (e) => {
        const msg = e.data || {};
        if (msg.type === "ready") { clearTimeout(timer); resolve({ ok: true }); return; }
        if (msg.type === "error") { clearTimeout(timer); resolve({ ok: false, error: msg.message }); return; }
      };
      worker.onerror = (err) => {
        clearTimeout(timer);
        resolve({ ok: false, error: String(err?.message || "Errore nel worker") });
      };

      worker.postMessage({ cmd: "init", code, mode, t, blockSize: this._blockSize });
    });

    if (!ready.ok) { this.stop(); return ready; }

    // Da qui in poi il worker produce solo blocchi di campioni.
    worker.onmessage = (e) => {
      const msg = e.data || {};
      if (msg.type === "error") { this._fail(msg.message); return; }
      if (msg.type !== "block") return;
      this._pending = Math.max(0, this._pending - 1);
      this._t = msg.t;
      this._enqueue(msg.samples);
    };

    this._playing = true;
    // `anchorTime` = istante del clock audio a cui la formula deve risultare
    // partita da t=0. Può essere già passato (il Sequencer parte a
    // currentTime, e compilare la formula costa qualche millisecondo): non è
    // un problema, _enqueue recupera il ritardo entrando a metà blocco con
    // l'offset giusto, quindi la FASE resta agganciata all'ancora.
    this._nextTime = anchorTime != null ? anchorTime : this._ctx.currentTime + 0.08;
    this._request(Math.ceil(TARGET_AHEAD / BLOCK_SECONDS) + 1);
    this._pumpTimer = setInterval(() => this._pump(), 40);
    this._armStarveWatchdog();
    this.onPlayingChange?.(true);
    return { ok: true };
  }

  /**
   * Fa ripartire la formula da t=0 come se fosse iniziata all'istante
   * `anchorTime` del clock audio. Serve per allinearsi alla partenza del
   * Sequencer, che ancora tutto a ctx.currentTime nel momento del Play.
   * Nessun effetto se il bytebeat non sta suonando.
   * @returns Promise<boolean> — true se ha riagganciato
   */
  async reanchor(anchorTime) {
    if (!this._playing || !this._config) return false;
    // start() passa da stop(), che notificherebbe "fermo" per un istante: da
    // fuori il bytebeat non si è mai interrotto, è solo ripartito in fase, e
    // l'indicatore nell'header non deve lampeggiare ad ogni Play.
    const cb = this.onPlayingChange;
    this.onPlayingChange = null;
    try {
      const res = await this.start({ ...this._config, t: 0, anchorTime });
      return res.ok;
    } finally {
      this.onPlayingChange = cb;
    }
  }

  /** Ultima configurazione avviata: serve al pannello per ricostruire la UI
   *  quando viene rimontato mentre il motore sta già suonando. */
  getConfig() { return this._config ? { ...this._config } : null; }

  stop() {
    const was = this._playing;
    this._playing = false;
    if (this._pumpTimer)   { clearInterval(this._pumpTimer);  this._pumpTimer = null; }
    if (this._starveTimer) { clearTimeout(this._starveTimer); this._starveTimer = null; }
    if (this._worker) {
      this._worker.onmessage = null;
      this._worker.onerror   = null;
      this._worker.terminate();   // vale anche come uscita di sicurezza da un ciclo infinito
      this._worker = null;
    }
    for (const s of this._sources) {
      try { s.onended = null; s.stop(); } catch (e) {}
      try { s.disconnect(); } catch (e) {}
    }
    this._sources.clear();
    this._pending = 0;
    if (was) this.onPlayingChange?.(false);
  }

  destroy() {
    this.stop();
    try { this._gain.disconnect(); } catch (e) {}
  }

  // ── Interno ───────────────────────────────────────────────────────────────
  _fail(message) {
    this.stop();
    this.onError?.(message || "Errore sconosciuto nella formula.");
  }

  _request(n) {
    if (!this._worker || !this._playing) return;
    if (n <= 0) return;
    this._pending += n;
    this._worker.postMessage({ cmd: "gen", blocks: n });
  }

  // Mantiene TARGET_AHEAD secondi di audio già schedulati davanti al playhead.
  _pump() {
    if (!this._playing) return;
    const ahead = this._nextTime - this._ctx.currentTime;
    if (ahead >= TARGET_AHEAD) return;
    const missing = Math.ceil((TARGET_AHEAD - ahead) / BLOCK_SECONDS) - this._pending;
    if (missing > 0) this._request(missing);
  }

  _enqueue(samples) {
    if (!this._playing || !this._ctx) return;

    // Buffer creato alla frequenza SCELTA, non a quella del contesto: la
    // conversione la fa il browser in riproduzione, come accadeva nel
    // prototipo che apriva un AudioContext a quella frequenza. È anche il
    // motivo per cui il selettore di frequenza continua a cambiare il timbro
    // e non solo la velocità.
    const buf = this._ctx.createBuffer(1, samples.length, this._rate);
    buf.copyToChannel(samples, 0);

    // Recupero del ritardo SENZA perdere la fase: se la coda è già stata
    // superata dal playhead, il blocco non viene rimandato in avanti (che
    // sfaserebbe tutto rispetto all'ancora) ma suonato entrando a metà, con
    // l'offset esatto. Un blocco interamente nel passato viene scartato e la
    // coda avanza comunque della sua durata: i campioni si perdono, la fase no.
    const now = this._ctx.currentTime;
    let startAt = this._nextTime, offset = 0;
    if (this._nextTime < now) {
      offset = now - this._nextTime;
      if (offset >= buf.duration) {
        this._nextTime += buf.duration;
        this._request(1);
        return;
      }
      startAt = now;
    }

    const src = this._ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this._gain);
    src.start(startAt, offset);
    this._nextTime += buf.duration;

    this._sources.add(src);
    src.onended = () => { this._sources.delete(src); try { src.disconnect(); } catch (e) {} };

    // Oscilloscopio: copia dell'ultimo blocco (troncata alla dimensione vista)
    const n = Math.min(this._scope.length, samples.length);
    this._scope.set(samples.subarray(0, n));
    this.onScope?.();

    this._armStarveWatchdog();
  }

  _armStarveWatchdog() {
    if (this._starveTimer) clearTimeout(this._starveTimer);
    if (!this._playing) return;
    this._starveTimer = setTimeout(() => {
      if (this._playing) this._fail("La formula si è bloccata durante l'esecuzione (nessun campione prodotto).");
    }, STARVE_TIMEOUT);
  }
}

export default BytebeatEngine;
