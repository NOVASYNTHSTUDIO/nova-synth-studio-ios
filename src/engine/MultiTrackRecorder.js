/**
 * NOVA — MultiTrackRecorder.js
 *
 * MASTER TRACK API:
 *   recorder.startRecording()       — registra il master stream (flusso singolo)
 *   recorder.stopRecording()
 *   recorder.playAll()              — master clips in sequenza
 *   recorder.playLastMasterClip()   — anteprima ultimo clip master
 *   recorder.stopPlayback()
 *   recorder.getClips()             → [{ buffer, duration }]
 *   recorder.deleteClip(idx)
 *   recorder.clearAll()
 *   recorder.getTotalDuration()
 *   await recorder.importBaseFromFile(file) → { buffer, duration } | null
 *   recorder.onRecordStop           — callback(durationSec)
 *   recorder.onPlayStop             — callback()
 *
 * VOICE TRACK API (take singola):
 *   await recorder.initVoiceTrack()   → bool
 *   recorder.startVoiceRecording()
 *   recorder.stopVoiceRecording()
 *   recorder.isVoiceRecording()
 *   recorder.isVoiceMicReady()
 *   recorder.getVoiceAnalyser()
 *   recorder.getVoiceTake()           → { buffer, duration, startOffset } | null
 *   recorder.clearVoiceTake()
 *   recorder.playVoiceTake()
 *   recorder.setVoiceReverb(0-1)
 *   recorder.setVoiceDelay(0-1)
 *   recorder.setVoiceInputGain(0-1)
 *   recorder.onVoiceRecordStop        — callback(durationSec)
 *
 * BASE 2 (overdub sequenziale, take singola — stesso pattern della traccia
 *  VOCE ma dal masterStream: registra una nuova performance dal vivo mentre
 *  si ascolta Base 1. Una sorgente alla volta, non cattura simultanea):
 *   recorder.startBase2Recording()
 *   recorder.stopBase2Recording()
 *   recorder.isBase2Recording()
 *   recorder.getBase2Take()           → { buffer, duration, startOffset } | null
 *   recorder.clearBase2Take()
 *   recorder.setBase2Volume(0-1.5) / recorder.setBase2Pan(-1..1)
 *   recorder.onBase2RecordStop        — callback(durationSec)
 *
 * SINCRONIZZATO (2 tracce simultanee):
 *   await recorder.startRecordAll()  — avvia master + voce con timestamp condiviso
 *   recorder.stopRecordAll()         — ferma entrambe
 *   recorder.isRecordingAll()
 *
 * MIX VOCE (post-registrazione, non-distruttivo — preview + export, mai la take originale):
 *   recorder.setVoiceEQBand(index, db)   — EQ grafico 8 bande peaking, ±12dB (vedi VOICE_EQ_FREQS)
 *   recorder.setVoiceMixReverbAmt(0-1)   — reverb aggiuntivo, si somma a quello di scena
 *   recorder.resetVoiceMixFX()          — azzera bande EQ + reverb mix
 *   recorder.getContext()               → AudioContext condiviso (per analisi/preview esterne)
 *
 * EXPORT:
 *   recorder.mixdown(opts?)          → Promise<AudioBuffer>
 *     opts: { mode, masterVol, masterPan, base2Vol, base2Pan, voiceVol, voicePan }
 *     mode: 'base1' | 'base2' | 'voice' | 'base12' (Base1+Base2) | 'full' (tutto, default)
 */

export const VOICE_EQ_FREQS = [60, 125, 250, 500, 1000, 2000, 4000, 8000];

export class MultiTrackRecorder {
  constructor(ctx, masterStream) {
    this._ctx          = ctx;
    this._masterStream = masterStream;

    // Master clips
    this._clips        = [];
    this._recorder     = null;
    this._chunks       = [];
    this._recording    = false;
    this._playing      = false;
    this._playSources  = [];
    this._masterStartCtxTime = 0;

    // Voice track — take singola
    this._voiceTake         = null;
    this._voiceMicStream    = null;
    this._voiceFxChain      = null;
    this._voiceRecorder     = null;
    this._voiceChunks       = [];
    this._voiceRecording    = false;
    this._voiceMicInited    = false;
    this._voiceStartCtxTime = 0;

    // Base 2 — overdub sequenziale (una sorgente alla volta) registrato dal vivo
    // mentre si ascolta Base 1, stesso pattern della traccia VOCE ma dal
    // masterStream (uscita live del synth/sequencer) invece che dal mic.
    this._base2Take         = null;
    this._base2Recorder     = null;
    this._base2Chunks       = [];
    this._base2Recording    = false;
    this._base2StartCtxTime = 0;

    // Registrazione sincronizzata 2 tracce
    this._recAllActive = false;

    // Mix Voce — EQ 8 bande + reverb aggiuntivo, applicati solo in preview/export
    // (non toccano mai _voiceTake.buffer). Vedi _buildVoiceMixFX().
    this._voiceEQBands       = VOICE_EQ_FREQS.map(() => 0);
    this._voiceMixReverbAmt  = 0;
    this._liveVoiceEQNodes   = null;
    this._liveVoiceReverbSend = null;

    // Mix state (per playAllSynced + setters in tempo reale)
    this._masterVol        = 1;
    this._masterPan        = 0;
    this._base2Vol         = 1;
    this._base2Pan         = 0;
    this._voiceVol         = 1;
    this._voicePan         = 0;
    this._playMasterGain   = null;
    this._playMasterPanner = null;
    this._playBase2Gain    = null;
    this._playBase2Panner  = null;
    this._playVoiceGain    = null;
    this._playVoicePanner  = null;

    this.onRecordStop      = null;
    this.onPlayStop        = null;
    this.onVoiceRecordStop = null;
    this.onBase2RecordStop = null;
  }

