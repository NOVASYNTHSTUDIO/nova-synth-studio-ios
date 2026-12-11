/**
 * NOVA — MotionPad.jsx
 * XY touch pad stile Kaoss Pad/D-Beam. Assi X/Y riassegnabili a un parametro
 * del synth (stesso principio del selettore target dell'LFO in SynthPanel.jsx:
 * un solo target alla volta, letto da un elenco chiuso). Per asse: modalità
 * SPRING (torna al centro al rilascio, valore ri-applicato) o STICKY (resta
 * dove rilasciato) — preferenza di performance locale al componente.
 *
 * Step 2 — registrazione quantizzata: quando il Sequencer sta suonando
 * (isPlaying()) E la modalità REC globale (isRecording, stesso stato usato da
 * RecorderPanel/App.jsx per il MultiTrackRecorder — non esiste un meccanismo
 * di "REC" separato nel Sequencer stesso) è attiva, ad ogni cambio di step
 * campiona X/Y e li scrive nello step appena concluso, ma solo se il pad è
 * stato toccato durante quello step — gli step non toccati non vengono
 * sovrascritti.
 *
 * Step 3 — persistenza: il target assegnato e i valori registrati NON sono più
 * stato locale di questo componente (si perdeva cambiando tab, dato che
 * SynthPanel viene smontato quando la tab attiva non è SYNTH). Vivono invece
 * nello store globale `padAutomation` di App.jsx, indicizzato per synth bank
 * (stessa bank del Sequencer — vedi Sequencer.getActiveSynthBank(), letta qui
 * via poll dato che SequencerPanel, che possiede lo stato React `synthBank`,
 * è smontato mentre siamo sulla tab SYNTH). Il componente legge/scrive quello
 * store tramite le prop padAutomation/onPadAxisTarget/onPadStepValue — la
 * persistenza su localStorage vera e propria avviene altrove (SequencerPanel
 * "Save Pattern", campo kit.bankPadAutomation), non qui: qui si aggiorna solo
 * lo stato React in RAM, "non stream continuo" verso il disco.
 *
 * Fix UI critico: rimossa la striscia di automazione visuale (X/Y) sotto il
 * pad e la label "Motion Pad / BANK N" — restava solo un badge REC quando
 * armato. La registrazione (padAutomation/commitStep) resta invariata e
 * pienamente funzionante, cambia solo cosa viene disegnato. Il collapse
 * dell'intero componente è gestito dal chiamante (App.jsx), non qui.
 */
import { memo, useCallback, useEffect, useRef, useState } from "react";

import { useTheme } from "../theme.js";
import { PAD_AUTOMATION_STEPS, makeEmptyBankAutomation } from "../engine/padAutomation.js";

const FONT = "'Oswald','Inter','Helvetica Neue',system-ui,sans-serif";
const MONO = "'Space Mono',monospace";

const POLL_MS = 40;
// Throttle sugli aggiornamenti audio da pointermove: eventi nativi possono
// arrivare a 60-120+ Hz, ben oltre quanto applyState() (che ricalcola ~40
// parametri FX ad ogni chiamata) può gestire senza jitter/zipper — il pallino
// visivo (setPos) resta invece fluido ad ogni evento, solo setParam è limitato.
const AUDIO_THROTTLE_MS = 25;

