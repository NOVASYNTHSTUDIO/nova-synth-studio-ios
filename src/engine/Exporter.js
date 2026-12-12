/**
 * ============================================================
 *  NOVA  —  Exporter.js
 *  Export audio e MIDI
 *
 *  Formati:
 *    WAV   — nativo, da AudioBuffer  (massima qualità, lossless)
 *    MP3   — via lamejs (CDN), da AudioBuffer  (lossy, ~128-192kbps)
 *    MIDI  — file .mid costruito manualmente da dati Sequencer
 *
 *  API:
 *    Exporter.toWAV(audioBuffer)         → Blob (audio/wav)
 *    Exporter.toMP3(audioBuffer, kbps)   → Promise<Blob> (audio/mpeg)
 *    Exporter.toMIDI(sequencer, bpm)     → Blob (audio/midi)
 *    Exporter.fromMIDI(buffer)           → { grids, stepLens, drumPattern }
 *    Exporter.download(blob, filename)   → scarica il file
 *    Exporter.downloadWAV(buf, name, { title, text })
 *                                      → share nativo (mobile) o download
 * ============================================================
 */
import { parseMidi } from 'midi-file';

// ── Mappa General MIDI ↔ NOVA drum IDs ───────────────────────────────────────
const NOVA_TO_GM = {
  KICK: 36, SNARE: 38, HIHAT_C: 42, HIHAT_O: 46,
  CLAP: 39, TOM_H: 50, TOM_M: 47,  TOM_L:  43,
  RIM:  37, COWBELL: 56, CYMBAL: 49, PERC: 63,
};
const GM_TO_NOVA = Object.fromEntries(
  Object.entries(NOVA_TO_GM).map(([k, v]) => [v, k])
);

// Timeout massimo per i fogli di condivisione: se la chiamata non si chiude
// (es. navigator.share che in alcuni WebView non apre il foglio e non risolve
// mai), il timeout forza il fallback invece di lasciare la UI ferma al 100%.
const SHARE_TIMEOUT_MS = 10000;

export class Exporter {

  // ─────────────────────────────────────────────────────────────────────────────
  //  WAV  —  da AudioBuffer  (nativo, no dipendenze)
  // ─────────────────────────────────────────────────────────────────────────────
  static toWAV(audioBuffer, bitDepth = 16) {
    const numCh    = audioBuffer.numberOfChannels;
    const numSamp  = audioBuffer.length;
    const sr       = audioBuffer.sampleRate;
    const bytesPerSample = bitDepth / 8;
    const blockAlign     = numCh * bytesPerSample;
    const dataSize       = numSamp * blockAlign;
    const bufSize        = 44 + dataSize;

    const buf  = new ArrayBuffer(bufSize);
    const view = new DataView(buf);

    // ── RIFF header ───────────────────────────────────────────────────────────
    Exporter._writeStr(view, 0,  "RIFF");
    view.setUint32(4,  bufSize - 8,       true);
    Exporter._writeStr(view, 8,  "WAVE");
    Exporter._writeStr(view, 12, "fmt ");
    view.setUint32(16, 16,                true);   // chunk size
    view.setUint16(20, 1,                 true);   // PCM format
    view.setUint16(22, numCh,             true);
    view.setUint32(24, sr,                true);
    view.setUint32(28, sr * blockAlign,   true);   // byte rate
    view.setUint16(32, blockAlign,        true);
    view.setUint16(34, bitDepth,          true);
    Exporter._writeStr(view, 36, "data");
    view.setUint32(40, dataSize,          true);

    // ── PCM samples (interleaved) ─────────────────────────────────────────────
    const channels = [];
    for (let c = 0; c < numCh; c++) channels.push(audioBuffer.getChannelData(c));

    let offset = 44;
    for (let i = 0; i < numSamp; i++) {
      for (let c = 0; c < numCh; c++) {
        const sample = Math.max(-1, Math.min(1, channels[c][i]));
        if (bitDepth === 16) {
          view.setInt16(offset, sample < 0 ? sample * 32768 : sample * 32767, true);
          offset += 2;
        } else if (bitDepth === 24) {
          const s = Math.round(sample < 0 ? sample * 8388608 : sample * 8388607);
          view.setUint8(offset,      s & 0xFF);
          view.setUint8(offset + 1, (s >> 8)  & 0xFF);
          view.setUint8(offset + 2, (s >> 16) & 0xFF);
          offset += 3;
        } else if (bitDepth === 32) {
          view.setFloat32(offset, sample, true);
          offset += 4;
        }
      }
    }

    return new Blob([buf], { type: "audio/wav" });
  }

