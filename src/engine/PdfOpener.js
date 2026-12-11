/**
 * NOVA — PdfOpener.js
 * Wrapper JS per il plugin nativo custom "PdfOpener" (Android, vedi
 * android/.../PdfOpenerPlugin.java): copia un PDF bundlato negli asset
 * nella cache dell'app e lo apre con Intent.ACTION_VIEW, così l'app PDF
 * di sistema del telefono lo gestisce — indipendente dalla WebView.
 *
 * Fallback web (dev/preview nel browser): il browser sa renderizzare i
 * PDF nativamente, quindi window.open sull'asset same-origin funziona.
 */
import { registerPlugin } from "@capacitor/core";

const PdfOpener = registerPlugin("PdfOpener", {
  web: () => ({
    async open({ asset }) {
      window.open(`/${asset}`, "_blank", "noopener,noreferrer");
    },
  }),
});

export default PdfOpener;
