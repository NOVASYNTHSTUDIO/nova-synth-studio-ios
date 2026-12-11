/**
 * NOVA — RecorderPanel.jsx
 * Stato di registrazione gestito in App.jsx (isRecording prop).
 * Fase derivata: isRecording → "recording", buffer presenti → "review", else "idle".
 * REVIEW: un solo tasto PLAY grande che avvia playAllSynced(), un solo STOP.
 */
import { useState, useEffect, useCallback, useRef } from "react";
import { Exporter } from "../engine/Exporter.js";
import { bounceSequence } from "../engine/BounceRender.js";
import { VOICE_EQ_FREQS } from "../engine/MultiTrackRecorder.js";
import VuMeter from "../components/VuMeter.jsx";
import Icon from "../components/Icon.jsx";
import EditableValue from "../components/EditableValue.jsx";
import { useTheme } from "../theme.js";
import { isFounderLifetime } from "../engine/premiumStatus.js";

const FONT = "'Inter','Helvetica Neue',system-ui,sans-serif";
const EXT  = { WAV:"wav", MP3:"mp3", FLAC:"flac", MIDI:"mid" };

function fmtDur(sec) {
  if (!sec || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}

function panLabel(v) {
  if (v < -0.05) return `L${Math.round(-v * 100)}`;
  if (v >  0.05) return `R${Math.round( v * 100)}`;
  return "C";
}

function Slider({ label, value, min = 0, max = 1, step = 0.01, onChange, displayFn, C }) {
  return (
    <div style={{ display:"flex", alignItems:"center", gap:10 }}>
      <span style={{
        fontSize:12, fontWeight:700, color:C.dim,
        fontFamily:FONT, letterSpacing:"0.06em", width:58, flexShrink:0,
      }}>
        {label}
      </span>
      <input type="range" min={min} max={max} step={step} value={value}
        onChange={onChange}
        style={{ flex:1, accentColor:C.teal, cursor:"pointer", height:16 }} />
      <EditableValue
        value={value} min={min} max={max}
        onCommit={v => onChange({ target: { value: v } })}
        format={displayFn ?? (v => `${Math.round(v * 100)}%`)}
        style={{
          fontSize:12, fontWeight:700, color:C.teal,
          width:40, textAlign:"right", fontFamily:FONT,
        }}
      />
    </div>
  );
}

function WaveformCanvas({ audioBuffer, seed = 1, color, height = 48 }) {
  const canvasRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = color;
    if (audioBuffer && typeof audioBuffer.getChannelData === "function") {
      const data = audioBuffer.getChannelData(0);
      const step = Math.max(1, Math.floor(data.length / W));
      const peaks = new Float32Array(W);
      let bufferPeak = 0;
      for (let x = 0; x < W; x++) {
        let peak = 0;
        for (let j = 0; j < step; j++) {
          const v = Math.abs(data[x * step + j] ?? 0);
          if (v > peak) peak = v;
        }
        peaks[x] = peak;
        if (peak > bufferPeak) bufferPeak = peak;
      }
      // Normalizza sul picco reale del buffer: senza questo, l'altezza barra
      // era scalata su un massimo teorico di 1.0 che una voce/mic normale non
      // raggiunge quasi mai — il risultato appariva quasi piatto anche con
      // audio presente e udibile (bug di visualizzazione, non di registrazione).
      const scale = bufferPeak > 0.001 ? 1 / bufferPeak : 1;
      for (let x = 0; x < W; x++) {
        const bh = Math.max(2, peaks[x] * scale * H * 0.9);
        ctx.fillRect(x, (H - bh) / 2, 1, bh);
      }
    } else {
      const bars = 80;
      const bw = W / bars;
      for (let i = 0; i < bars; i++) {
        const r   = Math.abs(Math.sin(seed * 9301 + i * 49297));
        const env = Math.sin((i / bars) * Math.PI);
        const bh  = Math.max(2, (r * 0.7 * env + 0.06) * H);
        ctx.fillRect(
          Math.round(i * bw + bw * 0.1), (H - bh) / 2,
          Math.max(1, Math.round(bw * 0.8)), bh,
        );
      }
    }
  }, [audioBuffer, seed, color, height]);
  return (
    <canvas ref={canvasRef} width={600} height={height}
      style={{ width:"100%", height, display:"block", borderRadius:4 }} />
  );
}

const EQ_FREQ_MIN = 20, EQ_FREQ_MAX = 20000, EQ_DRAW_RANGE_DB = 15;

function eqFreqLabel(f) {
  return f >= 1000 ? `${f / 1000}k` : `${f}`;
}

