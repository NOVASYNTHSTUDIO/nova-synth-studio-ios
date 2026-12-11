/**
 * NOVA — purchases.js
 * Integrazione Google Play Billing via RevenueCat (@revenuecat/purchases-capacitor).
 *
 * Configurazione richiesta lato RevenueCat dashboard (revenuecat.com):
 *  - Progetto collegato all'app Android su Play Console
 *  - Prodotto in-app "Founder's Pass" creato in Play Console e importato in RevenueCat
 *  - Entitlement "founder_pass" assegnato al prodotto
 *  - Un Offering di default contenente un Package legato a quel prodotto
 */
import { Purchases, LOG_LEVEL } from "@revenuecat/purchases-capacitor";

// Public SDK key RevenueCat di produzione (prefisso goog_ = Google Play reale,
// non il Test Store). Le public key sono pensate per stare nel client.
const REVENUECAT_ANDROID_API_KEY = "goog_JrGxfktwYXDQxvJuEDUHxKAeqxO";

// iOS: la public key RevenueCat per App Store (prefisso "appl_") va fornita a
// build time con la variabile VITE_REVENUECAT_IOS_KEY (nel workflow arriva dal
// GitHub Secret REVENUECAT_IOS_KEY). Se manca, gli acquisti su iOS restano
// DISATTIVATI: nessuna key inventata, nessun fallback sulla key Android.
const REVENUECAT_IOS_API_KEY = import.meta.env.VITE_REVENUECAT_IOS_KEY || "";

function isIOS() {
  try {
    return typeof window !== "undefined" && window.Capacitor?.getPlatform?.() === "ios";
  } catch (e) {
    return false;
  }
}

function getApiKey() {
  return isIOS() ? REVENUECAT_IOS_API_KEY : REVENUECAT_ANDROID_API_KEY;
}

const FOUNDER_ENTITLEMENT_ID = "founder_pass";
const FOUNDER_KEY = "nova_founder_status"; // stessa chiave usata in premiumStatus.js
// Popup di benvenuto Founder: mostrato UNA volta sola, dopo un acquisto reale.
const FOUNDER_WELCOME_KEY = "nova_founder_welcome_shown";

let configured = false;

/**
 * Guardia anti-key-di-test. Le key con prefisso "test_" sono del RevenueCat
 * Test Store: un negozio SIMULATO che instrada gli acquisti lontano da Google
 * Play e non tocca mai Play Billing. In una build di produzione produrrebbero
 * un flusso d'acquisto finto e acquisti reali rotti, senza alcun errore
 * evidente. Meglio disattivare del tutto gli acquisti che spedirli finti.
 * Le key valide per la produzione Android hanno prefisso "goog_".
 */
function isTestStoreKeyInProduction() {
  return import.meta.env.PROD && getApiKey().startsWith("test_");
}

/**
 * Inizializza l'SDK RevenueCat. Va chiamata una volta, dopo il primo gesture
 * utente (in linea con l'inizializzazione lazy degli altri engine audio).
 * Idempotente: chiamate successive sono no-op.
 */
export async function initPurchases() {
  if (configured) return;
  if (!getApiKey()) {
    console.warn("[purchases] nessuna key RevenueCat per questa piattaforma: acquisti disattivati.");
    return;
  }
  if (isTestStoreKeyInProduction()) {
    console.error(
      "[purchases] BLOCCATO: key RevenueCat Test Store (test_) in build di " +
      "produzione. Sostituire con la key goog_ prima della pubblicazione."
    );
    return;
  }
  try {
    await Purchases.setLogLevel({ level: LOG_LEVEL.WARN });
    await Purchases.configure({ apiKey: getApiKey() });
    configured = true;
  } catch (e) {
    console.error("[purchases] init fallita:", e);
  }
}

/**
 * Il popup di benvenuto Founder va mostrato una volta sola e SOLO dopo un
 * acquisto reale. Due difese indipendenti:
 *  1. solo purchaseFounderPass() restituisce firstPurchase:true — né
 *     checkExistingPurchase() né restorePurchases() lo fanno, pur condividendo
 *     applyEntitlement(). E i beta tester storici, che oggi riscattano un
 *     codice promozionale Google Play, arrivano da checkExistingPurchase():
 *     per loro il popup non compare.
 *  2. questo flag, che copre il caso limite di Play Store che risolve un
 *     acquisto già posseduto facendo ripartire il flusso d'acquisto.
 */
export function shouldShowFounderWelcome() {
  try {
    return localStorage.getItem(FOUNDER_WELCOME_KEY) !== "true";
  } catch (e) {
    return false; // localStorage non disponibile: meglio non mostrarlo che mostrarlo ad ogni avvio
  }
}

export function markFounderWelcomeShown() {
  try { localStorage.setItem(FOUNDER_WELCOME_KEY, "true"); } catch (e) { /* no-op */ }
}

function applyEntitlement(customerInfo) {
  const active = !!customerInfo?.entitlements?.active?.[FOUNDER_ENTITLEMENT_ID];
  try {
    if (active) localStorage.setItem(FOUNDER_KEY, "lifetime");
  } catch (e) { /* localStorage non disponibile */ }
  return active;
}

/**
 * Verifica un acquisto già esistente (riavvio app, reinstallo, nuovo device
 * loggato con lo stesso account Google Play). Aggiorna nova_founder_status
 * se l'entitlement risulta attivo. Restituisce true se Founder.
 */
export async function checkExistingPurchase() {
  await initPurchases();
  if (!configured) return false;
  try {
    const { customerInfo } = await Purchases.getCustomerInfo();
    return applyEntitlement(customerInfo);
  } catch (e) {
    console.error("[purchases] verifica acquisto esistente fallita:", e);
    return false;
  }
}

/**
 * Avvia il flusso di acquisto nativo del Founder's Pass tramite l'offering
 * di default configurato su RevenueCat. Restituisce:
 *  - { success: true, firstPurchase: true } se l'acquisto va a buon fine
 *    (entitlement attivato). firstPurchase distingue questo percorso da
 *    checkExistingPurchase()/restorePurchases(), che attivano lo stesso
 *    entitlement ma NON devono far comparire il popup di benvenuto.
 *  - { success: false, cancelled: true } se l'utente ha annullato
 *  - { success: false, error } per qualunque altro errore
 */
export async function purchaseFounderPass() {
  await initPurchases();
  if (!configured) {
    return { success: false, error: "Servizio acquisti non disponibile" };
  }
  try {
    const offerings = await Purchases.getOfferings();
    const pkg = offerings?.current?.availablePackages?.[0];
    if (!pkg) {
      return { success: false, error: "Offerta Founder's Pass non trovata" };
    }
    const { customerInfo } = await Purchases.purchasePackage({ aPackage: pkg });
    const active = applyEntitlement(customerInfo);
    return { success: active, firstPurchase: active };
  } catch (e) {
    if (e?.userCancelled) {
      return { success: false, cancelled: true };
    }
    console.error("[purchases] acquisto fallito:", e);
    return { success: false, error: e?.message || "Errore sconosciuto" };
  }
}

/**
 * Ripristina acquisti precedenti (bottone "Ripristina acquisti", tipicamente
 * richiesto dalle policy Google/Apple per acquisti non consumabili).
 */
export async function restorePurchases() {
  await initPurchases();
  if (!configured) return false;
  try {
    const { customerInfo } = await Purchases.restorePurchases();
    return applyEntitlement(customerInfo);
  } catch (e) {
    console.error("[purchases] ripristino fallito:", e);
    return false;
  }
}
