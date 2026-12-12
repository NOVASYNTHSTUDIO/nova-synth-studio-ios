/**
 * NOVA — Sequencer.js  v3.0
 * Punto 2b: 4 tracce melodiche indipendenti per bank
 *   - Ogni traccia ha preset proprio, numSteps proprio, piano roll proprio
 *   - Master clock a 32 step; drum e tracce usano step % propri_numSteps
 *   - onTrackStep(trackIdx, step) per highlight per-traccia nella UI
 */

const LOOKAHEAD_MS   = 25.0;
// Quanto tempo AVANTI (in secondi di clock audio) vengono schedulati gli
// eventi. Portato da 0.1 a 0.3s: i blocchi del main thread misurati su device
// low-end arrivano fino a ~50ms, ma con lookahead corto uno stallo di appena
// 100ms faceva perdere una nota (non ancora programmata). Con 300ms le note
// sono già sul clock audio con ampio margine: gli stalli del main thread non
// causano più note mancanti. Compromesso: le modifiche ai pattern in playback
// impiegano fino a 300ms a sentirsi (standard nei sequencer, ok).
const SCHEDULE_AHEAD = 0.3;
const MASTER_STEPS   = 32;  // master clock sempre 32; ogni sorgente loopa col suo modulo
const NUM_MEL_TRACKS = 4;

const NOTE_LENGTHS = {
  "1/32": 0.125, "1/16": 0.25, "1/8": 0.5,
  "1/4":  1.0,   "1/2":  2.0,  "1/1": 4.0,  "2/1": 8.0,
};

// Migrazione dal vecchio modello (len in quarti, scollegato dalla griglia) al
// nuovo (lengthInSteps, intero = numero di step di griglia occupati). La
// conversione dipende dalla subdivision perché 1 step = 1 quarto * 4/subdivision.
// Le due funzioni sono l'inversa esatta l'una dell'altra a subdivision invariata
// (nessuna perdita di precisione salvando e ricaricando nella stessa sessione).
function stepsFromQuarters(quarters, subdivision) {
  return Math.max(1, Math.round((quarters ?? 0.5) * (subdivision ?? 16) / 4));
}
function quartersFromSteps(steps, subdivision) {
  return (steps ?? 1) * 4 / (subdivision ?? 16);
}

export class Sequencer {
  constructor(audioEngine, drumEngine) {
    this._audio = audioEngine;
    this._drums = drumEngine;

    this._playing      = false;
    this._currentStep  = 0;
    this._nextStepTime = 0;
    this._timerID      = null;

    // Contatore batteria INDIPENDENTE dal master clock.
    //
    // Prima il drum step si ricavava da `masterStep % _numSteps`. Funziona solo
    // se la lunghezza del pattern divide esattamente _masterSteps: con 16 o 32
    // step su un master di 32 va bene, ma un pattern da 20 step (5/4) verrebbe
    // suonato 0-19 e poi troncato a 0-11 al giro del master, spezzando la
    // battuta a metà. Con un contatore proprio il pattern gira sempre per
    // intero, qualunque sia la sua lunghezza — ed è ciò che rende possibili i
    // tempi dispari. Per 16 e 32 il comportamento resta identico a prima.
    this._drumStep     = 0;

    this._bpm          = 120;
    this._swing        = 0;
    this._numSteps     = 16;   // lunghezza pattern batteria: 1..32 step
    this._subdivision  = 16;   // steps per bar (2,3,4,5,6,7,8,12,16)
    this._masterSteps  = 32;   // internal loop length = subdivision × 2
    this._loop         = true;
    this._activeBank   = 0;
    this._activeSynthBank = 0;

    this._synthState   = null;

    // _melodicBanks[bank][track][step] = [ {note, vel, lengthInSteps, active}, ... ]
    this._melodicBanks = Array.from({ length: 32 }, () =>
      Array.from({ length: NUM_MEL_TRACKS }, () =>
        Array.from({ length: 32 }, () => [])
      )
    );

    // _trackMeta[bank][track] = { presetName, presetState, numSteps }
    this._trackMeta = Array.from({ length: 32 }, () =>
      Array.from({ length: NUM_MEL_TRACKS }, () => ({
        presetName:  "---",
        presetState: null,
        numSteps:    16,
      }))
    );

    this._activeSeqNotes = [];   // [{ note, track, state }, ...]

    // _trackMix[t] = { volume:0-1, pan:-1..1, mute:bool, solo:bool }
    this._trackMix = Array.from({ length: NUM_MEL_TRACKS }, () => ({
      volume: 1, pan: 0, mute: false, solo: false,
    }));

    this.onStep      = null;   // (masterStep: number) => void
    this.onTrackStep = null;   // (trackIdx: number, step: number) => void
    this.onStop      = null;
    this.onStart     = null;
    // (startTime: number) => void — istante del clock audio a cui il transport
    // ancora lo step 0. Hook SEPARATO da onStart di proposito: onStart è già
    // preso da SequencerPanel (che lo azzera quando viene smontato), quindi un
    // consumatore di lungo periodo come App non può usarlo senza rubarglielo.
    // Serve a chi deve partire in fase col transport, es. il Bytebeat Lab.
    this.onTransportStart = null;
    // (trackIdx: number, values: {[key]: value|null}) => void — notifica
    // PURAMENTE visiva (v. MotionPad): un evento per traccia per giro di
    // _fireStep, con tutte le chiavi toccate in quel passaggio già fuse,
    // non uno per singolo evento riprodotto — evita di generare N callback
    // quando più breakpoint si accumulano nello stesso giro (step lento).
    this.onAutomationReplay = null;

    // Song mode
    this._songMode   = false;
    this._songSlots  = [];   // [{ bank, reps }]
    this._songSlot   = 0;
    this._songRep    = 0;
    this.onSongSlotChange = null;  // (slotIdx: number) => void

    // Automazione per traccia su TEMPO ASSOLUTO della Song — non quantizzata
    // sullo step, non si ripete ai loop/cambi bank (a differenza di
    // padAutomation, che vive in App.jsx ed è per-bank/per-step e pilota il
    // pannello live). _songAutomation[track] = [{t, key, value}, ...] ordinata
    // per t crescente; value:null = rimuovi override (spring-back registrato).
    // _songStartTime è l'ancora di "song time zero", spostata in avanti da
    // pause()/resume() per compensare la durata reale della pausa (altrimenti
    // il tempo assoluto salterebbe avanti mentre la posizione musicale no).
    this._songAutomation = [[], [], [], []];
    this._songAutoCursor = [0, 0, 0, 0];
    this._songStartTime  = 0;
    this._pausedAt       = 0;
  }

