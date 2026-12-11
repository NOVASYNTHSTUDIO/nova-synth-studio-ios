export const PERFORMANCE_LEVELS = {
  ECO: {
    name: "ECO",
    description: "Realtime con compromessi (hardware lento) — per il risultato finale usa Export/Bounce WAV",
    // REFERENCE NON ridotti (gli stessi di STANDARD): la RIDUZIONE 50% della
    // polifonia/pool avviene in getEffectiveLimits() tramite i fattori sotto —
    // è la regola di hardening "riduzione ESCLUSIVA di ECO/low-end". Effettivi:
    //   maxVoices = 8 × 0.5 = 4   (polifonia attiva)
    //   poolSize  = 24 × 0.5 = 12 (4 attive + 8 code di release)
    // STANDARD e PRO hanno fattori 1.0 → mai toccati.
    maxVoices: 8,
    polyphonyFactor: 0.5,
    poolSize: 24,
    poolFactor: 0.5,
    sampleRate: 22050,
    bufferSize: 4096,
    // "phaser"/"shimmer"/"granular"/"reverb" sono lette da
    // AudioEngine._applyEffectBypasses (bypass gain-only, mai connect/
    // disconnect — vedi SynthEffects.set*Bypassed). "reverb" è stato aggiunto:
    // il reverb è il percorso wet più costoso della catena (4 comb + 2 allpass
    // + limiter) e in ECO va spento davvero, non solo in configurazione.
    disableEffects: ["shimmer", "granular", "reverb", "phaser"],
    // Tetto del pool di voci per timbro in DrumEngine (letto dal suo
    // costruttore e da setPerformanceLevel). Limita solo la CRESCITA del pool:
    // dopo il passaggio di freeAt al clock audio i pattern reali si assestano
    // su 1-2 voci, quindi qui e' una rete di sicurezza per le raffiche, non
    // una riduzione che si senta nell'uso normale.
    drumPoolVoices: 3,
    oscFXEnabled: false,
    wavetableEnabled: false,
  },
  STANDARD: {
    name: "STANDARD",
    description: "Realtime pulito su hardware medio — pool 24 voci, FX completi",
    maxVoices: 8,
    polyphonyFactor: 1,
    // 24 slot = 8 polifonia attiva + 16 code di release: accordi pieni e
    // sequenze dense restano puliti senza eccedere la RAM dei midrange.
    poolSize: 24,
    poolFactor: 1,
    sampleRate: 44100,
    bufferSize: 2048,
    // Granular Freeze reso realmente udibile dal fix di calibrazione
    // (versionCode 36-37, vedi GRANULAR_FREEZE_ANALYSIS.md): non va più
    // disattivato di default sul livello intermedio, solo su ECO.
    disableEffects: [],
    drumPoolVoices: 6,
    oscFXEnabled: true,
    wavetableEnabled: true,
  },
  PRO: {
    name: "PRO",
    description: "Realtime pieno (30+ note) su hardware moderno — massima qualità",
    // 32 voci attive simultanee: polifonia piena su hardware potente (accordi
    // larghi + note live sopra sequenze dense, fino a 30+ note senza furto).
    // Il pool da 64 slot lascia altre 32 code di release che non consumano
    // polifonia — vedi poolSize sotto.
    maxVoices: 32,
    // Pool esteso (top della gamma 32-64 richiesta): 64 slot costruiti una
    // volta in warmUp(). Ogni slot è ~21 nodi già esistenti riusati per ogni
    // nota — il costo è RAM/avvio, mai il momento in cui si suona.
    polyphonyFactor: 1,
    poolSize: 64,
    poolFactor: 1,
    sampleRate: 44100,
    bufferSize: 512,
    disableEffects: [],
    drumPoolVoices: 6,
    oscFXEnabled: true,
    wavetableEnabled: true,
  }
};

// `navigator.deviceMemory` non e' continuo: la spec lo arrotonda alla potenza
// di 2 piu' vicina e lo satura a 8, quindi gli unici valori osservabili sono
// 0.25 / 0.5 / 1 / 2 / 4 / 8. Le soglie precedenti (`>= 6` e `>= 3`) sembravano
// granulari ma valevano in realta' `=== 8` e `>= 4`: qui sono riscritte sui
// valori che esistono davvero.
//
// Il conteggio dei core, da solo, non dice quasi nulla su Android: un
// entry-level monta 8 Cortex-A53 lenti, un flagship 8 core di cui 4 veloci.
// E' il motivo per cui un Oppo A77 (Helio G35 octa-core, 4 GB) finiva in
// STANDARD e non riceveva alcuna riduzione. Con i soli core e RAM quella classe
// non e' separabile da un buon midrange, quindi il bucket ambiguo — meno di
// 8 GB riportati — viene classificato ECO DI PROPOSITO: sbagliare verso
// STANDARD produce crepitio, sbagliare verso ECO toglie tre effetti, e
// l'utente puo' sempre risalire dal selettore PERFORMANCE (la scelta salvata
// vince sull'euristica, v. getActivePerformanceLevel).
//
// Resta un'euristica: la sostituzione vera e' misurare i dropout a runtime
// invece di indovinare la classe del device all'avvio.
export function detectPerformanceLevel() {
  const cores  = navigator.hardwareConcurrency || 2;
  const memory = navigator.deviceMemory || 2;   // 0.25|0.5|1|2|4|8, mai altro
  if (memory >= 8 && cores >= 8) return "PRO";
  if (memory >= 8)               return "STANDARD";
  return "ECO";
}

export function getSavedPerformanceLevel() {
  return localStorage.getItem("nova_performance_mode") || null;
}

export function savePerformanceLevel(level) {
  localStorage.setItem("nova_performance_mode", level);
}

export function getActivePerformanceLevel() {
  return getSavedPerformanceLevel() || detectPerformanceLevel();
}

// REGOLA DI HARDENING: la riduzione 50% di polifonia/pool è ESCLUSIVA del
// livello ECO (che è anche quello dei device low-end). STANDARD e PRO hanno
// fattori 1.0 e qui vengono restituiti VERBATIM — nessuna riduzione possibile,
// per costruzione. Il guard `level === "ECO"` rende la regola a prova di
// futuri fattori < 1 aggiunti per errore ad altri livelli.
export function getEffectiveLimits(level) {
  const cfg = PERFORMANCE_LEVELS[level] ?? PERFORMANCE_LEVELS.STANDARD;
  if (level !== "ECO") {
    return { maxVoices: cfg.maxVoices, poolSize: cfg.poolSize };
  }
  return {
    maxVoices: Math.max(1, Math.round(cfg.maxVoices * (cfg.polyphonyFactor ?? 0.5))),
    poolSize:  Math.max(4, Math.round(cfg.poolSize   * (cfg.poolFactor      ?? 0.5))),
  };
}