  // ─────────────────────────────────────────────────────────────────────────────
  //  MP3  —  via lamejs  (caricato dinamicamente da CDN)
  // ─────────────────────────────────────────────────────────────────────────────
  static async toMP3(audioBuffer, kbps = 128) {
    // Carica lamejs se non già presente
    if (!window.lamejs) {
      await Exporter._loadScript("https://cdnjs.cloudflare.com/ajax/libs/lamejs/1.2.1/lame.min.js");
    }
    if (!window.lamejs) throw new Error("lamejs non disponibile");

    const { Mp3Encoder } = window.lamejs;
    const numCh  = audioBuffer.numberOfChannels;
    const sr     = audioBuffer.sampleRate;
    const enc    = new Mp3Encoder(numCh, sr, kbps);

    const BLOCK  = 1152;
    const left   = Exporter._floatToInt16(audioBuffer.getChannelData(0));
    const right  = numCh > 1
      ? Exporter._floatToInt16(audioBuffer.getChannelData(1))
      : left;

    const mp3Chunks = [];
    for (let i = 0; i < left.length; i += BLOCK) {
      const L = left.subarray(i, i + BLOCK);
      const R = right.subarray(i, i + BLOCK);
      const chunk = numCh > 1 ? enc.encodeBuffer(L, R) : enc.encodeBuffer(L);
      if (chunk.length > 0) mp3Chunks.push(chunk);
    }
    const tail = enc.flush();
    if (tail.length > 0) mp3Chunks.push(tail);

    return new Blob(mp3Chunks, { type: "audio/mpeg" });
  }