  // ── Configurazione ──────────────────────────────────────────────────────────
  setBPM(bpm)    { this._bpm   = Math.max(40, Math.min(240, bpm)); }
  setSwing(swing){ this._swing = Math.max(0,  Math.min(0.66, swing)); }
  /**
   * Lunghezza del pattern batteria, in sedicesimi. Qualsiasi valore da 1 a 32.
   *
   * Prima accettava SOLO 16 o 32 (`n === 32 ? 32 : 16`), il che rendeva
   * impossibile qualunque tempo dispari. Ora 12 = 3/4, 20 = 5/4, 14 = 7/8 e
   * così via; il limite di 32 resta perché è la capacità di un bank
   * (DrumEngine alloca pattern da 32 step).
   */
  setNumSteps(n) {
    // Attenzione a null/undefined: Number(null) è 0, che clampato darebbe un
    // pattern da 1 solo step. Un valore mancante deve tornare al default 16,
    // non degenerare nel minimo.
    const v = (n === null || n === undefined || n === "") ? NaN : Math.round(Number(n));
    this._numSteps = Number.isFinite(v) ? Math.max(1, Math.min(32, v)) : 16;
    if (this._drumStep >= this._numSteps) this._drumStep = 0;
  }
  setLoop(on)    { this._loop = on; }

  setSubdivision(n) {
    const VALID = [2, 3, 4, 5, 6, 7, 8, 12, 16];
    this._subdivision = VALID.includes(n) ? n : 16;
    this._masterSteps = this._subdivision * 2;
    this._applySubdivToAllTracks(this._subdivision);
  }
  getSubdivision() { return this._subdivision; }

  _applySubdivToAllTracks(n) {
    const steps = Math.max(1, Math.min(64, n | 0));
    for (let b = 0; b < this._trackMeta.length; b++) {
      for (let t = 0; t < NUM_MEL_TRACKS; t++) {
        this._trackMeta[b][t].numSteps = steps;
      }
    }
  }

  // 16 drum bank (coerente con la UI: DrumPanel griglia 2×8, SequencerPanel
  // song-slot modulo 16). DrumEngine ne alloca 32 (capacità di storage in
  // eccesso), ma nessun'altra parte dell'app indirizza oltre il bank 15 —
  // clampare a 7 qui tagliava fuori i bank 9-16 selezionabili in DrumPanel:
  // l'editor li mostrava/modificava correttamente ma il playback restava
  // sempre sul bank 8 (indice 7), fuori sincrono con la UI.
  setActiveBank(bank)      { this._activeBank      = Math.max(0, Math.min(15, bank)); }
  setActiveSynthBank(bank) { this._activeSynthBank = Math.max(0, Math.min(31, bank)); }
  getActiveSynthBank()     { return this._activeSynthBank; }

