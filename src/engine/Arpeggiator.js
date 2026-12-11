export class Arpeggiator {
  constructor(onNoteOn, onNoteOff) {
    this.onNoteOn   = onNoteOn;   // callback(midi, velocity, when)
    this.onNoteOff  = onNoteOff;  // callback(midi, force, when) — force=true per i noteOff interni dei tick (bypassano Hold)

    // Stato
    this.enabled    = false;
    this.mode       = "UP";       // UP | DOWN | UPDOWN | RANDOM | AS_PLAYED
    this.octaves    = 1;          // 1-4 ottave
    this.rate       = "1/8";      // 1/4 | 1/8 | 1/16 | 1/32
    this.gate       = 0.8;        // 0.1-1.0 (durata nota come % del passo)
    this.bpm        = 120;
    this.swing      = 0;          // 0-0.5
    this.velocity   = 0.8;        // velocity fissa

    // Interno
    this.holdEnabled = false;     // con Hold attivo il rilascio tasto non ferma l'arpeggio (latch)
    this._heldNotes  = [];        // note latched che alimentano la sequenza (in ordine)
    this._physicalNotes = new Set(); // tasti fisicamente premuti in questo momento
    this._heldVelocities = new Map(); // midi (nota originale) → velocity reale del tasto
    this._sequence   = [];        // sequenza calcolata: [{ midi, velocity }, ...]
    this._stepIndex  = 0;
    this._timer      = null;
    this._lastNote   = null;
    this._updownDir  = 1;         // per modalità UPDOWN

    // Time source per il look-ahead (come il Sequencer). Se non impostata,
    // fallback al tempo reale via performance.now() — ma AudioEngine la
    // imposta sempre con ctx.currentTime.
    this._getNow = null;
  }

  // Imposta la funzione che fornisce il tempo audio assoluto (ctx.currentTime).
  // Chiamata da AudioEngine.init() così l'arpeggiatore schedula le note sullo
  // stesso clock del Sequencer invece che su setTimeout puro.
  setTimeSource(fn) {
    this._getNow = fn || null;
  }

  _now() {
    if (this._getNow) return this._getNow();
    return performance.now() / 1000;
  }

  // Aggiorna BPM dal sequencer
  setBPM(bpm) {
    this.bpm = bpm;
    if (this.enabled && this._timer) {
      this._stop();
      this._start();
    }
  }

  // Nota premuta dall'utente
  noteOn(midi, velocity) {
    this._physicalNotes.add(midi);
    if (!this._heldNotes.includes(midi)) {
      this._heldNotes.push(midi);
    }
    this._heldVelocities.set(midi, velocity);
    this._buildSequence();
    if (this.enabled && this._heldNotes.length === 1) {
      this._stepIndex = 0;
      this._start();
    }
    if (!this.enabled) {
      this.onNoteOn(midi, velocity, this._now());
    }
  }

  // Nota rilasciata dall'utente
  noteOff(midi) {
    this._physicalNotes.delete(midi);
    // Latch: con Hold attivo il rilascio fisico non toglie la nota dalla
    // sequenza e non ferma l'arpeggio — si continua a ciclare finché Hold
    // non viene disattivato (setHold(false)).
    if (this.enabled && this.holdEnabled) return;
    this._heldNotes = this._heldNotes.filter(n => n !== midi);
    this._heldVelocities.delete(midi);
    this._buildSequence();
    if (this.enabled) {
      if (this._heldNotes.length === 0) {
        this._stop();
        if (this._lastNote !== null) {
          this.onNoteOff(this._lastNote, true, this._now());
          this._lastNote = null;
        }
      }
    } else {
      this.onNoteOff(midi, false, this._now());
    }
  }

  // Hold on/off dal pannello (via AudioEngine.setHold). Alla disattivazione
  // le note latched non più fisicamente premute escono dalla sequenza; se
  // non resta nulla l'arpeggio si ferma.
  setHold(enabled) {
    this.holdEnabled = enabled;
    if (enabled) return;
    this._heldNotes = this._heldNotes.filter(n => this._physicalNotes.has(n));
    for (const n of [...this._heldVelocities.keys()]) {
      if (!this._physicalNotes.has(n)) this._heldVelocities.delete(n);
    }
    this._buildSequence();
    if (this.enabled && this._heldNotes.length === 0) {
      this._stop();
      if (this._lastNote !== null) {
        this.onNoteOff(this._lastNote, true, this._now());
        this._lastNote = null;
      }
    }
  }

  // Costruisce la sequenza in base alle note held e al modo.
  // Ogni step porta con sé la velocity REALE del tasto originale (da
  // _heldVelocities), anche dopo espansione per ottave, cosí l'arpeggio
  // suona con la stessa dinamica delle note suonate live invece di una
  // velocity fissa.
  _buildSequence() {
    if (this._heldNotes.length === 0) { this._sequence = []; return; }

    let notes = [...this._heldNotes];
    notes.sort((a, b) => a - b);

    const velOf = n => this._heldVelocities.get(n) ?? this.velocity;

    // Espandi per ottave
    let expanded = [];
    for (let oct = 0; oct < this.octaves; oct++) {
      notes.forEach(n => expanded.push({ midi: n + oct * 12, velocity: velOf(n) }));
    }

    switch (this.mode) {
      case "UP":        this._sequence = expanded; break;
      case "DOWN":      this._sequence = [...expanded].reverse(); break;
      case "UPDOWN":    this._sequence = [...expanded, ...[...expanded].reverse().slice(1, -1)]; break;
      case "RANDOM":    this._sequence = expanded; break; // shuffle al tick
      case "AS_PLAYED": this._sequence = this._heldNotes.map(n => ({ midi: n, velocity: velOf(n) })); break;
      default:          this._sequence = expanded;
    }
  }

  // Calcola durata passo in secondi (tempo audio, non ms)
  _stepSec(isSwing) {
    const beat = 60 / this.bpm;
    const rateMap = { "1/4": beat, "1/8": beat / 2, "1/16": beat / 4, "1/32": beat / 8 };
    const base = rateMap[this.rate] || beat / 2;
    return isSwing ? base * (1 + this.swing) : base * (1 - this.swing * 0.5);
  }

  _start() {
    if (this._timer) return;
    this._tick();
  }

  _stop() {
    if (this._timer) { clearTimeout(this._timer); this._timer = null; }
  }

  // LOOK-AHEAD: come il Sequencer, ogni tick schedula la nota su un tempo
  // audio assoluto (ctx.currentTime + piccolo anticipo) invece di far
  // partire il noteOn dal momento in cui il setTimeout scatta. Questo evita
  // che un main thread momentaneamente occupato (re-render, costruzione nodi)
  // faccia scattare la nota in ritardo → crepitio/timing errato.
  // Il tempo "when" viene passato ai callback, che lo usano come startTime
  // assoluto per SynthEngine.noteOn (vedi AudioEngine._triggerVoice).
  _tick() {
    if (this._sequence.length === 0) return;

    const now = this._now();

    // Note off nota precedente (force: deve passare anche con Hold attivo)
    if (this._lastNote !== null) {
      this.onNoteOff(this._lastNote, true, now);
      this._lastNote = null;
    }

    // Scegli step corrente (nota + velocity reale del tasto)
    let step;
    if (this.mode === "RANDOM") {
      step = this._sequence[Math.floor(Math.random() * this._sequence.length)];
    } else {
      if (this._stepIndex >= this._sequence.length) this._stepIndex = 0;
      step = this._sequence[this._stepIndex];
      this._stepIndex++;
    }
    const midi = step.midi;

    // Schedula prossimo tick PRIMA del noteOn: se il noteOn è pesante (es.
    // costruzione nodi), il look-ahead già programmato non viene spostato.
    const stepDuration = this._stepSec(this._stepIndex % 2 === 0);
    const nextTime = now + stepDuration;
    this._timer = setTimeout(() => {
      this._timer = null;
      if (this._heldNotes.length > 0 && this.enabled) {
        this._tick();
      }
    }, stepDuration * 1000);

    // Note on schedulata al tempo audio corrente + piccolo anticipo (~5ms)
    // per compensare il ritardo del setTimeout (clamp a 0 se il timer è già
    // in ritardo — il noteOn parte subito).
    const when = Math.max(now, this._now() + 0.005);
    if (midi >= 0 && midi <= 127) {
      this.onNoteOn(midi, step.velocity ?? this.velocity, when);
      this._lastNote = midi;
    }

    // Note off schedulato al tempo audio (gate)
    const noteDuration = stepDuration * Math.min(0.99, this.gate);
    const offTime = when + noteDuration;
    setTimeout(() => {
      if (this._lastNote === midi) {
        this.onNoteOff(midi, true, offTime);
        this._lastNote = null;
      }
    }, Math.max(0, (offTime - this._now()) * 1000));
  }

  // Abilita/disabilita
  setEnabled(enabled) {
    this.enabled = enabled;
    if (!enabled) {
      this._stop();
      if (this._lastNote !== null) {
        this.onNoteOff(this._lastNote, true, this._now());
        this._lastNote = null;
      }
      // Rilascia tutte le note held al synth
      this._heldNotes = [];
      this._heldVelocities.clear();
      this._sequence  = [];
    }
  }

  setParam(key, value) {
    if (key === "enabled") { this.setEnabled(value); return; }
    if (key in this) this[key] = value;
    if (key === "mode") this._buildSequence();
    if (key === "octaves") this._buildSequence();
  }

  destroy() {
    this._stop();
  }
}