  // ─────────────────────────────────────────────────────────────────────────────
  //  MIDI  —  costruzione binaria Standard MIDI File (Type 0)
  //  Legge i dati dalle tracce synth del Sequencer
  // ─────────────────────────────────────────────────────────────────────────────
  static toMIDI(sequencer, bpm = 120) {
    const TICKS_PER_BEAT = 480;
    // Uno step dura 1/subdivision di battuta (4/4): 16 → 1/16, 12 → terzine…
    // (stessa formula di Sequencer._stepDuration). Prima era fisso a 1/16.
    const subdiv      = sequencer.getSubdivision?.() ?? 16;
    const stepTicks   = Math.round(TICKS_PER_BEAT * 4 / subdiv);
    // Un passaggio del bank = master loop (subdivision × 2 step = 2 battute):
    // è quello che si sente premendo ▶ su un bank.
    const masterSteps = sequencer.getMasterSteps?.() ?? subdiv * 2;

    const trackEvents = [];  // [{tick, type, note, vel, ch}]

    // ── 4 tracce melodiche del bank synth attivo (canali 0-3) ─────────────
    // FIX: prima chiamava sequencer.getSynthNote(), che non esiste — il file
    // MIDI usciva SENZA le note delle tracce synth (solo batteria). Ora legge
    // le note vere (accordi inclusi) e mette ogni traccia sul proprio canale,
    // lo stesso schema che IMPORTA MIDI usa in lettura (canali 0-3 = T1-T4).
    const bank = sequencer.getActiveSynthBank?.() ?? 0;
    if (sequencer.getMelodicNotesAt) {
      for (let track = 0; track < 4; track++) {
        const trackSteps = Math.max(1, sequencer.getTrackMetaAt?.(bank, track)?.numSteps ?? 16);
        for (let step = 0; step < masterSteps; step++) {
          const notes = sequencer.getMelodicNotesAt(bank, track, step % trackSteps);
          for (const noteObj of notes) {
            if (!noteObj || noteObj.active === false) continue;
            const tick    = step * stepTicks;
            const lenTick = Math.max(1, Math.round((noteObj.lengthInSteps ?? 1) * stepTicks));
            const vel     = Math.max(1, Math.min(127, Math.round((noteObj.vel ?? 0.8) * 127)));
            trackEvents.push({ tick,                 type: "on",  note: noteObj.note, vel, ch: track });
            trackEvents.push({ tick: tick + lenTick, type: "off", note: noteObj.note, vel: 0, ch: track });
          }
        }
      }
    }

    // ── Drum (canale 9, GM) ────────────────────────────────────────────────
    const drumBank    = sequencer.getActiveDrumBank?.() ?? 0;
    const drumSteps   = Math.max(1, sequencer.getNumDrumSteps?.() ?? 16);
    const drumPattern = sequencer.getDrumPattern?.(drumBank);
    if (drumPattern) {
      for (let step = 0; step < Math.max(masterSteps, drumSteps); step++) {
        const hits = drumPattern[step % drumSteps];
        if (!hits) continue;
        for (const [drumId, val] of Object.entries(hits)) {
          if (!val) continue;
          const gmNote = NOVA_TO_GM[drumId];
          if (gmNote === undefined) continue;
          const tick = step * stepTicks;
          trackEvents.push({ tick,             type: "on",  note: gmNote, vel: val === 2 ? 127 : 96, ch: 9 });
          trackEvents.push({ tick: tick + stepTicks, type: "off", note: gmNote, vel: 0, ch: 9 });
        }
      }
    }

    // Ordina per tick
    trackEvents.sort((a, b) => a.tick - b.tick || (a.type === "off" ? -1 : 1));

    // ── Costruisci MTrk ───────────────────────────────────────────────────────
    const events = [];

    // Tempo event
    const microPerBeat = Math.round(60_000_000 / bpm);
    events.push([0, 0xFF, 0x51, 0x03,
      (microPerBeat >> 16) & 0xFF,
      (microPerBeat >> 8)  & 0xFF,
       microPerBeat        & 0xFF
    ]);

    // Note events con delta time
    let lastTick = 0;
    for (const ev of trackEvents) {
      const delta = ev.tick - lastTick;
      lastTick    = ev.tick;
      const ch    = ev.ch ?? 0;
      if (ev.type === "on") {
        events.push([...Exporter._varLen(delta), 0x90 | ch, ev.note, ev.vel]);
      } else {
        events.push([...Exporter._varLen(delta), 0x80 | ch, ev.note, 0]);
      }
    }

    // End of track
    events.push([0x00, 0xFF, 0x2F, 0x00]);

    // Flatten eventi
    const flat = [];
    for (const e of events) flat.push(...e);

    // ── Header MThd ──────────────────────────────────────────────────────────
    const header = [
      0x4D,0x54,0x68,0x64,            // "MThd"
      0x00,0x00,0x00,0x06,            // chunk length = 6
      0x00,0x00,                      // format 0 (single track)
      0x00,0x01,                      // 1 traccia
      (TICKS_PER_BEAT >> 8) & 0xFF,
       TICKS_PER_BEAT        & 0xFF,
    ];

    // ── Track chunk MTrk ─────────────────────────────────────────────────────
    const trackLen = flat.length;
    const track = [
      0x4D,0x54,0x72,0x6B,            // "MTrk"
      (trackLen >> 24) & 0xFF,
      (trackLen >> 16) & 0xFF,
      (trackLen >> 8)  & 0xFF,
       trackLen        & 0xFF,
      ...flat,
    ];

    const allBytes = new Uint8Array([...header, ...track]);
    return new Blob([allBytes], { type: "audio/midi" });
  }

