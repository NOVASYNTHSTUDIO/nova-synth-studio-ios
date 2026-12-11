/**
 * NOVA — DrumPatternPresets.js
 * 15 pattern ritmici predefiniti per genere.
 * Formato: array 32 step, { drumId: 0|1|2 } per step.
 * 1 = hit normale (vel 0.35), 2 = accent (vel 1.0).
 * Solo i primi 16 step sono usati (pattern a 16 step standard).
 */

const DRUM_IDS = [
  "KICK","SNARE","HIHAT_C","HIHAT_O","CLAP",
  "TOM_H","TOM_M","TOM_L","RIM","COWBELL","CYMBAL","PERC",
];

// Converte una mappa sparsa {stepIndex: {drumId: val}} in array da 32 step
function mkPat(sparse) {
  return Array.from({ length: 32 }, (_, i) => {
    const s = {};
    DRUM_IDS.forEach(id => { s[id] = 0; });
    if (sparse[i]) Object.assign(s, sparse[i]);
    return s;
  });
}

export const DRUM_PATTERN_PRESETS = [

  // 1 ── ROCK ──────────────────────────────────────────────────────────────────
  // Kick 1-3, snare 2-4, hihat ottavi classico
  {
    name: "Rock",
    pattern: mkPat({
      0:  { KICK:2, HIHAT_C:1 },
      2:  { HIHAT_C:1 },
      4:  { SNARE:2, HIHAT_C:1 },
      6:  { HIHAT_C:1 },
      8:  { KICK:2, HIHAT_C:1 },
      10: { HIHAT_C:1 },
      12: { SNARE:2, HIHAT_C:1 },
      14: { HIHAT_C:1 },
    }),
  },

  // 2 ── POP ───────────────────────────────────────────────────────────────────
  // Hihat sedicesimi, kick variato, snare + clap su 2-4
  {
    name: "Pop",
    pattern: mkPat({
      0:  { KICK:2, HIHAT_C:2 },
      1:  { HIHAT_C:1 },
      2:  { HIHAT_C:1 },
      3:  { HIHAT_C:1 },
      4:  { SNARE:2, CLAP:2, HIHAT_C:2 },
      5:  { HIHAT_C:1 },
      6:  { KICK:1, HIHAT_C:1 },
      7:  { HIHAT_C:1 },
      8:  { KICK:1, HIHAT_C:2 },
      9:  { HIHAT_C:1 },
      10: { HIHAT_C:1 },
      11: { HIHAT_C:1 },
      12: { SNARE:2, CLAP:2, HIHAT_C:2 },
      13: { HIHAT_C:1 },
      14: { HIHAT_C:1 },
      15: { HIHAT_C:1 },
    }),
  },

  // 3 ── JAZZ SWING ────────────────────────────────────────────────────────────
  // Ride/hihat con accento swing (step 3/7/11/15 = terza terzina),
  // rim come cross-stick, kick leggero in comping
  {
    name: "Jazz Swing",
    pattern: mkPat({
      0:  { HIHAT_C:2, KICK:1 },
      3:  { HIHAT_O:1 },
      4:  { HIHAT_C:1, RIM:2 },
      7:  { HIHAT_O:1 },
      8:  { HIHAT_C:2, KICK:1 },
      9:  { KICK:1 },
      11: { HIHAT_O:1 },
      12: { HIHAT_C:1, RIM:2 },
      15: { HIHAT_O:1 },
    }),
  },

  // 4 ── BOSSA NOVA ─────────────────────────────────────────────────────────────
  // Kick sincopato, rim a clave, hihat ottavi leggeri
  {
    name: "Bossa Nova",
    pattern: mkPat({
      0:  { KICK:2, HIHAT_C:1, PERC:1 },
      2:  { HIHAT_C:1 },
      3:  { PERC:1 },
      4:  { HIHAT_C:1 },
      6:  { KICK:1, HIHAT_C:1, RIM:1, PERC:1 },
      8:  { KICK:2, HIHAT_C:1, RIM:2 },
      10: { HIHAT_C:1, PERC:1 },
      12: { HIHAT_C:1 },
      14: { KICK:1, HIHAT_C:1, RIM:1, PERC:1 },
    }),
  },

  // 5 ── SAMBA ──────────────────────────────────────────────────────────────────
  // Più energico della bossa: doppio kick, hihat fitti, perc e rim intrecciati
  {
    name: "Samba",
    pattern: mkPat({
      0:  { KICK:2, HIHAT_C:2 },
      1:  { HIHAT_C:1, PERC:2 },
      2:  { KICK:1, HIHAT_C:1 },
      3:  { HIHAT_C:1, RIM:1 },
      4:  { SNARE:2, HIHAT_C:2 },
      5:  { HIHAT_C:1, PERC:1 },
      6:  { HIHAT_C:1 },
      7:  { HIHAT_C:1, RIM:1 },
      8:  { KICK:2, HIHAT_C:2 },
      9:  { HIHAT_C:1, PERC:2 },
      10: { KICK:1, HIHAT_C:1 },
      11: { HIHAT_C:1, RIM:1 },
      12: { SNARE:2, HIHAT_C:2 },
      13: { HIHAT_C:1, PERC:1 },
      14: { HIHAT_C:1 },
      15: { HIHAT_C:1, RIM:1 },
    }),
  },

  // 6 ── FUNK ──────────────────────────────────────────────────────────────────
  // Kick sincopato in levare, hihat sedicesimi, snare su 2-4
  {
    name: "Funk",
    pattern: mkPat({
      0:  { KICK:2, HIHAT_C:2 },
      1:  { HIHAT_C:1 },
      2:  { HIHAT_C:1 },
      3:  { KICK:1, HIHAT_C:1 },
      4:  { SNARE:2, CLAP:1, HIHAT_C:2 },
      5:  { HIHAT_C:1 },
      6:  { KICK:1, HIHAT_C:1 },
      7:  { HIHAT_C:1 },
      8:  { HIHAT_C:2 },
      9:  { HIHAT_C:1 },
      10: { KICK:1, HIHAT_C:1 },
      11: { HIHAT_C:1 },
      12: { SNARE:2, CLAP:1, HIHAT_C:2 },
      13: { HIHAT_C:1 },
      14: { HIHAT_C:1 },
      15: { KICK:1, HIHAT_C:1 },
    }),
  },

  // 7 ── DISCO ──────────────────────────────────────────────────────────────────
  // Kick su tutti e 4 i quarti, hihat aperto sulle crome in levare
  {
    name: "Disco",
    pattern: mkPat({
      0:  { KICK:2, HIHAT_C:1 },
      2:  { HIHAT_O:2 },
      4:  { KICK:2, SNARE:2, CLAP:1 },
      6:  { HIHAT_O:2 },
      8:  { KICK:2, HIHAT_C:1 },
      10: { HIHAT_O:2 },
      12: { KICK:2, SNARE:2, CLAP:1 },
      14: { HIHAT_O:2 },
    }),
  },

  // 8 ── HOUSE ──────────────────────────────────────────────────────────────────
  // Kick su 4 quarti, clap su 2-4, hihat ottavi, open hat sincopato
  {
    name: "House",
    pattern: mkPat({
      0:  { KICK:2, HIHAT_C:1 },
      2:  { HIHAT_C:1 },
      4:  { KICK:2, CLAP:2, HIHAT_C:1 },
      6:  { HIHAT_C:1, HIHAT_O:1 },
      8:  { KICK:2, HIHAT_C:1 },
      10: { HIHAT_C:1 },
      12: { KICK:2, CLAP:2, HIHAT_C:1 },
      14: { HIHAT_C:1, HIHAT_O:1 },
    }),
  },

  // 9 ── TECHNO ─────────────────────────────────────────────────────────────────
  // Kick martellante su 4 quarti, hihat sedicesimi serrati, clap minimale
  {
    name: "Techno",
    pattern: mkPat({
      0:  { KICK:2, HIHAT_C:2 },
      1:  { HIHAT_C:1 },
      2:  { HIHAT_C:2, RIM:1 },
      3:  { HIHAT_C:1 },
      4:  { KICK:2, CLAP:2, HIHAT_C:2 },
      5:  { HIHAT_C:1 },
      6:  { HIHAT_C:2, RIM:1 },
      7:  { HIHAT_C:1 },
      8:  { KICK:2, HIHAT_C:2 },
      9:  { HIHAT_C:1 },
      10: { HIHAT_C:2, RIM:1 },
      11: { HIHAT_C:1 },
      12: { KICK:2, CLAP:2, HIHAT_C:2 },
      13: { HIHAT_C:1 },
      14: { HIHAT_C:2, RIM:1 },
      15: { HIHAT_C:1 },
    }),
  },

  // 10 ── HIP HOP ────────────────────────────────────────────────────────────────
  // Kick boomy sincopato, snare su 2-4, hihat ottavi, open hat off-beat
  {
    name: "Hip Hop",
    pattern: mkPat({
      0:  { KICK:2, HIHAT_C:1 },
      2:  { HIHAT_C:1 },
      3:  { KICK:1, HIHAT_O:1 },
      4:  { SNARE:2, CLAP:2, HIHAT_C:1 },
      6:  { HIHAT_C:1 },
      8:  { KICK:2, HIHAT_C:1 },
      10: { HIHAT_C:1 },
      11: { KICK:1, HIHAT_O:1 },
      12: { SNARE:2, CLAP:2, HIHAT_C:1 },
      14: { HIHAT_C:1 },
    }),
  },

  // 11 ── REGGAE ────────────────────────────────────────────────────────────────
  // One-drop: kick solo sul 3, hihat con open sulle crome in levare
  {
    name: "Reggae",
    pattern: mkPat({
      0:  { HIHAT_C:1 },
      2:  { HIHAT_O:2 },
      4:  { RIM:1, HIHAT_C:1 },
      6:  { HIHAT_O:2 },
      8:  { KICK:2, SNARE:1, HIHAT_C:1 },
      10: { HIHAT_O:2 },
      12: { SNARE:2, HIHAT_C:1 },
      14: { HIHAT_O:2 },
    }),
  },

  // 12 ── BLUES SHUFFLE ─────────────────────────────────────────────────────────
  // Hihat con accento shuffle (terzine: step 0, 3, 4, 7, 8, 11, 12, 15)
  {
    name: "Blues Shuffle",
    pattern: mkPat({
      0:  { KICK:2, HIHAT_C:2 },
      3:  { HIHAT_C:1 },
      4:  { SNARE:2, HIHAT_C:2 },
      7:  { HIHAT_C:1 },
      8:  { KICK:2, HIHAT_C:2 },
      9:  { KICK:1 },
      11: { HIHAT_C:1 },
      12: { SNARE:2, HIHAT_C:2 },
      15: { HIHAT_C:1 },
    }),
  },

  // 13 ── BALLAD ────────────────────────────────────────────────────────────────
  // Molto spazioso: hihat sui soli quarti, open hat leggero in levare
  {
    name: "Ballad",
    pattern: mkPat({
      0:  { KICK:2, HIHAT_C:1 },
      4:  { SNARE:2, HIHAT_C:1 },
      6:  { HIHAT_O:1 },
      8:  { KICK:1, HIHAT_C:1 },
      12: { SNARE:2, HIHAT_C:1 },
      14: { HIHAT_O:1 },
    }),
  },

  // 14 ── METAL ────────────────────────────────────────────────────────────────
  // Doppia cassa galoppante, hihat sedicesimi serrati, snare aggressiva
  {
    name: "Metal",
    pattern: mkPat({
      0:  { KICK:2, HIHAT_C:2, CYMBAL:2 },
      1:  { HIHAT_C:1 },
      2:  { KICK:1, HIHAT_C:2 },
      3:  { HIHAT_C:1 },
      4:  { KICK:1, SNARE:2, HIHAT_C:2 },
      5:  { KICK:1, HIHAT_C:1 },
      6:  { HIHAT_C:2 },
      7:  { HIHAT_C:1 },
      8:  { KICK:2, HIHAT_C:2 },
      9:  { HIHAT_C:1 },
      10: { KICK:1, HIHAT_C:2 },
      11: { HIHAT_C:1 },
      12: { KICK:1, SNARE:2, HIHAT_C:2 },
      13: { KICK:1, HIHAT_C:1 },
      14: { KICK:1, HIHAT_C:2 },
      15: { HIHAT_C:1 },
    }),
  },

  // 15 ── AFROBEAT ──────────────────────────────────────────────────────────────
  // Poliritmia: kick + snare + cowbell + perc intrecciati in pattern sfasati
  {
    name: "Afrobeat",
    pattern: mkPat({
      0:  { KICK:2, HIHAT_C:1, COWBELL:2 },
      1:  { PERC:1 },
      2:  { HIHAT_C:1 },
      3:  { PERC:1, TOM_H:1 },
      4:  { SNARE:1, HIHAT_C:1, COWBELL:1 },
      5:  { KICK:1, PERC:2 },
      6:  { HIHAT_C:1, COWBELL:2 },
      7:  { PERC:1, RIM:1 },
      8:  { KICK:1, HIHAT_C:1 },
      9:  { PERC:1 },
      10: { HIHAT_C:1, COWBELL:1 },
      11: { PERC:1, TOM_H:1 },
      12: { SNARE:2, HIHAT_C:1, COWBELL:2 },
      13: { KICK:1, PERC:1 },
      14: { HIHAT_C:1, COWBELL:1 },
      15: { PERC:1, RIM:1 },
    }),
  },
];
