/**
 * NOVA — BytebeatPresets.js
 *
 * Preset di fabbrica del Bytebeat Lab (61, portati dal prototipo
 * bytebeat-lab.html) + validazione di sicurezza delle formule + libreria
 * preset utente.
 *
 * La validazione vive qui, non nel pannello, perche' serve in tre punti
 * distinti: prima di eseguire una formula, prima di salvarla come preset
 * utente e prima di importare un file JSON dall'esterno. Un solo posto da
 * aggiornare quando la blocklist cambia.
 */

// Modalita' di conversione del valore restituito dalla formula
export const MODES = [
  { key: "float", label: "Float32 (JS Math)" },
  { key: "8bit",  label: "Bytebeat (8-bit)"  },
];

// Frequenze del contatore t. NON sono il sample rate del contesto audio (che
// e' condiviso e non modificabile): il blocco generato viene creato a questa
// frequenza e il browser lo ricampiona in riproduzione, esattamente come
// faceva il prototipo creando un AudioContext dedicato.
export const RATES = [8000, 11025, 22050, 44100];

// ── Sicurezza ───────────────────────────────────────────────────────────────
// Le formule girano gia' dentro un Worker con i global di rete azzerati
// (v. BytebeatEngine.js), ma questa blocklist e' la prima barriera: blocca
// prima ancora di spedire al worker, e da' un messaggio comprensibile.
// `constructor` e `Function` sono nell'elenco non per eccesso di zelo: sono
// la via classica per rientrare in possesso di Function da un valore
// qualunque, es. [].constructor.constructor("codice")().
// Verificato: nessuno dei 61 preset di fabbrica collide con questi pattern.
// Identificatori vietati nelle formule. Il confronto NON usa espressioni
// regolari: la ricerca e' testuale con controllo esplicito dei confini di
// parola (v. containsIdentifier). Scelta deliberata — una regex qui va scritta
// con sequenze di escape, e un escape corrotto lungo la catena di build
// trasforma silenziosamente il controllo in un no-op che passa tutto.
export const BLOCKED_NAMES = [
  "fetch", "XMLHttpRequest", "WebSocket", "EventSource", "importScripts",
  "import", "require", "window", "document", "globalThis", "self",
  "Capacitor", "navigator", "localStorage", "sessionStorage", "indexedDB",
  "process", "module", "exports", "eval", "Function", "constructor",
  "postMessage", "Worker", "__proto__", "prototype", "caches",
];

const isWordChar = (c) =>
  c !== undefined &&
  ((c >= "a" && c <= "z") || (c >= "A" && c <= "Z") ||
   (c >= "0" && c <= "9") || c === "_" || c === "$");

// true se `name` compare in `code` come identificatore intero, non come
// sottostringa di un nome piu' lungo (cosi' "importo" non fa scattare
// "import", ma "  import(" si').
export function containsIdentifier(code, name) {
  let from = 0;
  for (;;) {
    const i = code.indexOf(name, from);
    if (i === -1) return false;
    if (!isWordChar(code[i - 1]) && !isWordChar(code[i + name.length])) return true;
    from = i + 1;
  }
}

export const MAX_FORMULA_LENGTH = 20000;

/**
 * Controlla una formula prima di eseguirla o importarla.
 * @returns { ok: true } | { ok: false, reason: string }
 */
export function validateFormula(code) {
  if (typeof code !== "string" || !code.trim()) {
    return { ok: false, reason: "Formula vuota." };
  }
  if (code.length > MAX_FORMULA_LENGTH) {
    return { ok: false, reason: `Formula troppo lunga (${code.length} caratteri, massimo ${MAX_FORMULA_LENGTH}).` };
  }
  for (const name of BLOCKED_NAMES) {
    if (containsIdentifier(code, name)) {
      return { ok: false, reason: `Bloccata: la formula contiene "${name}", non consentito per sicurezza.` };
    }
  }
  return { ok: true };
}

