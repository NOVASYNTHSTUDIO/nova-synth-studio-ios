/**
 * NOVA preset lab — rende OFFLINE i preset con il motore vero dell'app
 * (Chromium headless + Web Audio) e ne misura picco, RMS e immagine stereo.
 *
 *   cd nova-synth-studio-ios
 *   node tools/preset-lab/run.mjs "NOME PRESET" ["ALTRO PRESET" ...]   [--wav cartella]
 *   node tools/preset-lab/run.mjs --all-new   (tutti i preset di SynthPresetsNova2.js)
 *
 * Serve Playwright (preinstallato nell'ambiente cloud) e python3 per il server statico.
 */
import { spawn } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const PORT = 8765 + Math.floor(Math.random() * 500);
const args = process.argv.slice(2);
let wavDir = null;
const wi = args.indexOf("--wav");
if (wi >= 0) { wavDir = args[wi + 1]; args.splice(wi, 2); }

// Frasi di prova per ruolo (midi, t, dur)
const chord = (ns, t, dur, vel = 0.8) => ns.map(midi => ({ midi, t, dur, vel }));
export const TESTS = {
  pad:    [...chord([45, 52, 57, 60, 64], 0, 5), ...chord([41, 48, 57, 60, 65], 5.5, 5)],
  big:    [...chord([33, 45, 52, 57, 60, 64, 69, 72, 76], 0, 6), ...chord([29, 41, 48, 57, 60, 65, 69, 72, 77], 6.5, 5)],
  lead:   [[69,0,0.6],[72,0.6,0.6],[76,1.2,1.2],[74,2.4,0.6],[72,3.0,0.6],[71,3.6,1.6],[69,5.2,2.0]].map(([midi,t,dur]) => ({ midi, t, dur, vel: 0.85 })),
  bass:   [[33,0,0.9],[33,1,0.4],[40,1.5,0.4],[36,2,1.4],[31,3.5,0.9],[28,4.5,1.5],[33,6.2,2]].map(([midi,t,dur]) => ({ midi, t, dur, vel: 0.9 })),
  hit:    [[33,0,0.5],[33,1.2,0.5],[40,2.4,0.5],[28,3.6,0.5],[33,4.2,0.3],[33,4.5,0.3],[33,4.8,2]].map(([midi,t,dur]) => ({ midi, t, dur, vel: 1.0 })),
  // 30 note (A0..A6 circa, accordo di LA minore aperto): caso limite "orchestra"
  tutti30: chord([21,28,33,36,40,45,48,52,57,60,64,69,72,76,81,84,88,93, 24,31,38,43,47,50,55,59,62,67,71,74], 0, 6, 0.8),
  stab:   [...chord([45,52,57,60,64,69], 0, 0.35, 1.0), ...chord([41,48,53,57,60,65], 0.75, 0.35, 1.0), ...chord([43,50,55,59,62,67], 1.5, 1.2, 1.0)],
  one:    [{ midi: 57, t: 0, dur: 4, vel: 0.8 }],
  three:  chord([57, 60, 64], 0, 4),
  guitar: [...chord([40, 47, 52, 56, 59, 64], 0, 2.2, 0.9), ...chord([45, 52, 57, 61, 64], 2.6, 2.2, 0.9), { midi: 76, t: 5.2, dur: 4.5, vel: 0.95 }],
};