  setSynthState(state) { this._synthState = state; }

  // ── API drum (per MIDI export/import) ─────────────────────────────────────
  getActiveDrumBank()             { return this._activeBank; }
  getNumDrumSteps()               { return this._numSteps; }
  getDrumPattern(bank)            { return this._drums?.getPattern(bank ?? this._activeBank) ?? null; }
  setDrumStep(bank, step, id, v)  { this._drums?.setStep(bank, step, id, v); }
  clearDrumPattern(bank)          { this._drums?.clearPattern(bank); }

  // ── API tracce melodiche ────────────────────────────────────────────────────
  // Varianti *At: la bank di destinazione è esplicita e NON passa mai da
  // _activeSynthBank. Vincolo: in song mode _activeSynthBank segue il playback
  // (slot correnti / ultimo slot suonato), non la bank selezionata nella UI —
  // ogni scrittura deve quindi usare queste varianti. Le versioni implicite
  // più sotto restano solo come deleghe di compatibilità.

  _validBankTrack(bank, trackIdx) {
    return bank >= 0 && bank < this._melodicBanks.length &&
           trackIdx >= 0 && trackIdx < NUM_MEL_TRACKS;
  }

  // Normalizza una nota in ingresso al formato canonico { note, vel,
  // lengthInSteps, active }. Accetta sia il nuovo formato (lengthInSteps già
  // presente) sia quello legacy (len in quarti, dati pre-migrazione letti da
  // salvataggi vecchi) — unico punto di conversione, così ogni chiamante
  // (UI, import progetto/kit/song/MIDI) può continuare a passare `len` finché
  // non viene aggiornato, senza rompersi.
  _normalizeNote(n) {
    const lengthInSteps = n.lengthInSteps != null
      ? Math.max(1, n.lengthInSteps | 0)
      : stepsFromQuarters(n.len, this._subdivision);
    return { note: n.note, vel: n.vel ?? 0.8, lengthInSteps, active: n.active !== false };
  }

  /** notes: array di { note, vel, lengthInSteps, active } (o legacy { len }) oppure null/[] per cancellare lo step */
  setMelodicStepAt(bank, trackIdx, step, notes) {
    if (!this._validBankTrack(bank, trackIdx)) return;
    this._melodicBanks[bank][trackIdx][step] = (notes && notes.length)
      ? notes.map(n => this._normalizeNote(n))
      : [];
  }

  clearMelodicTrackAt(bank, trackIdx) {
    if (!this._validBankTrack(bank, trackIdx)) return;
    for (let s = 0; s < 32; s++) {
      this._melodicBanks[bank][trackIdx][s] = [];
    }
  }

  setTrackPresetAt(bank, trackIdx, presetName, presetState) {
    if (!this._validBankTrack(bank, trackIdx)) return;
    const meta = this._trackMeta[bank][trackIdx];
    meta.presetName  = presetName  ?? "---";
    meta.presetState = presetState ?? null;
  }

  setTrackNumStepsAt(bank, trackIdx, n) {
    if (!this._validBankTrack(bank, trackIdx)) return;
    this._trackMeta[bank][trackIdx].numSteps = Math.max(1, Math.min(64, n | 0));
  }

  // Deleghe implicite sulla bank attiva — solo per chiamanti legacy (setSynthNote).
  setMelodicStep(trackIdx, step, notes)             { this.setMelodicStepAt(this._activeSynthBank, trackIdx, step, notes); }
  clearMelodicTrack(trackIdx)                       { this.clearMelodicTrackAt(this._activeSynthBank, trackIdx); }
  setTrackPreset(trackIdx, presetName, presetState) { this.setTrackPresetAt(this._activeSynthBank, trackIdx, presetName, presetState); }
  setTrackNumSteps(trackIdx, n)                     { this.setTrackNumStepsAt(this._activeSynthBank, trackIdx, n); }

  getTrackMeta(trackIdx) {
    return { ...this._trackMeta[this._activeSynthBank][trackIdx] };
  }

  // Lettura per l'export MIDI (Exporter.toMIDI): note di uno step e meta di
  // una traccia di un bank qualsiasi. Copie, mai i riferimenti interni.
  getMelodicNotesAt(bank, trackIdx, step) {
    if (!this._validBankTrack(bank, trackIdx)) return [];
    return (this._melodicBanks[bank][trackIdx][step] ?? []).map(n => ({ ...n }));
  }
  getTrackMetaAt(bank, trackIdx) {
    if (!this._validBankTrack(bank, trackIdx)) return null;
    return { ...this._trackMeta[bank][trackIdx] };
  }
  getMasterSteps() { return this._masterSteps; }

