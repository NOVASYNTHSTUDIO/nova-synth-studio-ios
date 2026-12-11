/**
 * cdp.mjs — Console del WebView release via Chrome DevTools Protocol.
 *
 * I console.log del WebView release NON vanno in logcat: questo script fa il
 * port-forward ADB e si aggancia al WebSocket CDP dell'app per stamparli.
 *
 * Prerequisiti:
 *   - "webContentsDebuggingEnabled": true in capacitor.config.json
 *     (flag TEMPORANEO di debug: rimuovere a fine sessione)
 *   - app NOVA aperta sul device
 *
 * Uso:
 *   node cdp.mjs          → stampa solo i log che iniziano con [KEYTIMING]
 *   node cdp.mjs --all    → stampa tutta la console
 *   Ctrl+C per uscire.
 *
 * Come funziona: il WebView espone CDP su un socket unix astratto
 * webview_devtools_remote_<pid> (pid dell'app, cambia a ogni riavvio) —
 * si scopre con pidof, si inoltra su tcp:9222, si legge /json per il
 * WebSocket della pagina, e Runtime.enable fa anche il replay del buffer
 * console già accumulato.
 */

import { execFileSync } from "node:child_process";

const ADB    = "D:\\ANDROIDSTUDIO_CHRISTIANBROGI\\platform-tools\\adb.exe";
const SERIAL = "5TNVKZIBZHGMJ7L7";
const APP_ID = "com.vibraniam.novasynth";
const PORT   = 9222;
const ALL    = process.argv.includes("--all");
const FILTER = "[LIVETIMING]";

const adb = (...args) =>
  execFileSync(ADB, ["-s", SERIAL, ...args], { encoding: "utf8" }).trim();

// ── 1. Socket devtools dell'app: webview_devtools_remote_<pid> ──────────────
let pid = "";
try { pid = adb("shell", "pidof", APP_ID); } catch (_) {}
let socket;
if (pid) {
  socket = `webview_devtools_remote_${pid}`;
} else {
  // Fallback: primo socket webview trovato in /proc/net/unix
  const unix = adb("shell", "cat", "/proc/net/unix");
  const m = unix.match(/@(webview_devtools_remote_\d+)/);
  if (!m) {
    console.error(`[cdp] nessun socket devtools trovato: l'app è aperta sul device?`);
    console.error(`[cdp] (e la build installata ha webContentsDebuggingEnabled: true?)`);
    process.exit(1);
  }
  socket = m[1];
}

adb("forward", `tcp:${PORT}`, `localabstract:${socket}`);
console.log(`[cdp] forward tcp:${PORT} → ${socket}`);

// ── 2. Lista target e aggancio alla pagina dell'app ─────────────────────────
const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
const page = targets.find(t => t.type === "page") ?? targets[0];
if (!page?.webSocketDebuggerUrl) {
  console.error("[cdp] nessuna pagina agganciabile. Target:", JSON.stringify(targets, null, 2));
  process.exit(1);
}
console.log(`[cdp] target: "${page.title}" — ${page.url}`);

const ws = new WebSocket(page.webSocketDebuggerUrl);
let msgId = 0;
let bundleCheckId = null;
const send = (method, params = {}) => {
  ws.send(JSON.stringify({ id: ++msgId, method, params }));
  return msgId;
};

const fmtArg = (a) =>
  a.value !== undefined ? String(a.value)
  : a.unserializableValue ?? a.description ?? `[${a.type}]`;

const fmtTime = (ts) => {
  const d = new Date(ts);
  return d.toLocaleTimeString("it-IT", { hour12: false }) +
    "." + String(d.getMilliseconds()).padStart(3, "0");
};

ws.onopen = () => {
  send("Runtime.enable"); // replay del buffer console già accumulato
  // Verifica anti-trappola service worker: quale bundle sta girando davvero
  bundleCheckId = send("Runtime.evaluate", {
    expression: `[...document.scripts].map(s => s.src.split("/").pop()).filter(Boolean).join(", ")`,
    returnByValue: true,
  });
  console.log(`[cdp] connesso — in ascolto${ALL ? " (tutta la console)" : ` (solo ${FILTER})`}. Ctrl+C per uscire.\n`);
};

ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);

  if (msg.id === bundleCheckId) {
    console.log(`[cdp] bundle in esecuzione: ${msg.result?.result?.value ?? "?"} (se non è l'ultimo buildato: chiudi e riapri l'app, è il service worker che serve la cache vecchia)\n`);
    return;
  }

  if (msg.method === "Runtime.consoleAPICalled") {
    const { type, args, timestamp } = msg.params;
    const text = args.map(fmtArg).join(" ");
    if (!ALL && !text.startsWith(FILTER)) return;
    console.log(`[${fmtTime(timestamp)}] ${type.toUpperCase().padEnd(5)} ${text}`);
  } else if (msg.method === "Runtime.exceptionThrown") {
    const d = msg.params.exceptionDetails;
    console.log(`[${fmtTime(msg.params.timestamp)}] EXC   ${d?.exception?.description ?? d?.text ?? "?"}`);
  }
};

ws.onclose = () => { console.log("[cdp] connessione chiusa (app chiusa o riavviata — rilancia lo script)"); process.exit(0); };
ws.onerror  = (e) => { console.error("[cdp] errore WebSocket:", e?.message ?? e); };
