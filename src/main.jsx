/**
 * NOVA — main.jsx
 * Entry point React. Montato da index.html.
 */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";

// Registra Service Worker (PWA) in produzione
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(console.warn);
  });
}

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>
);

/* ============================================================
   FILE DA CREARE CON CLAUDE CODE (non servono qui):

   public/manifest.json:
   {
     "name": "NOVA Synth",
     "short_name": "NOVA",
     "description": "Virtual Synthesizer by Christian Brogi",
     "start_url": "/",
     "display": "standalone",
     "background_color": "#111114",
     "theme_color": "#111114",
     "orientation": "portrait",
     "icons": [
       { "src": "/icons/icon-192.png", "sizes": "192x192", "type": "image/png" },
       { "src": "/icons/icon-512.png", "sizes": "512x512", "type": "image/png" }
     ]
   }

   public/sw.js  (service worker base):
   const CACHE = "nova-v1";
   const ASSETS = ["/", "/src/main.jsx"];
   self.addEventListener("install", e =>
     e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)))
   );
   self.addEventListener("fetch", e =>
     e.respondWith(caches.match(e.request).then(r => r || fetch(e.request)))
   );

   package.json  (Vite + React):
   {
     "name": "nova-synth",
     "version": "1.0.0",
     "scripts": {
       "dev": "vite",
       "build": "vite build",
       "preview": "vite preview"
     },
     "dependencies": { "react": "^18.3.0", "react-dom": "^18.3.0" },
     "devDependencies": {
       "vite": "^5.4.0",
       "@vitejs/plugin-react": "^4.3.0",
       "vite-plugin-pwa": "^0.20.0"
     }
   }

   STRUTTURA FINALE CARTELLE:
   nova-app/
   ├── index.html
   ├── package.json
   ├── vite.config.js
   ├── public/
   │   ├── manifest.json
   │   ├── sw.js
   │   └── icons/
   │       ├── icon-192.png
   │       └── icon-512.png
   └── src/
       ├── main.jsx          ← questo file
       ├── App.jsx
       ├── components/
       │   └── Knob.jsx
       ├── engine/
       │   ├── AudioEngine.js
       │   ├── SynthEngine.js
       │   ├── SynthEffects.js
       │   ├── SynthPresets.js
       │   ├── DrumEngine.js
       │   ├── Sequencer.js
       │   ├── MultiTrackRecorder.js
       │   └── Exporter.js
       ├── midi/
       │   ├── MidiController.js
       │   └── KeyboardMap.js
       └── panels/
           ├── SynthPanel.jsx
           ├── DrumPanel.jsx
           ├── SequencerPanel.jsx
           └── RecorderPanel.jsx
============================================================ */
