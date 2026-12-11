/**
 * NOVA — latencyMode.js
 * Storage della preferenza AudioContext latencyHint ("live" 0.02 vs "stabile"
 * 0.06) e dell'ultimo risultato del probe (AudioEngine.probeLatencyMode()).
 * Solo persistenza qui: NON applica ancora nulla all'audio reale — vedi
 * AudioEngine.init() per l'aggancio futuro.
 */

export const BUFFER_MODE_KEY  = "nova_buffer_mode";   // "live" | "stabile" | "eco"
export const BUFFER_PROBE_KEY = "nova_buffer_probe";  // JSON {driftMs, recommended}

// null = mai impostata (primissima apertura assoluta dell'app)
export function getSavedBufferMode() {
  return localStorage.getItem(BUFFER_MODE_KEY) || null;
}

// La latenza dei device low-end NON è misurabile in modo affidabile dal probe:
// il drift misurato (4.2–8.9ms) è proprio il sintomo di quanti saltati, non una
// stima di "quanto può reggere". Su Android/Oppo a 48kHz un render quantum di
// 128 campioni (≈2.9ms) con UI in movimento va in underrun appena il main
// thread si blocca. `latencyHint` è solo un SUGGERIMENTO: il browser sceglie
// comunque la coppia (quantum, buffer) che ritiene adatta; un hint grande
// spinge il sistema verso buffer più alti (1024–2048 campioni), non lo
// garantisce. Su un device che già va in underrun, un buffer più alto è la rete
// di sicurezza principale: assorbe i picchi di JS del main thread invece di
// scattare al primo blocco. Costo: latenza leggermente più alta sull'input,
// accettabile in ECO dove la priorità è NON gracchiare.
//
// ROLLBACK hardening (regressione su device low-end): l'hint STRINGA
// "playback" è stato rimosso — su WebView Android di chip economici la stringa
// veniva interpretata male e peggiorava il crepitio. Qui si usa un VALORE
// NUMERICO robusto (0.15 = ~150ms, tra il vecchio 0.2 e lo "stabile" 0.06),
// che spinge il sistema verso buffer alti senza dipendere dal parsing della
// stringa. STANDARD e PRO restano sui valori "live"/"stabile" (0.02/0.06).
export const ECO_BUFFER_MODE = "eco";   // hint numerico 0.15 → buffer alto, stabilità prima della latenza
export const ECO_BUFFER_HINT = 0.15;
export function getBufferLatencyHint() {
  switch (getSavedBufferMode()) {
    case "live": return 0.02;
    case "eco":  return ECO_BUFFER_HINT;
    case "stabile":
    default:     return 0.06;
  }
}


export function saveBufferMode(mode) {
  localStorage.setItem(BUFFER_MODE_KEY, mode);
}

export function getSavedProbeResult() {
  try {
    const raw = localStorage.getItem(BUFFER_PROBE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

export function saveProbeResult({ driftMs, recommended }) {
  try {
    localStorage.setItem(BUFFER_PROBE_KEY, JSON.stringify({ driftMs, recommended }));
  } catch (e) {}
}
