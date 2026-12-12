/**
 * Prepara il "kit sito": una sezione HTML da incollare nella landing page di
 * NOVA Synth Studio iOS + la cartella nova-ios-music/ con MP3, progetti e MIDI.
 *   node demo/site/build-site-kit.mjs <cartella-uscita>
 * La cartella nova-ios-music/ va copiata nella radice del sito (accanto a index.html),
 * NON dentro public/app/.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { join } from "node:path";

const DEMO = new URL("..", import.meta.url).pathname;
const out = process.argv[2] ?? "/tmp/site-kit";
const dir = join(out, "nova-ios-music");
mkdirSync(dir, { recursive: true });
const BY = "Elaborazioni di CHRISTIAN BROGI con VIBRANIAM NOVA SYNTH";
const TRACKS = [
  { file: "NOVA_Demo_Prima_Luce_1min", title: "Prima Luce", tag: "Original · 1 min", credit: "Musica originale di Christian Brogi con Vibraniam NOVA Synth" },
  { file: "NOVA_Demo_Andalusian_Drift_v3", title: "Andalusian Drift", tag: "Original", credit: "Musica originale di Christian Brogi con Vibraniam NOVA Synth" },
  { file: "NOVA_Demo_Orizzonte_5min", title: "Orizzonte", tag: "Original · 5 min", credit: "Musica originale di Christian Brogi con Vibraniam NOVA Synth" },
  { file: "NOVA_Demo_Il_Viaggio_10min", title: "Il Viaggio (suite)", tag: "Original · 10 min", credit: "Musica originale di Christian Brogi con Vibraniam NOVA Synth" },
  { file: "NOVA_Bach_Aria_BWV1068_v2", title: "Aria (BWV 1068)", tag: "J. S. Bach", credit: `J. S. Bach, Aria dalla Suite n. 3 BWV 1068 (pubblico dominio). ${BY}. Note: Mutopia Project, CC BY-SA 3.0.` },
  { file: "NOVA_Albinoni_Adagio_Op9n2_v2", title: "Adagio, Op. 9 n. 2", tag: "T. Albinoni", credit: `Tomaso Albinoni, Adagio dal Concerto Op. 9 n. 2 (pubblico dominio). ${BY}.` },
  { file: "NOVA_Mozart_Lacrimosa_v2", title: "Lacrimosa (Requiem K. 626)", tag: "W. A. Mozart", credit: `W. A. Mozart / F. X. Süssmayr, Lacrimosa dal Requiem K. 626 (pubblico dominio). ${BY}.` },
  { file: "NOVA_Beethoven_Inno_alla_gioia_v2", title: "Inno alla gioia", tag: "L. van Beethoven", credit: `L. van Beethoven, Inno alla gioia dalla Sinfonia n. 9 (pubblico dominio). ${BY}.` },
  { file: "NOVA_Stile_Epico_La_Ruota_del_Destino", title: "La Ruota del Destino", tag: "Original", credit: "Brano originale di Christian Brogi con Vibraniam NOVA Synth, ispirato allo stile corale epico del Novecento." },
  { file: "NOVA_Stile_Neon_Pioggia_su_Neon_City", title: "Pioggia su Neon City", tag: "Original", credit: "Brano originale di Christian Brogi con Vibraniam NOVA Synth, ispirato alle colonne sonore elettroniche anni '80." },
];
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const items = [];
for (const t of TRACKS) {
  const mp3 = join(DEMO, t.file + ".mp3");
  if (!existsSync(mp3)) { console.log("manca, salto:", t.file); continue; }
  for (const ext of [".mp3", ".nova-project.json", ".mid"]) copyFileSync(join(DEMO, t.file + ext), join(dir, t.file + ext));
  const check = JSON.parse(readFileSync(join(DEMO, t.file + ".check.json"), "utf8"));
  const mb = (statSync(mp3).size / 1048576).toFixed(1);
  items.push(`  <li class="nm-track">
    <div class="nm-head"><b>${esc(t.title)}</b><span>${esc(t.tag)} · ${mmss(check.seconds)}</span></div>
    <audio controls preload="none" src="nova-ios-music/${t.file}.mp3"></audio>
    <div class="nm-dl">
      <a href="nova-ios-music/${t.file}.mp3" download>MP3 (${mb} MB)</a>
      <a href="nova-ios-music/${t.file}.nova-project.json" download>Progetto NOVA (sequenze + suoni)</a>
      <a href="nova-ios-music/${t.file}.mid" download>MIDI</a>
    </div>
    <p class="nm-credit">${esc(t.credit)}</p>
  </li>`);
}
const html = `<!-- ===== NOVA SYNTH STUDIO iOS - MUSICA E PROGETTI (generato da demo/site/build-site-kit.mjs) ===== -->
<style>
#nova-music{max-width:800px;margin:34px auto 25px;padding:0 12px;box-sizing:border-box;text-align:left}
#nova-music h2{text-align:center;letter-spacing:2px;margin:0 0 6px}
#nova-music .nm-intro{text-align:center;font-size:.85rem;color:#55555b;line-height:1.5;margin:0 0 18px}
#nova-music ul{list-style:none;margin:0;padding:0;display:grid;gap:14px}
#nova-music .nm-track{border:1px solid rgba(0,0,0,.1);border-radius:16px;padding:14px 16px;background:#fff;box-shadow:0 6px 18px rgba(0,0,0,.06)}
#nova-music .nm-head{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:baseline}
#nova-music .nm-head span{font-size:.72rem;font-weight:700;letter-spacing:1.5px;color:var(--accent,#d9608f);text-transform:uppercase}
#nova-music audio{width:100%;margin:10px 0 6px}
#nova-music .nm-dl{display:flex;gap:8px;flex-wrap:wrap}
#nova-music .nm-dl a{font-size:.75rem;font-weight:700;padding:6px 12px;border-radius:980px;border:1px solid rgba(0,0,0,.15);text-decoration:none;color:#1d1d1f}
#nova-music .nm-credit{margin:8px 0 0;font-size:.7rem;color:#7a7a82;line-height:1.45}
#nova-music .nm-how{font-size:.75rem;color:#55555b;line-height:1.55;margin-top:16px}
</style>
<section id="nova-music">
  <h2>MUSICA FATTA CON NOVA SYNTH STUDIO</h2>
  <p class="nm-intro">Ogni brano è suonato e registrato dal motore audio dell'app, senza altri strumenti.<br>Scarica il progetto e aprilo nell'app: ritrovi sequenze, batteria, suoni e song.</p>
  <ul>
${items.join("\n")}
  </ul>
  <p class="nm-how"><b>Come aprire un progetto:</b> salva il file <i>.nova-project.json</i> sul telefono → NOVA Synth Studio → SEQ → PROGETTI → IMPORTA FILE → CARICA → ▶. Per gli accordi più grandi scegli la modalità <b>PRO</b> in alto. I suoni (preset) sono incorporati in ogni progetto.</p>
</section>
<!-- ===== FINE MUSICA E PROGETTI ===== -->
`;
writeFileSync(join(out, "nova-ios-music-snippet.html"), html);
writeFileSync(join(out, "anteprima.html"), `<!DOCTYPE html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>NOVA Synth Studio iOS - Musica</title></head><body style="font-family:-apple-system,system-ui,sans-serif;background:#f5f5f7;color:#1d1d1f">${html}</body></html>`);
console.log("kit pronto in", out, "brani:", items.length);