  // ── Track mix (volume / pan / mute / solo) ─────────────────────────────────
  setTrackVolume(trackIdx, vol) {
    if (trackIdx < 0 || trackIdx >= NUM_MEL_TRACKS) return;
    this._trackMix[trackIdx].volume = Math.max(0, Math.min(1.5, vol));
    this._audio?.setTrackVolume?.(trackIdx, this._trackMix[trackIdx].volume);
  }

  setTrackPan(trackIdx, pan) {
    if (trackIdx < 0 || trackIdx >= NUM_MEL_TRACKS) return;
    this._trackMix[trackIdx].pan = Math.max(-1, Math.min(1, pan));
    this._audio?.setTrackPan?.(trackIdx, this._trackMix[trackIdx].pan);
  }

  setTrackMute(trackIdx, muted) {
    if (trackIdx < 0 || trackIdx >= NUM_MEL_TRACKS) return;
    this._trackMix[trackIdx].mute = !!muted;
  }

  setTrackSolo(trackIdx, soloed) {
    if (trackIdx < 0 || trackIdx >= NUM_MEL_TRACKS) return;
    this._trackMix[trackIdx].solo = !!soloed;
  }

  getTrackMix() {
    return this._trackMix.map(m => ({ ...m }));
  }

  // Compatibilità con vecchio codice (ChordPanel o altro): segnala un singolo noteObj
  setSynthNote(track, step, noteObj) {
    if (track < 0 || track >= NUM_MEL_TRACKS) return;
    const notes = (noteObj?.active) ? [noteObj] : [];
    this.setMelodicStep(track, step, notes.length ? notes : null);
  }

  // ── Play / Stop ─────────────────────────────────────────────────────────────
  play() {
    if (this._playing) return;
    this._audio?.wake?.();
    this._playing      = true;
    this._currentStep  = 0;
    this._drumStep     = 0;
    this._nextStepTime = this._audio?.getContext?.()?.currentTime ?? 0;
    // Ancora del tempo assoluto Song: riparte da 0 ad ogni Play, il cursore
    // di lettura dell'automazione con lei (v. _fireStep e recordAutomationEvent).
    this._songStartTime  = this._nextStepTime;
    this._songAutoCursor = [0, 0, 0, 0];

    if (this._songMode && this._songSlots.length > 0) {
      this._songSlot = 0;
      this._songRep  = 0;
      const slot = this._songSlots[0];
      this._activeBank      = slot.drumBank  ?? slot.bank ?? 0;
      this._activeSynthBank = slot.synthBank ?? slot.bank ?? 0;
      this.onSongSlotChange?.(0);
    }

    this._schedule();
    this.onStart?.();
    this.onTransportStart?.(this._songStartTime);
  }

  stop() {
    if (!this._playing) return;
    this._playing = false;
    clearTimeout(this._timerID);
    this._timerID = null;
    this._flushActiveNotes();
    this._currentStep = 0;
    this._drumStep    = 0;
    this.onStop?.();
    this.onStep?.(-1);
    this.onDrumStep?.(-1);
    for (let t = 0; t < NUM_MEL_TRACKS; t++) this.onTrackStep?.(t, -1);
  }

  pause() {
    if (!this._playing) return;
    this._playing = false;
    clearTimeout(this._timerID);
    this._flushActiveNotes();
    this._pausedAt = this._audio?.getContext?.()?.currentTime ?? this._pausedAt;
  }

  resume() {
    if (this._playing) return;
    this._playing      = true;
    const now = this._audio?.getContext?.()?.currentTime ?? 0;
    // Compensa la durata reale della pausa sull'ancora del tempo assoluto
    // Song: senza questo, l'automazione salterebbe avanti della durata della
    // pausa mentre la posizione musicale (step) riprende esattamente da dove
    // era rimasta — le due timeline andrebbero fuori sincrono.
    this._songStartTime += Math.max(0, now - this._pausedAt);
    this._nextStepTime = now;
    this._schedule();
  }

  isPlaying()     { return this._playing; }
  getCurrentStep(){ return this._currentStep; }

  // ── Scheduler ───────────────────────────────────────────────────────────────
  _schedule() {
    if (!this._playing) return;
    const ctx = this._audio?.getContext?.();
    if (!ctx) return;

    while (this._playing && this._nextStepTime < ctx.currentTime + SCHEDULE_AHEAD) {
      this._fireStep(this._currentStep, this._nextStepTime);
      this._advance();
    }

    this._timerID = setTimeout(() => this._schedule(), LOOKAHEAD_MS);
  }