// Elenco parametri assegnabili — min/max ripresi 1:1 dai Knob corrispondenti
// in SynthPanel.jsx, così il pad copre esattamente lo stesso range della manopola.
// trackable: instradabile verso il bus FX di una traccia (routing T1-T4, via
// AudioEngine.updateTrackFxLive) — solo EQ + i 6 bus per-traccia di TrackBusFx.
// Filtro/LFO/insert/volume restano live-only: il canale live di traccia non
// li copre (v. piano Motion Pad → tracce).
export const MOTION_TARGETS = {
  off:             { label: "OFF",           group: "—",      min: 0,    max: 1, trackable: true },
  filterCutoff:    { label: "FILTER CUTOFF", group: "FILTER", min: 0,    max: 1 },
  filterResonance: { label: "FILTER RESO",   group: "FILTER", min: 0,    max: 1 },
  eqLow:           { label: "EQ LOW",        group: "EQ",     min: 0,    max: 1, trackable: true },
  eqMid:           { label: "EQ MID",        group: "EQ",     min: 0,    max: 1, trackable: true },
  eqHigh:          { label: "EQ HIGH",       group: "EQ",     min: 0,    max: 1, trackable: true },
  lfoRate:         { label: "LFO RATE",      group: "LFO",    min: 0.01, max: 20 },
  lfoDepth:        { label: "LFO DEPTH",     group: "LFO",    min: 0,    max: 1 },
  chorus:          { label: "CHORUS MIX",    group: "FX",     min: 0,    max: 1, trackable: true },
  distortionMix:   { label: "DISTORTION MIX",group: "FX",     min: 0,    max: 1 },
  delayMix:        { label: "DELAY MIX",     group: "FX",     min: 0,    max: 1 },
  reverbMix:       { label: "REVERB MIX",    group: "FX",     min: 0,    max: 1, trackable: true },
  flangerMix:      { label: "FLANGER MIX",   group: "FX",     min: 0,    max: 1 },
  phaserMix:       { label: "PHASER MIX",    group: "FX",     min: 0,    max: 1, trackable: true },
  phaserRate:      { label: "PHASER RATE",   group: "FX",     min: 0.01, max: 10, trackable: true },
  tremoloMix:      { label: "TREMOLO MIX",   group: "FX",     min: 0,    max: 1 },
  tremoloRate:     { label: "TREMOLO RATE",  group: "FX",     min: 0.01, max: 20 },
  autoPanMix:      { label: "AUTO-PAN MIX",  group: "FX",     min: 0,    max: 1 },
  autoPanRate:     { label: "AUTO-PAN RATE", group: "FX",     min: 0.01, max: 20 },
  freqShiftMix:    { label: "FREQ SHIFT MIX",group: "FX",     min: 0,    max: 1 },
  ringMix:         { label: "RING MOD MIX",  group: "FX",     min: 0,    max: 1 },
  wavefoldMix:     { label: "WAVEFOLD MIX",  group: "FX",     min: 0,    max: 1 },
  bitMix:          { label: "BITCRUSH MIX",  group: "FX",     min: 0,    max: 1 },
  combMix:         { label: "COMB MIX",      group: "FX",     min: 0,    max: 1 },
  granularMix:     { label: "GRANULAR MIX",  group: "FX",     min: 0,    max: 1, trackable: true },
  formantMix:      { label: "FORMANT MIX",   group: "FX",     min: 0,    max: 1, trackable: true },
  stereoWidth:     { label: "STEREO WIDTH",  group: "FX",     min: 0,    max: 1 },
  volume:          { label: "VOLUME",        group: "MASTER", min: 0,    max: 1 },
};

const GROUP_ORDER = ["—", "FILTER", "EQ", "LFO", "FX", "MASTER"];

// Fallback per la bank non ancora inizializzata — costante di modulo: prima
// makeEmptyBankAutomation() girava a ogni render (nuovo oggetto allocato e
// scartato ad ogni frame di drag del pad quando la bank mancava).
const EMPTY_BANK_AUTO = makeEmptyBankAutomation();


// Gruppi per il menu a tendina, precalcolati UNA volta a livello modulo:
// MOTION_TARGETS e GROUP_ORDER sono costanti, quindi il ciclo di costruzione
// non deve girare a ogni render dei due TargetSelect (prima ~28 iterazioni
// per select per ogni render del MotionPad, che su un pointermove a 40fps
// significa migliaia di allocazioni al secondo). La modalità traccia filtra
// solo i target instradabili — due varianti statiche, nessun calcolo a runtime.
const buildTargetGroups = (trackMode) => {
  const byGroup = {};
  for (const [key, t] of Object.entries(MOTION_TARGETS)) {
    if (trackMode && !t.trackable) continue; // routing su traccia: solo target instradabili
    (byGroup[t.group] ??= []).push({ key, ...t });
  }
  return byGroup;
};
const TARGET_GROUPS = { live: buildTargetGroups(false), track: buildTargetGroups(true) };

