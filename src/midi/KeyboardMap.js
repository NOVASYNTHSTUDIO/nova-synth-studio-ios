/**
 * ============================================================
 *  NOVA  —  KeyboardMap.js
 *  Tastiera PC → MIDI note  (port da SynthPresets.luau KEY_MAP)
 *
 *  Gestisce:
 *    - Z/S/X/D/C... → note MIDI (2 ottave cromatiche)
 *    - ArrowLeft / ArrowRight → ottava giù/su
 *    - Space → toggle Hold
 *    - Non spara su <input> / <textarea> / <button>
 *    - Repeat guard (keydown continuo non ritrigga)
 *    - Shift ottava: le note si ricalcolano live
 *
 *  Uso:
 *    const kb = new KeyboardMap();
 *    kb.onNoteOn  = (midi) => engine.noteOn(midi, state);
 *    kb.onNoteOff = (midi) => engine.noteOff(midi, state);
 *    kb.onOctave  = (oct)  => setOctave(oct);
 *    kb.onHold    = (held) => engine.setHold(held, state);
 *    kb.attach();   // aggiunge i listener
 *    kb.detach();   // rimuove i listener (cleanup React)
 * ============================================================
 */

// Mappa tasto → semitono relativo all'ottava corrente (0 = C)
// Identica a SynthPresets.luau KEY_MAP ma espressa come offset semitono
const SEMI_MAP = {
  // Riga bassa: Z S X D C V G B H N J M ,  L .  ;
  z:0, s:1, x:2, d:3, c:4, v:5, g:6, b:7, h:8, n:9, j:10, m:11,
  ",":12, l:13, ".":14, ";":15,
  // Riga alta: Q 2 W 3 E R 5 T 6 Y 7 U
  q:12, "2":13, w:14, "3":15, e:16, r:17, "5":18, t:19, "6":20, y:21, "7":22, u:23,
};

export class KeyboardMap {
  constructor() {
    this.octave    = 4;           // ottava di base (C4 = midi 60)
    this._held     = new Set();   // tasti fisicamente premuti (repeat guard)
    this._holdOn   = false;

    // Callbacks (assegnati dall'esterno)
    this.onNoteOn  = null;   // (midi: number) => void
    this.onNoteOff = null;   // (midi: number) => void
    this.onOctave  = null;   // (octave: number) => void
    this.onHold    = null;   // (held: boolean) => void

    this._onKeyDown = this._handleDown.bind(this);
    this._onKeyUp   = this._handleUp.bind(this);
  }

  // ── semitono → MIDI assoluto ──────────────────────────────────────────────
  _toMidi(semi) {
    // C4 = midi 60 = octave 4 → formula: 12*(octave+1) + semi
    return 12 * (this.octave + 1) + semi;
  }

  // ── Ignora se il focus è su un campo testo ────────────────────────────────
  _isTyping(e) {
    const tag = (e.target?.tagName ?? "").toLowerCase();
    return tag === "input" || tag === "textarea" || tag === "select";
  }

  // ── keydown ───────────────────────────────────────────────────────────────
  _handleDown(e) {
    if (this._isTyping(e)) return;
    if (e.repeat) return;              // tieni premuto non rispara

    const key = e.key.toLowerCase();

    // Controlli speciali
    if (key === "arrowleft" || key === "arrowright") {
      e.preventDefault();
      const dir = key === "arrowright" ? 1 : -1;
      this.octave = Math.max(1, Math.min(7, this.octave + dir));
      this.onOctave?.(this.octave);
      return;
    }
    if (key === " " || key === "space") {
      e.preventDefault();
      this._holdOn = !this._holdOn;
      this.onHold?.(this._holdOn);
      return;
    }

    // Note
    const semi = SEMI_MAP[key];
    if (semi === undefined) return;
    const midi = this._toMidi(semi);
    if (this._held.has(midi)) return;  // già premuto
    this._held.add(midi);
    this.onNoteOn?.(midi);
  }

  // ── keyup ─────────────────────────────────────────────────────────────────
  _handleUp(e) {
    if (this._isTyping(e)) return;
    const key  = e.key.toLowerCase();
    const semi = SEMI_MAP[key];
    if (semi === undefined) return;
    const midi = this._toMidi(semi);
    this._held.delete(midi);
    this.onNoteOff?.(midi);
  }

  // ── API pubblica ──────────────────────────────────────────────────────────
  attach() {
    window.addEventListener("keydown", this._onKeyDown);
    window.addEventListener("keyup",   this._onKeyUp);
  }

  detach() {
    window.removeEventListener("keydown", this._onKeyDown);
    window.removeEventListener("keyup",   this._onKeyUp);
    this._held.clear();
  }

  setOctave(oct) {
    this.octave = Math.max(1, Math.min(7, oct));
  }

  releaseAll() {
    this._held.forEach(midi => this.onNoteOff?.(midi));
    this._held.clear();
  }
}

export default KeyboardMap;