  _stepDuration(step) {
    const base = (60 / this._bpm) * 4 / this._subdivision;
    return (this._swing > 0 && step % 2 === 1)
      ? base * (1 + this._swing)
      : base;
  }

  _advance() {
    this._nextStepTime += this._stepDuration(this._currentStep);
    this._currentStep++;
    if (this._currentStep >= this._masterSteps) {
      if (this._songMode && this._songSlots.length > 0) {
        this._songRep++;
        if (this._songRep >= this._songSlots[this._songSlot].reps) {
          this._songSlot++;
          if (this._songSlot >= this._songSlots.length) {
            this.stop();
            return;
          }
          this._songRep = 0;
          const next = this._songSlots[this._songSlot];
          this._activeBank      = next.drumBank  ?? next.bank ?? 0;
          this._activeSynthBank = next.synthBank ?? next.bank ?? 0;
          // Nuova sezione della song = il pattern batteria riparte dall'inizio,
          // altrimenti un tempo dispari entrerebbe nella sezione successiva a
          // metà battuta. Dentro la stessa sezione invece NON si azzera: è ciò
          // che permette la polimetria (5/4 di batteria sopra un 4/4 melodico).
          this._drumStep = 0;
          setTimeout(() => this.onSongSlotChange?.(this._songSlot), 0);
        }
        this._currentStep = 0;
      } else if (this._loop) {
        this._currentStep = 0;
      } else {
        this.stop();
      }
    }
  }

  _fireStep(masterStep, time) {
    setTimeout(() => this.onStep?.(masterStep), 0);

    // ── Drum step (contatore proprio: vedi nota su _drumStep nel costruttore) ──
    if (this._drums) {
      const drumStep    = this._drumStep % Math.max(1, this._numSteps);
      const drumPattern = this._drums.getPattern(this._activeBank)?.[drumStep];
      if (drumPattern) {
        for (const [drumId, val] of Object.entries(drumPattern)) {
          if (val > 0) {
            this._drums.trigger(drumId, val === 2 ? 1.0 : 0.75, time);
          }
        }
      }
      setTimeout(() => this.onDrumStep?.(drumStep), 0);
      this._drumStep = (this._drumStep + 1) % Math.max(1, this._numSteps);
    }

    // ── 4 tracce melodiche (ognuna loopa sul proprio numSteps) ─────────────────
    const bankNotes = this._melodicBanks[this._activeSynthBank];
    const bankMetas = this._trackMeta[this._activeSynthBank];
    const anySolo   = this._trackMix.some(m => m.solo);

    for (let t = 0; t < NUM_MEL_TRACKS; t++) {
      const meta      = bankMetas[t];
      const trackStep = masterStep % meta.numSteps;

      setTimeout(() => this.onTrackStep?.(t, trackStep), 0);

      const notes = bankNotes[t][trackStep];
      if (!notes?.length) continue;

      // Mute / Solo
      const mix = this._trackMix[t];
      if (mix.mute || (anySolo && !mix.solo)) continue;

      const stateToUse = meta.presetState ?? this._synthState;
      if (!stateToUse || !this._audio) continue;

      for (const noteObj of notes) {
        if (!noteObj?.active) continue;

        const { note, lengthInSteps } = noteObj;
        const noteOnTime  = time;
        const noteOffTime = time + (lengthInSteps ?? 1) * this._stepDuration(masterStep);

        const capturedState = stateToUse;
        const capturedTrack = t;

        // Skip if note already playing on this track (prevents double attack for long notes)
        const alreadyOn = this._activeSeqNotes.some(
          n => n.note === note && n.track === capturedTrack
        );
        if (!alreadyOn) {
          this._audio.trackNoteOn?.(note, capturedState, capturedTrack, noteOnTime);
          this._activeSeqNotes.push({ note, track: capturedTrack, state: capturedState });
        }

        this._audio.trackNoteOff?.(note, capturedState, capturedTrack, noteOffTime);
        this._activeSeqNotes = this._activeSeqNotes.filter(
          n => !(n.note === note && n.track === capturedTrack)
        );
      }
    }

    // ── Automazione per traccia su tempo assoluto Song ────────────────────────
    // Un solo controllo per master step (stesso ritmo del controllo note), ma
    // ogni evento pendente viene schedulato al proprio timestamp preciso
    // (this._songStartTime + ev.t passato come `when`), non al tempo dello
    // step — nessuna perdita di risoluzione anche con step lenti che
    // accumulano più eventi tra un giro e l'altro. Non si ripete ai loop: il
    // cursore avanza solo in avanti e non viene mai riportato indietro se non
    // al prossimo Play (v. play()).
    if (this._audio?.updateTrackFxLive) {
      const songTime = time - this._songStartTime;
      for (let t = 0; t < NUM_MEL_TRACKS; t++) {
        const events = this._songAutomation[t];
        let idx = this._songAutoCursor[t];
        let touched = null; // fuso pigro: solo se questo giro tocca davvero qualcosa
        while (idx < events.length && events[idx].t <= songTime) {
          const ev = events[idx];
          this._audio.updateTrackFxLive(t, { [ev.key]: ev.value }, this._songStartTime + ev.t);
          (touched ??= {})[ev.key] = ev.value;
          idx++;
        }
        this._songAutoCursor[t] = idx;
        // Notifica visiva (v. MotionPad), deferita come onStep/onTrackStep:
        // non aggiunge lavoro sincrono al loop di scheduling audio.
        if (touched) setTimeout(() => this.onAutomationReplay?.(t, touched), 0);
      }
    }
  }

