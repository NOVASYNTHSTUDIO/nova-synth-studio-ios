/**
 * NOVA — BounceRender.js
 * Render OFFLINE del contenuto del sequencer (batteria + 4 tracce melodiche)
 * in WAV, con QUALITÀ PIENA (44.1 kHz) anche quando il realtime gira a 22.05.
 *
 * ISOLAMENTO TOTALE dal realtime: OfflineAudioContext dedicato (il render non
 * tocca il grafo live, stesso pattern di probeLatencyMode); legge SOLO
 * snapshot serializzabili (exportProject / exportPatterns / getParams), mai
 * nodi audio vivi; nessuna modifica ai file del percorso realtime.
 *
 * GRAFO OFFLINE (speculare al live):
 *   4× (SynthEngine → trackFilter → trackGain → trackPan → TrackBusFx) ┐
 *   DrumEngine (kit + params + pattern) ────────────────────────────────┤
 *                        master → limiter → clip(brickwall) → destination
 *
 * SCHEDULING: offlineCtx.suspend()/resume() ad ogni master step. A ogni
 * boundary si programmano gli eventi dello step a ctx.currentTime, poi si
 * riprende; code e release futuri proseguono da soli.
 *
 * LIMITAZIONI v1: insert per-traccia (bitcrush/dist/wavefold/ring/flanger/
 * stereo/comb/pitch/autopan/freqshift/echo/multitap) non ricostruiti offline;
 * filtro di traccia + TrackBusFx (EQ + 6 bus) sì. Il bytebeat offline vive in
 * BytebeatOfflineEngine.js (bounceBytebeat), che usa un AudioWorklet dedicato
 * su un OfflineAudioContext isolato: stesso pattern, zero contatto col live.
 */
import { SynthEngine } from "./SynthEngine.js";
import { TrackBusFx } from "./TrackBusFx.js";
import { DrumEngine } from "./DrumEngine.js";
import { Exporter } from "./Exporter.js";
import { makeMasterClipCurve } from "./AudioEngine.js";

const NUM_MEL_TRACKS = 4;
const MASTER_STEPS   = 32;        // loop interno master (2 barre a 16esimi)
const TAIL_SEC       = 2.5;       // coda per release/effetti dopo l'ultimo step
const NOTE_VELOCITY  = 0.8;       // stessa default di trackNoteOn
const DRUM_VEL       = { 1: 0.75, 2: 1.0 }; // stessa mappa del live (_fireStep)

/** Durata di un master step — replica esatta di Sequencer._stepDuration. */
function stepDurationAt(bpm, subdivision, swing, step) {
  const base = (60 / bpm) * 4 / subdivision;
  return (swing > 0 && step % 2 === 1) ? base * (1 + swing) : base;
}

/** Stessa programmazione di AudioEngine._applyTrackFilterState (fisso a t=0). */
function applyTrackFilter(filter, state) {
  const st = state ?? {};
  const filterType = st.filterType ?? "lowpass";
  filter.type = filterType;
  const cut = Math.max(st.filterCutoff ?? 1.0, 0.001);
  const res = st.filterResonance ?? 0;
  const cutFreq = 30 * Math.pow(700, cut); // 30Hz (cut=0) → ~21kHz (cut=1)
  filter.frequency.setTargetAtTime(Math.min(cutFreq, 20000), 0, 0.02);
  const q = (filterType === "bandpass" || filterType === "notch")
    ? 0.3 + res * 19.7
    : res * 22;
  filter.Q.setTargetAtTime(q, 0, 0.02);
}

/**
 * Bounce del sequencer in WAV.
 * @param {object} opts
 * @param {object}  opts.sequencer       Sequencer live (solo lettura snapshot)
 * @param {object}  [opts.drumEngine]    DrumEngine live (solo lettura snapshot)
 * @param {number}  [opts.bars=8]        barre da renderizzare
 * @param {number}  [opts.sampleRate=44100] qualità piena WAV
 * @param {string}  [opts.filename]      nome file WAV
 * @param {Function}[opts.onProgress]    callback (0..1)
 * @returns {Promise<{buffer, duration, sampleRate, path}>}
 */