  // ─────────────────────────────────────────────────────────────────────────────
  //  MASTER RECORD
  // ─────────────────────────────────────────────────────────────────────────────
  async startRecording() {
    if (this._recording) return;
    if (!this._masterStream) {
      console.warn("MultiTrackRecorder: masterStream non disponibile");
      return;
    }
    this._masterStartCtxTime = this._ctx.currentTime;
    const mime = this._pickMime();
    this._chunks    = [];
    this._recording = true;
    this._recorder  = new MediaRecorder(this._masterStream, { mimeType: mime });
    this._recorder.ondataavailable = (e) => { if (e.data.size > 0) this._chunks.push(e.data); };
    this._recorder.onstop = async () => {
      const buf = await this._decodeBlob(this._chunks, mime);
      if (buf) {
        this._clips.push({ buffer: buf, duration: buf.duration });
        this.onRecordStop?.(buf.duration);
      }
    };
    this._recorder.start(100);
  }

  stopRecording() {
    if (!this._recording) return;
    this._recording = false;
    try { this._recorder?.stop(); } catch (_) {}
    this._recorder = null;
  }

  isRecording() { return this._recording; }

  // ─────────────────────────────────────────────────────────────────────────────
  //  PLAYBACK
  // ─────────────────────────────────────────────────────────────────────────────
  playAll() {
    if (this._playing) this.stopPlayback();
    if (this._clips.length === 0) return;
    this._playing     = true;
    this._playSources = [];
    const now         = this._ctx.currentTime;
    let   offset      = 0;
    for (const clip of this._clips) {
      if (!clip.buffer) continue;
      const src = this._ctx.createBufferSource();
      src.buffer = clip.buffer;
      src.connect(this._ctx.destination);
      src.start(now + offset);
      src.onended = () => {
        this._playSources = this._playSources.filter(s => s !== src);
        if (this._playSources.length === 0) { this._playing = false; this.onPlayStop?.(); }
      };
      this._playSources.push(src);
      offset += clip.duration;
    }
    if (this._playSources.length === 0) this._playing = false;
  }

  async playLastMasterClip() {
    const clip = this._clips[this._clips.length - 1];
    if (!clip?.buffer) return;
    if (this._playing) this.stopPlayback();
    try {
      if (this._ctx?.state !== "running") await this._ctx.resume();
      const src = this._ctx.createBufferSource();
      src.buffer = clip.buffer;
      src.loop   = false;
      src.connect(this._ctx.destination);
      src.onended = () => {
        this._playSources = this._playSources.filter(s => s !== src);
        if (this._playSources.length === 0) { this._playing = false; this.onPlayStop?.(); }
      };
      this._playSources = [src];
      this._playing = true;
      src.start(this._ctx.currentTime);
    } catch (err) { console.warn("MultiTrackRecorder: playLastMasterClip error", err); }
  }