  _flushActiveNotes() {
    if (!this._audio) return;
    for (const { note, track, state } of this._activeSeqNotes) {
      this._audio.trackNoteOff?.(note, state ?? this._synthState, track);
    }
    this._activeSeqNotes = [];
  }

  // ── Export / Import ─────────────────────────────────────────────────────────
  exportProject() {
    return JSON.stringify({
      bpm:          this._bpm,
      swing:        this._swing,
      numSteps:     this._numSteps,
      subdivision:  this._subdivision,
      melodicBanks: this._melodicBanks,
      trackMeta:    this._trackMeta,
      trackMix:     this._trackMix,
      drumPatterns: this._drums?.exportPatterns?.() ?? null,
      songSlots:    this._songSlots,
      songMode:     this._songMode,
    });
  }

  importProject(json) {
    try {
      const d = JSON.parse(json);
      if (d.bpm)          this._bpm          = d.bpm;
      if (d.swing)        this._swing        = d.swing;
      if (d.numSteps)     this.setNumSteps(d.numSteps);   // passa dal clamp 1..32
      if (d.subdivision)  this.setSubdivision(d.subdivision);
      // Passa ogni nota da _normalizeNote: un dump preso prima della
      // migrazione a lengthInSteps ha ancora `len` in quarti sulle note.
      if (d.melodicBanks) {
        this._melodicBanks = d.melodicBanks.map(bank =>
          bank.map(track =>
            track.map(step => (step ?? []).map(n => this._normalizeNote(n)))
          )
        );
      }
      if (d.trackMeta)    this._trackMeta    = d.trackMeta;
      if (d.trackMix)     d.trackMix.forEach((m, t) => {
        if (t < NUM_MEL_TRACKS) Object.assign(this._trackMix[t], m);
      });
      if (d.drumPatterns && this._drums) this._drums.importPatterns(d.drumPatterns);
      if (d.songSlots)        this.setSongSlots(d.songSlots);
      if (d.songMode != null) this._songMode = !!d.songMode;
    } catch(e) { console.warn("Sequencer: importProject failed", e); }
  }