const server = spawn("python3", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1"], { cwd: ROOT, stdio: "ignore" });
await new Promise(r => setTimeout(r, 800));
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  page.on("pageerror", e => console.error("pageerror:", e.message));
  await page.goto(`http://127.0.0.1:${PORT}/tools/preset-lab/render.html`);
  await page.waitForFunction(() => window.ready === true, null, { timeout: 20000 });
  let jobs = args;
  if (args[0] === "--all-new") {
    const mod = await import(join(ROOT, "src/engine/SynthPresetsNova2.js"));
    jobs = mod.NOVA2_PRESETS.map(p => `${p.name}::${mod.NOVA2_TEST_ROLE[p.name] ?? "pad"}`);
  }
  if (wavDir) mkdirSync(wavDir, { recursive: true });
  // --calibrate: cerca il volume che porta il picco della frase di prova al
  // bersaglio del ruolo. Il livello cresce circa col QUADRATO di "volume"
  // (entra sia nell'inviluppo di ogni voce sia nel masterGain).
  if (process.env.CALIBRATE) {
    const TARGET = { pad: -5, big: -3, tutti30: -3, lead: -5, guitar: -4, bass: -4, hit: -3, stab: -4 };
    const MIXK = ["osc1Mix", "osc2Mix", "osc3Mix", "subMix", "noiseMix"];
    const mod = await import(join(ROOT, "src/engine/SynthPresetsNova2.js"));
    const only = process.env.CALIBRATE === "1" ? null : process.env.CALIBRATE.split(",");
    const out = {};
    for (const p of mod.NOVA2_PRESETS) {
      if (only && !only.includes(p.name)) continue;
      const role = mod.NOVA2_TEST_ROLE[p.name] ?? "pad";
      const notes = TESTS[role]; const end = Math.max(...notes.map(n => n.t + n.dur));
      const maxMix = Math.max(...MIXK.map(k => p[k] ?? 0));
      let vol = p.volume, k = 1, pk = 0;
      for (let it = 0; it < 6; it++) {
        const over = { volume: vol };
        for (const m of MIXK) if (p[m]) over[m] = p[m] * k;
        const r = await page.evaluate(([n, ns, s, o]) => window.renderPreset(n, ns, s, 44100, o), [p.name, notes, end + 5, over]);
        pk = 20 * Math.log10(r.peak);
        const err = TARGET[role] - pk;
        if (Math.abs(err) < 0.5) break;
        const newVol = Math.min(0.9, vol * Math.pow(10, err / 40));
        const leftDb = err - 40 * Math.log10(newVol / vol); // quanto manca dopo il volume
        vol = newVol;
        if (Math.abs(leftDb) > 0.3) k = Math.min(1 / maxMix, k * Math.pow(10, leftDb / 20));
      }
      out[p.name] = { volume: +vol.toFixed(2), mixScale: +k.toFixed(2), peak: +pk.toFixed(1) };
      console.log(`${p.name.padEnd(26)} ${role.padEnd(7)} volume ${vol.toFixed(2)}  mix x${k.toFixed(2)}  picco ${pk.toFixed(1)} dBFS`);
    }
    writeFileSync("/tmp/nova2-calib.json", JSON.stringify(out, null, 1));
    jobs = [];
  }
  for (const job of jobs) {
    const [name, role = "pad", overJson] = job.split("::");
    const over = overJson ? JSON.parse(overJson) : null;
    const notes = TESTS[role];
    const end = Math.max(...notes.map(n => n.t + n.dur));
    const r = await page.evaluate(([n, ns, s, o]) => window.renderPreset(n, ns, s, 44100, o), [name, notes, end + 5, over]);
    const db = v => (20 * Math.log10(v || 1e-9)).toFixed(1);
    const flag = r.nan ? "NaN!" : r.peak > 1 ? "CLIP" : r.peak > 0.89 ? "alto" : "ok";
    console.log(`${name.padEnd(26)} ${role.padEnd(6)}${overJson ? " " + overJson : ""} picco ${db(r.peak).padStart(6)} dBFS  rms ${db(r.rms).padStart(6)}  corrLR ${r.corr.toFixed(2)}  side/mid ${r.sideRatio.toFixed(2)}  ${flag}`);
    if (wavDir) {
      const pcm = Buffer.from(r.pcm, "base64");
      const h = Buffer.alloc(44);
      h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVE", 8);
      h.write("fmt ", 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22);
      h.writeUInt32LE(r.sr, 24); h.writeUInt32LE(r.sr * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34);
      h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
      writeFileSync(join(wavDir, name.replace(/[^A-Z0-9]+/gi, "_") + ".wav"), Buffer.concat([h, pcm]));
    }
  }
} finally {
  await browser.close();
  server.kill();
}
