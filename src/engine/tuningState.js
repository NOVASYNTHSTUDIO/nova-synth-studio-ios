/**
 * NOVA — tuningState.js
 * Riferimento globale A4 per l'accordatura di tutti gli oscillatori.
 * Persiste in localStorage. Modificare qui per aggiungere preset o limiti.
 */

let globalA4 = parseFloat(localStorage.getItem('nova_global_a4')) || 440;

export function getGlobalA4() { return globalA4; }

export function setGlobalA4(hz) {
  globalA4 = hz;
  localStorage.setItem('nova_global_a4', String(hz));
}
