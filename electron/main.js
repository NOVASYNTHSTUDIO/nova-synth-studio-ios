/**
 * NOVA Synth Studio — Electron main process (desktop Windows).
 *
 * Carica il build statico di Vite (dist/, prodotto da `npm run build`) SENZA
 * toccare la pipeline web/Android esistente: index.html referenzia gli asset
 * con path ASSOLUTI (/assets/...), che via file:// punterebbero alla radice
 * del filesystem — quindi dist/ viene servita da uno scheme custom app://
 * gestito in-process (protocol.handle), nessun server HTTP locale.
 *
 * Il service worker PWA non si registra sotto app:// (nessun privilegio
 * allowServiceWorkers): la .catch() già presente in main.jsx assorbe il
 * fallimento — desiderabile su desktop, niente cache Workbox da invalidare.
 */
const { app, BrowserWindow, protocol, net, shell } = require("electron");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const DIST = path.join(__dirname, "..", "dist");

protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

// App musicale: l'AudioContext non deve aspettare un gesto utente
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");

function createWindow() {
  const win = new BrowserWindow({
    // Layout mobile-portrait (max-width 480px): finestra stretta e alta
    width: 480,
    height: 900,
    minWidth: 380,
    minHeight: 640,
    backgroundColor: "#111114",
    autoHideMenuBar: true,
    title: "NOVA Synth Studio",
    icon: path.join(__dirname, "icon.png"),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Link esterni (es. PDF della guida) nel browser di sistema
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });

  win.loadURL("app://nova/");
}

app.whenReady().then(() => {
  protocol.handle("app", (request) => {
    const { pathname } = new URL(request.url);
    let rel = decodeURIComponent(pathname);
    if (rel === "/" || rel === "") rel = "/index.html";
    const file = path.normalize(path.join(DIST, rel));
    // Guardia anti path-traversal: mai uscire da dist/
    if (!file.startsWith(DIST)) return new Response("Forbidden", { status: 403 });
    return net.fetch(pathToFileURL(file).toString());
  });

  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