// ── Libreria preset utente ──────────────────────────────────────────────────
// Stesso sistema del Project v2 del Sequencer: slot atomici in localStorage,
// oggetti con version/id/name/savedAt.
const USER_KEY = "nova_bytebeat_presets";

export const readUserPresets = () => {
  try {
    const arr = JSON.parse(localStorage.getItem(USER_KEY) ?? "[]");
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
};

export const writeUserPresets = (arr) => {
  try { localStorage.setItem(USER_KEY, JSON.stringify(arr)); }
  catch (e) { console.warn("Bytebeat: salvataggio preset fallito", e); }
};

export const makeUserPreset = ({ name, code, mode, rate }) => {
  const now = new Date();
  return {
    version: 1,
    id: String(Date.now()) + Math.random().toString(36).slice(2, 7),
    name,
    savedAt: `${String(now.getDate()).padStart(2,"0")}/${String(now.getMonth()+1).padStart(2,"0")} ` +
             `${String(now.getHours()).padStart(2,"0")}:${String(now.getMinutes()).padStart(2,"0")}`,
    cat: "Utente",
    mode: MODES.some(m => m.key === mode) ? mode : "float",
    rate: RATES.includes(Number(rate)) ? Number(rate) : 44100,
    code,
  };
};

/**
 * Normalizza e VALIDA un preset che arriva da un file esterno. Ritorna null
 * se non e' un preset plausibile o se la formula non passa la blocklist:
 * un file importato non deve mai poter entrare in libreria non controllato.
 */
export function sanitizeImportedPreset(raw) {
  if (!raw || typeof raw !== "object") return null;
  const code = typeof raw.code === "string" ? raw.code : null;
  if (!code || !validateFormula(code).ok) return null;
  const name = (typeof raw.name === "string" && raw.name.trim())
    ? raw.name.trim().slice(0, 60) : "Importato";
  return makeUserPreset({ name, code, mode: raw.mode, rate: raw.rate });
}

// ── 61 preset di fabbrica (portati dal prototipo, invariati) ────────────────
export const FACTORY_PRESETS = [
  { name: "Struttura Narrativa", cat: "Song Complete", mode: "float", rate: 44100, code: "(\r\n  // 1. Orologi temporali a diverse velocità (basati su 44100 Hz)\r\n  time = t / 44100,\r\n  sec = time | 0,\r\n  bar = (sec / 4) | 0,\r\n  \r\n  // 2. Struttura del brano (cambia ogni 16 secondi / 4 battute)\r\n  section = (sec / 16) % 4, // 0: Intro, 1: Groove, 2: Melodia, 3: Outro\r\n  \r\n  // 3. Sintesi Cassa (Kick) - Attiva nelle sezioni 1 e 2\r\n  k_env = Math.exp(-((t % 11025) / 1500)),\r\n  kick = (section == 1 || section == 2) ? Math.sin(t * 0.05 * k_env) * k_env * 0.8 : 0,\r\n  \r\n  // 4. Basso Pulsante (Bassline)\r\n  bass_notes = [55, 55, 110, 82.5],\r\n  bass_freq = bass_notes[bar % 4],\r\n  bass_env = Math.exp(-((t % 11025) / 3000)),\r\n  bass = (section > 0) ? Math.sin(2 * Math.PI * bass_freq * time) * bass_env * 0.4 : 0,\r\n  \r\n  // 5. Melodia / Lead (Sezione 2 e 3)\r\n  lead_notes = [220, 246.94, 261.63, 293.66, 329.63, 293.66, 261.63, 246.94],\r\n  lead_freq = lead_notes[((sec / 2)|0) % lead_notes.length],\r\n  lead_env = Math.exp(-((t % 5512) / 2000)),\r\n  lead = (section >= 2) ? Math.sin(2 * Math.PI * lead_freq * time) * lead_env * 0.3 : 0,\r\n  \r\n  // 6. Tappeto Armonico Ambient (Pad) - Sempre presente sullo sfondo\r\n  pad1 = Math.sin(2 * Math.PI * 110 * time) * 0.1,\r\n  pad2 = Math.sin(2 * Math.PI * 164.81 * time) * 0.1,\r\n  pad = (pad1 + pad2) * (0.5 + 0.5 * Math.sin(time * 0.5)),\r\n  \r\n  // 7. Mix finale bilanciato tra -1.0 e 1.0\r\n  Math.max(-1, Math.min(1, kick + bass + lead + pad)))" },
  { name: "Techno Industriale", cat: "Song Complete", mode: "float", rate: 44100, code: "(\r\n  // 1. Orologi temporali (44100 Hz, BPM ~135)\r\n  time = t / 44100,\r\n  beat = (time * 2.25), // Circa 135 BPM\r\n  step = (beat * 4) | 0,\r\n  \r\n  // 2. CASSA TECHNO (Kick) - Dritta su ogni quarto (0, 1, 2, 3)\r\n  k_phase = beat % 1,\r\n  k_env = Math.exp(-k_phase * 6),\r\n  // Pitch che scende rapidamente da 150Hz a 40Hz\r\n  kick = Math.sin(2 * Math.PI * (40 + 110 * Math.exp(-k_phase * 15)) * time) * k_env * 0.9,\r\n  \r\n  // 3. HI-HAT CHIUSO (In levare sui sedicesimi dispari)\r\n  h_step = (step % 2),\r\n  h_env = Math.exp(-((beat * 8) % 1) * 15),\r\n  // Rumore bianco sintetizzato matematicamente\r\n  hihat = (h_step == 1 && (step % 4 != 0)) ? (Math.sin(t * 12.9898) * 43758.5453 % 1) * h_env * 0.2 : 0,\r\n  \r\n  // 4. BASSO INDUSTRIALE / ACID (Sequenza ritmica sincopata)\r\n  bass_step = step % 8,\r\n  bass_notes = [55, 55, 110, 55, 73.42, 55, 98, 82.41],\r\n  b_freq = bass_notes[bass_step],\r\n  b_env = Math.exp(-((beat * 2) % 1) * 4),\r\n  // Onda quadra approssimata con seni per evitare aliasing estremo\r\n  bass = (Math.sin(2 * Math.PI * b_freq * time) + 0.3 * Math.sin(2 * Math.PI * b_freq * 2 * time)) * b_env * 0.4,\r\n  \r\n  // 5. ATMOSFERA / DRONE INDUSTRIAL (Sottofondo cupo)\r\n  drone = Math.sin(2 * Math.PI * 55 * time + Math.sin(time * 0.5) * 2) * 0.15,\r\n  \r\n  // 6. Mix finale bilanciato tra -1.0 e 1.0\r\n  Math.max(-1, Math.min(1, kick + hihat + bass + drone))\r\n)" },
  { name: "Trip Psichedelico Spaziale", cat: "Song Complete", mode: "float", rate: 44100, code: "(\r\n  // 1. Orologi temporali e battito rallentato e ipnotico (BPM ~105)\r\n  time = t / 44100,\r\n  slow_time = time * 0.5,\r\n  \r\n  // 2. Modulazione psichedelica ad anello (Ring Modulation / Tremolo spaziale)\r\n  psy_mod = Math.sin(time * 3) * Math.cos(time * 0.7),\r\n  \r\n  // 3. Arpeggio spaziale caleidoscopico\r\n  notes = [130.81, 146.83, 164.81, 196.00, 220.00, 246.94, 293.66, 329.63],\r\n  note_idx = (time * 4) | 0,\r\n  freq = notes[note_idx % notes.length],\r\n  \r\n  // Onda sinusoidale principale filtrata con armoniche sfasate\r\n  synth1 = Math.sin(2 * Math.PI * freq * time + Math.sin(slow_time) * 4) * 0.3,\r\n  synth2 = Math.sin(2 * Math.PI * (freq * 1.5) * time - Math.cos(slow_time * 1.5) * 3) * 0.2,\r\n  melody = (synth1 + synth2) * (0.5 + 0.5 * psy_mod),\r\n  \r\n  // 4. Basso profondo sferico (Sub-drone)\r\n  drone = Math.sin(2 * Math.PI * 65.41 * time + Math.sin(time * 0.2) * 5) * 0.35,\r\n  \r\n  // 5. Eco / Delay matematico simulato (rimbalzi ritmici)\r\n  delay_tap1 = Math.sin(2 * Math.PI * freq * (time - 0.25)) * 0.15 * (time % 1 < 0.5),\r\n  delay_tap2 = Math.sin(2 * Math.PI * (freq * 0.75) * (time - 0.5)) * 0.1 * ((time + 0.25) % 1 < 0.5),\r\n  \r\n  // 6. Tappeto acustico onirico\r\n  pad = Math.sin(2 * Math.PI * 98.00 * time) * 0.15 * (0.5 + 0.5 * Math.sin(slow_time * 0.3)),\r\n  \r\n  // 7. Mix finale bilanciato tra -1.0 e 1.0 con saturazione morbida\r\n  Math.max(-1, Math.min(1, melody + drone + delay_tap1 + delay_tap2 + pad))\r\n)" },
  { name: "Drum & Bass Rollante", cat: "Song Complete", mode: "float", rate: 44100, code: "(\n  // 1. Orologio (44100 Hz, ~174 BPM Drum & Bass)\n  time = t / 44100,\n  beat = time * 2.9,\n  step = (beat * 4) | 0,\n  bar = (step / 16) | 0,\n\n  // 2. Break ritmico (Kick + Snare alternati, tipico stile DnB)\n  k_phase = beat % 1,\n  kick = ((step % 4) == 0) ? Math.sin(2 * Math.PI * (50 + 90 * Math.exp(-k_phase*20)) * time) * Math.exp(-k_phase*10) * 0.9 : 0,\n  snare_hit = (step % 4) == 2,\n  snare = snare_hit ? ((Math.sin(t * 9.13) * 43758.5453 % 1) * Math.exp(-((beat*4)%1)*10) * 0.6) : 0,\n\n  // 3. Hi-hat \"rullante\" veloce\n  hh_step = (beat * 8) | 0,\n  hh_env = Math.exp(-((beat*8)%1) * 25),\n  hihat = ((hh_step % 2) == 1) ? (Math.sin(t * 27.3) * 12345.6789 % 1) * hh_env * 0.15 : 0,\n\n  // 4. Sub bass profondo con leggero wobble\n  sub_freq = 41.2 + 6 * Math.sin(time * 0.6),\n  sub = Math.sin(2 * Math.PI * sub_freq * time) * 0.5,\n\n  // 5. Pad atmosferico distante\n  pad = Math.sin(2 * Math.PI * 220 * time) * 0.05 * (0.5 + 0.5 * Math.sin(time * 0.15)),\n\n  // 6. Mix finale bilanciato\n  Math.max(-1, Math.min(1, kick + snare + hihat + sub + pad))\n)" },
  { name: "Lo-fi Chillhop Notturno", cat: "Song Complete", mode: "float", rate: 44100, code: "(\n  // 1. Orologio lento e rilassato (44100 Hz, ~82 BPM Lo-fi)\n  time = t / 44100,\n  beat = time * 1.367,\n  bar = (beat / 4) | 0,\n\n  // 2. Accordi jazzati (Rhodes-like) su un giro ii-V-I-I\n  chord_notes = [\n    [220.00, 261.63, 329.63],\n    [196.00, 246.94, 293.66],\n    [261.63, 329.63, 392.00],\n    [261.63, 329.63, 392.00]\n  ],\n  chord = chord_notes[bar % 4],\n  rhodes = (Math.sin(2*Math.PI*chord[0]*time) + Math.sin(2*Math.PI*chord[1]*time) + Math.sin(2*Math.PI*chord[2]*time)) * 0.12 * Math.exp(-((beat%1))*1.2),\n\n  // 3. Kick morbido\n  k_env = Math.exp(-((beat % 1)) * 8),\n  kick = ((beat|0) % 2 == 0 && (beat%1) < 0.15) ? Math.sin(2*Math.PI*55*time) * k_env * 0.6 : 0,\n\n  // 4. Hi-hat spazzolato con swing\n  hh_env = Math.exp(-((beat*2)%1) * 18),\n  hihat = (((beat*2)|0) % 2 == 1) ? (Math.sin(t*17.13) * 22222.2 % 1) * hh_env * 0.08 : 0,\n\n  // 5. Crepitio vinile\n  vinyl = ((Math.sin(t * 0.777) * 999.999 % 1) - 0.5) * 0.02,\n\n  // 6. Basso caldo che segue l'accordo\n  bass = Math.sin(2*Math.PI*(chord[0]/2)*time) * 0.25 * Math.exp(-((beat%1))*2),\n\n  // 7. Mix finale morbido\n  Math.max(-1, Math.min(1, rhodes + kick + hihat + vinyl + bass))\n)" },
  { name: "8-bit Retro Platform Game", cat: "Song Complete", mode: "float", rate: 44100, code: "(\n  // 1. Orologio energico (44100 Hz, ~150 BPM Chiptune)\n  time = t / 44100,\n  beat = time * 2.5,\n  step = (beat * 4) | 0,\n\n  // 2. Melodia arpeggiata stile 8-bit (onda quadra)\n  melody_notes = [523.25, 659.25, 783.99, 1046.50, 783.99, 659.25],\n  m_freq = melody_notes[step % melody_notes.length],\n  square = Math.sign(Math.sin(2 * Math.PI * m_freq * time)) * 0.18,\n\n  // 3. Basso pulsante ottava sotto\n  bass_notes = [130.81, 130.81, 164.81, 130.81],\n  b_freq = bass_notes[(step >> 1) % bass_notes.length],\n  bass = Math.sign(Math.sin(2 * Math.PI * b_freq * time)) * 0.15,\n\n  // 4. Percussione \"beep\" sul battere\n  perc_env = Math.exp(-((beat % 1)) * 12),\n  perc = ((step % 4) == 0) ? Math.sign(Math.sin(2*Math.PI*300*time)) * perc_env * 0.3 : 0,\n\n  // 5. Rumore hi-hat digitale sui controtempi\n  hh_env = Math.exp(-((beat*2)%1) * 20),\n  hihat = (((step) % 2) == 1) ? (Math.sin(t*31.41) * 7777.7 % 1) * hh_env * 0.1 : 0,\n\n  // 6. Mix finale con leggero bitcrush per sapore retro\n  raw = square + bass + perc + hihat,\n  Math.max(-1, Math.min(1, Math.round(raw * 16) / 16))\n)" },
  { name: "Dark Trap Minimale", cat: "Song Complete", mode: "float", rate: 44100, code: "(\n  // 1. Orologio (44100 Hz, ~140 BPM Trap, feel a mezzo tempo)\n  time = t / 44100,\n  beat = time * 2.333,\n  step = (beat * 4) | 0,\n  bar = (step / 16) | 0,\n\n  // 2. 808 sub bass con pitch-slide iniziale\n  bass_notes = [41.2, 41.2, 36.7, 43.7],\n  b_freq = bass_notes[bar % 4],\n  slide = 1 + 0.5 * Math.exp(-((beat%4)) * 3),\n  sub808 = Math.sin(2*Math.PI * b_freq * slide * time) * Math.exp(-((beat%4)) * 0.05) * 0.55,\n\n  // 3. Kick corto e secco\n  k_env = Math.exp(-((beat % 1)) * 25),\n  kick = ((step % 4) == 0) ? Math.sin(2*Math.PI*60*time) * k_env * 0.5 : 0,\n\n  // 4. Hi-hat con rullate rapide\n  hh_rate = ((step % 8) == 6) ? 16 : 8,\n  hihat = (Math.sin(t*19.19) * 5555.5 % 1) * Math.exp(-((beat*hh_rate)%1) * 22) * 0.13,\n\n  // 5. Melodia cupa e rada (0 = pausa)\n  lead_notes = [293.66, 0, 349.23, 0, 261.63, 0, 0, 0],\n  l_freq = lead_notes[step % lead_notes.length],\n  lead = (l_freq > 0) ? Math.sin(2*Math.PI*l_freq*time) * Math.exp(-((beat%1))*4) * 0.2 : 0,\n\n  // 6. Mix finale\n  Math.max(-1, Math.min(1, sub808 + kick + hihat + lead))\n)" },
  { name: "Downtempo Cinematico", cat: "Song Complete", mode: "float", rate: 44100, code: "(\n  // 1. Orologio lento e cinematico (44100 Hz, ~70 BPM)\n  time = t / 44100,\n  beat = time * 1.167,\n\n  // 2. Crescendo dinamico: l'intensità cresce e si ripete ogni 32 secondi\n  build = (time % 32) / 32,\n  intensity = 0.2 + 0.8 * build,\n\n  // 3. Archi (Strings) con leggero vibrato\n  strings_notes = [220.00, 261.63, 329.63],\n  vibrato = Math.sin(time * 5) * 1.5,\n  strings = (Math.sin(2*Math.PI*(strings_notes[0]+vibrato)*time) +\n             Math.sin(2*Math.PI*(strings_notes[1]+vibrato)*time) +\n             Math.sin(2*Math.PI*(strings_notes[2]+vibrato)*time)) * 0.09 * intensity,\n\n  // 4. Coro sintetico (pad ampio e caldo)\n  choir = Math.sin(2*Math.PI*110*time + Math.sin(time*0.3)*2) * 0.15 * intensity,\n\n  // 5. Timpani distanti (colpo ogni 4 battute)\n  t_env = Math.exp(-((beat % 4)) * 3),\n  timpani = ((beat|0) % 4 == 0 && (beat%1) < 0.1) ? Math.sin(2*Math.PI*65*time) * t_env * 0.4 : 0,\n\n  // 6. Sub drone profondo sempre presente\n  drone = Math.sin(2*Math.PI*55*time) * 0.12,\n\n  // 7. Mix finale con soft clip\n  raw = strings + choir + timpani + drone,\n  Math.tanh(raw * 1.3)\n)" },
  { name: "Onda base", cat: "Classici 8-bit", mode: "8bit", rate: 8000, code: "(t>>4)&255" },
  { name: "Cyberpunk Bass", cat: "Classici 8-bit", mode: "8bit", rate: 8000, code: "((t * (t >> 8 | t >> 9) & 128) ? (t ^ t >> 5) : (t >> 3)) & 255" },
  { name: "Chiptune Arp", cat: "Classici 8-bit", mode: "8bit", rate: 8000, code: "((t >> 2) * ( (t >> 10) & 7 ) + (t >> 3)) & 255" },
  { name: "Techno Pulse", cat: "Classici 8-bit", mode: "8bit", rate: 8000, code: "(t * (t >> 11 & 7) & 128) ^ (t >> 3 & t >> 7)" },
  { name: "Glitch Storm", cat: "Classici 8-bit", mode: "8bit", rate: 8000, code: "((t >> 3) ^ (t >> 6) | (t >> 4) & (t >> 10)) * (t >> 7 & 15) & 255" },
  { name: "Space Echo", cat: "Classici 8-bit", mode: "8bit", rate: 8000, code: "((t * 2) ^ (t * 2 & t >> 8)) & 255" },
  { name: "Acid Synth", cat: "Classici 8-bit", mode: "float", rate: 8000, code: "Math.sin(t / 8) * Math.exp(-(t % 2000) / 800)" },
  { name: "Pad Spaziale", cat: "Classici 8-bit", mode: "float", rate: 8000, code: "(Math.sin(t / 30) + Math.sin(t / 32)) * 0.5 * Math.exp(-(t % 8000) / 3000)" },
  { name: "Laser Game", cat: "Classici 8-bit", mode: "float", rate: 8000, code: "Math.sin(t * Math.exp(-(t % 4000) / 500)) * 0.7" },
  { name: "Bitcrush Bass", cat: "Classici 8-bit", mode: "8bit", rate: 8000, code: "((t >> 4) * (t >> 5) & (t >> 7)) & 255" },
  { name: "Caos Armonico", cat: "Classici 8-bit", mode: "8bit", rate: 8000, code: "((t >> 2) * (t >> 6) ^ (t >> 3) * (t >> 8)) & 255" },
  { name: "Cascata Cristallina", cat: "Generative — Melodici", mode: "8bit", rate: 8000, code: "((t*(t>>5|t>>8))>>(t>>16))&255" },
  { name: "Eco Dimensionale", cat: "Generative — Melodici", mode: "8bit", rate: 8000, code: "((t*(t>>4|t>>9))>>(t>>14))&255" },
  { name: "Frattale Sonoro", cat: "Generative — Melodici", mode: "8bit", rate: 8000, code: "((t*(t>>6|t>>10))>>(t>>15))&255" },
  { name: "Vortice Armonico", cat: "Generative — Melodici", mode: "8bit", rate: 8000, code: "((t*(t>>3|t>>7))>>(t>>13))&255" },
  { name: "Nebulosa Digitale", cat: "Generative — Melodici", mode: "8bit", rate: 8000, code: "((t*(t>>5|t>>10))>>(t>>17))&255" },
  { name: "Impulso Quantico", cat: "Generative — Melodici", mode: "8bit", rate: 8000, code: "((t*(t>>7|t>>9))>>(t>>16))&255" },
  { name: "Spirale Temporale", cat: "Generative — Melodici", mode: "8bit", rate: 8000, code: "((t*(t>>4|t>>8))>>(t>>15))&255" },
  { name: "Passo Meccanico", cat: "Generative — Ritmici", mode: "8bit", rate: 8000, code: "(((t>>4)|(t>>7))*3 + (t>>2))&255" },
  { name: "Battito Industriale", cat: "Generative — Ritmici", mode: "8bit", rate: 8000, code: "(((t>>3)|(t>>6))*5 + (t>>4))&255" },
  { name: "Pulsazione Grezza", cat: "Generative — Ritmici", mode: "8bit", rate: 8000, code: "(((t>>4)|(t>>10))*4 + (t>>3))&255" },
  { name: "Tessitura Binaria", cat: "Generative — Ritmici", mode: "8bit", rate: 8000, code: "((t&(t>>4))|(t>>5)&(t>>8))&255" },
  { name: "Labirinto Logico", cat: "Generative — Ritmici", mode: "8bit", rate: 8000, code: "((t&(t>>3))|(t>>6)&(t>>9))&255" },
  { name: "Circuito Nascosto", cat: "Generative — Ritmici", mode: "8bit", rate: 8000, code: "((t&(t>>5))|(t>>7)&(t>>10))&255" },
  { name: "Matrice Silenziosa", cat: "Generative — Ritmici", mode: "8bit", rate: 8000, code: "((t&(t>>2))|(t>>8)&(t>>11))&255" },
  { name: "Ombra Digitale", cat: "Generative — Ritmici", mode: "8bit", rate: 8000, code: "((t&(t>>6))|(t>>9)&(t>>12))&255" },
  { name: "Basso Frammentato", cat: "Generative — Bassi", mode: "8bit", rate: 8000, code: "((t*3)&(t>>10)|(t*5)&(t>>12))&255" },
  { name: "Sub Digitale", cat: "Generative — Bassi", mode: "8bit", rate: 8000, code: "((t*4)&(t>>9)|(t*7)&(t>>13))&255" },
  { name: "Minimalismo Binario", cat: "Generative — Bassi", mode: "8bit", rate: 8000, code: "((t*2)&(t>>11)|(t*6)&(t>>14))&255" },
  { name: "Pulsar Grave", cat: "Generative — Bassi", mode: "8bit", rate: 8000, code: "((t*5)&(t>>8)|(t*3)&(t>>10))&255" },
  { name: "Tempesta di Bit", cat: "Generative — Glitch", mode: "8bit", rate: 8000, code: "(((t>>3)^(t>>7))*(t>>2&15))&255" },
  { name: "Interferenza", cat: "Generative — Glitch", mode: "8bit", rate: 8000, code: "(((t>>4)^(t>>8))*(t>>3&7))&255" },
  { name: "Statica Ritmica", cat: "Generative — Glitch", mode: "8bit", rate: 8000, code: "(((t>>5)^(t>>9))*(t>>2&31))&255" },
  { name: "Scarica Elettrica", cat: "Generative — Glitch", mode: "8bit", rate: 8000, code: "(((t>>2)^(t>>6))*(t>>4&9))&255" },
  { name: "Ingranaggio Sonoro", cat: "Generative — Glitch", mode: "8bit", rate: 8000, code: "((t*(t>>8&3))|(t*(t>>12&5)))&255" },
  { name: "Motore a Impulsi", cat: "Generative — Glitch", mode: "8bit", rate: 8000, code: "((t*(t>>9&4))|(t*(t>>13&2)))&255" },
  { name: "Turbina Digitale", cat: "Generative — Glitch", mode: "8bit", rate: 8000, code: "((t*(t>>7&5))|(t*(t>>11&3)))&255" },
  { name: "Ruota Dentata", cat: "Generative — Glitch", mode: "8bit", rate: 8000, code: "((t*(t>>10&2))|(t*(t>>14&4)))&255" },
  { name: "Onda Parabolica", cat: "Generative — Toni", mode: "8bit", rate: 8000, code: "(((t%64)*(64-(t%64)))>>2)&255" },
  { name: "Sirena Analogica", cat: "Generative — Toni", mode: "8bit", rate: 8000, code: "(((t%128)*(128-(t%128)))>>4)&255" },
  { name: "Tono Curvo", cat: "Generative — Toni", mode: "8bit", rate: 8000, code: "(((t%48)*(48-(t%48)))>>1)&255" },
  { name: "Eco Rotondo", cat: "Generative — Toni", mode: "8bit", rate: 8000, code: "(((t%96)*(96-(t%96)))>>3)&255" },
  { name: "Campana Digitale", cat: "Generative — Toni", mode: "8bit", rate: 8000, code: "(((t%256)*(256-(t%256)))>>6)&255" },
  { name: "Contatore Ipnotico", cat: "Generative — Sequenze", mode: "8bit", rate: 8000, code: "((t*3)>>(t>>13)&255)" },
  { name: "Sequenza Binaria", cat: "Generative — Sequenze", mode: "8bit", rate: 8000, code: "((t*5)>>(t>>14)&127)" },
  { name: "Ritmo Esponenziale", cat: "Generative — Sequenze", mode: "8bit", rate: 8000, code: "((t*7)>>(t>>12)&255)" },
  { name: "Passo Logaritmico", cat: "Generative — Sequenze", mode: "8bit", rate: 8000, code: "((t*2)>>(t>>15)&255)" },
  { name: "Respiro Meccanico", cat: "Generative — Sequenze", mode: "8bit", rate: 8000, code: "(((t>>2)+(t>>4))&(t>>7|t>>11))&255" },
  { name: "Riflesso Distorto", cat: "Generative — Distorti", mode: "8bit", rate: 8000, code: "((t^(t>>7))*3)&255" },
  { name: "Specchio Rotto", cat: "Generative — Distorti", mode: "8bit", rate: 8000, code: "((t^(t>>9))*5)&255" },
  { name: "Frequenza Instabile", cat: "Generative — Distorti", mode: "8bit", rate: 8000, code: "((t^(t>>11))*7)&255" },
  { name: "Disturbo Armonico", cat: "Generative — Distorti", mode: "8bit", rate: 8000, code: "((t^(t>>5))*9)&255" },
  { name: "Segnale Corrotto", cat: "Generative — Distorti", mode: "8bit", rate: 8000, code: "((t^(t>>13))*2)&255" },
];

export const FACTORY_CATEGORIES = [...new Set(FACTORY_PRESETS.map(p => p.cat))];