// Font leggibile (12px) con padding verticale ridotto al minimo necessario per
// contenerlo (3px sopra/sotto) — padding orizzontale ridotto a 3px per non far
// debordare le label più lunghe (es. "AUTO-PAN RATE") nello spazio flessibile.
// memo + comparator: gli unici input che cambiano l'output sono value/color/
// trackMode — onChange è stabilizzata dal genitore (useCallback con ref), quindi
// quando il pallino si muove (setPos a ~40fps) i due <select> NON vengono
// ri-renderizzati (erano il costo principale: ~66 <option> ricostruiti a ogni
// frame di drag).
const TargetSelect = memo(function TargetSelect({ value, onChange, color, trackMode = false }) {
  const C = useTheme();
  const byGroup = TARGET_GROUPS[trackMode ? "track" : "live"];
  // Target corrente non instradabile mentre il routing è su traccia: resta
  // visibile (disabilitato, marcato LIVE) invece di far mostrare al <select>
  // un'opzione arbitraria — l'asse è inerte finché non si sceglie un target valido.
  const current = MOTION_TARGETS[value];
  const showInert = trackMode && current && !current.trackable;
  return (

    <select
      value={value}
      onChange={e => onChange(e.target.value)}
      style={{
        flex: 1, minWidth: 0,
        background: C.sec, border: `1.5px solid ${color}88`,
        borderRadius: 5, padding: "3px 3px",
        fontFamily: FONT, fontWeight: 700, fontSize: 12,
        lineHeight: 1.2,
        letterSpacing: "0.04em", textTransform: "uppercase",
        color: C.text, cursor: "pointer", outline: "none",
      }}>
      {showInert && (
        <option value={value} disabled>{current.label} (LIVE)</option>
      )}
      {GROUP_ORDER.filter(g => byGroup[g]).map(g => (
        <optgroup key={g} label={g}>
          {byGroup[g].map(t => (
            <option key={t.key} value={t.key}>{t.label}</option>
          ))}
        </optgroup>
      ))}
    </select>
  );
});

// Selettore destinazione del pad: LIVE = pannello synth (setParam, percorso

