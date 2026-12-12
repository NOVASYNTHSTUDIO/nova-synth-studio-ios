// Uso: node demo/render/render.mjs <progetto.nova-project.json> <uscita.mp3>
// Avvia vite, apre il banco in Chromium headless, registra in tempo reale,
// salva WAV -> MP3 (ffmpeg) e un report JSON con picchi/clipping.
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { createServer } from "vite";
import { readFileSync, writeFileSync, openSync, writeSync, closeSync } from "node:fs";
import { execFileSync } from "node:child_process";

const [projPath, outMp3, level = "PRO"] = process.argv.slice(2);
const project = JSON.parse(readFileSync(projPath, "utf8"));
const PORT = 5200 + Math.floor(Math.random() * 700);
const server = await createServer({ server: { port: PORT, strictPort: true, hmr: false, watch: { ignored: ["**/*"] } }, logLevel: "error" });
await server.listen();
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
const raw = outMp3.replace(/\.mp3$/, ".raw");
const fd = openSync(raw, "w");
let bytes = 0;
await page.exposeFunction("novaChunk", (b) => { const buf = Buffer.from(b, "base64"); writeSync(fd, buf); bytes += buf.length; });
page.on("console", (m) => { if (m.type() === "error") console.log("[page]", m.text()); });
await page.goto(`http://localhost:${PORT}/demo/render/index.html`);
await page.waitForFunction(() => window.novaReady === true);
const t0 = Date.now();
const stats = await page.evaluate(([p, l]) => window.renderProject(p, { level: l }), [project, level]);
closeSync(fd);
await browser.close(); await server.close();
const sr = stats.sampleRate;
// Solo guadagno lineare (nessuna compressione): porta il picco a -1 dBFS se la registrazione è più bassa.
const makeup = Math.max(1, 0.891 / Math.max(stats.postPeak, 1e-6));
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "s16le", "-ar", String(sr), "-ac", "2", "-i", raw,
  "-af", `silenceremove=start_periods=1:start_threshold=-70dB,volume=${makeup.toFixed(4)}`, "-codec:a", "libmp3lame", "-b:a", "256k", outMp3]);
const vol = execFileSync("ffmpeg", ["-hide_banner", "-f", "s16le", "-ar", String(sr), "-ac", "2", "-i", raw, "-af", "volumedetect,ebur128=peak=true", "-f", "null", "-"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).toString();
const report = { project: project.name, level, wallSeconds: Math.round((Date.now() - t0) / 1000), audioSeconds: Math.round(bytes / 4 / sr),
  prePeak_dBFS: +(20 * Math.log10(stats.prePeak || 1e-9)).toFixed(2), preLimiterSamplesAtFullScale: stats.preOver,
  outPeak_dBFS: +(20 * Math.log10(stats.postPeak || 1e-9)).toFixed(2), outSamplesAtFullScale: stats.postOver, makeupGain_dB: +(20 * Math.log10(makeup)).toFixed(2), perSecondPeak: stats.perSec, prePerSecondPeak: stats.prePerSec };
writeFileSync(outMp3.replace(/\.mp3$/, ".render-report.json"), JSON.stringify(report));
console.log(JSON.stringify({ ...report, perSecondPeak: undefined, prePerSecondPeak: undefined }));