  // ─────────────────────────────────────────────────────────────────────────────
  //  MIDI IMPORT  —  da ArrayBuffer/.mid → { grids, stepLens, drumPattern }
  //  grids[track][noteIdx][step]          bool
  //  stepLens[track][noteIdx][step]       beats (0.25 = 1/16, 0.5 = 1/8, ...)
  //  drumPattern[step][drumId]            0|1|2
  // ─────────────────────────────────────────────────────────────────────────────
  // Restituisce un array di bank: [ { grids, stepLens, drumPattern }, ... ]
  // ogni bank copre 32 step; le note del MIDI vengono distribuite automaticamente.
  static fromMIDI(buffer) {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    const midi  = parseMidi(bytes);
    const tpb   = midi.header.ticksPerBeat || 480;
    const stepTicks      = tpb / 4;   // 1 step = 1/16
    const STEPS_PER_BANK = 32;

    const NUM_TRACKS = 4;
    const MIDI_MIN   = 0, MIDI_MAX = 127, MIDI_RANGE = MIDI_MAX - MIDI_MIN + 1;

    const makeBank = () => ({
      grids:       Array.from({ length: NUM_TRACKS }, () =>
                     Array.from({ length: MIDI_RANGE }, () => Array(STEPS_PER_BANK).fill(false))),
      stepLens:    Array.from({ length: NUM_TRACKS }, () =>
                     Array.from({ length: MIDI_RANGE }, () => Array(STEPS_PER_BANK).fill(0.5))),
      drumPattern: Array.from({ length: STEPS_PER_BANK }, () => {
                     const s = {};
                     Object.keys(NOVA_TO_GM).forEach(id => { s[id] = 0; });
                     return s;
                   }),
    });

    const banks = [makeBank()];
    const getBank = (bi) => {
      while (banks.length <= bi) banks.push(makeBank());
      return banks[bi];
    };

    // Raccoglie noteOn pendenti — "ch:note" → [{tick, vel}]
    const pending = new Map();
    const addOn   = (ch, note, vel, tick) => {
      const k = `${ch}:${note}`;
      if (!pending.has(k)) pending.set(k, []);
      pending.get(k).push({ tick, vel });
    };
    const consume = (ch, note) => {
      const k = `${ch}:${note}`;
      const arr = pending.get(k);
      if (!arr || !arr.length) return null;
      return arr.shift();
    };

    for (const track of (midi.tracks ?? [])) {
      let absT = 0;
      for (const ev of track) {
        absT += ev.deltaTime;
        const ch   = ev.channel ?? 0;
        const note = ev.noteNumber ?? 0;
        const vel  = ev.velocity  ?? 0;
        if (ev.type === 'noteOn' && vel > 0) {
          addOn(ch, note, vel, absT);
        } else if (ev.type === 'noteOff' || (ev.type === 'noteOn' && vel === 0)) {
          const on = consume(ch, note);
          if (!on) continue;
          const lenTicks  = absT - on.tick;
          const len       = Math.max(0.125, lenTicks / tpb);
          const stepAbs   = Math.floor(on.tick / stepTicks);
          const bankIdx   = Math.floor(stepAbs / STEPS_PER_BANK);
          const stepLocal = stepAbs % STEPS_PER_BANK;
          const bank      = getBank(bankIdx);

          if (ch === 9) {
            const drumId = GM_TO_NOVA[note];
            if (drumId) bank.drumPattern[stepLocal][drumId] = on.vel >= 100 ? 2 : 1;
          } else {
            const t    = Math.min(ch, NUM_TRACKS - 1);
            const nIdx = note - MIDI_MIN;
            if (nIdx >= 0 && nIdx < MIDI_RANGE) {
              bank.grids[t][nIdx][stepLocal]    = true;
              bank.stepLens[t][nIdx][stepLocal] = len;
            }
          }
        }
      }
    }

    return banks;
  }

