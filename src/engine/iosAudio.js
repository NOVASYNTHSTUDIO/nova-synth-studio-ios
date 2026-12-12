/**
 * NOVA — iosAudio.js
 * iPhone/iPad (WKWebView): per default l'audio Web Audio è ZITTO se l'interruttore
 * laterale "silenzioso" è attivo, perché la sessione audio è di tipo "ambient".
 * Con navigator.audioSession.type = "playback" (iOS 16.4+) l'audio esce comunque,
 * come in una vera app musicale. Su Android/desktop è un no-op.
 * Doppia protezione: AppDelegate.swift imposta anche la categoria nativa
 * AVAudioSession .playback all'avvio dell'app.
 * NOTA: il registratore con microfono potrebbe richiedere "play-and-record":
 * da verificare su dispositivo reale.
 */
function setPlaybackSession() {
  try {
    if (typeof navigator !== "undefined" && navigator.audioSession &&
        navigator.audioSession.type !== "playback") {
      navigator.audioSession.type = "playback";
    }
  } catch (e) {
    console.warn("[iosAudio] audioSession non impostabile:", e);
  }
}

// FIX: il tipo di sessione va impostato PRIMA che nasca l'AudioContext.
// Prima veniva impostato solo dopo la sua creazione (AudioEngine.init),
// quando WebKit aveva già attivato la sessione "ambient": il primo suono
// poteva restare muto con l'interruttore silenzioso attivo. Il modulo viene
// importato da AudioEngine.js, quindi questo gira al caricamento dell'app.
setPlaybackSession();

export function setupIOSAudioSession(ctx) {
  setPlaybackSession();
  // iOS porta il contesto in "interrupted"/"suspended" (chiamata, Siri, app in
  // background, primo tocco): al prossimo gesto lo si riattiva. WebKit
  // considera "gesto utente" touchend/click, non sempre pointerdown: li
  // ascoltiamo tutti (resume() su un contesto già attivo non fa nulla).
  try {
    if (ctx && typeof document !== "undefined") {
      const wake = () => { if (ctx.state !== "running" && ctx.state !== "closed") ctx.resume().catch(() => {}); };
      for (const ev of ["pointerdown", "touchend", "click", "keydown"]) {
        document.addEventListener(ev, wake, { passive: true, capture: true });
      }
      document.addEventListener("visibilitychange", () => { if (!document.hidden) wake(); });
      ctx.addEventListener?.("statechange", () => { if (ctx.state === "interrupted") setPlaybackSession(); });
    }
  } catch (e) { /* no-op */ }
}