export async function bounceSequence({
  sequencer,
  drumEngine,
  bars = 8,
  sampleRate = 44100,
  filename = `nova-bounce-${Math.round(Date.now() / 1000)}.wav`,
  onProgress = null,
} = {}) {
  if (!sequencer) throw new Error("BounceRender: sequencer mancante");

  // ── 1. SNAPSHOT dello stato (solo dati, mai nodi live) ─────────────────────
  const project     = JSON.parse(sequencer.exportProject());
  const bpm         = project.bpm ?? 120;
  const swing       = project.swing ?? 0;
  const subdivision = project.subdivision ?? 16;
  const synthBank   = sequencer.getActiveSynthBank?.() ?? 0;

  // Lunghezza REALE del pattern batteria scelta dall'utente (1..32).
  // Prima il bounce non la leggeva affatto e loopava sempre su 32 step, cioè
  // sulla capacità di STORAGE del pattern: con la griglia a 16 step il file
  // esportato conteneva il pattern seguito da 16 step di silenzio, e non
  // corrispondeva a ciò che si sentiva in riproduzione.
  const drumSteps   = Math.max(1, Math.min(MASTER_STEPS,
    Math.round(project.numSteps ?? sequencer.getNumDrumSteps?.() ?? 16)));

  const melodicBanks = project.melodicBanks ?? [];
  const trackMeta    = project.trackMeta ?? [];
  const trackMix     = project.trackMix ?? [];
  const synthState   = project.globalSynthState ?? null;
  const anySolo      = trackMix.some(m => m?.solo);

  // Drum: bank attiva, pattern, kit e parametri per-drum (tune/decay/volume)
  const drumBank     = sequencer.getActiveDrumBank?.() ?? 0;
  const drumPatterns = drumEngine?.exportPatterns?.()
    ? JSON.parse(drumEngine.exportPatterns())
    : null;
  const drumKit      = drumEngine?.getCurrentKit?.() ?? "ELECTRONIC";
  const drumParams   = {};
  for (const d of drumEngine?.getDrumList?.() ?? []) {
    drumParams[d.id] = drumEngine.getParams(d.id);
  }

  // ── 2. Timeline ─────────────────────────────────────────────────────────────
  const totalSteps = Math.max(1, Math.round(bars * subdivision));
  const stepTimes  = [];
  let t = 0;
  for (let s = 0; s < totalSteps; s++) {
    stepTimes.push(t);
    t += stepDurationAt(bpm, subdivision, swing, s);
  }
  const totalDur = t + TAIL_SEC;


  // ── 3. Contesto offline + grafo ─────────────────────────────────────────────
  const ctx = new OfflineAudioContext(
    2,
    Math.ceil(sampleRate * totalDur),
    sampleRate
  );

  // Catena master: stessa config della catena finale live.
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
  master.connect(limiter);
  limiter.connect(clip);
  clip.connect(ctx.destination);

  // Batteria offline: kit + params + pattern snapshot.
  let drums = null;
  if (drumPatterns) {
    drums = new DrumEngine(ctx, master);
    drums.importPatterns(JSON.stringify(drumPatterns));
    drums.loadKit(drumKit);
    for (const [id, params] of Object.entries(drumParams)) {
      for (const [k, v] of Object.entries(params)) drums.setParam(id, k, v);
    }
  }

  // 4 tracce melodiche offline.
  const trackSynths = [];
  for (let tr = 0; tr < NUM_MEL_TRACKS; tr++) {
    const meta  = trackMeta[synthBank]?.[tr];
    const state = meta?.presetState ?? synthState;
    const mix   = trackMix[tr] ?? {};

    const filter = ctx.createBiquadFilter();
    const gain   = ctx.createGain();
    gain.gain.value = mix.volume ?? 1;
    const pan = ctx.createStereoPanner();
    pan.pan.value = mix.pan ?? 0;
    filter.connect(gain);
    gain.connect(pan);

    const bus = new TrackBusFx(ctx, { dryDest: master, wetDest: master });
    pan.connect(bus.inputNode);
    if (state) {
      applyTrackFilter(filter, state);
      bus.applyState(state, 0);
    }

    const synth = new SynthEngine(ctx, filter);
    // Pool generoso: offline non ha i vincoli CPU del realtime.
    synth.setMaxVoices(48);
    synth.setPoolSize(48);
    synth.warmUp();
    if (state) {
      synth.applyState(state);
      // LFO del filtro → frequenza del filtro di traccia (come il live).
      try { synth.getLFOFilterNode().connect(filter.frequency); } catch (_) {}
    }

    trackSynths.push(synth);
  }


  // ── 4. Scheduling offline (suspend/resume a ogni master step) ───────────────
  const renderPromise = ctx.startRendering();
  const drumPattern   = drumPatterns?.[drumBank] ?? null;
  const bankNotes     = melodicBanks[synthBank] ?? [];
  const activeNotes   = []; // { track, note } — guard anti doppio attacco

  for (let s = 0; s < totalSteps; s++) {
    await ctx.suspend(stepTimes[s]);
    const now = ctx.currentTime;

    // Batteria: loopa sulla lunghezza scelta dall'utente, esattamente come il
    // live dopo la correzione in Sequencer._fireStep.
    if (drums && drumPattern?.length) {
      const drumStep = drumPattern[s % Math.min(drumSteps, drumPattern.length)];
      if (drumStep) {
        for (const [drumId, val] of Object.entries(drumStep)) {
          if (val > 0) drums.trigger(drumId, DRUM_VEL[val] ?? 0.75, now);
        }
      }
    }

    // 4 tracce melodiche (mute/solo come il live).
    for (let tr = 0; tr < NUM_MEL_TRACKS; tr++) {
      const meta      = trackMeta[synthBank]?.[tr];
      const numSteps  = meta?.numSteps ?? subdivision;
      const trackStep = s % numSteps;
      const notes     = bankNotes[tr]?.[trackStep];
      const mix       = trackMix[tr] ?? {};
      if (mix.mute || (anySolo && !mix.solo)) continue;
      if (!notes?.length) continue;

      const state = meta?.presetState ?? synthState;
      if (!state) continue;

      const stepDur = stepDurationAt(bpm, subdivision, swing, s);
      for (const n of notes) {
        if (!n?.active) continue;
        const alreadyOn = activeNotes.some(a => a.note === n.note && a.track === tr);
        if (!alreadyOn) {
          trackSynths[tr].noteOn(n.note, state, NOTE_VELOCITY, now);
          activeNotes.push({ track: tr, note: n.note });
        }
        const offTime = now + (n.lengthInSteps ?? 1) * stepDur;
        trackSynths[tr].noteOff(n.note, state, offTime);
        // Rimuovi l'eventuale nota attiva (stesso flusso del live).
        const idx = activeNotes.findIndex(a => a.note === n.note && a.track === tr);
        if (idx !== -1) activeNotes.splice(idx, 1);
      }
    }

    await ctx.resume(); // prima del prossimo suspend (stato deve essere running)
    onProgress?.((s + 1) / totalSteps);
  }

  const buffer = await renderPromise;

  // ── 5. WAV ──────────────────────────────────────────────────────────────────
  const path = await Exporter.downloadWAV(buffer, filename);
  return { buffer, duration: buffer.duration, sampleRate, path };
}