  // Avvia base + voce dallo stesso ctx.currentTime con bus vol/pan separati
  async playAllSynced() {
    if (this._playing) this.stopPlayback();
    if (this._ctx?.state !== "running") await this._ctx.resume();
    const now = this._ctx.currentTime;
    this._playSources = [];
    this._playing     = true;

    // Bus master: GainNode → StereoPanner → destination
    const mGain   = this._ctx.createGain();
    const mPanner = this._ctx.createStereoPanner();
    mGain.gain.value  = this._masterVol;
    mPanner.pan.value = this._masterPan;
    mGain.connect(mPanner);
    mPanner.connect(this._ctx.destination);
    this._playMasterGain   = mGain;
    this._playMasterPanner = mPanner;

    let offset = 0;
    for (const clip of this._clips) {
      if (!clip.buffer) continue;
      const src = this._ctx.createBufferSource();
      src.buffer = clip.buffer;
      src.loop   = false;
      src.connect(mGain);
      src.onended = () => {
        this._playSources = this._playSources.filter(s => s !== src);
        if (this._playSources.length === 0) { this._playing = false; this.onPlayStop?.(); }
      };
      this._playSources.push(src);
      src.start(now + offset);
      offset += clip.duration;
    }

    // Bus base2: GainNode → StereoPanner → destination
    const b2Gain   = this._ctx.createGain();
    const b2Panner = this._ctx.createStereoPanner();
    b2Gain.gain.value  = this._base2Vol;
    b2Panner.pan.value = this._base2Pan;
    b2Gain.connect(b2Panner);
    b2Panner.connect(this._ctx.destination);
    this._playBase2Gain   = b2Gain;
    this._playBase2Panner = b2Panner;

    const base2Take = this._base2Take;
    if (base2Take?.buffer) {
      const src = this._ctx.createBufferSource();
      src.buffer = base2Take.buffer;
      src.loop   = false;
      src.connect(b2Gain);
      src.onended = () => {
        this._playSources = this._playSources.filter(s => s !== src);
        if (this._playSources.length === 0) { this._playing = false; this.onPlayStop?.(); }
      };
      this._playSources.push(src);
      src.start(now);
    }

    // Bus voce: GainNode → StereoPanner → destination
    const vGain   = this._ctx.createGain();
    const vPanner = this._ctx.createStereoPanner();
    vGain.gain.value  = this._voiceVol;
    vPanner.pan.value = this._voicePan;
    vGain.connect(vPanner);
    vPanner.connect(this._ctx.destination);
    this._playVoiceGain   = vGain;
    this._playVoicePanner = vPanner;

    const take = this._voiceTake;
    if (take?.buffer) {
      const src = this._ctx.createBufferSource();
      src.buffer = take.buffer;
      src.loop   = false;
      const mixFX = this._buildVoiceMixFX(this._ctx);
      src.connect(mixFX.input);
      mixFX.output.connect(vGain);
      this._liveVoiceEQNodes    = mixFX.eqNodes;
      this._liveVoiceReverbSend = mixFX.reverbSendNode;
      src.onended = () => {
        this._playSources = this._playSources.filter(s => s !== src);
        if (this._playSources.length === 0) { this._playing = false; this.onPlayStop?.(); }
      };
      this._playSources.push(src);
      src.start(now);
    }

    if (this._playSources.length === 0) { this._playing = false; }
  }

  stopPlayback() {
    this._playSources.forEach(src => { try { src.stop(); } catch (_) {} });
    this._playSources      = [];
    this._playing          = false;
    this._playMasterGain   = null;
    this._playMasterPanner = null;
    this._playBase2Gain    = null;
    this._playBase2Panner  = null;
    this._playVoiceGain    = null;
    this._playVoicePanner  = null;
    this._liveVoiceEQNodes    = null;
    this._liveVoiceReverbSend = null;
    this.onPlayStop?.();
  }

  isPlaying() { return this._playing; }

  // ─────────────────────────────────────────────────────────────────────────────
  //  MASTER CLIP MANAGEMENT
  // ─────────────────────────────────────────────────────────────────────────────
  getClips()      { return this._clips; }
  deleteClip(idx) { this._clips.splice(idx, 1); }
  clearAll()      { this._clips = []; }

  getTotalDuration() {
    return this._clips.reduce((s, c) => s + c.duration, 0);
  }