// storico), T1-T4 = bus FX per-traccia via updateTrackFx (override layer di
// AudioEngine.updateTrackFxLive — persiste sulle note finché non rimosso).
function RoutingSelect({ routing, onChange, color }) {
  const C = useTheme();
  const opts = [
    { v: "live", label: "LIVE" },
    { v: 0, label: "T1" }, { v: 1, label: "T2" },
    { v: 2, label: "T3" }, { v: 3, label: "T4" },
  ];
  return (
    <div style={{ display: "flex", gap: 4 }}>
      {opts.map(o => {
        const sel = routing === o.v;
        return (
          <button key={String(o.v)} onClick={() => onChange?.(o.v)}
            style={{
              flex: 1, background: sel ? `${color}22` : C.sec,
              border: `1.5px solid ${sel ? color : C.line}`,
              borderRadius: 5, padding: "3px 0", cursor: "pointer",
              fontFamily: FONT, fontWeight: 800, fontSize: 9,
              lineHeight: 1.2, letterSpacing: "0.05em",
              textTransform: "uppercase",
              color: sel ? color : C.dimHi,
              transition: "all 0.12s",
            }}>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function AxisModeToggle({ spring, onChange, axisLabel, color }) {
  const C = useTheme();
  return (
    <button
      onClick={() => onChange(!spring)}
      title={spring ? "Spring-back: torna al centro al rilascio" : "Sticky: resta dove rilasciato"}
      style={{
        background: spring ? `${color}22` : C.sec,
        border: `1.5px solid ${spring ? color : C.line}`,
        borderRadius: 5, padding: "2px 7px", cursor: "pointer",
        fontFamily: FONT, fontWeight: 700, fontSize: 8,
        lineHeight: 1.2,
        letterSpacing: "0.05em", textTransform: "uppercase",
        color: spring ? color : C.dimHi, whiteSpace: "nowrap",
        transition: "all 0.12s",
      }}>
      {axisLabel}: {spring ? "SPRING" : "STICKY"}
    </button>
  );
}

export default function MotionPad({
  springX, springY, onSpringXChange, onSpringYChange,
  setParam,
  routing = "live",   // "live" | 0-3 — destinazione dei valori (stato in App.jsx, sopravvive al cambio tab)
  onRoutingChange,    // (routing) => void
  updateTrackFx,      // (trackIdx, partial) => void — canale live bus di traccia (App.jsx → updateTrackFxLive)
  sequencer,          // ref → istanza Sequencer (seqRef da App.jsx), può essere null finché non lazy-inizializzata
  recording = false,  // flag REC globale (isRecording da App.jsx/RecorderPanel)
  padAutomation,      // store globale App.jsx: array[bank] = { x:{target,values}, y:{target,values} }
  onPadAxisTarget,    // (bank, axis, key) => void — riassegna il target di un asse per la bank corrente
  onPadStepValue,     // (bank, axis, step, value) => void — scrive un valore registrato
  height = 100,
}) {
  const C = useTheme();
  const padRef = useRef(null);
  // Posizione normalizzata 0..1 su entrambi gli assi; Y=1 in alto (convenzione XY pad).
  const [pos, setPos] = useState({ x: 0.5, y: 0.5 });
  const [active, setActive] = useState(false);
  const activeId = useRef(null);

  // Lampo visivo di conferma sul pulsante Clear (nessun feedback prima —
  // dava l'impressione di un bottone inerte anche a click regolarmente andato
  // a segno).
  const [clearFlash, setClearFlash] = useState(false);
  useEffect(() => {
    if (!clearFlash) return;
    const id = setTimeout(() => setClearFlash(false), 220);
    return () => clearTimeout(id);
  }, [clearFlash]);

  // Bank sequencer corrente — letta dal motore (SequencerPanel, che possiede lo
  // stato React `synthBank`, è smontato mentre siamo su questa tab).
  const [currentBank, setCurrentBank] = useState(0);

  const bankAuto = padAutomation?.[currentBank] ?? EMPTY_BANK_AUTO;

  const targetX = bankAuto.x.target ?? "off";
  const targetY = bankAuto.y.target ?? "off";
  const tX = MOTION_TARGETS[targetX] ?? MOTION_TARGETS.off;
  const tY = MOTION_TARGETS[targetY] ?? MOTION_TARGETS.off;

  const trackMode = routing !== "live";

  const applyAxis = useCallback((target, key, norm) => {
    if (!key || key === "off") return;
    const value = target.min + norm * (target.max - target.min);
    if (routing === "live") {
      setParam?.(key, value);
    } else if (target.trackable) {
      // Routing su traccia: solo i target instradabili (EQ + 6 bus di
      // TrackBusFx) — gli altri lasciano l'asse inerte, nessun fallback
      // silenzioso sul live.
      updateTrackFx?.(routing, { [key]: value });
      // Automazione Song su tempo assoluto: stesso flag REC del percorso
      // Live (riuso deliberato, nessun toggle dedicato), armato solo mentre
      // il Sequencer sta suonando — no-op altrimenti lato Sequencer stesso.
      if (recording) sequencer?.current?.recordAutomationEvent?.(routing, key, value);
    }
  }, [setParam, updateTrackFx, routing, recording, sequencer]);

  // Rilascio con SPRING: sul live è il ritorno al centro (comportamento
  // storico); su una traccia lo "spring-back" vero è la RIMOZIONE
  // dell'override ({[key]: null}) — la traccia torna al valore del proprio
  // preset, non a un centro-range arbitrario. Registrato anche lui: senza
  // questo evento, alla riproduzione il parametro resterebbe bloccato
  // sull'ultimo valore invece di rilasciare come nel gesto originale.
  const releaseAxis = useCallback((target, key) => {
    if (!key || key === "off") return;
    if (routing === "live") {
      setParam?.(key, target.min + 0.5 * (target.max - target.min));
    } else if (target.trackable) {
      updateTrackFx?.(routing, { [key]: null });
      if (recording) sequencer?.current?.recordAutomationEvent?.(routing, key, null);
    }
  }, [setParam, updateTrackFx, routing, recording, sequencer]);

  const lastApplyRef = useRef(0);

  const updateFromEvent = useCallback((e) => {
    const rect = padRef.current?.getBoundingClientRect();
    if (!rect) return;
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = 1 - Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const t = performance.now();
    // setPos throttlato insieme all'audio: fuori dal blocco, un pointermove a
    // 120Hz forzava ~80 render/s in più del solo MotionPad — che ad ogni render
    // riemette ~33 <option> per ciascuno dei due TargetSelect (non memoizzati) —
    // senza che nulla di udibile ne dipendesse. A 25ms il pallino resta a 40fps.
    // Il primo evento di ogni gesto passa comunque: onPointerDown azzera
    // lastApplyRef, così il pallino salta subito sotto il dito anche sui tap
    // ravvicinati (< 25ms dal rilascio precedente).
    if (t - lastApplyRef.current >= AUDIO_THROTTLE_MS) {
      lastApplyRef.current = t;
      setPos({ x: nx, y: ny });
      applyAxis(tX, targetX, nx);
      applyAxis(tY, targetY, ny);
    }
    touchedRef.current = true;
  }, [applyAxis, tX, tY, targetX, targetY]);

  const onPointerDown = (e) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    activeId.current = e.pointerId;
    setActive(true);
    lastApplyRef.current = 0;   // il primo evento del gesto non va mai throttlato
    updateFromEvent(e);
  };

  const onPointerMove = (e) => {
    if (activeId.current === null || e.buttons === 0) return;
    updateFromEvent(e);
  };

  const onPointerUp = (e) => {
    if (activeId.current === null) return;
    activeId.current = null;
    setActive(false);
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) {}
    if (springX) releaseAxis(tX, targetX);
    if (springY) releaseAxis(tY, targetY);
    setPos(p => ({ x: springX ? 0.5 : p.x, y: springY ? 0.5 : p.y }));
  };

  // Stabilizzati per il memo dei TargetSelect: senza useCallback, onChange
  // sarebbe una nuova funzione ad ogni render (il memo dei <select> verrebbe
  // inutile durante il drag del pallino). currentBank non serve nelle
  // dipendenze: viene letto via ref sotto (mai stale), identico al pattern
  // degli altri callback.
  const currentBankRef = useRef(currentBank); currentBankRef.current = currentBank;
  const onPadAxisTargetRef = useRef(onPadAxisTarget); onPadAxisTargetRef.current = onPadAxisTarget;
  const handleTargetXChange = useCallback((key) => onPadAxisTargetRef.current?.(currentBankRef.current, "x", key), []);
  const handleTargetYChange = useCallback((key) => onPadAxisTargetRef.current?.(currentBankRef.current, "y", key), []);


  // ── Registrazione quantizzata sugli step del pattern ────────────────────────
  // Refs aggiornati ad ogni render (stesso pattern di Knob.jsx: valori letti
  // dentro un setInterval esterno al ciclo di render, niente stale closure).
  const targetXRef      = useRef(targetX);      targetXRef.current      = targetX;
  const targetYRef      = useRef(targetY);      targetYRef.current      = targetY;
  const recordingRef    = useRef(recording);    recordingRef.current    = recording;
  const routingRef      = useRef(routing);      routingRef.current      = routing;
  const posRef          = useRef(pos);          posRef.current          = pos;
  const onPadStepValueRef = useRef(onPadStepValue); onPadStepValueRef.current = onPadStepValue;

  const touchedRef  = useRef(false);   // il pad è stato mosso durante lo step corrente?
  const lastStepRef = useRef(-1);      // ultimo masterStep osservato dal poll

  const [liveStep, setLiveStep] = useState(-1);
  const [armed,    setArmed]    = useState(false);
  // Segnali per il feedback visivo REC/REPLAY sul pallino (v. sezione render):
  // seqPlaying/hasAutomation aggiornati dal watcher già esistente (250ms),
  // nessun nuovo timer.
  const [seqPlaying,    setSeqPlaying]    = useState(false);
  const [hasAutomation, setHasAutomation] = useState(false);

  // Scrive lo step appena concluso — solo gli assi con un target assegnato,
  // solo se il pad è stato effettivamente toccato durante quello step.
  const commitStep = useCallback((bank, step) => {
    if (step < 0 || step >= PAD_AUTOMATION_STEPS) return;
    const kx = targetXRef.current, ky = targetYRef.current;
    if (kx === "off" && ky === "off") return;
    const p = posRef.current;
    if (kx !== "off") {
      const t = MOTION_TARGETS[kx] ?? MOTION_TARGETS.off;
      onPadStepValueRef.current?.(bank, "x", step, t.min + p.x * (t.max - t.min));
    }
    if (ky !== "off") {
      const t = MOTION_TARGETS[ky] ?? MOTION_TARGETS.off;
      onPadStepValueRef.current?.(bank, "y", step, t.min + p.y * (t.max - t.min));
    }
  }, []);

  // Poll leggero sul Sequencer (non un secondo listener su seq.onStep, che è
  // uno slot singolo già usato da SequencerPanel per l'highlight degli step —
  // qui basta leggere isPlaying()/getCurrentStep()/getActiveSynthBank() a
  // intervalli, dato che SequencerPanel non è montato mentre siamo su SYNTH).
  // Il poll fine (POLL_MS, fa il lavoro vero: step/registrazione) gira solo
  // mentre il sequencer sta suonando; un watcher più rado (250ms) si limita a
  // rilevare l'avvio/stop e a tenere aggiornata la bank corrente da fermo.
  useEffect(() => {
    let fineTimer = null;

    const tick = () => {
      const seq = sequencer?.current;
      setCurrentBank(seq?.getActiveSynthBank?.() ?? 0);

      // Il badge REC si arma in entrambe le modalità: in Live pilota la
      // registrazione quantizzata su step (padAutomation, sotto), in
      // modalità traccia la registrazione a tempo assoluto avviene già
      // direttamente in applyAxis/releaseAxis (recordAutomationEvent) — qui
      // serve solo per il display, non per lo step tracking sotto.
      const isActive = !!seq && seq.isPlaying() && recordingRef.current;
      setArmed(isActive);
      if (!isActive || routingRef.current !== "live") {
        lastStepRef.current = -1;
        touchedRef.current = false;
        setLiveStep(-1);
        return;
      }
      const step = seq.getCurrentStep();
      if (step !== lastStepRef.current) {
        if (lastStepRef.current >= 0 && touchedRef.current) {
          commitStep(seq.getActiveSynthBank?.() ?? 0, lastStepRef.current);
        }
        touchedRef.current = false;
        lastStepRef.current = step;
        setLiveStep(step);
      }
    };

    const watcher = setInterval(() => {
      const seq = sequencer?.current;
      const playing = !!seq && seq.isPlaying();
      // Segnali REC/REPLAY (puramente per la resa visiva del pallino, v.
      // render): granularità 250ms più che sufficiente, nessun impatto audio.
      setSeqPlaying(playing);
      setHasAutomation(!!seq?.hasSongAutomation?.(routingRef.current));
      if (playing && !fineTimer) {
        fineTimer = setInterval(tick, POLL_MS);
      } else if (!playing) {
        setCurrentBank(seq?.getActiveSynthBank?.() ?? 0);
        if (fineTimer) {
          clearInterval(fineTimer);
          fineTimer = null;
          setArmed(false);
          setLiveStep(-1);
          lastStepRef.current = -1;
          touchedRef.current = false;
        }
      }
    }, 250);

    return () => {
      clearInterval(watcher);
      if (fineTimer) clearInterval(fineTimer);
    };
  }, [sequencer, commitStep]);

  // Aggancio di onAutomationReplay — stesso pattern già usato in
  // SequencerPanel.jsx per onStep/onTrackStep/onSongSlotChange: poll leggero
  // (200ms) SOLO finché sequencer.current non esiste ancora, poi assegnazione
  // diretta (zero overhead dopo l'aggancio, nessun polling per l'evento in
  // sé — è un canale push). Muove il pallino in replay leggendo target
  // correnti da ref (mai stale): se l'asse è stato riassegnato nel frattempo,
  // segue la nuova assegnazione, coerente con l'audio che fa lo stesso.
  useEffect(() => {
    let pollId = null;
    let attachedSeq = null;

    const normalize = (key, value) => {
      const t = MOTION_TARGETS[key] ?? MOTION_TARGETS.off;
      const span = t.max - t.min;
      return span ? Math.max(0, Math.min(1, (value - t.min) / span)) : 0.5;
    };

    const handleReplay = (t, values) => {
      if (t !== routingRef.current) return; // solo la traccia instradata ora
      const kx = targetXRef.current, ky = targetYRef.current;
      const hasX = kx !== "off" && kx in values;
      const hasY = ky !== "off" && ky in values;
      if (!hasX && !hasY) return;
      // value:null = rilascio registrato (spring-back) → quell'asse torna al centro
      setPos(p => ({
        x: hasX ? (values[kx] === null ? 0.5 : normalize(kx, values[kx])) : p.x,
        y: hasY ? (values[ky] === null ? 0.5 : normalize(ky, values[ky])) : p.y,
      }));
    };

    const attach = (seq) => { attachedSeq = seq; seq.onAutomationReplay = handleReplay; };

    const seqNow = sequencer?.current;
    if (seqNow) attach(seqNow);
    else {
      pollId = setInterval(() => {
        const seq = sequencer?.current;
        if (seq) { clearInterval(pollId); pollId = null; attach(seq); }
      }, 200);
    }

    return () => {
      if (pollId) clearInterval(pollId);
      if (attachedSeq) attachedSeq.onAutomationReplay = null;
    };
  }, [sequencer]);

  const dotLeftPct = pos.x * 100;
  const dotTopPct  = (1 - pos.y) * 100;
  const isRecDot    = trackMode && armed;
  const isReplayDot = trackMode && !armed && seqPlaying && hasAutomation;
  // Colore del pallino: REC (rosso lampeggiante) > REPLAY (verde/teal, fermo,
  // si muove seguendo onAutomationReplay) > comportamento normale invariato.
  const dotColor = isRecDot ? C.red : isReplayDot ? C.teal
    : (active ? C.accent : `${C.accent}cc`);
  const dotGlow = isRecDot ? `0 0 14px ${C.red}aa` : isReplayDot ? `0 0 14px ${C.teal}aa`
    : (active ? `0 0 14px ${C.accent}aa` : `0 0 6px ${C.accent}66`);

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:6, padding:"6px 12px 8px" }}>
      {/* Keyframe del lampeggio REC sul pallino — puro CSS, nessun timer JS
          per il ridisegno (requisito: zero overhead audio/performance). */}
      <style>{`@keyframes novaMotionPadDotBlink { 0%,100% { opacity: 1; } 50% { opacity: 0.35; } }`}</style>
      {/* Badge REC — nessuna label permanente "Motion Pad"/"Bank N": occupa
          riga solo quando effettivamente in registrazione. */}
      {armed && (
        <div style={{ display:"flex", alignItems:"center", gap:4 }}>
          <span style={{ width:6, height:6, borderRadius:"50%", background:C.red }}/>
          <span style={{ fontFamily:FONT, fontWeight:800, fontSize:9, letterSpacing:"0.08em",
            color:C.red, textTransform:"uppercase" }}>
            REC{trackMode ? ` → T${routing + 1}` : (liveStep >= 0 ? ` STEP ${liveStep + 1}` : "")}
          </span>
        </div>
      )}

      {/* Superficie XY — in CIMA alla colonna: il QUADRATO del pad si allinea
          col QUADRATO dell'oscilloscopio circolare affiancato in App.jsx
          (stesso top, stessa dimensione — niente offset paralleli). */}
      <div
        ref={padRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        style={{
          position:"relative", width:"100%", aspectRatio:"1 / 1",
          background:C.sec, border:`1.5px solid ${C.line}`, borderRadius:10,
          boxShadow:"inset 0 2px 6px rgba(0,0,0,0.25), inset 0 1px 0 rgba(255,255,255,0.08)",
          touchAction:"none", cursor:"crosshair", overflow:"hidden",
        }}>
        {/* Griglia 4×4 */}
        <div style={{
          position:"absolute", inset:0, pointerEvents:"none",
          backgroundImage:
            `linear-gradient(to right, ${C.line} 1px, transparent 1px),` +
            `linear-gradient(to bottom, ${C.line} 1px, transparent 1px)`,
          backgroundSize:"25% 25%",
        }}/>
        {/* Crosshair centrale */}
        <div style={{ position:"absolute", left:"50%", top:0, bottom:0, width:1,
          background:C.lineHi, transform:"translateX(-50%)", pointerEvents:"none" }}/>
        <div style={{ position:"absolute", top:"50%", left:0, right:0, height:1,
          background:C.lineHi, transform:"translateY(-50%)", pointerEvents:"none" }}/>
        {/* Pallino posizione */}
        <div style={{
          position:"absolute",
          left:`${dotLeftPct}%`, top:`${dotTopPct}%`,
          width:18, height:18, borderRadius:"50%",
          transform:"translate(-50%,-50%)",
          background: dotColor,
          border:"2px solid rgba(255,255,255,0.5)",
          boxShadow: dotGlow,
          transition: active ? "none" : "left 0.18s ease-out, top 0.18s ease-out",
          animation: isRecDot ? "novaMotionPadDotBlink 1s ease-in-out infinite" : "none",
          pointerEvents:"none",
        }}/>
      </div>

      {/* Readout live — "n/d" = asse inerte (target non instradabile su traccia) */}
      <div style={{ display:"flex", justifyContent:"space-between",
        fontFamily:MONO, fontSize:10, color:C.dim }}>
        <span>X {targetX === "off" ? "—"
          : (trackMode && !tX.trackable) ? "n/d"
          : (tX.min + pos.x * (tX.max - tX.min)).toFixed(2)}</span>
        <span>{trackMode ? `→ T${routing + 1}` : ""}</span>
        <span>Y {targetY === "off" ? "—"
          : (trackMode && !tY.trackable) ? "n/d"
          : (tY.min + pos.y * (tY.max - tY.min)).toFixed(2)}</span>
      </div>

      {/* Destinazione: LIVE (pannello synth) o bus FX di una traccia.
          RoutingSelect ha bisogno di flex:1 esplicito qui: essendo ora figlio
          di un flex a RIGA (non più del contenitore a colonna, che stretcha
          i figli di default) non si allargherebbe da solo — senza, i suoi 5
          bottoni si riducono al loro contenuto minimo. */}
      <div style={{ display:"flex", gap:6, alignItems:"center" }}>
        <div style={{ flex: 1 }}>
          <RoutingSelect routing={routing} onChange={onRoutingChange} color={C.accent}/>
        </div>
        {trackMode && (
          <button
            onClick={() => {
              // Azzera SIA il registro di riproduzione futura SIA l'override
              // live già applicato al bus — solo il registro non basta: il
              // suono che si sente ora viene dall'override persistente
              // (AudioEngine._trackFxOverride), non da _songAutomation.
              sequencer?.current?.clearSongAutomation?.(routing);
              updateTrackFx?.(routing, null);
              // Riporta anche il pallino al centro: in STICKY resterebbe
              // fermo nell'ultima posizione (nessun rilascio SPRING lo
              // riporta lì da solo), disallineato dal suono che invece è
              // già tornato al preset — stesso centro usato dal reset SPRING
              // al rilascio (onPointerUp).
              setPos({ x: 0.5, y: 0.5 });
              setClearFlash(true);
            }}
            title={`Cancella l'automazione registrata sulla traccia T${routing + 1} e ripristina il preset`}
            style={{
              background: clearFlash ? `${C.accent}33` : C.sec,
              border: `1.5px solid ${clearFlash ? C.accent : C.line}`,
              borderRadius: 5, padding: "3px 8px", cursor: "pointer",
              fontFamily: FONT, fontWeight: 800, fontSize: 9,
              letterSpacing: "0.05em", textTransform: "uppercase",
              color: clearFlash ? C.accent : C.dimHi, whiteSpace: "nowrap",
              transition: "all 0.12s",
            }}>
            Clear
          </button>
        )}
      </div>

      {/* Assegnazione asse X */}
      <div style={{ display:"flex", gap:6, alignItems:"center" }}>
        <span style={{ fontFamily:FONT, fontWeight:800, fontSize:11, width:12, color:C.accent }}>X</span>
        <TargetSelect value={targetX} onChange={handleTargetXChange} color={C.accent} trackMode={trackMode}/>
        <AxisModeToggle spring={springX} onChange={onSpringXChange} axisLabel="X" color={C.accent}/>
      </div>
      {/* Assegnazione asse Y */}
      <div style={{ display:"flex", gap:6, alignItems:"center" }}>
        <span style={{ fontFamily:FONT, fontWeight:800, fontSize:11, width:12, color:C.teal }}>Y</span>
        <TargetSelect value={targetY} onChange={handleTargetYChange} color={C.teal} trackMode={trackMode}/>
        <AxisModeToggle spring={springY} onChange={onSpringYChange} axisLabel="Y" color={C.teal}/>
      </div>
    </div>
  );
}
