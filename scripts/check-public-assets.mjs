// Guardiano pre-build: public/ viene copiato as-is in dist/ e da lì negli
// asset Android/Capacitor — un file .exe finito qui per errore (es. un
// installer Electron trascinato nella cartella sbagliata) viene impacchettato
// di peso nell'APK/AAB. Vedi versionCode 53: 125MB di installer Windows
// dentro un'app mobile. Blocca la build finché non viene rimosso.
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const PUBLIC_DIR = new URL("../public", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const BANNED_EXT = [".exe", ".msi", ".dmg", ".app"];

function findBanned(dir) {
  const hits = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      hits.push(...findBanned(full));
    } else if (BANNED_EXT.some(ext => entry.toLowerCase().endsWith(ext))) {
      hits.push(full);
    }
  }
  return hits;
}

const hits = findBanned(PUBLIC_DIR);
if (hits.length > 0) {
  console.error("\n✖ Build bloccata: trovati eseguibili/installer dentro public/:\n");
  for (const f of hits) console.error("  " + f);
  console.error("\npublic/ finisce impacchettato in dist/ e negli asset Android/Capacitor:");
  console.error("questi file non devono starci. Spostali altrove e rilancia la build.\n");
  process.exit(1);
}
