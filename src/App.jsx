/**
 * NOVA — App.jsx  v2.2
 * Fix layout: main con height:100% invece di overflow:hidden
 * Fix: div root con height:100vh non minHeight
 */
import { useReducer, useRef, useEffect, useState, useCallback } from "react";
import PdfOpener from "./engine/PdfOpener.js";
import { ThemeCtx, LIGHT, DARK } from "./theme.js";
import { AudioEngine }         from "./engine/AudioEngine.js";
import { DrumEngine }          from "./engine/DrumEngine.js";
import { Sequencer }           from "./engine/Sequencer.js";
import { MultiTrackRecorder }  from "./engine/MultiTrackRecorder.js";
import { GeneratorRuntime }    from "./engine/GeneratorRuntime.js";
import { BytebeatEngine }      from "./engine/BytebeatEngine.js";
import { MidiController }      from "./midi/MidiController.js";
import { KeyboardMap }         from "./midi/KeyboardMap.js";
import { DEFAULTS, merge, saveUserSlot, loadUserSlot } from "./engine/SynthPresets.js";
import { getActivePerformanceLevel, detectPerformanceLevel } from "./engine/PerformanceMode.js";
import { getGlobalA4, setGlobalA4 } from "./engine/tuningState.js";
import { makeEmptyPadAutomation, sanitizeBankAutomation } from "./engine/padAutomation.js";
import { getSavedBufferMode, saveBufferMode, saveProbeResult } from "./engine/latencyMode.js";
import { checkExistingPurchase } from "./engine/purchases.js";
import SynthPanel     from "./panels/SynthPanel.jsx";
import DrumPanel      from "./panels/DrumPanel.jsx";
import SequencerPanel from "./panels/SequencerPanel.jsx";
import GeneratorPanel from "./panels/GeneratorPanel.jsx";
import BytebeatPanel  from "./panels/BytebeatPanel.jsx";
import RecorderPanel  from "./panels/RecorderPanel.jsx";
import SettingsPanel  from "./panels/SettingsPanel.jsx";
import Icon       from "./components/Icon.jsx";
import Knob       from "./components/Knob.jsx";
import Keyboard   from "./components/Keyboard.jsx";
import MotionPad  from "./components/MotionPad.jsx";
import Waveform   from "./components/Waveform.jsx";

function synthReducer(state, action) {
  switch (action.type) {
    case "SET":    return { ...state, [action.key]: action.value };
    case "PRESET": return { ...state, ...action.preset };
    default:       return state;
  }
}

const TABS = ["SYNTH","DRUMS","SEQ","GEN","BYTE","REC"];
const FONT = "'Oswald','Inter','Helvetica Neue',system-ui,sans-serif";

// ── Tooltip informativi ciclici (Vocoder, Instagram): mostrati al massimo
// una volta ogni 7 giorni, timestamp in localStorage. Pure funzioni di
// lettura/scrittura, nessuno stato React — il componente decide quando
// interrogarle.
const TOOLTIP_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;
function shouldShowPeriodicTip(key) {
  const last = Number(localStorage.getItem(key) || 0);
  return !last || (Date.now() - last) >= TOOLTIP_COOLDOWN_MS;
}
function markPeriodicTipShown(key) {
  localStorage.setItem(key, String(Date.now()));
}