// Curva di risposta EQ — 8 BiquadFilterNode "fantasma" (mai collegati al grafo
// audio, solo per calcolare getFrequencyResponse): impostare .value diretto su
// questi nodi è corretto perché non producono suono, a differenza dei nodi
// live nella catena di preview/export (MultiTrackRecorder._buildVoiceMixFX),
// che usano sempre setTargetAtTime.
function EQCurveCanvas({ ctx, bands, color, gridColor, height = 64 }) {
  const canvasRef  = useRef(null);
  const filtersRef = useRef(null);

  useEffect(() => {
    if (!ctx || filtersRef.current) return;
    filtersRef.current = VOICE_EQ_FREQS.map(freq => {
      const f = ctx.createBiquadFilter();
      f.type = "peaking";
      f.frequency.value = freq;
      f.Q.value = 1;
      return f;
    });
  }, [ctx]);

  useEffect(() => {
    const canvas  = canvasRef.current;
    const filters = filtersRef.current;
    if (!canvas) return;
    const c2d = canvas.getContext("2d");
    const W = canvas.width, H = canvas.height;
    c2d.clearRect(0, 0, W, H);

    c2d.strokeStyle = gridColor;
    c2d.lineWidth = 1;
    [-12, 0, 12].forEach(db => {
      const y = H / 2 - (db / EQ_DRAW_RANGE_DB) * (H / 2);
      c2d.beginPath(); c2d.moveTo(0, y); c2d.lineTo(W, y); c2d.stroke();
    });

    if (!filters) return;
    filters.forEach((f, i) => { f.gain.value = bands[i] ?? 0; });

    const N = 96;
    const freqArr = new Float32Array(1);
    const mag     = new Float32Array(1);
    const phase   = new Float32Array(1);

    c2d.strokeStyle = color;
    c2d.lineWidth = 2;
    c2d.beginPath();
    for (let x = 0; x < N; x++) {
      const t    = x / (N - 1);
      const freq = EQ_FREQ_MIN * Math.pow(EQ_FREQ_MAX / EQ_FREQ_MIN, t);
      freqArr[0] = freq;
      let totalDb = 0;
      for (const f of filters) {
        f.getFrequencyResponse(freqArr, mag, phase);
        totalDb += 20 * Math.log10(mag[0] || 1e-6);
      }
      const px = t * W;
      const py = Math.max(1, Math.min(H - 1, H / 2 - (totalDb / EQ_DRAW_RANGE_DB) * (H / 2)));
      if (x === 0) c2d.moveTo(px, py); else c2d.lineTo(px, py);
    }
    c2d.stroke();
  }, [bands, color, gridColor]);

  return (
    <canvas ref={canvasRef} width={300} height={height}
      style={{ width:"100%", height, display:"block", borderRadius:4 }} />
  );
}

function EQBandSlider({ freqLabel, value, onChange, C }) {
  return (
    <div style={{ display:"flex", flexDirection:"column", alignItems:"center",
      width:32, flexShrink:0, gap:3 }}>
      <div style={{ height:88, width:32, display:"flex",
        alignItems:"center", justifyContent:"center" }}>
        <input type="range" min={-12} max={12} step={1} value={value}
          onChange={onChange}
          style={{
            width:80, height:14, margin:0,
            transform:"rotate(-90deg)",
            accentColor:C.teal, cursor:"pointer",
          }} />
      </div>
      <span style={{ fontSize:9, fontWeight:700, color:C.dim, fontFamily:FONT }}>
        {freqLabel}
      </span>
      <span style={{ fontSize:9, fontWeight:700, color:C.teal, fontFamily:FONT }}>
        {value > 0 ? `+${value}` : value}
      </span>
    </div>
  );
}

