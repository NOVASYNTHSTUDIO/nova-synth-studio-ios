/**
 * NOVA  premiumStatus.js
 * Punto unico di controllo per lo stato Premium.
 */

const FOUNDER_KEY = "nova_founder_status";

// Rilevamento build Electron: usato SOLO per lo sblocco automatico sulla
// versione desktop distribuita da vibraniam.it, dove l'accesso e' gia' stato
// verificato tramite il portale founder (non tocca in alcun modo la build
// Android/Capacitor, che continua a passare da RevenueCat).
function isElectronBuild() {
  try {
    return typeof navigator !== 'undefined' && /Electron/i.test(navigator.userAgent);
  } catch (e) {
    return false;
  }
}

/**
 * Restituisce true se l'utente ha lo status Founder a vita.
 */
export function isFounderLifetime() {
  if (isElectronBuild()) return true;
  try {
    return localStorage.getItem(FOUNDER_KEY) === 'lifetime';
  } catch (e) {
    return false;
  }
}

/**
 * Restituisce true se l'utente ha accesso Premium.
 */
export function isPremiumUnlocked() {
  return isFounderLifetime();
}