  // ─────────────────────────────────────────────────────────────────────────────
  //  ANDROID DETECTION
  // ─────────────────────────────────────────────────────────────────────────────
  static isAndroid() {
    return typeof window !== "undefined" && window.Capacitor?.isNativePlatform?.();
  }

  // ─────────────────────────────────────────────────────────────────────────────
  //  SAVE BLOB  —  salva un Blob col metodo migliore disponibile
  //
  //  1. Android nativo (Capacitor): plugin Filesystem + Share. È il percorso
  //     AFFIDABILE nel WebView: navigator.share con file può mancare, essere
  //     negato dalla sicurezza o bloccarsi senza aprire il foglio (UI ferma al
  //     100%). Il plugin scrive il file su disco e apre il foglio nativo.
  //  2. Browser/desktop: Web Share API con FILE (navigator.share + canShare),
  //     BOUNDED da un timeout (mai in hang), poi il download classico.
  //
  //  Ritorna il percorso (stringa) su Android, null altrimenti.
  // ─────────────────────────────────────────────────────────────────────────────
  static async saveBlob(blob, filename, shareOpts = {}) {
    // 1. Android nativo (Capacitor).
    if (Exporter.isAndroid()) {
      try {
        const { Filesystem, Directory } = await import("@capacitor/filesystem");
        const { Share } = await import("@capacitor/share");
        const base64 = await Exporter._blobToBase64(blob);
        const { uri } = await Filesystem.writeFile({
          path: filename,
          data: base64,
          directory: Directory.External,
          recursive: true,
        });
        // Share best-effort e BOUNDED: se il foglio non si chiude si procede
        // comunque (il file è già su disco), senza MAI bloccare la UI.
        await Exporter._withTimeout(
          Share.share({ url: uri }).then(() => {}, () => {}),
          SHARE_TIMEOUT_MS,
          null
        );
        return `Android/data/.../files/${filename}`;
      } catch (err) {
        console.warn("[Exporter] Percorso Capacitor fallito, retry Web Share.", err);
        if (await Exporter._shareFiles(blob, filename, shareOpts)) return null;
        // Ultima spiaggia: errore pulito; la UI ripristina subito il bottone.
        throw new Error("Salvataggio non riuscito su Android. Riprova.");
      }
    }

    // 2. Browser/desktop: Web Share con File (bounded), poi download classico.
    if (await Exporter._shareFiles(blob, filename, shareOpts)) return null;
    Exporter.download(blob, filename);
    return null;
  }