export default function RecorderPanel({
  recorder, sequencer, drumEngine = null, initEngines,
  recClips = [], onClipsChange,
  voiceTake = null, onVoiceTakeChange,
  base2Take = null, onBase2TakeChange,
  analyser,
  // Stato di registrazione gestito in App
  isRecording  = false,
  voiceAnalyser = null,
  onRecStart,
  onRecStop,
}) {
  const C = useTheme();

  // Controlli mic (sempre nel pannello)
  const [micVol,    setMicVol]    = useState(0.8);
  const [micReverb, setMicReverb] = useState(0);
  const [micDelay,  setMicDelay]  = useState(0);
  const [micError,  setMicError]  = useState(false);
  const [recBlink,  setRecBlink]  = useState(false);

  // REC VOCE in fase review (overdub sopra una base già presente — REC/import).
  // Stato iniziale allineato all'engine reale (come "playing" sotto): se il
  // pannello si rimonta mentre l'overdub voce è ancora attivo nel motore
  // (recorder.current sopravvive al mount/unmount), l'etichetta del bottone
  // deve riflettere subito lo stato vero invece di ripartire sempre da "false".
  const [voiceRecActive, setVoiceRecActive] = useState(() => recorder?.current?.isVoiceRecording?.() ?? false);

  // REC BASE 2 in fase review (overdub sequenziale mentre si ascolta Base 1) —
  // stesso trattamento di voiceRecActive sopra.
  const [base2RecActive, setBase2RecActive] = useState(() => recorder?.current?.isBase2Recording?.() ?? false);

  // Buffer audio (popolati dopo la fine della registrazione)
  const [baseBuf,  setBaseBuf]  = useState(null);
  const [voiceBuf, setVoiceBuf] = useState(null);
  const [base2Buf, setBase2Buf] = useState(null);
  const [baseDur,  setBaseDur]  = useState(0);
  const [voiceDur, setVoiceDur] = useState(0);
  const [base2Dur, setBase2Dur] = useState(0);

  // Playback — stato iniziale allineato all'engine reale (che sopravvive a mount/unmount del pannello)
  const [playing, setPlaying] = useState(() => recorder?.current?.isPlaying?.() ?? false);

  // Livelli mix per export
  const [baseVol,  setBaseVol]  = useState(1);
  const [basePan,  setBasePan]  = useState(0);
  const [base2Vol, setBase2Vol] = useState(1);
  const [base2Pan, setBase2Pan] = useState(0);
  const [voiceVol, setVoiceVol] = useState(1);
  const [voicePan, setVoicePan] = useState(0);

  // Mix Voce — EQ 8 bande + reverb aggiuntivo (post-registrazione, non-distruttivo)
  const [mixPanelOpen, setMixPanelOpen] = useState(false);
  const [eqBands,      setEqBands]      = useState(() => VOICE_EQ_FREQS.map(() => 0));
  const [mixReverb,    setMixReverb]    = useState(0);

  // Export
  const [exportMode, setExportMode] = useState("full");
  const [exporting,  setExporting]  = useState(false);
  const [saveMsg,    setSaveMsg]    = useState(null);

  // Bounce offline del sequencer (BounceRender.js — modulo isolato)
  const [bouncing,   setBouncing]   = useState(false);
  const [bounceBars, setBounceBars] = useState(8);

  // Import base audio esterna (WAV/MP3)
  const importInputRef = useRef(null);

  // Lampeggio tasto STOP durante la registrazione
  useEffect(() => {
    if (!isRecording) { setRecBlink(false); return; }
    const id = setInterval(() => setRecBlink(b => !b), 500);
    return () => clearInterval(id);
  }, [isRecording]);

  // Lampeggio tasto REC VOCE durante l'overdub in fase review
  const [voiceRecBlink, setVoiceRecBlink] = useState(false);
  useEffect(() => {
    if (!voiceRecActive) { setVoiceRecBlink(false); return; }
    const id = setInterval(() => setVoiceRecBlink(b => !b), 500);
    return () => clearInterval(id);
  }, [voiceRecActive]);

  // Lampeggio tasto REC BASE 2 durante l'overdub in fase review
  const [base2RecBlink, setBase2RecBlink] = useState(false);
  useEffect(() => {
    if (!base2RecActive) { setBase2RecBlink(false); return; }
    const id = setInterval(() => setBase2RecBlink(b => !b), 500);
    return () => clearInterval(id);
  }, [base2RecActive]);

  // Quando recClips cambia (dopo decode base) → prendi il buffer dal recorder
  useEffect(() => {
    if (isRecording) return;
    const r = recorder?.current;
    const clips = r?.getClips?.() ?? [];
    if (clips.length === 0) return;
    const last = clips[clips.length - 1];
    if (last?.buffer) {
      setBaseBuf(last.buffer);
      setBaseDur(last.duration ?? 0);
    }
  }, [recClips]); // eslint-disable-line react-hooks/exhaustive-deps

  // Quando voiceTake cambia (dopo decode voce) → prendi il buffer dal recorder
  useEffect(() => {
    if (isRecording || !voiceTake) return;
    const r = recorder?.current;
    const vt = r?.getVoiceTake?.();
    if (vt?.buffer) {
      setVoiceBuf(vt.buffer);
      setVoiceDur(vt.duration ?? 0);
    }
  }, [voiceTake]); // eslint-disable-line react-hooks/exhaustive-deps

  // Quando base2Take cambia (dopo decode overdub Base 2) → prendi il buffer dal recorder
  useEffect(() => {
    if (isRecording || !base2Take) return;
    const r = recorder?.current;
    const bt = r?.getBase2Take?.();
    if (bt?.buffer) {
      setBase2Buf(bt.buffer);
      setBase2Dur(bt.duration ?? 0);
    }
  }, [base2Take]); // eslint-disable-line react-hooks/exhaustive-deps

  // onPlayStop dal recorder → resetta il flag playing; risincronizza anche lo stato
  // iniziale nel caso recorder.current non fosse ancora pronto al primo render
  useEffect(() => {
    const r = recorder?.current;
    if (!r) return;
    setPlaying(r.isPlaying?.() ?? false);
    r.onPlayStop = () => setPlaying(false);
    return () => { if (r.onPlayStop) r.onPlayStop = null; };
  }, [recorder]);

  // Slider mic → propagano al recorder in tempo reale
  const handleMicVol = useCallback((e) => {
    const v = parseFloat(e.target.value);
    setMicVol(v);
    recorder?.current?.setVoiceInputGain?.(v);
  }, [recorder]);

  const handleMicReverb = useCallback((e) => {
    const v = parseFloat(e.target.value);
    setMicReverb(v);
    recorder?.current?.setVoiceReverb?.(v);
  }, [recorder]);

  const handleMicDelay = useCallback((e) => {
    const v = parseFloat(e.target.value);
    setMicDelay(v);
    recorder?.current?.setVoiceDelay?.(v);
  }, [recorder]);

  // ── Slider mix (tempo reale durante playback + stato per mixdown) ────────────
  const handleBaseVol = useCallback((e) => {
    const v = parseFloat(e.target.value);
    setBaseVol(v);
    recorder?.current?.setMasterVolume?.(v);
  }, [recorder]);

  const handleBasePan = useCallback((e) => {
    const v = parseFloat(e.target.value);
    setBasePan(v);
    recorder?.current?.setMasterPan?.(v);
  }, [recorder]);

  const handleBase2Vol = useCallback((e) => {
    const v = parseFloat(e.target.value);
    setBase2Vol(v);
    recorder?.current?.setBase2Volume?.(v);
  }, [recorder]);

  const handleBase2Pan = useCallback((e) => {
    const v = parseFloat(e.target.value);
    setBase2Pan(v);
    recorder?.current?.setBase2Pan?.(v);
  }, [recorder]);

  const handleVoiceVol = useCallback((e) => {
    const v = parseFloat(e.target.value);
    setVoiceVol(v);
    recorder?.current?.setVoiceVolume?.(v);
  }, [recorder]);

  const handleVoicePan = useCallback((e) => {
    const v = parseFloat(e.target.value);
    setVoicePan(v);
    recorder?.current?.setVoicePan?.(v);
  }, [recorder]);

  // ── Mix Voce: EQ 8 bande + reverb aggiuntivo ─────────────────────────────────
  const handleEQBand = useCallback((i, e) => {
    const v = parseFloat(e.target.value);
    setEqBands(bands => { const next = [...bands]; next[i] = v; return next; });
    recorder?.current?.setVoiceEQBand?.(i, v);
  }, [recorder]);

  const handleMixReverb = useCallback((e) => {
    const v = parseFloat(e.target.value);
    setMixReverb(v);
    recorder?.current?.setVoiceMixReverbAmt?.(v);
  }, [recorder]);

  const resetVoiceMixFX = useCallback(() => {
    setEqBands(VOICE_EQ_FREQS.map(() => 0));
    setMixReverb(0);
    recorder?.current?.resetVoiceMixFX?.();
  }, [recorder]);

  // ── REC ──────────────────────────────────────────────────────────────────────
  const handleRec = useCallback(async () => {
    setMicError(false);
    const ok = await onRecStart?.(micVol, micReverb, micDelay);
    if (ok === false) setMicError(true);
  }, [onRecStart, micVol, micReverb, micDelay]);

  // ── STOP registrazione ────────────────────────────────────────────────────────
  const handleStop = useCallback(() => {
    onRecStop?.();
  }, [onRecStop]);

  // ── REC VOCE (overdub in fase review, sopra una base già presente — da REC
  //    interno o da import): usa direttamente le API voce singola del
  //    recorder (startVoiceRecording/stopVoiceRecording), non startRecordAll.
  const handleToggleVoiceRec = useCallback(async () => {
    const r = recorder?.current;
    if (!r) return;
    if (r.isVoiceRecording?.()) {
      r.stopVoiceRecording?.();
      setVoiceRecActive(false);
      return;
    }
    setMicError(false);
    if (!r.isVoiceMicReady?.()) {
      const ok = await r.initVoiceTrack?.();
      if (ok === false) { setMicError(true); return; }
    }
    await r.startVoiceRecording?.();
    setVoiceRecActive(r.isVoiceRecording?.() ?? true);
  }, [recorder]);

  // ── REC BASE 2 (overdub sequenziale in ascolto di Base 1): stesso pattern
  //    di REC VOCE sopra, ma dal masterStream — nessun mic/permesso richiesto,
  //    solo start/stop diretto (startBase2Recording/stopBase2Recording).
  const handleToggleBase2Rec = useCallback(async () => {
    const r = recorder?.current;
    if (!r) return;
    if (r.isBase2Recording?.()) {
      r.stopBase2Recording?.();
      setBase2RecActive(false);
      return;
    }
    await r.startBase2Recording?.();
    setBase2RecActive(r.isBase2Recording?.() ?? true);
  }, [recorder]);

  // ── Importa base audio (WAV/MP3) → clip master, stesso flusso del REC:
  //    importBaseFromFile notifica onRecordStop → App.syncRecClips → recClips
  //    cambia → l'effect sopra popola baseBuf/baseDur → fase "review".
  const handleImportBase = useCallback(async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // permette di reimportare lo stesso file
    if (!file) return;
    initEngines?.();
    const clip = await recorder?.current?.importBaseFromFile?.(file);
    setSaveMsg(clip
      ? { ok:true,  text:`Importato: ${file.name} (${fmtDur(clip.duration)})` }
      : { ok:false, text:"Import fallito: file non valido o non supportato." });
    setTimeout(() => setSaveMsg(null), 4000);
  }, [recorder, initEngines]);

  // ── PLAY mix (base + voce sincroni dallo stesso currentTime) ─────────────────
  const handlePlay = useCallback(async () => {
    initEngines?.();
    const r = recorder?.current;
    if (!r) return;
    if (playing) {
      r.stopPlayback?.();
      setPlaying(false);
      return;
    }
    r.stopPlayback?.();
    try {
      await r.playAllSynced?.();
      setPlaying(true);
    } catch (e) { console.warn("playAllSynced:", e); }
  }, [recorder, initEngines, playing]);

  // ── STOP playback ─────────────────────────────────────────────────────────────
  const handleStopPlay = useCallback(() => {
    recorder?.current?.stopPlayback?.();
    setPlaying(false);
  }, [recorder]);

  // ── Elimina traccia voce ──────────────────────────────────────────────────────
  const handleDeleteVoice = useCallback(() => {
    recorder?.current?.clearVoiceTake?.();
    setVoiceBuf(null);
    setVoiceDur(0);
    setPlaying(false);
    resetVoiceMixFX();
    onVoiceTakeChange?.();
  }, [recorder, onVoiceTakeChange, resetVoiceMixFX]);

  // ── Elimina traccia Base 2 ─────────────────────────────────────────────────────
  const handleDeleteBase2 = useCallback(() => {
    recorder?.current?.clearBase2Take?.();
    setBase2Buf(null);
    setBase2Dur(0);
    setPlaying(false);
    onBase2TakeChange?.();
  }, [recorder, onBase2TakeChange]);

  // ── Export ────────────────────────────────────────────────────────────────────
  const handleExport = useCallback(async (format) => {
    if (format !== "WAV" && !isFounderLifetime()) {
      setSaveMsg({ ok:false, text:"Richiede Founder's Pass." });
      setTimeout(() => setSaveMsg(null), 3000);
      return;
    }
    initEngines?.();
    setExporting(true);
    setSaveMsg(null);
    const mixOpts = {
      mode: exportMode,
      masterVol: baseVol, masterPan: basePan,
      base2Vol, base2Pan,
      voiceVol, voicePan,
    };
    const filename = `nova-${exportMode}.${EXT[format]}`;
    try {
      let path = null;
      if (format === "MIDI") {
        path = await Exporter.downloadMIDI(sequencer?.current, filename);
      } else {
        const buf = await recorder?.current?.mixdown(mixOpts);
        if (buf) {
          if      (format === "WAV")  path = await Exporter.downloadWAV(buf, filename);
          else if (format === "MP3")  path = await Exporter.downloadMP3(buf, filename);
          else if (format === "FLAC") path = await Exporter.downloadFLAC(buf, filename);
        }
      }
      if (path) {
        setSaveMsg({ ok:true, text:"File esportato. Tocca Condividi per salvarlo dove preferisci." });
        setTimeout(() => setSaveMsg(null), 4000);
      }
    } catch (err) {
      setSaveMsg({ ok:false, text:`Errore: ${err.message}` });
      setTimeout(() => setSaveMsg(null), 4000);
    } finally {
      setExporting(false);
    }
  }, [recorder, sequencer, initEngines, exportMode, baseVol, basePan, base2Vol, base2Pan, voiceVol, voicePan]);

  // ── Bounce offline del sequencer (modulo isolato BounceRender.js) ──────────
  // Renderizza batteria + 4 tracce alla qualità piena (44.1 kHz) su un
  // OfflineAudioContext dedicato: NON tocca i percorsi realtime.
  const handleBounce = useCallback(async () => {
    if (!sequencer?.current || !drumEngine?.current) return;
    setBouncing(true);
    setSaveMsg({ ok: true, text: "Bounce in corso…" });
    try {
      const res = await bounceSequence({
        sequencer:  sequencer.current,
        drumEngine: drumEngine.current,
        bars:       bounceBars,
        sampleRate: 44100,
        filename:   `nova-bounce-${Math.round(Date.now() / 1000)}.wav`,
        onProgress: (p) => setSaveMsg({ ok: true, text: `Bounce ${Math.round(p * 100)}%…` }),
      });
      setSaveMsg({ ok: true, text: `Bounce ${res.duration.toFixed(1)}s. Tocca Condividi per salvarlo.` });
      setTimeout(() => setSaveMsg(null), 5000);
    } catch (err) {
      console.error("[Bounce]", err);
      setSaveMsg({ ok: false, text: `Bounce fallito: ${err?.message ?? err}` });
      setTimeout(() => setSaveMsg(null), 5000);
    } finally {
      setBouncing(false);
    }
  }, [sequencer, drumEngine, bounceBars]);

  // ── Reset ─────────────────────────────────────────────────────────────────────
  const handleReset = useCallback(() => {
    recorder?.current?.clearAll?.();
    recorder?.current?.clearVoiceTake?.();
    recorder?.current?.clearBase2Take?.();
    setBaseBuf(null);
    setVoiceBuf(null);
    setBase2Buf(null);
    setBaseDur(0);
    setVoiceDur(0);
    setBase2Dur(0);
    setPlaying(false);
    resetVoiceMixFX();
    onClipsChange?.();
    onVoiceTakeChange?.();
    onBase2TakeChange?.();
  }, [recorder, onClipsChange, onVoiceTakeChange, onBase2TakeChange, resetVoiceMixFX]);

  const hasBase  = baseDur > 0;
  const hasVoice = voiceDur > 0;
  const hasBase2 = base2Dur > 0;
  const hasAny   = hasBase || hasVoice || hasBase2;
  const phase    = isRecording ? "recording" : hasAny ? "review" : "idle";

  return (
    <div style={{
      padding:"16px 12px", display:"flex", flexDirection:"column",
      gap:14, overflowY:"auto", fontFamily:FONT,
    }}>

      {/* ══════════════════════════════ FASE IDLE ══════════════════════════════ */}
      {phase === "idle" && (
        <div style={{ display:"flex", flexDirection:"column", gap:14 }}>

          <button onClick={handleRec} style={{
            width:"100%", padding:"38px 0", borderRadius:14, cursor:"pointer",
            background:`${C.red}18`, border:`2.5px solid ${C.red}`, color:C.red,
            fontFamily:FONT, fontSize:24, fontWeight:900,
            letterSpacing:"0.22em", textTransform:"uppercase",
            touchAction:"manipulation",
          }}>
            ⬤  REC
          </button>

          {/* IMPORTA BASE AUDIO (WAV/MP3) */}
          <input
            ref={importInputRef}
            type="file"
            accept="audio/wav,audio/mpeg,.wav,.mp3"
            style={{ display:"none" }}
            onChange={handleImportBase}
          />
          <button onClick={() => importInputRef.current?.click()} style={{
            width:"100%", padding:"13px 0", borderRadius:10, cursor:"pointer",
            background:"transparent", border:`1.5px solid ${C.accent}`,
            color:C.accent, fontFamily:FONT, fontSize:13, fontWeight:800,
            letterSpacing:"0.1em", textTransform:"uppercase",
            touchAction:"manipulation",
          }}>
            ⬆  IMPORTA BASE AUDIO
          </button>

          {micError && (
            <div style={{
              textAlign:"center", fontSize:12, fontWeight:700,
              color:C.red, fontFamily:FONT, letterSpacing:"0.04em",
            }}>
              Microfono non disponibile — verifica i permessi del browser.
            </div>
          )}

          <div style={{
            background:C.sec, borderRadius:10, padding:"12px 14px",
            border:`1px solid ${C.line}`,
          }}>
            <div style={{
              fontSize:11, fontWeight:800, color:C.dim,
              letterSpacing:"0.1em", textTransform:"uppercase",
              fontFamily:FONT, marginBottom:10,
            }}>
              MICROFONO
            </div>
            <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
              <Slider label="VOL MIC" value={micVol}    onChange={handleMicVol}    C={C} />
              <Slider label="REVERB"  value={micReverb} onChange={handleMicReverb} C={C} />
              <Slider label="DELAY"   value={micDelay}  onChange={handleMicDelay}  C={C} />
            </div>
          </div>
        </div>
      )}

      {/* ════════════════════════════ FASE RECORDING ══════════════════════════ */}
      {phase === "recording" && (
        <div style={{ display:"flex", flexDirection:"column", gap:14 }}>

          <button onClick={handleStop} style={{
            width:"100%", padding:"30px 0", borderRadius:14, cursor:"pointer",
            background: recBlink ? "#ff4455" : `${C.red}22`,
            border:`2.5px solid ${C.red}`,
            color: recBlink ? "#fff" : C.red,
            fontFamily:FONT, fontSize:22, fontWeight:900,
            letterSpacing:"0.2em", textTransform:"uppercase",
            transition:"background 0.15s, color 0.15s",
            touchAction:"manipulation",
          }}>
            ■  STOP
          </button>

          {/* VOL MIC regolabile in tempo reale durante la registrazione */}
          <div style={{
            background:C.sec, borderRadius:10, padding:"12px 14px",
            border:`1px solid ${C.line}`,
          }}>
            <div style={{
              fontSize:11, fontWeight:800, color:C.dim,
              letterSpacing:"0.1em", textTransform:"uppercase",
              fontFamily:FONT, marginBottom:10,
            }}>
              MICROFONO
            </div>
            <Slider label="VOL MIC" value={micVol} onChange={handleMicVol} C={C} />
          </div>

          {/* VU master */}
          {analyser && (
            <div style={{
              background:C.sec, borderRadius:10, padding:"12px 14px",
              border:`1px solid ${C.line}`,
            }}>
              <div style={{
                fontSize:10, fontWeight:700, color:C.dim, fontFamily:FONT,
                letterSpacing:"0.08em", textTransform:"uppercase", marginBottom:4,
              }}>MASTER OUT</div>
              <VuMeter analyser={analyser} height={8} />
            </div>
          )}

          {/* VU mic */}
          {voiceAnalyser && (
            <div style={{
              background:C.sec, borderRadius:10, padding:"12px 14px",
              border:`1px solid ${C.teal}55`,
            }}>
              <div style={{
                fontSize:10, fontWeight:700, color:C.dim, fontFamily:FONT,
                letterSpacing:"0.08em", textTransform:"uppercase", marginBottom:4,
              }}>INPUT MIC</div>
              <VuMeter analyser={voiceAnalyser} height={8} />
            </div>
          )}
        </div>
      )}

      {/* ══════════════════════════════ FASE REVIEW ════════════════════════════ */}
      {phase === "review" && (
        <div style={{ display:"flex", flexDirection:"column", gap:12 }}>

          {/* ── Mixer BASE (sopra il PLAY) ── */}
          {hasBase && (
            <div style={{
              background:C.sec, borderRadius:10, padding:"12px 14px",
              border:`1px solid ${C.accent}55`,
            }}>
              <div style={{
                fontSize:11, fontWeight:800, color:C.accent,
                letterSpacing:"0.1em", textTransform:"uppercase",
                fontFamily:FONT, marginBottom:10,
              }}>BASE — MIX</div>
              <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
                <Slider label="VOL" value={baseVol} max={1.5}
                  displayFn={v => `${Math.round(v * 100)}%`}
                  onChange={handleBaseVol} C={C} />
                <Slider label="PAN" value={basePan} min={-1} max={1}
                  displayFn={panLabel}
                  onChange={handleBasePan} C={C} />
              </div>
            </div>
          )}

          {/* ── Mixer BASE 2 (sopra il PLAY) ── */}
          {hasBase2 && (
            <div style={{
              background:C.sec, borderRadius:10, padding:"12px 14px",
              border:`1px solid ${C.yellow}55`,
            }}>
              <div style={{
                fontSize:11, fontWeight:800, color:C.yellow,
                letterSpacing:"0.1em", textTransform:"uppercase",
                fontFamily:FONT, marginBottom:10,
              }}>BASE 2 — MIX</div>
              <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
                <Slider label="VOL" value={base2Vol} max={1.5}
                  displayFn={v => `${Math.round(v * 100)}%`}
                  onChange={handleBase2Vol} C={C} />
                <Slider label="PAN" value={base2Pan} min={-1} max={1}
                  displayFn={panLabel}
                  onChange={handleBase2Pan} C={C} />
              </div>
            </div>
          )}

          {/* ── Mixer VOCE (sopra il PLAY) ── */}
          {hasVoice && (
            <div style={{
              background:C.sec, borderRadius:10, padding:"12px 14px",
              border:`1px solid ${C.teal}55`,
            }}>
              <div style={{
                fontSize:11, fontWeight:800, color:C.teal,
                letterSpacing:"0.1em", textTransform:"uppercase",
                fontFamily:FONT, marginBottom:10,
              }}>VOCE — MIX</div>
              <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
                <Slider label="VOL" value={voiceVol} max={1.5}
                  displayFn={v => `${Math.round(v * 100)}%`}
                  onChange={handleVoiceVol} C={C} />
                <Slider label="PAN" value={voicePan} min={-1} max={1}
                  displayFn={panLabel}
                  onChange={handleVoicePan} C={C} />
              </div>
            </div>
          )}

          {/* Unico grande tasto PLAY / STOP */}
          <button
            onClick={playing ? handleStopPlay : handlePlay}
            style={{
              width:"100%", padding:"22px 0", borderRadius:12, cursor:"pointer",
              background: playing ? C.teal : `${C.teal}18`,
              border:`2px solid ${C.teal}`,
              color: playing ? "#fff" : C.teal,
              fontFamily:FONT, fontSize:20, fontWeight:900,
              letterSpacing:"0.18em", textTransform:"uppercase",
              transition:"background 0.15s, color 0.15s",
              touchAction:"manipulation",
            }}>
            {playing ? "⏸  FERMA ASCOLTO" : "▶  PLAY"}
          </button>

          {/* ── Blocco BASE — forma d'onda ── */}
          {hasBase && (
            <div style={{
              background:C.sec, borderRadius:10, padding:"12px 14px",
              border:`1px solid ${C.accent}55`,
            }}>
              <div style={{
                display:"flex", justifyContent:"space-between",
                alignItems:"center", marginBottom:8,
              }}>
                <span style={{
                  fontSize:13, fontWeight:800, color:C.accent,
                  fontFamily:FONT, letterSpacing:"0.1em",
                }}>BASE</span>
                <span style={{
                  fontSize:12, color:C.dim, fontFamily:FONT, fontWeight:600,
                }}>{fmtDur(baseDur)}</span>
              </div>
              <div style={{
                background:`${C.accent}11`, borderRadius:6, overflow:"hidden",
              }}>
                <WaveformCanvas
                  audioBuffer={baseBuf}
                  seed={Math.round(baseDur * 100) + 1}
                  color={`${C.accent}cc`} height={48} />
              </div>
            </div>
          )}

          {/* ── Blocco BASE 2 — forma d'onda ── */}
          {hasBase2 && (
            <div style={{
              background:C.sec, borderRadius:10, padding:"12px 14px",
              border:`1px solid ${C.yellow}55`,
            }}>
              <div style={{
                display:"flex", justifyContent:"space-between",
                alignItems:"center", marginBottom:8,
              }}>
                <span style={{
                  fontSize:13, fontWeight:800, color:C.yellow,
                  fontFamily:FONT, letterSpacing:"0.1em",
                }}>BASE 2</span>
                <div style={{ display:"flex", alignItems:"center", gap:8 }}>
                  <span style={{
                    fontSize:12, color:C.dim, fontFamily:FONT, fontWeight:600,
                  }}>{fmtDur(base2Dur)}</span>
                  <button onClick={handleDeleteBase2} style={{
                    background:"transparent", border:`1px solid ${C.red}`,
                    borderRadius:6, padding:"5px 12px",
                    fontSize:12, fontWeight:800, fontFamily:FONT,
                    color:C.red, cursor:"pointer", letterSpacing:"0.06em",
                  }}>✕</button>
                </div>
              </div>
              <div style={{
                background:`${C.yellow}11`, borderRadius:6, overflow:"hidden",
              }}>
                <WaveformCanvas
                  audioBuffer={base2Buf}
                  seed={Math.round(base2Dur * 151) + 3}
                  color={`${C.yellow}cc`} height={48} />
              </div>
            </div>
          )}

          {/* ── REC BASE 2 — overdub in ascolto di Base 1 (nuova performance dal vivo) ── */}
          {hasBase && !isRecording && (
            <button onClick={handleToggleBase2Rec} style={{
              width:"100%", padding:"16px 0", borderRadius:12, cursor:"pointer",
              background: base2RecActive ? (base2RecBlink ? "#ffaa00" : C.yellow) : `${C.yellow}18`,
              border:`2px solid ${C.yellow}`,
              color: base2RecActive ? "#fff" : C.yellow,
              fontFamily:FONT, fontSize:16, fontWeight:900,
              letterSpacing:"0.16em", textTransform:"uppercase",
              transition:"background 0.15s, color 0.15s",
              touchAction:"manipulation",
            }}>
              {base2RecActive ? "■  FERMA REGISTRAZIONE BASE 2" : "⬤  REC BASE 2"}
            </button>
          )}

          {/* ── REC VOCE — overdub sopra la base (REC interno o import) ── */}
          {hasBase && !isRecording && (
            <button onClick={handleToggleVoiceRec} style={{
              width:"100%", padding:"16px 0", borderRadius:12, cursor:"pointer",
              background: voiceRecActive ? (voiceRecBlink ? "#ff2233" : C.red) : `${C.red}18`,
              border:`2px solid ${C.red}`,
              color: voiceRecActive ? "#fff" : C.red,
              fontFamily:FONT, fontSize:16, fontWeight:900,
              letterSpacing:"0.16em", textTransform:"uppercase",
              transition:"background 0.15s, color 0.15s",
              touchAction:"manipulation",
            }}>
              {voiceRecActive ? "■  FERMA REGISTRAZIONE VOCE" : "⬤  REC VOCE"}
            </button>
          )}

          {hasBase && !isRecording && micError && (
            <div style={{
              textAlign:"center", fontSize:12, fontWeight:700,
              color:C.red, fontFamily:FONT, letterSpacing:"0.04em",
            }}>
              Microfono non disponibile — verifica i permessi del browser.
            </div>
          )}

          {/* ── Blocco VOCE — forma d'onda ── */}
          {hasVoice && (
            <div style={{
              background:C.sec, borderRadius:10, padding:"12px 14px",
              border:`1px solid ${C.teal}55`,
            }}>
              <div style={{
                display:"flex", justifyContent:"space-between",
                alignItems:"center", marginBottom:8,
              }}>
                <span style={{
                  fontSize:13, fontWeight:800, color:C.teal,
                  fontFamily:FONT, letterSpacing:"0.1em",
                }}>VOCE</span>
                <div style={{ display:"flex", alignItems:"center", gap:8 }}>
                  <span style={{
                    fontSize:12, color:C.dim, fontFamily:FONT, fontWeight:600,
                  }}>{fmtDur(voiceDur)}</span>
                  <button onClick={handleDeleteVoice} style={{
                    background:"transparent", border:`1px solid ${C.red}`,
                    borderRadius:6, padding:"5px 12px",
                    fontSize:12, fontWeight:800, fontFamily:FONT,
                    color:C.red, cursor:"pointer", letterSpacing:"0.06em",
                  }}>✕</button>
                </div>
              </div>
              <div style={{
                background:`${C.teal}11`, borderRadius:6, overflow:"hidden",
              }}>
                <WaveformCanvas
                  audioBuffer={voiceBuf}
                  seed={Math.round(voiceDur * 137) + 7}
                  color={`${C.teal}cc`} height={48} />
              </div>
            </div>
          )}

          {/* ── Mix Voce — EQ 8 bande + reverb aggiuntivo (non-distruttivo) ── */}
          {hasVoice && (
            <div style={{
              background:C.sec, borderRadius:10,
              border:`1px solid ${C.teal}55`, overflow:"hidden",
            }}>
              <button
                onClick={() => setMixPanelOpen(o => !o)}
                title={mixPanelOpen ? "Nascondi Mix Voce" : "Mostra Mix Voce"}
                style={{
                  width:"100%", display:"flex", alignItems:"center",
                  justifyContent:"space-between", padding:"10px 14px",
                  background:"transparent", border:"none", cursor:"pointer",
                }}>
                <span style={{
                  fontSize:11, fontWeight:800, color:C.teal,
                  letterSpacing:"0.1em", textTransform:"uppercase", fontFamily:FONT,
                }}>MIX VOCE — EQ &amp; REVERB</span>
                <Icon name={mixPanelOpen ? "chevU" : "chevD"} size={13} color={C.dim}/>
              </button>

              {mixPanelOpen && (
                <div style={{ padding:"0 14px 14px", display:"flex", flexDirection:"column", gap:12 }}>
                  <EQCurveCanvas
                    ctx={recorder?.current?.getContext?.()}
                    bands={eqBands}
                    color={C.teal}
                    gridColor={C.line}
                    height={64}
                  />
                  <div style={{ display:"flex", justifyContent:"space-between", gap:2 }}>
                    {VOICE_EQ_FREQS.map((freq, i) => (
                      <EQBandSlider
                        key={freq}
                        freqLabel={eqFreqLabel(freq)}
                        value={eqBands[i]}
                        onChange={(e) => handleEQBand(i, e)}
                        C={C}
                      />
                    ))}
                  </div>
                  <Slider label="REVERB" value={mixReverb} onChange={handleMixReverb} C={C} />
                </div>
              )}
            </div>
          )}

          {/* ── Export ── */}
          <div style={{
            background:C.sec, borderRadius:10, padding:"12px 14px",
            border:`1px solid ${C.line}`,
          }}>
            <div style={{
              fontSize:12, fontWeight:800, color:C.dim,
              letterSpacing:"0.1em", textTransform:"uppercase",
              fontFamily:FONT, marginBottom:10,
            }}>EXPORT</div>

            <div style={{ display:"flex", flexDirection:"column", gap:6, marginBottom:12 }}>
              {[
                { value:"base1",  label:"Solo Base 1" },
                { value:"base2",  label:"Solo Base 2" },
                { value:"voice",  label:"Solo Voce" },
                { value:"base12", label:"Base 1 + Base 2 (senza voce)" },
                { value:"full",   label:"Base 1 + Base 2 + Voce (mix completo)" },
              ].map(opt => (
                <label key={opt.value} style={{
                  display:"flex", alignItems:"center", gap:8, cursor:"pointer",
                }}>
                  <input type="radio" name="expMode" value={opt.value}
                    checked={exportMode === opt.value}
                    onChange={() => setExportMode(opt.value)}
                    style={{ accentColor:C.teal, width:14, height:14,
                      cursor:"pointer", flexShrink:0 }} />
                  <span style={{
                    fontSize:12, fontWeight:700, fontFamily:FONT,
                    color: exportMode === opt.value ? C.teal : C.dim,
                    letterSpacing:"0.04em", transition:"color 0.15s",
                  }}>
                    {opt.label}
                  </span>
                </label>
              ))}
            </div>

            <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
              {["WAV","MP3","FLAC","MIDI"].map(fmt => {
                const locked   = fmt !== "WAV" && !isFounderLifetime();
                const disabled = exporting || (fmt !== "MIDI" && !hasAny) || locked;
                return (
                  <button key={fmt} onClick={() => handleExport(fmt)}
                    disabled={disabled}
                    title={locked ? "Richiede Founder's Pass" : undefined}
                    style={{
                      flex:"1 1 auto", padding:"10px 8px", borderRadius:7,
                      cursor: disabled ? "not-allowed" : "pointer",
                      background:C.bg,
                      border:`1px solid ${disabled ? C.line : C.teal}`,
                      color: disabled ? C.dim : C.teal,
                      fontFamily:FONT, fontSize:12, fontWeight:800,
                      letterSpacing:"0.08em", opacity: disabled ? 0.5 : 1,
                      transition:"border-color 0.15s, color 0.15s",
                    }}>
                    {exporting ? "…" : locked ? `🔒 ${fmt}` : `⬇ ${fmt}`}
                  </button>
                );
              })}
            </div>

            {/* ── Bounce offline del sequencer (modulo isolato BounceRender.js) ── */}
            <div style={{
              marginTop: 12, borderTop: `1px solid ${C.line}`,
              paddingTop: 12, display: "flex", flexDirection: "column", gap: 8,
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{
                  fontSize: 11, fontWeight: 800, color: C.dim,
                  letterSpacing: "0.1em", textTransform: "uppercase",
                  fontFamily: FONT, flex: 1,
                }}>Bounce Sequencer</span>
                <select
                  value={bounceBars}
                  onChange={e => setBounceBars(Number(e.target.value))}
                  disabled={bouncing}
                  style={{
                    background: C.bg, color: C.teal, border: `1px solid ${C.line}`,
                    borderRadius: 6, fontSize: 12, fontWeight: 800,
                    fontFamily: FONT, padding: "4px 6px", cursor: "pointer",
                  }}
                >
                  <option value={4}>4 barre</option>
                  <option value={8}>8 barre</option>
                  <option value={16}>16 barre</option>
                </select>
              </div>
              <button onClick={handleBounce} disabled={bouncing}
                title="Render offline del sequencer in WAV (44.1 kHz)"
                style={{
                  width: "100%", padding: "10px 0", borderRadius: 7,
                  cursor: bouncing ? "not-allowed" : "pointer",
                  background: C.bg, border: `1px solid ${bouncing ? C.line : C.teal}`,
                  color: bouncing ? C.dim : C.teal,
                  fontFamily: FONT, fontSize: 12, fontWeight: 800,
                  letterSpacing: "0.08em", opacity: bouncing ? 0.6 : 1,
                  transition: "border-color 0.15s, color 0.15s",
                }}>
                {bouncing ? "⏳ BOUNCE…" : "🎛 BOUNCE WAV"}
              </button>
              <div style={{ fontSize: 10, color: C.dim, fontFamily: FONT, lineHeight: 1.4 }}>
                Renderizza batteria + 4 tracce alla qualità piena (44.1 kHz),
                anche quando il realtime gira a 22 kHz.
              </div>
            </div>
          </div>

          {/* ── Cancella e ricomincia ── */}
          <button onClick={handleReset} style={{
            width:"100%", padding:"13px 0", borderRadius:8, cursor:"pointer",
            background:"transparent", border:`1.5px solid ${C.red}`,
            color:C.red, fontFamily:FONT, fontSize:13, fontWeight:800,
            letterSpacing:"0.12em", textTransform:"uppercase",
            touchAction:"manipulation",
          }}>
            ✕  CANCELLA E RICOMINCIA
          </button>
        </div>
      )}

      {/* Toast notifica export */}
      {saveMsg && (
        <div style={{
          position:"fixed", bottom:20, left:20, right:20,
          background: saveMsg.ok ? C.teal : C.red,
          color:"#fff", borderRadius:8, padding:"12px 16px",
          fontSize:13, fontWeight:700, fontFamily:FONT,
          zIndex:1001, textAlign:"center",
          boxShadow:"0 4px 16px rgba(0,0,0,0.4)", letterSpacing:"0.04em",
        }}>
          {saveMsg.text}
        </div>
      )}
    </div>
  );
}