export default function App() {
  const [synth, dispatch] = useReducer(synthReducer, { ...DEFAULTS });
  const synthRef = useRef(synth); synthRef.current = synth;
  // Nome del preset selezionato (sollevato da SynthPanel.jsx): e' solo
  // un'etichetta e non entra nello stato `synth`, ma il pannello viene
  // smontato ad ogni cambio tab — tenuto li' tornava a "INIT" al ritorno
  // su SYNTH, mentre il suono restava quello del preset caricato.
  const [presetName, setPresetName] = useState("INIT");
  const [tab,         setTab]         = useState("SYNTH");
  const [midiStatus,  setMidiStatus]  = useState({ msg:"—", ok:false });
  const [activeNotes, setActiveNotes] = useState(new Set());
  const [recClips,     setRecClips]     = useState([]);
  const [voiceTake,    setVoiceTake]    = useState(null);
  const [base2Take,    setBase2Take]    = useState(null);
  const [analyser,     setAnalyser]     = useState(null);
  const [isRecording,  setIsRecording]  = useState(false);
  const [voiceAnalyser,setVoiceAnalyser]= useState(null);
  const [bpm,         setBpm]         = useState(120);
  const [drumBank,    setDrumBank]    = useState(0);
  const [activeDrumKit, setActiveDrumKit] = useState("ELECTRONIC");
  const [darkMode,    setDarkMode]    = useState(false);
  const [perfMode,    setPerfMode]    = useState(() => getActivePerformanceLevel());
  const [a4,          setA4]          = useState(() => getGlobalA4());
  // Aggancio del Bytebeat alla partenza del Sequencer. Vive in App perché il
  // callback del transport deve poterlo leggere anche a pannello BYTE smontato.
  const [byteSync,    setByteSync]    = useState(true);
  const byteSyncRef = useRef(byteSync); byteSyncRef.current = byteSync;
  // Motori che suonano in sottofondo: alimentano l'indicatore nell'header.
  // Sono in App e non nei pannelli perché il senso dell'indicatore è proprio
  // dire cosa suona quando quel pannello NON è montato.
  const [genOn,  setGenOn]  = useState(false);
  const [byteOn, setByteOn] = useState(false);
  const [showTuning,  setShowTuning]  = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [infoTip,     setInfoTip]     = useState(null); // { type: "vocoder" | "instagram" } | null — un solo tooltip alla volta
  const [tuningNew,   setTuningNew]   = useState(() => localStorage.getItem('nova_tuning_intro_seen') !== 'true');
  const [perfToast,   setPerfToast]   = useState(() => {
    if (!localStorage.getItem("nova_perf_shown")) {
      localStorage.setItem("nova_perf_shown", "true");
      return detectPerformanceLevel();
    }
    return null;
  });
  // Verifica un eventuale Founder's Pass già acquistato (reinstallo, nuovo
  // device con lo stesso account Google Play). Non richiede gesture utente,
  // a differenza dell'AudioContext, quindi parte subito al mount.
  useEffect(() => { checkExistingPurchase(); }, []);
  // Motion Pad — automazione registrata per synth bank/asse, stato globale (non
  // dentro il reducer `synth`) così sopravvive ai cambi di tab; persistita solo
  // quando l'utente salva un pattern (vedi SequencerPanel.jsx, kit.bankPadAutomation).
  const [padAutomation, setPadAutomation] = useState(makeEmptyPadAutomation);

  const setPadAxisTarget = useCallback((bank, axis, key) => {
    setPadAutomation(prev => prev.map((bk, bi) => bi !== bank ? bk : {
      ...bk, [axis]: { ...bk[axis], target: key },
    }));
  }, []);

  const setPadStepValue = useCallback((bank, axis, step, value) => {
    setPadAutomation(prev => prev.map((bk, bi) => {
      if (bi !== bank) return bk;
      const values = bk[axis].values.slice();
      values[step] = value;
      return { ...bk, [axis]: { ...bk[axis], values } };
    }));
  }, []);

  const setBankPadAutomation = useCallback((bank, bankAutomation) => {
    setPadAutomation(prev => prev.map((bk, bi) => bi !== bank ? bk : sanitizeBankAutomation(bankAutomation)));
  }, []);

  // Bottom bar — SOLO su tab SYNTH/SEQ (su DRUMS/REC resta esattamente come
  // prima dell'introduzione del Motion Pad, senza tastiera/pad). Vive qui e
  // non dentro SynthPanel così sopravvive al cambio tab tra SYNTH e SEQ.
  const [oct,     setOct]     = useState(4);
  const [holdOn,  setHoldOn]  = useState(false);
  const holdOnRef = useRef(holdOn); holdOnRef.current = holdOn;
  // Tasti fisicamente premuti in questo momento (dito giù), indipendentemente
  // da Hold — serve a distinguere, quando Hold si disattiva, quali tasti
  // evidenziati vanno spenti (erano sostenuti solo da Hold) da quelli che
  // vanno lasciati accesi perché il dito è ancora sopra.
  const pressedNotesRef = useRef(new Set());

  // Stato arpeggiatore (sollevato da SynthPanel.jsx): deve sopravvivere ad
  // AudioEngine.switchBufferMode(), che ricrea l'Arpeggiator da zero — dopo
  // il rebuild viene ripopolato da questo oggetto, non rinasce spento.
  const [arpState, setArpState] = useState({
    enabled: false, mode: "UP", rate: "1/8", octaves: 1, gate: 0.8, swing: 0, velocity: 0.8,
  });
  const arpStateRef = useRef(arpState); arpStateRef.current = arpState;

  // true se il mic è stato agganciato come modulatore del Vocoder (vedi
  // handleRecStart): dopo switchBufferMode va riagganciato sul nuovo ctx.
  const vocoderModulatorAttachedRef = useRef(false);

  // ── Header scrollabile: hint di scroll (indicatore lampeggiante) + nudge
  // dimostrativo una tantum ────────────────────────────────────────────────
  const topbarRef = useRef(null);
  const vibraniamRef = useRef(null); // per allineare verticalmente l'indicatore alla riga VIBRANIAM
  const [topbarHintAnim, setTopbarHintAnim] = useState(false); // true = classe animazione nudge attiva
  const [scrollHint, setScrollHint] = useState(null); // null | ">" | "<>" | "<"
  const [hintTop, setHintTop] = useState(41); // fallback finché non misurato

  // Centro verticale REALE della riga VIBRANIAM (relativo all'header), non
  // stimato: i metrics del font 'Oswald' variano a seconda di come/quando
  // viene caricato, un offset fisso rischierebbe di sovrapporsi alle icone
  // (che vivono nella stessa banda dei 56px dell'header, centrate sopra
  // questa riga). Ricalcolato al mount, su resize, e dopo il caricamento
  // webfont (document.fonts.ready: il primo paint può usare un fallback e
  // spostare leggermente l'altezza del testo).
  useEffect(() => {
    const measure = () => {
      const el = vibraniamRef.current;
      const header = topbarRef.current;
      if (!el || !header) return;
      const elRect = el.getBoundingClientRect();
      const headerRect = header.getBoundingClientRect();
      setHintTop(elRect.top - headerRect.top + elRect.height / 2);
    };
    measure();
    window.addEventListener("resize", measure);
    document.fonts?.ready?.then(measure).catch(() => {});
    return () => window.removeEventListener("resize", measure);
  }, []);

  const updateScrollHint = useCallback(() => {
    const el = topbarRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    if (maxScroll <= 1) { setScrollHint(null); return; } // niente overflow: nessun indicatore
    const atStart = el.scrollLeft <= 1;
    const atEnd   = el.scrollLeft >= maxScroll - 1;
    setScrollHint(atStart ? ">" : atEnd ? "<" : "<>");
  }, []);

  useEffect(() => {
    updateScrollHint();
    window.addEventListener("resize", updateScrollHint);
    return () => window.removeEventListener("resize", updateScrollHint);
  }, [updateScrollHint]);

  // Nudge dimostrativo — solo alla primissima apertura assoluta dell'app
  // (stesso pattern sincrono di nova_tuning_intro_seen/tuningNew): un breve
  // ritardo prima di partire, poi la classe CSS resta finché l'animazione
  // (1.1s) non è conclusa.
  useEffect(() => {
    if (localStorage.getItem("nova_topbar_hint_seen")) return;
    const t = setTimeout(() => {
      setTopbarHintAnim(true);
      localStorage.setItem("nova_topbar_hint_seen", "true");
      setTimeout(() => setTopbarHintAnim(false), 1200);
    }, 500);
    return () => clearTimeout(t);
  }, []);

  // Tooltip Instagram — mostrato all'apertura app (piccolo ritardo per non
  // sovrapporsi al toast Performance Mode), al massimo una volta ogni 7 giorni
  // (localStorage "nova_tooltip_instagram_lastShown").
  useEffect(() => {
    if (!shouldShowPeriodicTip("nova_tooltip_instagram_lastShown")) return;
    const t = setTimeout(() => {
      markPeriodicTipShown("nova_tooltip_instagram_lastShown");
      setInfoTip({ type: "instagram" });
    }, 3500);
    return () => clearTimeout(t);
  }, []);

  // Auto-dismiss del tooltip informativo attivo (Vocoder o Instagram).
  useEffect(() => {
    if (!infoTip) return;
    const t = setTimeout(() => setInfoTip(null), infoTip.type === "instagram" ? 7000 : 5000);
    return () => clearTimeout(t);
  }, [infoTip]);
  const [motionSpringX, setMotionSpringX] = useState(true);
  const [motionSpringY, setMotionSpringY] = useState(true);
  // Routing del Motion Pad: "live" = pannello SYNTH (setParam, come sempre);
  // 0-3 = bus FX della traccia via AudioEngine.updateTrackFxLive. Vive qui e
  // non nel componente (che viene smontato al cambio tab, v. commento in
  // MotionPad.jsx sullo stesso problema del target).
  const [padRouting, setPadRouting] = useState("live");
  const [motionPadOpen, setMotionPadOpen] = useState(true); // collassabile, vedi punto 2

  // Mini badge REC/PLAY del sequencer (accanto alla freccia Motion Pad) —
  // `playing` vero vive in SequencerPanel (unica fonte di verità, sincronizzato
  // col motore); qui teniamo solo uno specchio per poter disegnare il badge
  // in questa barra, fuori dallo scroll interno del pannello SEQ.
  const [seqPlaying,          setSeqPlaying]          = useState(false);
  const [seqOverlayOpen,      setSeqOverlayOpen]      = useState(false);
  // true quando il vero pannello TRANSPORT (Play/Stop/BPM dentro SequencerPanel)
  // è visibile nello scroll — in quel caso il mini badge va nascosto per
  // evitare il doppione. Default true: niente badge finché non si scrolla.
  const [seqTransportVisible, setSeqTransportVisible] = useState(true);

  // Leslie LIVE control (locale, non modifica il leslieMode del preset) —
  // liveLeslieOn/liveLeslieSpeed riflettono lo stato di partenza del preset
  // caricato; da quel momento i due pulsanti li sovrascrivono a runtime.
  const [liveLeslieOn,    setLiveLeslieOn]    = useState((synth.leslieMode ?? 0) !== 0);
  const [liveLeslieSpeed, setLiveLeslieSpeed] = useState((synth.leslieMode ?? 0) === 2 ? "FAST" : "SLOW");

  useEffect(() => {
    const m = synth.leslieMode ?? 0;
    setLiveLeslieOn(m !== 0);
    setLiveLeslieSpeed(m === 2 ? "FAST" : "SLOW");
  }, [synth.leslieMode]);

  // Probe automatico modalità buffer audio — SOLO alla primissima apertura
  // assoluta dell'app (chiave mai impostata in localStorage). Contesto audio
  // temporaneo e separato (AudioEngine.probeLatencyMode è static, non tocca
  // engRef/this._ctx/init()): fire-and-forget, non blocca il render, nessuna
  // UI mostrata durante il test. Aperture successive: mai ripetuto.
  const firstProbeRanRef = useRef(false);
  useEffect(() => {
    if (firstProbeRanRef.current) return;
    firstProbeRanRef.current = true;
    if (getSavedBufferMode() !== null) return;
    AudioEngine.probeLatencyMode().then(r => {
      saveBufferMode(r.recommended);
      saveProbeResult({ driftMs: r.driftMs, recommended: r.recommended });
    }).catch(() => {});
  }, []);

  const C = darkMode ? DARK : LIGHT;
  const engRef   = useRef(null);
  const drumRef  = useRef(null);
  const seqRef   = useRef(null);
  const recRef   = useRef(null);
  const leslieRef = useRef(null);
  const initDone = useRef(false);
  // Generatore e Bytebeat vivono qui, non dentro i rispettivi pannelli: come
  // il Recorder, devono continuare a funzionare quando si cambia scheda —
  // altrimenti smontando il pannello si fermerebbe il motore e una
  // registrazione in corso perderebbe la sorgente a metà.
  const genRunRef = useRef(null);
  const byteRef   = useRef(null);

  useEffect(() => {
    if (perfToast) {
      const t = setTimeout(() => setPerfToast(null), 3000);
      return () => clearTimeout(t);
    }
  }, [perfToast]);

  const syncRecClips = useCallback(() => {
    const r = recRef.current;
    if (!r) return;
    setRecClips(r.getClips().map((c, i) => ({ idx: i, duration: c.duration })));
  }, []);

  const syncVoiceTake = useCallback(() => {
    const r = recRef.current;
    if (!r) return;
    const t = r.getVoiceTake();
    setVoiceTake(t ? { duration: t.duration, startOffset: t.startOffset } : null);
  }, []);

  const syncBase2Take = useCallback(() => {
    const r = recRef.current;
    if (!r) return;
    const t = r.getBase2Take();
    setBase2Take(t ? { duration: t.duration, startOffset: t.startOffset } : null);
  }, []);

  const initEngines = useCallback(() => {
    if (initDone.current) return engRef.current;
    initDone.current = true;
    const eng  = new AudioEngine();
    eng.init();
    const ctx  = eng.getContext();
    const drum = new DrumEngine(ctx, eng.getFxInput());
    const seq  = new Sequencer(eng, drum);
    const rec  = new MultiTrackRecorder(ctx, eng.getMediaStream());
    rec.onRecordStop      = () => syncRecClips();
    rec.onVoiceRecordStop = () => syncVoiceTake();
    rec.onBase2RecordStop = () => syncBase2Take();
    seq.setSynthState(synthRef.current);
    engRef.current  = eng;
    drumRef.current = drum;
    seqRef.current  = seq;
    recRef.current  = rec;
    leslieRef.current = eng.getLeslie();

    // Motori persistenti di GEN e BYTE (v. commento sui ref sopra).
    const genRun = new GeneratorRuntime(eng);
    genRun.setSynthState(synthRef.current);
    genRun.onRunChange = setGenOn;
    genRunRef.current = genRun;
    byteRef.current   = new BytebeatEngine(ctx, eng.getBytebeatBus());
    byteRef.current.onPlayingChange = setByteOn;

    // Partenza in fase col transport: quando il Sequencer fa Play ancora lo
    // step 0 a un istante preciso del clock audio; se il bytebeat sta già
    // suonando, riparte da t=0 agganciato a QUELLO stesso istante. Le formule
    // non hanno un concetto di BPM, quindi da lì in poi le due cose seguono
    // logiche indipendenti: è l'inizio a coincidere, non il ritmo.
    seq.onTransportStart = (startTime) => {
      if (byteSyncRef.current) byteRef.current?.reanchor(startTime);
    };

    eng.applyState(synthRef.current);
    // Riapplica un Hold già attivato (pulsante o pedale MIDI CC64) prima che
    // gli engine esistessero — vedi BACKLOG_ANALYSIS.md punto 3: creare
    // l'AudioContext da un callback MIDI sarebbe rischioso, quindi il pedale
    // premuto pre-init aggiorna solo holdOnRef/UI (vedi applyHold) e viene
    // onorato qui al primo init reale (un vero user gesture).
    if (holdOnRef.current) eng.setHold(true, synthRef.current);
    setAnalyser(eng.getAnalyser());
    return eng;
  }, [syncRecClips, syncVoiceTake, syncBase2Take]);

  // Il Generatore costruisce le note dallo state del synth (sostituendo solo
  // l'ADSR): va tenuto allineato anche quando il pannello GEN non è montato,
  // perché il motore continua a suonare comunque.
  useEffect(() => { genRunRef.current?.setSynthState(synth); }, [synth]);

  const handleRecStart = useCallback(async (micVol, micReverb, micDelay) => {
    initEngines();
    const r = recRef.current;
    const s = seqRef.current;
    if (!r) return false;
    if (!r.isVoiceMicReady?.()) {
      const ok = await r.initVoiceTrack?.();
      if (ok === false) return false;
    }
    setVoiceAnalyser(r.getVoiceAnalyser?.() ?? null);
    // Il mic della traccia VOCE è pronto solo da qui in poi — collega lo
    // stesso segnale come modulatore del Vocoder (motore, nessuna UI ancora).
    engRef.current?.attachVocoderModulator?.(r.getVoiceInputNode?.() ?? null);
    vocoderModulatorAttachedRef.current = true;
    r.setVoiceInputGain?.(micVol);
    r.setVoiceReverb?.(micReverb);
    r.setVoiceDelay?.(micDelay);
    s?.play?.();
    await r.startRecordAll?.();
    setIsRecording(true);
    return true;
  }, [initEngines]);

  const handleRecStop = useCallback(() => {
    const r = recRef.current;
    const s = seqRef.current;
    s?.stop?.();
    r?.stopRecordAll?.();
    setIsRecording(false);
  }, []);

  const noteOn = useCallback((midi, velocity = 0.8) => {
    initEngines().noteOn(midi, synthRef.current, velocity);
    pressedNotesRef.current.add(midi);
    setActiveNotes(p => new Set([...p, midi]));
  }, [initEngines]);

  const noteOff = useCallback((midi) => {
    engRef.current?.noteOff(midi, synthRef.current);
    pressedNotesRef.current.delete(midi);
    // Con Hold attivo il synth non rilascia la voce (sustain, vedi
    // SynthEngine._holdEnabled): il tasto deve restare evidenziato finché
    // Hold non viene disattivato, non sparire al rilascio del dito.
    if (!holdOnRef.current) {
      setActiveNotes(p => { const n = new Set(p); n.delete(midi); return n; });
    }
  }, []);

  // Se l'utente cambia tab con un tasto fisicamente premuto, il div del tasto
  // viene smontato da React senza mai sparare pointerup: noteOff qui sopra
  // non scatta mai e la voce resta agganciata in sustain per sempre nel pool.
  // Il cleanup dell'effect esegue esattamente alla transizione di tab, prima
  // che il nuovo tab venga montato: rilascia ogni nota ancora fisicamente
  // premuta, come un pointerup naturale (noop se nessuna nota è premuta;
  // con Hold attivo noteOff lascia correttamente la voce sostenuta).
  // Snapshot dello Set prima di iterare: noteOff lo muta durante il ciclo.
  useEffect(() => {
    return () => {
      for (const midi of [...pressedNotesRef.current]) noteOff(midi);
    };
  }, [tab, noteOff]);

  const setParam = useCallback((key, value) => {
    dispatch({ type:"SET", key, value });
    const st = { ...synthRef.current, [key]: value };
    engRef.current?.applyState(st);
  }, []);

  // Canale live verso i bus FX di una traccia (Motion Pad in modalità T1-T4):
  // NON tocca lo stato React del synth live — passa solo dall'override layer
  // di AudioEngine.updateTrackFxLive. Engine non ancora inizializzato → no-op
  // (nessuna traccia può star suonando, il tweak perso è irrilevante).
  const updateTrackFx = useCallback((trackIdx, partial) => {
    engRef.current?.updateTrackFxLive(trackIdx, partial);
  }, []);

  // Tooltip Vocoder — mostrato alla prima apertura della sezione VOCODER in
  // SynthPanel (callback da Section.onOpen), al massimo una volta ogni 7
  // giorni (localStorage "nova_tooltip_vocoder_lastShown").
  const handleVocoderOpen = useCallback(() => {
    if (!shouldShowPeriodicTip("nova_tooltip_vocoder_lastShown")) return;
    markPeriodicTipShown("nova_tooltip_vocoder_lastShown");
    setInfoTip({ type: "vocoder" });
  }, []);

  const loadPreset = useCallback((preset) => {
    const merged = merge(DEFAULTS, preset);
    dispatch({ type:"PRESET", preset: merged });
    engRef.current?.applyState(merged);
  }, []);

  const saveSlot     = useCallback((idx) => { saveUserSlot(idx, synthRef.current); }, []);
  const loadSlot     = useCallback((idx) => { const p = loadUserSlot(idx); if (p) loadPreset(p); }, [loadPreset]);
  const setHold      = useCallback((on)  => { engRef.current?.setHold(on, synthRef.current); }, []);
  const setPitchBend = useCallback((n,r) => { engRef.current?.setPitchBend(n, r); }, []);
  const setArpParam  = useCallback((key, value) => {
    // "bpm" viaggia verso l'engine ma non è parte dello stato UI dell'arp
    setArpState(prev => (key in prev ? { ...prev, [key]: value } : prev));
    engRef.current?.setArpParam(key, value);
  }, []);
  const setLeslieLive = useCallback((mode) => { engRef.current?.setLiveLeslieMode(mode); }, []);
  const handleSetPerfMode = useCallback((level) => {
    engRef.current?.setPerformanceMode(level);
    setPerfMode(level);
  }, []);
  const handleBpmChange = useCallback((v) => {
    setBpm(v);
    seqRef.current?.setBPM(v);
    engRef.current?.setArpParam("bpm", v);
  }, []);

  const handleA4Change = useCallback((hz) => {
    setGlobalA4(hz);
    setA4(hz);
  }, []);

  // Switch modalità buffer ("live"/"stabile"): AudioEngine.switchBufferMode
  // ricostruisce ctx/synth/fx/leslie/vocoder/drumFx/arp, ma DrumEngine,
  // MultiTrackRecorder e Sequencer sono oggetti esterni col vecchio ctx
  // catturato nel constructor — qui vengono fermati prima, ricreati dopo
  // (trasferendo pattern/clip/take/mic già acquisiti) e riagganciati.
  const handleSwitchBufferMode = useCallback(async (mode) => {
    const eng = engRef.current;
    if (!eng) { saveBufferMode(mode); return; } // engine mai inizializzato: si applica al primo init()

    const wasPlaying   = seqRef.current?.isPlaying?.() ?? false;
    const wasRecording = recRef.current?.isRecordingAll?.() ?? false;
    seqRef.current?.stop?.();
    if (wasRecording) { recRef.current?.stopRecordAll?.(); setIsRecording(false); }

    const oldRec       = recRef.current;
    const drumPatterns = drumRef.current?.exportPatterns?.() ?? null;
    const oldClips     = oldRec?.getClips?.() ?? [];
    const oldVoiceTake = oldRec?.getVoiceTake?.() ?? null;
    const oldBase2Take = oldRec?.getBase2Take?.() ?? null;
    const oldMicStream = vocoderModulatorAttachedRef.current ? (oldRec?.getVoiceMicStream?.() ?? null) : null;

    await eng.switchBufferMode(mode);   // fade voci → close ctx → destroy → init col nuovo latencyHint

    const newDrum = new DrumEngine(eng.getContext(), eng.getFxInput());
    if (drumPatterns) newDrum.importPatterns(drumPatterns);
    newDrum.loadKit(activeDrumKit);
    drumRef.current = newDrum;

    const newRec = new MultiTrackRecorder(eng.getContext(), eng.getMediaStream());
    newRec.onRecordStop      = () => syncRecClips();
    newRec.onVoiceRecordStop = () => syncVoiceTake();
    newRec.onBase2RecordStop = () => syncBase2Take();
    newRec.restoreClips(oldClips);
    newRec.restoreVoiceTake(oldVoiceTake);
    newRec.restoreBase2Take(oldBase2Take);
    if (oldMicStream) {
      // Mic già autorizzato e acceso: riusa lo stream sul nuovo ctx e
      // riaggancia il modulatore del Vocoder senza intervento manuale.
      newRec.restoreVoiceMicStream(oldMicStream);
      setVoiceAnalyser(newRec.getVoiceAnalyser?.() ?? null);
      eng.attachVocoderModulator(newRec.getVoiceInputNode?.() ?? null);
    }
    recRef.current = newRec;
    syncRecClips(); syncVoiceTake(); syncBase2Take();

    seqRef.current?.rebind?.(eng, newDrum);

    // Bytebeat e Generatore: stesso problema di DrumEngine/Recorder — il
    // BytebeatEngine ha catturato il VECCHIO ctx (e un GainNode ormai orfano),
    // quindi va ricostruito sul nuovo bus. Il worker in corso viene terminato
    // da destroy(): il bytebeat si ferma allo switch, come si ferma il
    // transport. Il GeneratorRuntime invece non possiede nodi audio (suona
    // tramite AudioEngine, che è lo stesso oggetto): basta fermarlo, così non
    // resta a triggerare note su un synth appena ricostruito.
    genRunRef.current?.stop();
    byteRef.current?.destroy();
    byteRef.current = new BytebeatEngine(eng.getContext(), eng.getBytebeatBus());
    byteRef.current.onPlayingChange = setByteOn;
    setByteOn(false);
    seqRef.current.onTransportStart = (startTime) => {
      if (byteSyncRef.current) byteRef.current?.reanchor(startTime);
    };

    // Il nuovo init() nasce coi default: riapplica preset corrente, Hold e
    // stato arpeggiatore (l'Arpeggiator nuovo altrimenti nasce spento).
    eng.applyState(synthRef.current);
    if (holdOnRef.current) eng.setHold(true, synthRef.current);
    Object.entries(arpStateRef.current).forEach(([k, v]) => eng.setArpParam(k, v));
    eng.setArpParam("bpm", bpm);
    setAnalyser(eng.getAnalyser());
    leslieRef.current = eng.getLeslie();

    if (wasPlaying) seqRef.current?.play?.();
  }, [activeDrumKit, bpm, syncRecClips, syncVoiceTake, syncBase2Take]);

  // Unico punto che aggiorna insieme stato engine (Hold sustain) e stato UI
  // (pulsante acceso + evidenziazione tasti) — usato sia dal pulsante HOLD
  // sia da midi.onHold (CC64), che prima aggiornava solo l'engine lasciando
  // il pulsante spento e i tasti disallineati (BACKLOG_ANALYSIS.md punto 2).
  const applyHold = useCallback((next, { init = false } = {}) => {
    if (init) initEngines();
    setHoldOn(next);
    setHold(next);
    // Disattivando Hold il synth rilascia tutte le note sostenute (vedi
    // SynthEngine.setHold): spegni l'evidenziazione dei tasti che erano
    // accesi solo grazie a Hold, ma lascia acceso chi ha ancora il dito sopra.
    if (!next) {
      setActiveNotes(p => new Set([...p].filter(midi => pressedNotesRef.current.has(midi))));
    }
  }, [initEngines, setHold]);

  // Il tap sul pulsante è uno user gesture valido: forza l'init degli engine
  // se non esistono ancora (BACKLOG_ANALYSIS.md punto 3), coerente con noteOn.
  const toggleHold = () => applyHold(!holdOnRef.current, { init: true });

  const toggleLeslieLiveOn = () => {
    const next = !liveLeslieOn;
    setLiveLeslieOn(next);
    setLeslieLive?.(next ? (liveLeslieSpeed === "FAST" ? 2 : 1) : 0);
  };

  const toggleLeslieLiveSpeed = () => {
    const next = liveLeslieSpeed === "FAST" ? "SLOW" : "FAST";
    setLiveLeslieSpeed(next);
    if (liveLeslieOn) setLeslieLive?.(next === "FAST" ? 2 : 1);
  };

  useEffect(() => {
    const kb = new KeyboardMap();
    kb.onNoteOn  = noteOn;
    kb.onNoteOff = noteOff;
    kb.attach();
    return () => kb.detach();
  }, [noteOn, noteOff]);

  useEffect(() => {
    const midi = new MidiController();
    midi.onNoteOn    = (note, vel) => noteOn(note, vel);
    midi.onNoteOff   = noteOff;
    midi.onPitchBend = (v) => setPitchBend(v, synthRef.current.pitchBendRange ?? 2);
    midi.onHold      = applyHold;
    midi.onCC        = (cc, val) => {
      if (cc === 1) setParam("lfoDepth", val);
      if (cc === 7) setParam("volume",   val);
    };
    midi.onStatus = (msg, type) => setMidiStatus({ msg, ok: type === "ok" });
    midi.connect();
    return () => midi.disconnect();
  }, [noteOn, noteOff, setPitchBend, applyHold, setParam]);

  return (
    <ThemeCtx.Provider value={C}>
    {/* ── Root: height 100vh, flex colonna, NO minHeight, NO overflow hidden ── */}
    <div style={{
      position: "relative",   // ancora l'indicatore di scroll dell'header alla colonna app, non alla viewport intera
      height: "100vh",
      background: C.bg,
      color: C.text,
      fontFamily: "'Inter','Helvetica Neue',system-ui,sans-serif",
      display: "flex",
      flexDirection: "column",
      maxWidth: 480,
      margin: "0 auto",
      overflow: "hidden",   // solo qui, per contenere tutto
    }}>

      {/* Performance mode first-launch toast */}
      {perfToast && (
        <div style={{
          position:"fixed", top:70, left:"50%", transform:"translateX(-50%)",
          zIndex:9999, pointerEvents:"none",
          background:"rgba(26,26,26,0.93)", color:"#F5F0E8",
          fontFamily:"'Oswald','Inter',sans-serif", fontWeight:600,
          fontSize:12, letterSpacing:"0.1em", textTransform:"uppercase",
          padding:"10px 20px", borderRadius:24,
          boxShadow:"0 4px 24px rgba(0,0,0,0.5)",
          whiteSpace:"nowrap", maxWidth:340, textAlign:"center",
        }}>
          Modalità rilevata: <span style={{ color: perfToast === "PRO" ? "#EF4444" : perfToast === "STANDARD" ? "#E8621A" : "#22C55E", fontWeight:800 }}>{perfToast}</span>
          {" "}— puoi cambiarla nelle impostazioni
        </div>
      )}

      {/* Tooltip informativo ciclico (Vocoder / Instagram) — non invasivo: overlay
          trasparente a piena pagina solo per intercettare il "tap altrove" che lo
          chiude (stesso idioma del popup Tuning), contenuto reale è la sola
          pillola centrata in alto. */}
      {infoTip && (
        <div
          style={{ position:"fixed", inset:0, zIndex:9999 }}
          onClick={e => { if (e.target === e.currentTarget) setInfoTip(null); }}
        >
          <div style={{
            position:"fixed", top:70, left:"50%", transform:"translateX(-50%)",
            background:"rgba(26,26,26,0.93)", color:"#F5F0E8",
            fontFamily:"'Oswald','Inter',sans-serif", fontWeight:600,
            fontSize:12, letterSpacing:"0.02em", lineHeight:1.5,
            padding:"10px 18px", borderRadius:14,
            boxShadow:"0 4px 24px rgba(0,0,0,0.5)",
            maxWidth:300, textAlign:"center",
          }}>
            {infoTip.type === "vocoder" ? (
              "Prova il Vocoder! Tieni premuta una nota e parla nel microfono."
            ) : (
              <>
                Segui{" "}
                <a
                  href="https://www.instagram.com/nova.synth.app/"
                  target="_blank" rel="noopener noreferrer"
                  onClick={() => setInfoTip(null)}
                  style={{ color:"#E8621A", fontWeight:800, textDecoration:"underline" }}
                >@nova.synth.app</a>
                {" "}su Instagram per novità e tutorial.
              </>
            )}
          </div>
        </div>
      )}

      {/* Header TR-909 — altezza 56px, sfondo charcoal.
          Scorrevole orizzontalmente (invece di tagliare gli elementi fuori
          schermo su viewport strette): logo + controlli in un'unica riga
          flex, uno spacer elastico li separa quando c'è spazio, altrimenti
          la riga scrolla (swipe nativo, nessun JS). Scrollbar nascosta per
          look da app nativa. Ordine dei controlli a destra: giorno/notte ha
          priorità (raggiungibile subito), "?" (guida) va per ultimo, in fondo. */}
      <style>{`
        .novaTopbarScroll::-webkit-scrollbar { display:none; }
        .novaTopbarScroll { scrollbar-width:none; -ms-overflow-style:none; }
        @keyframes novaTopbarHint {
          0%   { transform: translateX(0); }
          40%  { transform: translateX(-70px); }
          100% { transform: translateX(0); }
        }
        .novaTopbarHintAnim { animation: novaTopbarHint 1.1s ease-in-out; }
        @keyframes novaScrollHintPulse {
          0%, 100% { opacity: 1; }
          50%      { opacity: 0.25; }
        }
        @keyframes novaBgEngineDot {
          0%, 100% { opacity: 1; }
          50%      { opacity: 0.3; }
        }
      `}</style>
      <header className="novaTopbarScroll" ref={topbarRef} onScroll={updateScrollHint} style={{
        flexShrink: 0,
        height: 56,
        overflowX: "auto", WebkitOverflowScrolling: "touch",
        padding: "0 16px",
        background: "#1A1A1A",
      }}>
      {/* Wrapper interno: porta lui l'animazione di nudge (transform), l'header
          resta il contenitore di scroll reale (overflowX) — separati perché un
          transform sull'elemento con overflow:auto non anima lo scroll vero,
          va applicato al contenuto che ci scorre dentro. */}
      <div className={topbarHintAnim ? "novaTopbarHintAnim" : ""}
        style={{ display:"flex", alignItems:"center", height:"100%" }}>
        {/* Sinistra: logo SVG + testo */}
        <div style={{ display:"flex", alignItems:"center", gap:12, flexShrink:0 }}>
          {/* Logo: 3 onde sovrapposte + dot arancione */}
          <svg width={32} height={32} viewBox="0 0 32 32" style={{ flexShrink:0 }}>
            <path d="M2,10 C6,5 10,5 16,10 C22,15 26,15 30,10"
              fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" opacity="1"/>
            <path d="M2,17 C6,12 10,12 16,17 C22,22 26,22 30,17"
              fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" opacity="0.7"/>
            <path d="M2,24 C6,19 10,19 16,24 C22,29 26,29 30,24"
              fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" opacity="0.4"/>
            <circle cx="20" cy="26" r="5" fill="#E8621A"/>
          </svg>
          <div style={{ whiteSpace:"nowrap" }}>
            <div style={{
              fontFamily:"'Oswald','Inter',sans-serif", fontWeight:700,
              fontSize:20, letterSpacing:"0.06em", lineHeight:1,
              color:"#F5F0E8",
            }}>NOVA SYNTH</div>
            <div ref={vibraniamRef} style={{
              fontFamily:"'Oswald','Inter',sans-serif", fontWeight:600,
              fontSize:11, letterSpacing:"0.12em", lineHeight:1, marginTop:2,
              color:"#E8621A", textTransform:"uppercase",
            }}>VIBRANIAM</div>
          </div>
        </div>

        {/* ── Motori in sottofondo (GEN / BYTE) ────────────────────────────
            Posizione: subito dopo il logo, NON accanto all'accordatura come
            previsto all'inizio. L'header scorre orizzontalmente e su 430px la
            zona dell'accordatura è già fuori schermo (c'è l'apposito
            indicatore ">"): lì la spia si vedeva solo scorrendo, cioè non si
            vedeva. Qui sta nel primo campo visivo, senza toccare nulla.
            Compare SOLO quando un motore suona da un'ALTRA scheda: sulla
            propria il comando c'è già nel pannello, e averne due per la stessa
            cosa significa poterli far discordare. Niente menu: una pastiglia
            per motore, un tocco la ferma. */}
          {[
            { key:"GEN",  on: genOn  && tab !== "GEN",
              stop: () => { genRunRef.current?.stop(); setGenOn(false); } },
            { key:"BYTE", on: byteOn && tab !== "BYTE",
              stop: () => { byteRef.current?.stop();   setByteOn(false); } },
          ].filter(e => e.on).map(e => (
            <button key={e.key} onClick={e.stop}
              title={`${e.key} sta suonando — tocca per fermarlo`}
              style={{
                display:"flex", alignItems:"center", gap:5, flexShrink:0,
                background:"rgba(232,98,26,0.18)",
                border:"1px solid #E8621A",
                borderRadius:20, padding:"4px 9px", cursor:"pointer",
                fontFamily:"'Oswald','Inter',sans-serif",
                fontSize:11, fontWeight:700, letterSpacing:"0.08em",
                color:"#E8621A", whiteSpace:"nowrap",
              }}>
              <span style={{
                width:7, height:7, borderRadius:"50%", background:"#E8621A",
                animation:"novaBgEngineDot 1.2s ease-in-out infinite",
              }}/>
              {e.key}
              {/* Quadratino di stop: rende ovvio che la pastiglia è un comando
                  e non solo una spia, senza aggiungere testo che a 480px non
                  entrerebbe. */}
              <span style={{
                width:8, height:8, borderRadius:2,
                border:"1.5px solid #E8621A",
              }}/>
            </button>
          ))}

        {/* Spacer elastico: allontana i controlli a destra quando c'è spazio,
            si comprime (min 16px) quando non ce n'è, lasciando scrollare la riga. */}
        <div style={{ flex:"1 0 16px" }}/>

        {/* Destra: perf dot → MIDI → giorno/notte (priorità) → tuning → guida (ultima) */}
        <div style={{ display:"flex", alignItems:"center", gap:14, flexShrink:0 }}>
          {/* Performance mode dot */}
          {(() => {
            const perfColors = { ECO:"#22C55E", STANDARD:"#E8621A", PRO:"#EF4444" };
            const col = perfColors[perfMode] ?? "#E8621A";
            const lbl = perfMode === "STANDARD" ? "STD" : perfMode;
            return (
              <div style={{ display:"flex", alignItems:"center", gap:4, flexShrink:0 }}>
                <div style={{ width:7, height:7, borderRadius:"50%", background:col }}/>
                <span style={{
                  fontFamily:"'Oswald','Inter',sans-serif",
                  fontSize:10, fontWeight:600, letterSpacing:"0.1em",
                  color: col, opacity:0.9, whiteSpace:"nowrap",
                }}>{lbl}</span>
              </div>
            );
          })()}

          {/* MIDI indicator */}
          <div style={{ display:"flex", alignItems:"center", gap:6, flexShrink:0 }}>
            <div style={{
              width:8, height:8, borderRadius:"50%",
              background: midiStatus.ok ? "#E8621A" : "rgba(255,255,255,0.25)",
            }}/>
            <span style={{
              fontFamily:"'Oswald','Inter',sans-serif",
              fontSize:11, fontWeight:600, letterSpacing:"0.1em",
              color: midiStatus.ok ? "#E8621A" : "rgba(255,255,255,0.4)",
              whiteSpace:"nowrap",
            }}>MIDI</span>
          </div>

          {/* Dark/Light toggle — priorità: subito raggiungibile, non in fondo */}
          <button
            onClick={() => setDarkMode(d => !d)}
            title={darkMode ? "Light mode" : "Dark mode"}
            style={{
              background:"transparent",
              border:"1px solid rgba(255,255,255,0.2)",
              borderRadius:8, padding:"5px 8px", cursor:"pointer",
              display:"flex", alignItems:"center", justifyContent:"center",
              flexShrink:0,
            }}>
            {darkMode ? (
              <svg viewBox="0 0 24 24" fill="none" stroke="#E8621A" strokeWidth="2"
                strokeLinecap="round" width={16} height={16}>
                <circle cx="12" cy="12" r="5"/>
                <line x1="12" y1="1" x2="12" y2="3"/>
                <line x1="12" y1="21" x2="12" y2="23"/>
                <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/>
                <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/>
                <line x1="1" y1="12" x2="3" y2="12"/>
                <line x1="21" y1="12" x2="23" y2="12"/>
                <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/>
                <line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.6)" strokeWidth="2"
                strokeLinecap="round" strokeLinejoin="round" width={16} height={16}>
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
              </svg>
            )}
          </button>


          {/* Tuning pill */}
          <div style={{ position:"relative", flexShrink:0 }}>
            <button
              onClick={() => {
                if (tuningNew) {
                  localStorage.setItem('nova_tuning_intro_seen', 'true');
                  setTuningNew(false);
                }
                setShowTuning(s => !s);
              }}
              title="Accordatura A4"
              style={{
                background:"rgba(255,255,255,0.08)",
                border:"1px solid rgba(255,255,255,0.2)",
                borderRadius:20, padding:"4px 9px", cursor:"pointer",
                fontFamily:"'Oswald','Inter',sans-serif",
                fontSize:11, fontWeight:600, letterSpacing:"0.08em",
                color:"rgba(255,255,255,0.8)",
                whiteSpace:"nowrap",
              }}>
              {a4} Hz
            </button>
            {tuningNew && (
              <span style={{
                position:"absolute", top:-7, right:-7,
                background:"#E8621A", color:"#fff",
                fontFamily:"'Oswald','Inter',sans-serif",
                fontSize:8, fontWeight:800, letterSpacing:"0.06em",
                padding:"1px 4px", borderRadius:8,
                pointerEvents:"none",
              }}>NEW</span>
            )}
          </div>

          {/* Impostazioni — accanto alla guida, stesso stile del bottone "?". */}
          <button
            onClick={() => setShowSettings(s => !s)}
            title="Impostazioni"
            aria-label="Apri le impostazioni"
            style={{
              background:"transparent",
              border:"1px solid rgba(255,255,255,0.2)",
              borderRadius:8, padding:"5px 9px", cursor:"pointer",
              display:"flex", alignItems:"center", justifyContent:"center",
              flexShrink:0,
            }}>
            <Icon name="gear" size={14} color="rgba(255,255,255,0.7)"/>
          </button>

          {/* Guida utente (PDF) — spostata per ultima, priorità minima.
              Apre via il plugin nativo custom PdfOpener (vedi engine/PdfOpener.js
              + android/.../PdfOpenerPlugin.java): copia il PDF dagli asset alla
              cache e lo apre con Intent.ACTION_VIEW, gestito dall'app PDF di
              sistema — non dalla WebView (che non sa renderizzare PDF e non
              gestisce window.open su asset same-origin, causa del bug originale). */}
          <button
            onClick={() => PdfOpener.open({ asset: "GUIDA/NOVA_SYNTH_Guide_EN_v4b.pdf" })
              .catch(err => {
                console.error("[PdfOpener] apertura guida fallita:", err);
                window.alert("Impossibile aprire la guida PDF. Riprova o reinstalla l'app.");
              })}
            title="Guida utente"
            aria-label="Apri la guida utente"
            style={{
              background:"transparent",
              border:"1px solid rgba(255,255,255,0.2)",
              borderRadius:8, padding:"5px 9px", cursor:"pointer",
              display:"flex", alignItems:"center", justifyContent:"center",
              fontFamily:"'Oswald','Inter',sans-serif",
              fontSize:12, fontWeight:700,
              color:"rgba(255,255,255,0.7)",
              flexShrink:0,
            }}>
            ?
          </button>
        </div>
      </div>
      </header>

      {/* Indicatore di scroll dell'header: freccia rossa lampeggiante, ancorata
          al bordo destro della colonna app (root position:relative sopra),
          ferma indipendentemente da dove si scrolla l'header (è un fratello,
          non un figlio del contenitore scrollabile). top:hintTop è il centro
          REALE della riga VIBRANIAM (misurato, vedi effect sopra) — NON il
          centro dell'header, che coincide con la riga delle icone e le
          coprirebbe. Direzione dallo stato scrollHint (">" solo a destra,
          "<>" intermedio, "<" a fine corsa); null (niente overflow) → non
          renderizzato. */}
      {scrollHint && (
        <div style={{
          position:"absolute", top:hintTop, right:10,
          transform:"translateY(-50%)",
          display:"flex", alignItems:"center",
          pointerEvents:"none", zIndex:5,
        }}>
          <span style={{
            fontFamily:"'Oswald','Inter',sans-serif", fontWeight:800,
            fontSize:10, letterSpacing:"-0.02em", color:"#EF4444",
            animation:"novaScrollHintPulse 1.4s ease-in-out infinite",
          }}>{scrollHint}</span>
        </div>
      )}

      {/* Tab bar TR-909 */}
      <nav style={{
        flexShrink: 0,
        display: "flex",
        borderBottom: `1px solid ${C.line}`,
        background: C.bg,
      }}>
        {TABS.map(t => (
          <button key={t} onClick={() => setTab(t)} style={{
            flex: 1, padding: "9px 0",
            background: "transparent",
            color: tab===t ? "#E8621A" : C.dim,
            border: "none",
            borderBottom: tab===t ? "2px solid #E8621A" : "2px solid transparent",
            fontFamily: "'Oswald','Inter',sans-serif",
            fontSize: 12, fontWeight: 600,
            letterSpacing: "0.1em", textTransform: "uppercase",
            cursor: "pointer",
          }}>{t}</button>
        ))}
      </nav>

      {/* ── MAIN: flex:1, height:0 (trucco flex), i panel gestiscono il proprio scroll ── */}
      <main style={{
        flex: 1,
        height: 0,          // ← FONDAMENTALE: forza flex a rispettare il limite
        display: "flex",
        flexDirection: "column",
      }}>
        {tab === "SYNTH" && (
          <SynthPanel
            synth={synth}
            setParam={setParam}
            loadPreset={loadPreset}
            presetName={presetName}
            setPresetName={setPresetName}
            saveSlot={saveSlot}
            loadSlot={loadSlot}
            analyser={analyser}
            leslieRef={leslieRef}
            setArpParam={setArpParam}
            arpState={arpState}
            bpm={bpm}
            performanceMode={perfMode}
            setPerformanceMode={handleSetPerfMode}
            onVocoderOpen={handleVocoderOpen}
          />
        )}
        {tab === "DRUMS" && (
          <DrumPanel
            drumEngine={drumRef} sequencer={seqRef} initEngines={initEngines}
            bpm={bpm} onBpmChange={handleBpmChange}
            drumBank={drumBank} onDrumBankChange={setDrumBank}
            onLoadKit={(name) => { engRef.current?.loadDrumKit(name); setActiveDrumKit(name); }}
          controlledKit={activeDrumKit}
          />
        )}
        {tab === "SEQ" && (
          <SequencerPanel
            sequencer={seqRef} synthState={synth} initEngines={initEngines} analyser={analyser}
            bpm={bpm} onBpmChange={handleBpmChange}
            drumBank={drumBank} onDrumBankChange={setDrumBank}
            activeDrumKit={activeDrumKit}
            onLoadDrumKit={(name) => { drumRef.current?.loadKit(name); engRef.current?.loadDrumKit(name); setActiveDrumKit(name); }}
            onLoadGlobalSynthState={loadPreset}
            padAutomation={padAutomation}
            onLoadBankPadAutomation={setBankPadAutomation}
            onPlayingChange={setSeqPlaying}
            overlayOpen={seqOverlayOpen}
            onCloseOverlay={() => setSeqOverlayOpen(false)}
            onTransportVisibleChange={setSeqTransportVisible}
          />
        )}
        {tab === "GEN" && (
          <GeneratorPanel
            runtime={genRunRef}
            initEngines={initEngines}
            sequencer={seqRef}
            bpm={bpm} onBpmChange={handleBpmChange}
            a4={a4} onA4Change={handleA4Change}
          />
        )}
        {tab === "BYTE" && (
          <BytebeatPanel
            bytebeat={byteRef}
            initEngines={initEngines}
            syncWithSequencer={byteSync}
            onSyncChange={setByteSync}
          />
        )}
        {tab === "REC"   && (
          <RecorderPanel
            recorder={recRef}
            sequencer={seqRef}
            drumEngine={drumRef}
            initEngines={initEngines}
            recClips={recClips}
            onClipsChange={syncRecClips}
            voiceTake={voiceTake}
            onVoiceTakeChange={syncVoiceTake}
            base2Take={base2Take}
            onBase2TakeChange={syncBase2Take}
            analyser={analyser}
            isRecording={isRecording}
            voiceAnalyser={voiceAnalyser}
            onRecStart={handleRecStart}
            onRecStop={handleRecStop}
          />
        )}
      </main>

      {/* ── BOTTOM BAR: SOLO su SYNTH/SEQ — su DRUMS/REC non esiste affatto,
          esattamente come prima dell'introduzione del Motion Pad. ── */}
      {(tab === "SYNTH" || tab === "SEQ") && (
      <div style={{
        flexShrink:0,
        background:C.panel, borderTop:"2px solid rgba(26,26,26,0.2)",
      }}>
        {/* Controlli */}
        <div style={{ display:"flex", alignItems:"center", gap:6, padding:"6px 12px 4px" }}>
          {/* OCT — stepper compatto: frecce icona-only ai lati della label, niente
              testo "OCT−"/"OCT+" per non spingere i controlli Leslie fuori schermo */}
          <div style={{ display:"flex", alignItems:"center", gap:4 }}>
            <button onClick={() => setOct(o => Math.max(1, o-1))}
              aria-label="Ottava giù"
              style={{
                background:C.sec, border:"1.5px solid rgba(26,26,26,0.2)", borderRadius:6,
                width:26, height:26, padding:0, cursor:"pointer", flexShrink:0,
                display:"flex", alignItems:"center", justifyContent:"center",
              }}>
              <Icon name="octD" size={13} color={C.dimHi}/>
            </button>
            <div style={{ minWidth:40, textAlign:"center",
              fontFamily:FONT, fontWeight:700, fontSize:14,
              letterSpacing:"0.1em", color:"#E8621A", textTransform:"uppercase" }}>
              OCT {oct}
            </div>
            <button onClick={() => setOct(o => Math.min(8, o+1))}
              aria-label="Ottava su"
              style={{
                background:C.sec, border:"1.5px solid rgba(26,26,26,0.2)", borderRadius:6,
                width:26, height:26, padding:0, cursor:"pointer", flexShrink:0,
                display:"flex", alignItems:"center", justifyContent:"center",
              }}>
              <Icon name="octU" size={13} color={C.dimHi}/>
            </button>
          </div>
          {/* HOLD — icona sola, come OCT, per liberare spazio orizzontale */}
          <button onClick={toggleHold}
            aria-label="Hold" title="Hold"
            style={{
              background: holdOn ? "#E8621A22" : C.sec,
              border: `1.5px solid ${holdOn ? "#E8621A" : "rgba(26,26,26,0.2)"}`,
              borderRadius:7, width:26, height:26, padding:0, cursor:"pointer",
              display:"flex", alignItems:"center", justifyContent:"center",
              flexShrink:0, transition:"all 0.12s",
            }}>
            <Icon name="hold" size={14} color={holdOn ? "#E8621A" : C.dimHi}/>
          </button>
          {/* PORTA — label a destra del knob per risparmiare altezza */}
          <Knob
            label="PORTA"
            value={synth.portamento ?? 0}
            min={0} max={2}
            onChange={v => setParam("portamento", v)}
            sz={34}
            color={(synth.portamento ?? 0) > 0.001 ? "#E8621A" : C.dimHi}
            horizontal
          />
          {/* LESLIE LIVE — controllo a runtime, non tocca il preset salvato */}
          <button onClick={toggleLeslieLiveOn}
            title="Leslie ON/OFF (live)"
            style={{
              background: liveLeslieOn ? "#88009922" : C.sec,
              border: `1.5px solid ${liveLeslieOn ? "#880099" : "rgba(26,26,26,0.2)"}`,
              borderRadius:7, padding:"6px 8px", cursor:"pointer",
              display:"flex", flexDirection:"column", alignItems:"center", gap:2,
              transition:"all 0.12s",
            }}>
            <Icon name="power" size={13} color={liveLeslieOn ? "#880099" : C.dimHi}/>
            <span style={{ fontFamily:FONT, fontWeight:700, fontSize:8,
              letterSpacing:"0.04em", textTransform:"uppercase",
              color: liveLeslieOn ? "#880099" : C.dimHi }}>LES</span>
          </button>
          <button onClick={toggleLeslieLiveSpeed}
            title="Leslie SLOW/FAST (live)"
            style={{
              background: liveLeslieOn ? "#88009922" : C.sec,
              border: `1.5px solid ${liveLeslieOn ? "#880099" : "rgba(26,26,26,0.2)"}`,
              borderRadius:7, padding:"6px 8px", cursor:"pointer",
              display:"flex", flexDirection:"column", alignItems:"center", gap:2,
              opacity: liveLeslieOn ? 1 : 0.6, transition:"all 0.12s",
            }}>
            <Icon name="phasing" size={13} color={liveLeslieOn ? "#880099" : C.dimHi}/>
            <span style={{ fontFamily:FONT, fontWeight:700, fontSize:8,
              letterSpacing:"0.04em",
              color: liveLeslieOn ? "#880099" : C.dimHi }}>{liveLeslieSpeed}</span>
          </button>
        </div>

        {/* Motion Pad — collassabile: un bordo/pulsante cliccabile ne nasconde
            o mostra il corpo, per liberare spazio e permettere lo scroll del
            contenuto sopra (SynthPanel/SequencerPanel). */}
        <div style={{ borderTop:`1px solid ${C.line}` }}>
          {/* Animazione CSS pura (compositor, nessun timer JS): zero impatto
              su performance/latenza audio, che gira su un thread separato. */}
          <style>{`
            @keyframes novaMotionPadChevBlink {
              0%, 100% { opacity: 1; }
              50%      { opacity: 0.4; }
            }
          `}</style>
          <div style={{ position:"relative" }}>
            <button
              onClick={() => setMotionPadOpen(o => !o)}
              title={motionPadOpen ? "Nascondi Motion Pad" : "Mostra Motion Pad"}
              style={{
                width:"100%", display:"flex", alignItems:"center", justifyContent:"center",
                padding:"3px 0", background:C.sec, border:"none", cursor:"pointer",
                borderBottom: motionPadOpen ? `1px solid ${C.line}` : "none",
              }}>
              <Icon name={motionPadOpen ? "chevU" : "chevD"} size={18} color="#FF6A00"
                style={{ animation:"novaMotionPadChevBlink 1.4s ease-in-out infinite" }}/>
            </button>
            {/* Mini badge REC/PLAY del sequencer — sempre visibile sul tab SEQ,
                sincronizzato con lo stesso stato `playing` del pannello
                Play/Stop/BPM reale (specchiato da SequencerPanel via
                onPlayingChange). Solo indicatore per ora: l'apertura
                dell'overlay dei controlli arriva in un passo successivo. */}
            {tab === "SEQ" && !seqTransportVisible && (
              <button
                onClick={() => setSeqOverlayOpen(o => !o)}
                title={seqPlaying ? "Sequencer in riproduzione — tocca per i controlli" : "Sequencer fermo — tocca per i controlli"}
                style={{
                  position:"absolute", right:10, top:"50%", transform:"translateY(-50%)",
                  display:"flex", alignItems:"center", gap:5, cursor:"pointer",
                  background: seqPlaying ? "#E8621A22" : C.sec,
                  border:`1.5px solid ${seqPlaying ? "#E8621A" : "rgba(26,26,26,0.25)"}`,
                  borderRadius:20, padding:"3px 9px",
                }}>
                <span style={{
                  width:7, height:7, borderRadius:"50%", flexShrink:0,
                  background: seqPlaying ? "#E8621A" : C.dim,
                }}/>
                <span style={{
                  fontFamily:FONT, fontWeight:800, fontSize:10, letterSpacing:"0.08em",
                  color: seqPlaying ? "#E8621A" : C.dim, textTransform:"uppercase",
                }}>{seqPlaying ? "PLAY" : "STOP"}</span>
              </button>
            )}
          </div>
          {/* Riga UNICA 50/50: X-Y Pad QUADRATO | Oscilloscopio CIRCOLARE (radar).
              Visibile su ENTRAMBI i tab (SYNTH e SEQ) quando il drawer è aperto
              via freccia — i tool restano sempre accessibili alla richiesta. */}
          {motionPadOpen && (
            <div style={{ display:"flex", gap:8, padding:"4px 12px 8px", justifyContent:"center", alignItems:"flex-start" }}>
              <div style={{ width:"50%", maxWidth:230, minWidth:0 }}>
                <MotionPad
                  springX={motionSpringX} springY={motionSpringY}
                  onSpringXChange={setMotionSpringX} onSpringYChange={setMotionSpringY}
                  setParam={setParam}
                  routing={padRouting}
                  onRoutingChange={setPadRouting}
                  updateTrackFx={updateTrackFx}
                  sequencer={seqRef}
                  recording={isRecording}
                  padAutomation={padAutomation}
                  onPadAxisTarget={setPadAxisTarget}
                  onPadStepValue={setPadStepValue}
                />
              </div>
              {/* Scope circolare: stessa colonna/larghezza del pad e stesso
                  padding del Motion Pad (6px 12px 8px) → i due QUADRATI hanno
                  la stessa dimensione e lo stesso TOP (pad in cima alla sua
                  colonna). Il cerchio resta TRULY circular: il canvas è
                  quadrato e drawRadar usa min(W,H)/2. Nessun paddingTop magico,
                  nessun box forzato disallineato. */}
              <div style={{ width:"50%", maxWidth:230, minWidth:0, padding:"6px 12px 8px" }}>
                <div style={{ width:"100%", aspectRatio:"1 / 1", position:"relative" }}>
                  <Waveform circular analyser={analyser} height={0} active={true}
                    style={{ borderRadius:10, width:"100%", height:"100%" }}/>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Tastiera — pitch wheel rimosso ovunque (ridondante col Motion Pad) */}
        <Keyboard octave={oct} onNoteOn={noteOn} onNoteOff={noteOff} active={activeNotes}/>
      </div>
      )}

      {/* ── Settings popup ── */}
      {showSettings && <SettingsPanel onClose={() => setShowSettings(false)}
        onSwitchBufferMode={handleSwitchBufferMode}/>}

      {/* ── Tuning popup ── */}
      {showTuning && (
        <div
          style={{
            position:"fixed", inset:0, zIndex:300,
            background:"rgba(0,0,0,0.72)",
            display:"flex", alignItems:"flex-start", justifyContent:"center",
          }}
          onClick={e => { if (e.target === e.currentTarget) setShowTuning(false); }}
        >
          <div style={{
            marginTop:62, width:272,
            background:"#1A1A1A", border:"1px solid rgba(255,255,255,0.14)",
            borderRadius:16, padding:"18px 16px",
            display:"flex", flexDirection:"column", gap:14,
          }}>
            {/* Titolo */}
            <div style={{
              fontFamily:"'Oswald','Inter',sans-serif", fontWeight:700,
              fontSize:12, letterSpacing:"0.14em", textTransform:"uppercase",
              color:"rgba(255,255,255,0.85)",
            }}>Accordatura A4</div>

            {/* Bottoni preset */}
            <div style={{ display:"flex", gap:6 }}>
              {[440, 432, 415, 528].map(hz => (
                <button key={hz} onClick={() => handleA4Change(hz)} style={{
                  flex:1, padding:"8px 0",
                  background: a4 === hz ? "#E8621A" : "rgba(255,255,255,0.07)",
                  border:`1px solid ${a4 === hz ? "#E8621A" : "rgba(255,255,255,0.14)"}`,
                  borderRadius:8, cursor:"pointer",
                  fontFamily:"'Oswald','Inter',sans-serif",
                  fontWeight:700, fontSize:12, letterSpacing:"0.05em",
                  color: a4 === hz ? "#fff" : "rgba(255,255,255,0.65)",
                  transition:"all 0.1s",
                }}>{hz}</button>
              ))}
            </div>

            {/* Slider + input custom */}
            <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
              <span style={{
                fontFamily:"'Oswald','Inter',sans-serif", fontSize:10,
                letterSpacing:"0.1em", textTransform:"uppercase",
                color:"rgba(255,255,255,0.35)",
              }}>Custom 415–466 Hz</span>
              <div style={{ display:"flex", gap:8, alignItems:"center" }}>
                <input
                  type="range" min={415} max={466} step={1}
                  value={Math.min(466, Math.max(415, a4))}
                  onChange={e => handleA4Change(Number(e.target.value))}
                  style={{ flex:1, accentColor:"#E8621A", cursor:"pointer" }}
                />
                <input
                  type="number" min={415} max={466}
                  value={Math.round(a4)}
                  onChange={e => {
                    const v = Math.min(466, Math.max(415, Number(e.target.value)));
                    if (!isNaN(v)) handleA4Change(v);
                  }}
                  style={{
                    width:50, padding:"4px 6px",
                    background:"rgba(255,255,255,0.07)",
                    border:"1px solid rgba(255,255,255,0.18)",
                    borderRadius:6, color:"rgba(255,255,255,0.85)",
                    fontFamily:"'Oswald','Inter',sans-serif",
                    fontSize:12, outline:"none", textAlign:"center",
                  }}
                />
              </div>
            </div>

            {/* Chiudi */}
            <button onClick={() => setShowTuning(false)} style={{
              background:"none",
              border:"1px solid rgba(255,255,255,0.12)",
              borderRadius:8, padding:"7px", cursor:"pointer",
              fontFamily:"'Oswald','Inter',sans-serif",
              fontSize:10, fontWeight:600, letterSpacing:"0.1em",
              color:"rgba(255,255,255,0.4)", textTransform:"uppercase",
            }}>Chiudi</button>
          </div>
        </div>
      )}
    </div>
    </ThemeCtx.Provider>
  );
}