  // ── Project v2: salvataggio unico e atomico ─────────────────────────────────
  // Fotografia dello stato del motore in un unico oggetto (senza version/id/
  // name/savedAt, aggiunti dal chiamante). padAutomation arriva come parametro
  // perché vive in App/React, non qui. Prerequisito: il pannello deve aver
  // sincronizzato UI→motore prima di chiamare (syncAllBanksToSeq in
  // SequencerPanel), altrimenti la foto delle bank melodiche è incompleta.
  buildProjectObject({ padAutomation } = {}) {
    const padActive = (a) =>
      !!a && (a.x?.target !== "off" || a.y?.target !== "off" ||
              a.x?.values?.some(v => v != null) || a.y?.values?.some(v => v != null));

    const synthBanks = {};
    for (let bi = 0; bi < this._melodicBanks.length; bi++) {
      const hasNotes = this._melodicBanks[bi].some(track => track.some(step => step.length > 0));
      const hasMeta  = this._trackMeta[bi].some(m => m.presetName !== "---" || m.presetState != null);
      const bankAuto = padAutomation?.[bi];
      const hasPad   = padActive(bankAuto);
      if (!hasNotes && !hasMeta && !hasPad) continue;

      // Note in formato compatto [midi, step, len] per traccia (vel è costante
      // 0.8 in tutta l'app e non viene salvata). Il formato su disco resta in
      // quarti (len) anche dopo la migrazione a lengthInSteps in memoria: è
      // l'inversa esatta di stepsFromQuarters a subdivision invariata, quindi
      // i progetti restano leggibili da versioni precedenti senza bump di
      // versione.
      const notes = this._melodicBanks[bi].map(track => {
        const list = [];
        for (let step = 0; step < track.length; step++) {
          for (const n of track[step]) list.push([n.note, step, quartersFromSteps(n.lengthInSteps, this._subdivision)]);
        }
        return list;
      });

      synthBanks[bi] = {
        notes,
        metas: this._trackMeta[bi].map(m => ({ ...m })),
        padAutomation: hasPad
          ? {
              x: { target: bankAuto.x.target, values: [...bankAuto.x.values] },
              y: { target: bankAuto.y.target, values: [...bankAuto.y.values] },
            }
          : null,
      };
    }

    const drumParams = {};
    if (this._drums) {
      for (const d of this._drums.getDrumList()) drumParams[d.id] = this._drums.getParams(d.id);
    }

    return {
      transport: { bpm: this._bpm, swing: this._swing, subdivision: this._subdivision },
      songMode:  this._songMode,
      songSlots: this._songSlots.map(s => ({ ...s })),
      // Automazione FX per traccia su tempo assoluto Song — 4 slot fissi
      // (parallelo a trackMix), non oggetto sparso: solo 4 tracce, la
      // sparsità non porta benefici reali qui come invece per synthBanks (32).
      songAutomation: this._songAutomation.map(track => track.map(e => ({ ...e }))),
      globalSynthState: this._synthState ? { ...this._synthState } : null,
      trackMix:  this._trackMix.map(m => ({ ...m })),
      synthBanks,
      drums: this._drums
        ? {
            kitName:  this._drums.getCurrentKit(),
            params:   drumParams,
            patterns: JSON.parse(this._drums.exportPatterns()),
          }
        : null,
    };
  }

  // Replace atomico: azzera tutte le bank e ripristina dal progetto.
  // Ordine vincolante: setSubdivision PRIMA dei meta (sovrascrive numSteps di
  // tutti i trackMeta via _applySubdivToAllTracks); loadKit PRIMA dei params
  // custom (che devono vincere sui factory del kit).
  loadProject(project) {
    try {
      if (!project || typeof project !== "object") return false;
      this.stop();

      const t = project.transport ?? {};
      if (t.bpm)           this.setBPM(t.bpm);
      if (t.swing != null) this.setSwing(t.swing);
      this.setSubdivision(t.subdivision ?? 16);

      for (let bi = 0; bi < this._melodicBanks.length; bi++) {
        for (let tr = 0; tr < NUM_MEL_TRACKS; tr++) {
          this.clearMelodicTrackAt(bi, tr);
          this.setTrackPresetAt(bi, tr, "---", null);
          this.setTrackNumStepsAt(bi, tr, this._subdivision);
        }
      }

      for (const [biStr, data] of Object.entries(project.synthBanks ?? {})) {
        const bi = parseInt(biStr, 10);
        if (!(bi >= 0 && bi < this._melodicBanks.length)) continue;
        (data.notes ?? []).forEach((list, tr) => {
          if (tr >= NUM_MEL_TRACKS || !Array.isArray(list)) return;
          const byStep = new Map();
          for (const [midi, step, len] of list) {
            if (!(midi >= 0 && midi <= 127) || !(step >= 0 && step < 32)) continue;
            if (!byStep.has(step)) byStep.set(step, []);
            byStep.get(step).push({ note: midi, vel: 0.8, len: len ?? 0.5, active: true });
          }
          for (const [step, notes] of byStep) this.setMelodicStepAt(bi, tr, step, notes);
        });
        (data.metas ?? []).forEach((m, tr) => {
          if (tr >= NUM_MEL_TRACKS || !m) return;
          this.setTrackPresetAt(bi, tr, m.presetName ?? "---", m.presetState ?? null);
          this.setTrackNumStepsAt(bi, tr, m.numSteps ?? 16);
        });
      }

      (project.trackMix ?? []).forEach((m, tr) => {
        if (tr >= NUM_MEL_TRACKS || !m) return;
        this.setTrackVolume(tr, m.volume ?? 1);
        this.setTrackPan(tr, m.pan ?? 0);
        this.setTrackMute(tr, !!m.mute);
        this.setTrackSolo(tr, !!m.solo);
      });

      this.setSongSlots(project.songSlots ?? []);
      this.setSongMode(!!project.songMode);
      // Incondizionato (non solo "if presente"): un progetto vecchio senza
      // questo campo deve comunque azzerare eventuali automazioni residue di
      // un progetto caricato in precedenza nella stessa sessione.
      this.setSongAutomation(project.songAutomation ?? []);

      const drums = project.drums;
      if (drums && this._drums) {
        if (drums.kitName) this._drums.loadKit(drums.kitName);
        for (const [id, params] of Object.entries(drums.params ?? {})) {
          for (const [k, v] of Object.entries(params ?? {})) this._drums.setParam(id, k, v);
        }
        if (drums.patterns) this._drums.importPatterns(JSON.stringify(drums.patterns));
      }

      if (project.globalSynthState) this.setSynthState({ ...project.globalSynthState });
      return true;
    } catch (e) {
      console.warn("Sequencer: loadProject failed", e);
      return false;
    }
  }