  // Importa un file audio esterno (WAV/MP3) come clip master: stesso formato
  // {buffer, duration} delle registrazioni interne, così playAllSynced/
  // mixdown/export lo trattano identico. Notifica via onRecordStop come a
  // fine registrazione, così App.syncRecClips aggiorna la UI senza wiring extra.
  async importBaseFromFile(file) {
    if (this._recording || this._recAllActive) return null;
    try {
      const arrayBuf = await file.arrayBuffer();
      const buf      = await this._ctx.decodeAudioData(arrayBuf.slice(0));
      const clip     = { buffer: buf, duration: buf.duration };
      this._clips.push(clip);
      this.onRecordStop?.(buf.duration);
      return clip;
    } catch (err) {
      console.warn("MultiTrackRecorder: import base fallito", err);
      return null;
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  //  VOICE TRACK — inizializzazione microfono
  // ─────────────────────────────────────────────────────────────────────────────
  async initVoiceTrack() {
    if (this._voiceMicInited) return true;
    try {
      // echoCancellation/noiseSuppression disattivati: con la base (synth/
      // sequencer) che esce dagli speaker MENTRE si registra la voce, l'AEC
      // del browser riconosce quell'audio come "eco" e sopprime il mic proprio
      // durante la registrazione — sintomo "wiring corretto ma traccia muta"
      // già diagnosticato per lo stesso motivo sul Vocoder (v. BUG_ANALYSIS_
      // REPORT.md §5). Costo noto: senza cuffie un filo del synth può
      // ricomparire nella take voce (bleed acustico) — preferibile al silenzio
      // totale. autoGainControl resta false (invariato, non coinvolto nel bug).
      this._voiceMicStream = await navigator.mediaDevices.getUserMedia({
        video: false,
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      this._buildVoiceFxChain();
      this._voiceMicInited = true;
      return true;
    } catch (err) {
      console.warn("MultiTrackRecorder: microfono non disponibile", err);
      return false;
    }
  }

  _buildVoiceFxChain() {
    const ctx       = this._ctx;
    const src       = ctx.createMediaStreamSource(this._voiceMicStream);
    const inputGain = ctx.createGain(); inputGain.gain.value = 1.0;
    src.connect(inputGain);

    const voiceAnalyser = ctx.createAnalyser();
    voiceAnalyser.fftSize = 1024;
    voiceAnalyser.smoothingTimeConstant = 0.5;
    inputGain.connect(voiceAnalyser);

    const outputDest = ctx.createMediaStreamDestination();
    const outputGain = ctx.createGain(); outputGain.gain.value = 0.9;
    outputGain.connect(outputDest);

    const dryGain = ctx.createGain(); dryGain.gain.value = 1.0;
    inputGain.connect(dryGain);
    dryGain.connect(outputGain);

    const delaySend = ctx.createGain(); delaySend.gain.value = 0;
    const delayNode = ctx.createDelay(2.0); delayNode.delayTime.value = 0.375;
    const delayFb   = ctx.createGain(); delayFb.gain.value = 0.35;
    const delayWet  = ctx.createGain(); delayWet.gain.value = 0.7;
    inputGain.connect(delaySend);
    delaySend.connect(delayNode);
    delayNode.connect(delayFb);
    delayFb.connect(delayNode);
    delayNode.connect(delayWet);
    delayWet.connect(outputGain);

    const reverbSend = ctx.createGain(); reverbSend.gain.value = 0;
    const preDly     = ctx.createDelay(0.1); preDly.delayTime.value = 0.013;
    const combMix    = ctx.createGain(); combMix.gain.value = 0.25;
    [0.0297, 0.0371, 0.0411, 0.0437].forEach(t => {
      const d  = ctx.createDelay(0.5); d.delayTime.value = t;
      const fb = ctx.createGain(); fb.gain.value = 0.78;
      d.connect(fb); fb.connect(d);
      preDly.connect(d); d.connect(combMix);
    });
    const ap = ctx.createBiquadFilter();
    ap.type = "allpass"; ap.frequency.value = 2000; ap.Q.value = 1;
    combMix.connect(ap);
    const reverbWet = ctx.createGain(); reverbWet.gain.value = 0.8;
    ap.connect(reverbWet);
    reverbWet.connect(outputGain);
    inputGain.connect(reverbSend);
    reverbSend.connect(preDly);

    this._voiceFxChain = {
      src, inputGain, dryGain, voiceAnalyser,
      delaySend, delayNode, delayFb, delayWet,
      reverbSend, reverbWet, outputGain, outputDest,
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  //  MIX VOCE — EQ 8 bande + reverb aggiuntivo, SOLO in preview/export
  //  Funziona identica su AudioContext (preview live) e OfflineAudioContext
  //  (mixdown/export) — stesse API dei nodi. Non tocca mai this._voiceTake.buffer
  //  né la FX chain di scena (_buildVoiceFxChain, usata solo in registrazione).
  // ─────────────────────────────────────────────────────────────────────────────
  _buildVoiceMixFX(ctx) {
    const input = ctx.createGain(); // punto di ingresso: qui si collega il BufferSource

    // EQ grafico: 8 peaking in serie
    const eqNodes = VOICE_EQ_FREQS.map((freq, i) => {
      const f = ctx.createBiquadFilter();
      f.type = "peaking";
      f.frequency.value = freq;
      f.Q.value = 1;
      f.gain.value = this._voiceEQBands[i] ?? 0;
      return f;
    });
    let node = input;
    for (const f of eqNodes) { node.connect(f); node = f; }
    const eqOut = node; // uscita dopo l'ultima banda

    const mixOut = ctx.createGain(); // somma dry + reverb wet → verso vGain

    // Dry (sempre presente)
    eqOut.connect(mixOut);

    // Reverb aggiuntivo (comb + allpass), indipendente da quello di registrazione
    const reverbSend = ctx.createGain(); reverbSend.gain.value = this._voiceMixReverbAmt;
    const preDly     = ctx.createDelay(0.1); preDly.delayTime.value = 0.02;
    const combMix    = ctx.createGain(); combMix.gain.value = 0.25;
    [0.0297, 0.0371, 0.0411, 0.0437].forEach(t => {
      const d  = ctx.createDelay(0.5); d.delayTime.value = t;
      const fb = ctx.createGain(); fb.gain.value = 0.78;
      d.connect(fb); fb.connect(d);
      preDly.connect(d); d.connect(combMix);
    });
    const ap = ctx.createBiquadFilter();
    ap.type = "allpass"; ap.frequency.value = 2000; ap.Q.value = 1;
    combMix.connect(ap);
    const reverbWet = ctx.createGain(); reverbWet.gain.value = 0.8;
    ap.connect(reverbWet);
    reverbWet.connect(mixOut);
    eqOut.connect(reverbSend);
    reverbSend.connect(preDly);

    return { input, output: mixOut, eqNodes, reverbSendNode: reverbSend };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  //  VOICE RECORD (flusso singolo)
  // ─────────────────────────────────────────────────────────────────────────────
  async startVoiceRecording() {
    if (this._voiceRecording || !this._voiceMicInited || !this._voiceFxChain) return;
    this._voiceRecording    = true;
    if (this._ctx?.state !== "running") await this._ctx.resume();
    this._voiceChunks       = [];
    this._voiceStartCtxTime = this._ctx.currentTime;
    const startOffset = this._masterStartCtxTime > 0
      ? Math.max(0, this._voiceStartCtxTime - this._masterStartCtxTime) : 0;
    this._startVoiceMediaRecorder(startOffset);
  }

  stopVoiceRecording() {
    if (!this._voiceRecording) return;
    this._voiceRecording = false;
    try { this._voiceRecorder?.stop(); } catch (_) {}
    this._voiceRecorder = null;
  }

  isVoiceRecording() { return this._voiceRecording; }
  isVoiceMicReady()  { return this._voiceMicInited; }
  getVoiceAnalyser() { return this._voiceFxChain?.voiceAnalyser ?? null; }
  // Segnale mic pulito (post gain, pre dry/delay/reverb della voice FX chain) —
  // stesso nodo usato dalla traccia VOCE stessa; consumato da VocoderEngine
  // come sorgente modulatore (vedi AudioEngine.attachVocoderModulator).
  getVoiceInputNode() { return this._voiceFxChain?.inputGain ?? null; }

  // ─────────────────────────────────────────────────────────────────────────────
  //  BASE 2 RECORD (overdub sequenziale, take singola — stesso pattern della
  //  traccia VOCE sopra, ma dal masterStream: cattura una nuova performance dal
  //  vivo (es. synth suonato a mano) mentre Base 1 è in ascolto via playAllSynced/
  //  playAll. Una sorgente alla volta, non cattura simultanea di più ingressi.
  // ─────────────────────────────────────────────────────────────────────────────
  async startBase2Recording() {
    if (this._base2Recording) return;
    if (!this._masterStream) {
      console.warn("MultiTrackRecorder: masterStream non disponibile");
      return;
    }
    this._base2Recording    = true;
    if (this._ctx?.state !== "running") await this._ctx.resume();
    this._base2Chunks       = [];
    this._base2StartCtxTime = this._ctx.currentTime;
    const startOffset = this._masterStartCtxTime > 0
      ? Math.max(0, this._base2StartCtxTime - this._masterStartCtxTime) : 0;
    this._startBase2MediaRecorder(startOffset);
  }

  stopBase2Recording() {
    if (!this._base2Recording) return;
    this._base2Recording = false;
    try { this._base2Recorder?.stop(); } catch (_) {}
    this._base2Recorder = null;
  }

  isBase2Recording() { return this._base2Recording; }
  getBase2Take()     { return this._base2Take; }
  clearBase2Take()   { this._base2Take = null; }

  // ─────────────────────────────────────────────────────────────────────────────
  //  TRASFERIMENTO STATO tra istanze (rebuild AudioContext, vedi
  //  AudioEngine.switchBufferMode / App.handleSwitchBufferMode)
  // ─────────────────────────────────────────────────────────────────────────────
  // Gli AudioBuffer restano validi anche a contesto chiuso: sono solo dati PCM.
  restoreClips(clips)    { this._clips = Array.isArray(clips) ? clips.slice() : []; }
  restoreVoiceTake(take) { this._voiceTake = take ?? null; }
  restoreBase2Take(take) { this._base2Take = take ?? null; }

  getVoiceMicStream() { return this._voiceMicInited ? this._voiceMicStream : null; }

  // Ricostruisce la catena FX voce sul ctx corrente riusando uno stream mic
  // già aperto (dopo un rebuild dell'AudioContext): lo stream getUserMedia
  // non è legato al ctx e resta valido — evita di richiedere di nuovo il
  // permesso/hardware, che resta acceso ininterrottamente.
  restoreVoiceMicStream(stream) {
    if (!stream || this._voiceMicInited) return;
    this._voiceMicStream = stream;
    this._buildVoiceFxChain();
    this._voiceMicInited = true;
  }

  // ─────────────────────────────────────────────────────────────────────────────
  //  VOICE TAKE
  // ─────────────────────────────────────────────────────────────────────────────
  getVoiceTake()   { return this._voiceTake; }
  clearVoiceTake() { this._voiceTake = null; }

  async playVoiceTake() {
    const take = this._voiceTake;
    if (!take?.buffer) return;
    if (this._playing) this.stopPlayback();
    try {
      if (this._ctx?.state !== "running") await this._ctx.resume();
      const src = this._ctx.createBufferSource();
      src.buffer = take.buffer;
      src.loop   = false;
      src.connect(this._ctx.destination);
      src.onended = () => {
        this._playSources = this._playSources.filter(s => s !== src);
        if (this._playSources.length === 0) { this._playing = false; this.onPlayStop?.(); }
      };
      this._playSources = [src];
      this._playing = true;
      src.start(this._ctx.currentTime);
    } catch (err) { console.warn("MultiTrackRecorder: playVoiceTake error", err); }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  //  REC ALL — avvia master + voce con timestamp condiviso
  // ─────────────────────────────────────────────────────────────────────────────
  async startRecordAll() {
    if (this._recAllActive || this._recording || this._voiceRecording) return;
    if (!this._masterStream) {
      console.warn("MultiTrackRecorder: masterStream non disponibile");
      return;
    }
    if (!this._voiceMicInited || !this._voiceFxChain) {
      console.warn("MultiTrackRecorder: initVoiceTrack() deve essere chiamato prima di startRecordAll()");
      return;
    }
    if (this._ctx?.state !== "running") await this._ctx.resume();

    // Timestamp condiviso: entrambe le tracce partono dallo stesso istante
    const sharedStart = this._ctx.currentTime;
    this._masterStartCtxTime = sharedStart;
    this._voiceStartCtxTime  = sharedStart;
    this._recAllActive       = true;

    const mime = this._pickMime();

    // ── Avvia master ──────────────────────────────────────────────────────────
    this._chunks    = [];
    this._recording = true;
    this._recorder  = new MediaRecorder(this._masterStream, { mimeType: mime });
    this._recorder.ondataavailable = (e) => { if (e.data.size > 0) this._chunks.push(e.data); };
    this._recorder.onstop = async () => {
      const buf = await this._decodeBlob(this._chunks, mime);
      if (buf) {
        this._clips.push({ buffer: buf, duration: buf.duration });
        this.onRecordStop?.(buf.duration);
      }
    };
    this._recorder.start(100);

    // ── Avvia voce (startOffset = 0: partenza sincrona) ───────────────────────
    this._voiceChunks    = [];
    this._voiceRecording = true;
    this._startVoiceMediaRecorder(0);
  }

  stopRecordAll() {
    if (!this._recAllActive) return;
    this._recAllActive   = false;
    this._recording      = false;
    this._voiceRecording = false;
    try { this._recorder?.stop(); }      catch (_) {}
    try { this._voiceRecorder?.stop(); } catch (_) {}
    this._recorder      = null;
    this._voiceRecorder = null;
  }

  isRecordingAll() { return this._recAllActive; }

  // ─────────────────────────────────────────────────────────────────────────────
  //  VOICE FX PARAMETERS
  // ─────────────────────────────────────────────────────────────────────────────
  setVoiceInputGain(amount) {
    if (!this._voiceFxChain) return;
    this._voiceFxChain.inputGain.gain.setTargetAtTime(
      Math.max(0, Math.min(2, amount * 2)), this._ctx.currentTime, 0.02
    );
  }

  setVoiceReverb(amount) {
    if (!this._voiceFxChain) return;
    this._voiceFxChain.reverbSend.gain.setTargetAtTime(amount * 0.6, this._ctx.currentTime, 0.02);
  }

  setVoiceDelay(amount) {
    if (!this._voiceFxChain) return;
    this._voiceFxChain.delaySend.gain.setTargetAtTime(amount * 0.7, this._ctx.currentTime, 0.02);
  }

  setVoiceDelayTime(sec) {
    if (!this._voiceFxChain) return;
    this._voiceFxChain.delayNode.delayTime.setTargetAtTime(sec, this._ctx.currentTime, 0.02);
  }

  // ─────────────────────────────────────────────────────────────────────────────
  //  MIX VOCE — EQ 8 bande + reverb aggiuntivo (solo preview/export, vedi _buildVoiceMixFX)
  // ─────────────────────────────────────────────────────────────────────────────
  getContext() { return this._ctx; }

  setVoiceEQBand(index, db) {
    if (index < 0 || index >= this._voiceEQBands.length) return;
    this._voiceEQBands[index] = Math.max(-12, Math.min(12, db));
    const node = this._liveVoiceEQNodes?.[index];
    if (node) node.gain.setTargetAtTime(this._voiceEQBands[index], this._ctx.currentTime, 0.02);
  }

  setVoiceMixReverbAmt(amount) {
    this._voiceMixReverbAmt = Math.max(0, Math.min(1, amount));
    if (this._liveVoiceReverbSend) {
      this._liveVoiceReverbSend.gain.setTargetAtTime(this._voiceMixReverbAmt, this._ctx.currentTime, 0.02);
    }
  }

  resetVoiceMixFX() {
    this._voiceEQBands = VOICE_EQ_FREQS.map(() => 0);
    this._voiceMixReverbAmt = 0;
    this._liveVoiceEQNodes?.forEach((node, i) => node.gain.setTargetAtTime(0, this._ctx.currentTime, 0.02));
    this._liveVoiceReverbSend?.gain.setTargetAtTime(0, this._ctx.currentTime, 0.02);
  }

  // ─────────────────────────────────────────────────────────────────────────────
  //  PLAYBACK MIX — vol/pan in tempo reale durante playAllSynced()
  // ─────────────────────────────────────────────────────────────────────────────
  setMasterVolume(val) {
    this._masterVol = Math.max(0, Math.min(1.5, val));
    this._playMasterGain?.gain.setTargetAtTime(this._masterVol, this._ctx.currentTime, 0.02);
  }

  setMasterPan(val) {
    this._masterPan = Math.max(-1, Math.min(1, val));
    this._playMasterPanner?.pan.setTargetAtTime(this._masterPan, this._ctx.currentTime, 0.02);
  }

  setBase2Volume(val) {
    this._base2Vol = Math.max(0, Math.min(1.5, val));
    this._playBase2Gain?.gain.setTargetAtTime(this._base2Vol, this._ctx.currentTime, 0.02);
  }

  setBase2Pan(val) {
    this._base2Pan = Math.max(-1, Math.min(1, val));
    this._playBase2Panner?.pan.setTargetAtTime(this._base2Pan, this._ctx.currentTime, 0.02);
  }

  setVoiceVolume(val) {
    this._voiceVol = Math.max(0, Math.min(1.5, val));
    this._playVoiceGain?.gain.setTargetAtTime(this._voiceVol, this._ctx.currentTime, 0.02);
  }

  setVoicePan(val) {
    this._voicePan = Math.max(-1, Math.min(1, val));
    this._playVoicePanner?.pan.setTargetAtTime(this._voicePan, this._ctx.currentTime, 0.02);
  }

  // ─────────────────────────────────────────────────────────────────────────────
  //  MIXDOWN → AudioBuffer
  //  opts: { mode, masterVol, masterPan, base2Vol, base2Pan, voiceVol, voicePan }
  //  mode: 'base1' | 'base2' | 'voice' | 'base12' (Base1+Base2) | 'full' (tutto)
  // ─────────────────────────────────────────────────────────────────────────────
  async mixdown(opts = {}) {
    const {
      mode      = "full",
      masterVol = 1,  masterPan = 0,
      base2Vol  = 1,  base2Pan  = 0,
      voiceVol  = 1,  voicePan  = 0,
    } = opts;

    const inclBase1 = mode === "base1" || mode === "base12" || mode === "full";
    const inclBase2 = mode === "base2" || mode === "base12" || mode === "full";
    const inclVoice = mode === "voice" || mode === "full";

    const base1Dur = inclBase1 ? this.getTotalDuration() : 0;
    const base2End = (inclBase2 && this._base2Take)
      ? (this._base2Take.startOffset ?? 0) + this._base2Take.duration : 0;
    const voiceEnd  = (inclVoice && this._voiceTake)
      ? this._voiceTake.startOffset + this._voiceTake.duration : 0;
    const totalDur  = Math.max(base1Dur, base2End, voiceEnd);
    if (totalDur <= 0) return null;

    const sr         = this._ctx.sampleRate;
    const offlineCtx = new OfflineAudioContext(2, Math.ceil(sr * totalDur), sr);

    // Base 1: gain + panner → destination
    if (inclBase1 && this._clips.length > 0) {
      const mGain   = offlineCtx.createGain();
      const mPanner = offlineCtx.createStereoPanner();
      mGain.gain.value  = Math.max(0, masterVol);
      mPanner.pan.value = Math.max(-1, Math.min(1, masterPan));
      mGain.connect(mPanner);
      mPanner.connect(offlineCtx.destination);
      let offset = 0;
      for (const clip of this._clips) {
        if (!clip.buffer) continue;
        const buf = await this._resampleIfNeeded(offlineCtx, clip.buffer, sr);
        const src = offlineCtx.createBufferSource();
        src.buffer = buf;
        src.connect(mGain);
        src.start(offset);
        offset += clip.duration;
      }
    }

    // Base 2: gain + panner → destination
    if (inclBase2 && this._base2Take?.buffer) {
      const b2Gain   = offlineCtx.createGain();
      const b2Panner = offlineCtx.createStereoPanner();
      b2Gain.gain.value  = Math.max(0, base2Vol);
      b2Panner.pan.value = Math.max(-1, Math.min(1, base2Pan));
      b2Gain.connect(b2Panner);
      b2Panner.connect(offlineCtx.destination);
      const buf = await this._resampleIfNeeded(offlineCtx, this._base2Take.buffer, sr);
      const src = offlineCtx.createBufferSource();
      src.buffer = buf;
      src.connect(b2Gain);
      src.start(this._base2Take.startOffset ?? 0);
    }

    // Voice: gain + panner → destination
    if (inclVoice && this._voiceTake?.buffer) {
      const vGain   = offlineCtx.createGain();
      const vPanner = offlineCtx.createStereoPanner();
      vGain.gain.value  = Math.max(0, voiceVol);
      vPanner.pan.value = Math.max(-1, Math.min(1, voicePan));
      vGain.connect(vPanner);
      vPanner.connect(offlineCtx.destination);
      const buf = await this._resampleIfNeeded(offlineCtx, this._voiceTake.buffer, sr);
      const src = offlineCtx.createBufferSource();
      src.buffer = buf;
      const mixFX = this._buildVoiceMixFX(offlineCtx);
      src.connect(mixFX.input);
      mixFX.output.connect(vGain);
      src.start(this._voiceTake.startOffset);
    }

    return offlineCtx.startRendering();
  }

  // ─────────────────────────────────────────────────────────────────────────────
  //  CLEANUP
  // ─────────────────────────────────────────────────────────────────────────────
  destroy() {
    this.stopRecordAll();
    this.stopRecording();
    this.stopVoiceRecording();
    this.stopBase2Recording();
    this.stopPlayback();
    if (this._voiceMicStream) {
      this._voiceMicStream.getTracks().forEach(t => t.stop());
      this._voiceMicStream = null;
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  //  UTILITY INTERNE
  // ─────────────────────────────────────────────────────────────────────────────
  _pickMime() {
    if (MediaRecorder.isTypeSupported("audio/webm;codecs=opus")) return "audio/webm;codecs=opus";
    if (MediaRecorder.isTypeSupported("audio/ogg;codecs=opus"))  return "audio/ogg;codecs=opus";
    // iOS/Safari (WKWebView): niente webm/ogg, solo MP4/AAC.
    if (MediaRecorder.isTypeSupported("audio/mp4")) return "audio/mp4";
    return "audio/webm";
  }

  async _decodeBlob(chunks, mime) {
    try {
      const blob     = new Blob(chunks, { type: mime });
      const arrayBuf = await blob.arrayBuffer();
      return await this._ctx.decodeAudioData(arrayBuf.slice(0));
    } catch (err) {
      console.warn("MultiTrackRecorder: decode fallito", err);
      return null;
    }
  }

  _startVoiceMediaRecorder(startOffset) {
    const mime = this._pickMime();
    const stream = this._voiceFxChain.outputDest.stream;
    this._voiceRecorder = new MediaRecorder(stream, { mimeType: mime });
    this._voiceRecorder.ondataavailable = (e) => {
      if (e.data.size > 0) this._voiceChunks.push(e.data);
    };
    this._voiceRecorder.onstop = async () => {
      const buf = await this._decodeBlob(this._voiceChunks, mime);
      if (buf) {
        this._voiceTake = { buffer: buf, duration: buf.duration, startOffset };
        this.onVoiceRecordStop?.(buf.duration);
      }
    };
    this._voiceRecorder.start(100);
  }

  _startBase2MediaRecorder(startOffset) {
    const mime = this._pickMime();
    this._base2Recorder = new MediaRecorder(this._masterStream, { mimeType: mime });
    this._base2Recorder.ondataavailable = (e) => {
      if (e.data.size > 0) this._base2Chunks.push(e.data);
    };
    this._base2Recorder.onstop = async () => {
      const buf = await this._decodeBlob(this._base2Chunks, mime);
      if (buf) {
        this._base2Take = { buffer: buf, duration: buf.duration, startOffset };
        this.onBase2RecordStop?.(buf.duration);
      }
    };
    this._base2Recorder.start(100);
  }

  async _resampleIfNeeded(offlineCtx, buf, targetSR) {
    if (buf.sampleRate === targetSR) return buf;
    const tmp = new OfflineAudioContext(
      buf.numberOfChannels, Math.ceil(buf.duration * targetSR), targetSR
    );
    const src = tmp.createBufferSource();
    src.buffer = buf;
    src.connect(tmp.destination);
    src.start(0);
    return tmp.startRendering();
  }
}

export default MultiTrackRecorder;
