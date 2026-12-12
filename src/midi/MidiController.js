/**
 * ============================================================
 *  NOVA  —  MidiController.js
 *  Web MIDI API — controller esterno
 *
 *  Gestisce:
 *    - NoteOn  (0x90) / NoteOff (0x80 o NoteOn vel=0)
 *    - Pitch Bend (0xE0) → normalizzato -1…+1
 *    - CC 1  = Mod Wheel  → lfoDepth (0-1)
 *    - CC 7  = Volume     → volume (0-1)
 *    - CC 11 = Expression → volume (0-1)
 *    - CC 64 = Sustain    → hold on/off
 *    - CC 123 = All Notes Off
 *    - Hot-plug: rileva nuovi dispositivi automaticamente
 *    - Tutti i canali MIDI (omni mode)
 *
 *  Uso:
 *    const midi = new MidiController();
 *    midi.onNoteOn    = (note, vel) => ...
 *    midi.onNoteOff   = (note)      => ...
 *    midi.onPitchBend = (value)     => ...  // -1 … +1
 *    midi.onCC        = (cc, value) => ...  // value 0-1
 *    midi.onHold      = (held)      => ...
 *    midi.onStatus    = (msg)       => ...  // messaggi UI
 *    await midi.connect();
 *    midi.getDevices();
 *    midi.disconnect();
 * ============================================================
 */

export class MidiController {
  constructor() {
    this._access  = null;
    this._inputs  = new Map();   // id → MIDIInput
    this._active  = false;

    // Callbacks
    this.onNoteOn    = null;   // (note: number, velocity: number) => void
    this.onNoteOff   = null;   // (note: number) => void
    this.onPitchBend = null;   // (normalized: number) => void  (-1…+1)
    this.onCC        = null;   // (cc: number, value: number) => void  (0-1)
    this.onHold      = null;   // (held: boolean) => void
    this.onStatus    = null;   // (msg: string, type: 'ok'|'warn'|'error') => void

    this._boundStateChange = this._onStateChange.bind(this);
  }

  // ── CONNECT ───────────────────────────────────────────────────────────────
  async connect() {
    if (!navigator.requestMIDIAccess) {
      // iPhone/iPad: WKWebView non espone Web MIDI (serve un plugin nativo).
      const ios = typeof navigator !== "undefined" && /iPad|iPhone|iPod/.test(navigator.userAgent || "") || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      this._status(ios ? "MIDI esterno non ancora disponibile su iPhone/iPad" : "MIDI non supportato in questo browser (usa Chrome/Edge)", "warn");
      return false;
    }
    try {
      this._access = await navigator.requestMIDIAccess({ sysex: false });
      this._subscribeAll();
      this._access.addEventListener("statechange", this._boundStateChange);
      const count = this._inputs.size;
      if (count === 0) {
        this._status("MIDI connesso — nessun dispositivo trovato", "warn");
      } else {
        this._status(`MIDI: ${count} dispositivo${count > 1 ? "i" : ""} rilevato${count > 1 ? "i" : ""}`, "ok");
      }
      this._active = true;
      return true;
    } catch(e) {
      this._status(`Errore accesso MIDI: ${e.message}`, "error");
      return false;
    }
  }

  // ── Sottoscrivi tutti gli input presenti ──────────────────────────────────
  _subscribeAll() {
    this._inputs.clear();
    this._access.inputs.forEach((input) => {
      input.addEventListener("midimessage", this._onMessage.bind(this));
      this._inputs.set(input.id, input);
    });
  }

  // ── Hot-plug ──────────────────────────────────────────────────────────────
  _onStateChange(e) {
    const port = e.port;
    if (port.type !== "input") return;
    if (port.state === "connected") {
      port.addEventListener("midimessage", this._onMessage.bind(this));
      this._inputs.set(port.id, port);
      this._status(`Dispositivo collegato: ${port.name}`, "ok");
    } else if (port.state === "disconnected") {
      this._inputs.delete(port.id);
      this._status(`Dispositivo scollegato: ${port.name}`, "warn");
    }
  }

  // ── Parser messaggi MIDI ──────────────────────────────────────────────────
  _onMessage(e) {
    const data    = e.data;
    const status  = data[0] & 0xF0;   // tipo messaggio
    const note    = data[1];
    const value   = data[2];

    switch(status) {

      // ── Note ON ────────────────────────────────────────────────────────────
      case 0x90:
        if (value > 0) {
          this.onNoteOn?.(note, value / 127);
        } else {
          // NoteOn con velocity 0 = NoteOff (MIDI spec)
          this.onNoteOff?.(note);
        }
        break;

      // ── Note OFF ───────────────────────────────────────────────────────────
      case 0x80:
        this.onNoteOff?.(note);
        break;

      // ── Pitch Bend ────────────────────────────────────────────────────────
      // Messaggio 3 byte: 0xE0, LSB, MSB
      // Valore 14-bit: 0 = -1, 8192 = 0, 16383 = +1
      case 0xE0: {
        const raw14 = (value << 7) | note;    // MSB<<7 | LSB
        const normalized = (raw14 - 8192) / 8192;
        this.onPitchBend?.(Math.max(-1, Math.min(1, normalized)));
        break;
      }

      // ── Control Change ────────────────────────────────────────────────────
      case 0xB0: {
        const ccVal = value / 127;           // 0-1
        switch(note) {
          case 1:   // Mod Wheel → LFO depth
            this.onCC?.(1, ccVal);
            break;
          case 7:   // Volume
            this.onCC?.(7, ccVal);
            break;
          case 11:  // Expression
            this.onCC?.(11, ccVal);
            break;
          case 64:  // Sustain Pedal
            this.onHold?.(value >= 64);
            break;
          case 123: // All Notes Off
          case 120: // All Sound Off
            this._allNotesOff();
            break;
          default:
            this.onCC?.(note, ccVal);
            break;
        }
        break;
      }

      // ── Program Change (preset) ───────────────────────────────────────────
      case 0xC0:
        // note = program number 0-127
        // Usiamo 0-7 per i preset factory, ignoriamo il resto
        if (note < 8) this.onCC?.(-1, note);  // cc -1 = preset change
        break;

      default:
        break;
    }
  }

  // ── All notes off (panic) ─────────────────────────────────────────────────
  _allNotesOff() {
    for (let m = 0; m < 128; m++) this.onNoteOff?.(m);
  }

  panic() { this._allNotesOff(); }

  // ── Status helper ─────────────────────────────────────────────────────────
  _status(msg, type = "ok") {
    this.onStatus?.(msg, type);
  }

  // ── Info dispositivi ──────────────────────────────────────────────────────
  getDevices() {
    return Array.from(this._inputs.values()).map(i => ({
      id:   i.id,
      name: i.name,
      manufacturer: i.manufacturer,
    }));
  }

  isConnected() { return this._active && this._inputs.size > 0; }
  isSupported()  { return !!navigator.requestMIDIAccess; }

  // ── DISCONNECT ────────────────────────────────────────────────────────────
  disconnect() {
    if (this._access) {
      this._access.removeEventListener("statechange", this._boundStateChange);
    }
    this._inputs.clear();
    this._active = false;
  }
}

export default MidiController;