  getBPM()         { return this._bpm; }
  getSwing()       { return this._swing; }
  getNumSteps()    { return this._numSteps; }
  getNoteLengths() { return NOTE_LENGTHS; }
  getContext()     { return this._audio?.getContext?.(); }

  setSongMode(on)     { this._songMode = !!on; }
  setSongSlots(slots) {
    this._songSlots = (slots ?? []).map(s => ({
      drumBank:  Math.max(0, Math.min(31, (s.drumBank  ?? s.bank ?? 0) | 0)),
      synthBank: Math.max(0, Math.min(31, (s.synthBank ?? s.bank ?? 0) | 0)),
      reps:      Math.max(1, Math.min(32, (s.reps) | 0)),
    }));
  }
  getSongSlot()   { return this._songSlot; }
  isSongMode()    { return this._songMode; }

  // ── Automazione per traccia su tempo assoluto Song ──────────────────────────
  // Tempo reale trascorso dal Play (0 se fermo), compensato di pause/resume
  // (v. pause()/resume()) — usato dal chiamante (MotionPad) per timbrare gli
  // eventi nel momento vero del gesto, non nel momento in cui verranno
  // effettivamente processati.
  getSongElapsedTime() {
    const ctx = this._audio?.getContext?.();
    if (!ctx || !this._playing) return 0;
    return Math.max(0, ctx.currentTime - this._songStartTime);
  }

  // Registra un evento (t=adesso, key, value) in coda alla lista della
  // traccia — chiamato da MotionPad ad ogni tick del gesto live (routing su
  // traccia + REC armato + Song in play). value:null registra un rilascio
  // (spring-back): alla riproduzione rimuoverà l'override invece di
  // applicarne uno. No-op se il Sequencer non sta suonando: senza un Play in
  // corso _songStartTime non è un'ancora valida.
  recordAutomationEvent(trackIdx, key, value) {
    if (!this._playing || trackIdx < 0 || trackIdx > 3 || !key) return;
    this._songAutomation[trackIdx].push({ t: this.getSongElapsedTime(), key, value });
  }

  // Cancellazione manuale (pulsante "Clear" in MotionPad) — nessun
  // auto-retake implicito al Play, per non sovrascrivere a sorpresa una
  // registrazione precedente.
  clearSongAutomation(trackIdx) {
    if (trackIdx < 0 || trackIdx > 3) return;
    this._songAutomation[trackIdx] = [];
    this._songAutoCursor[trackIdx] = 0;
  }

  // La traccia ha automazione registrata? (MotionPad: badge REPLAY vs stato
  // normale). Solo un controllo di lunghezza, economico da pollare.
  hasSongAutomation(trackIdx) {
    if (trackIdx < 0 || trackIdx > 3) return false;
    return (this._songAutomation[trackIdx]?.length ?? 0) > 0;
  }

  // Sanitizzazione all'import (Project v2): scarta entry malformate, sempre
  // 4 slot — un progetto senza questo campo (vecchio) azzera comunque
  // eventuali automazioni residue di un progetto caricato in precedenza.
  setSongAutomation(data) {
    const src = Array.isArray(data) ? data : [];
    this._songAutomation = Array.from({ length: NUM_MEL_TRACKS }, (_, t) => {
      const trackEvents = Array.isArray(src[t]) ? src[t] : [];
      return trackEvents
        .filter(e => e && typeof e.t === "number" && typeof e.key === "string" &&
          (typeof e.value === "number" || e.value === null))
        .map(e => ({ t: e.t, key: e.key, value: e.value }))
        .sort((a, b) => a.t - b.t);
    });
    this._songAutoCursor = [0, 0, 0, 0];
  }

  // Riaggancia il sequencer a un nuovo AudioEngine/DrumEngine (es. dopo
  // AudioEngine.switchBufferMode): pattern/bank/mix restano tutti qui dentro,
  // NON vengono ricreati — serve solo a smettere di puntare a un
  // AudioContext chiuso. Chiamare a sequencer fermo.
  rebind(audioEngine, drumEngine) {
    this._audio = audioEngine;
    this._drums = drumEngine;
  }

  destroy() { this.stop(); }
}

export default Sequencer;