  // ─────────────────────────────────────────────────────────────────────────────
  //  DOWNLOAD  —  forza il download nel browser
  // ─────────────────────────────────────────────────────────────────────────────
  static download(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a   = document.createElement("a");
    a.href     = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  // ── Shortcut: salva WAV da AudioBuffer ───────────────────────────────────
  //  shareOpts = { title, text } usati dal foglio di condivisione nativo
  //  (navigator.share con File), dove supportato.
  static async downloadWAV(audioBuffer, filename = "nova-export.wav", shareOpts = {}) {
    return Exporter.saveBlob(Exporter.toWAV(audioBuffer), filename, shareOpts);
  }

  // ── Shortcut: salva MP3 da AudioBuffer ───────────────────────────────────
  static async downloadMP3(audioBuffer, filename = "nova-export.mp3", kbps = 128) {
    const blob = await Exporter.toMP3(audioBuffer, kbps);
    return Exporter.saveBlob(blob, filename);
  }

  // ─────────────────────────────────────────────────────────────────────────────
  //  FLAC  —  salva come WAV 24-bit (encoder FLAC nativo richiederebbe WASM)
  // ─────────────────────────────────────────────────────────────────────────────
  static toFLAC(audioBuffer) {
    return Exporter.toWAV(audioBuffer, 24);
  }

  // ── Shortcut: salva FLAC da AudioBuffer ──────────────────────────────────
  static async downloadFLAC(audioBuffer, filename = "nova-export.flac") {
    return Exporter.saveBlob(Exporter.toFLAC(audioBuffer), filename);
  }

  // ── Shortcut: salva MIDI da Sequencer ────────────────────────────────────
  static async downloadMIDI(sequencer, filename = "nova-export.mid") {
    return Exporter.saveBlob(Exporter.toMIDI(sequencer, sequencer.getBPM?.()), filename);
  }

  // ─────────────────────────────────────────────────────────────────────────────
  //  UTILITY INTERNE
  // ─────────────────────────────────────────────────────────────────────────────
  /** Converte un Blob in un File con nome (per navigator.share / canShare). */
  static _blobToFile(blob, filename) {
    return new File([blob], filename, {
      type: blob.type || "application/octet-stream",
      lastModified: Date.now(),
    });
  }

  /**
   * Race con timeout: se `promise` non si chiude entro `ms`, risolve con
   * `fallbackValue`. Evita che chiamate di sistema (share sheet) lascino la UI
   * bloccata. Il timer viene sempre ripulito.
   */
  static async _withTimeout(promise, ms, fallbackValue) {
    let timer = null;
    try {
      return await Promise.race([
        promise,
        new Promise((resolve) => { timer = setTimeout(() => resolve(fallbackValue), ms); }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  /**
   * Prova il Web Share API Level 2 (file): navigator.share + navigator.canShare.
   * BOUNDED: alcuni WebView espongono navigator.share ma non chiudono MAI la
   * promise (né aprono il foglio): il timeout forza il fallback, così la UI
   * non resta mai bloccata al 100%.
   * @returns {Promise<boolean>} true se il flusso è gestito (condiviso o
   *   annullato dall'utente); false se non disponibile, fallito o in timeout.
   */
  static async _shareFiles(blob, filename, shareOpts = {}) {
    try {
      if (typeof navigator === "undefined") return false;
      if (typeof navigator.share !== "function" || typeof navigator.canShare !== "function") {
        return false;
      }

      let file;
      try {
        file = Exporter._blobToFile(blob, filename);
        if (!navigator.canShare({ files: [file] })) return false;
      } catch (err) {
        return false;   // condivisione di file non supportata
      }

      return await Exporter._withTimeout(
        navigator.share({
          files: [file],
          title: shareOpts.title ?? "NOVA export",
          text:  shareOpts.text  ?? "File esportato da NOVA",
        }).then(
          () => true,
          (err) => {
            // L'utente ha chiuso il foglio senza scegliere: flusso gestito,
            // niente fallback che insisterebbe con un secondo dialog.
            if (err?.name === "AbortError") return true;
            // Altri errori (es. NotAllowedError per mancanza di gesto utente):
            // si passa al fallback successivo.
            console.warn("[Exporter] navigator.share non riuscito, fallback.", err);
            return false;
          }
        ),
        SHARE_TIMEOUT_MS,
        false
      );
    } catch (err) {
      // Mai propagare: il fallback deve sempre poter proseguire.
      console.warn("[Exporter] navigator.share errore imprevisto.", err);
      return false;
    }
  }

  static _writeStr(view, offset, str) {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  }

  static _floatToInt16(floatArr) {
    const out = new Int16Array(floatArr.length);
    for (let i = 0; i < floatArr.length; i++) {
      const s = Math.max(-1, Math.min(1, floatArr[i]));
      out[i]  = s < 0 ? s * 32768 : s * 32767;
    }
    return out;
  }

  // MIDI variable-length quantity
  static _varLen(n) {
    if (n < 0x80) return [n];
    const bytes = [];
    let val = n;
    bytes.unshift(val & 0x7F);
    val >>= 7;
    while (val > 0) { bytes.unshift((val & 0x7F) | 0x80); val >>= 7; }
    return bytes;
  }

  static _blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload  = () => resolve(reader.result.split(",")[1]);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  static _loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src; s.onload = resolve; s.onerror = reject;
      document.head.appendChild(s);
    });
  }
}

export default Exporter;
