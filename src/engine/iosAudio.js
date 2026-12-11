/**
 * NOVA — iosAudio.js
 * iPhone/iPad (WKWebView): per default l'audio Web Audio è ZITTO se l'interruttore
 * laterale "silenzioso" è attivo, perché la sessione audio è di tipo "ambient".
 * Con navigator.audioSession.type = "playback" (iOS 16.4+) l'audio esce comunque,
 * come in una vera app musicale. Su Android/desktop è un no-op.
 * NOTA: il registratore con microfono potrebbe richiedere "play-and-record":
 * da verificare su dispositivo reale.
 */
export function setupIOSAudioSession(ctx) {
  // iOS porta il contesto in "interrupted" (chiamata, Siri, app in background):
  // al prossimo tocco lo si riattiva.
  try {
    if (ctx && typeof document !== "undefined") {
      const wake = () => { if (ctx.state !== "running" && ctx.state !== "closed") ctx.resume().catch(() => {}); };
      document.addEventListener("pointerdown", wake, { passive: true });
      document.addEventListener("visibilitychange", () => { if (!document.hidden) wake(); });
    }
  } catch (e) { /* no-op */ }
  try {
    if (typeof navigator !== "undefined" && navigator.audioSession) {
      navigator.audioSession.type = "playback";
    }
  } catch (e) {
    console.warn("[iosAudio] audioSession non impostabile:", e);
  }
}
