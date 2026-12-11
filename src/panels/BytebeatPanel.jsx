/**
 * NOVA — BytebeatPanel.jsx
 *
 * Bytebeat Lab: una formula matematica su un contatore `t` genera direttamente
 * i campioni audio. Porting del prototipo bytebeat-lab.html con l'esecuzione
 * spostata in un Web Worker isolato (v. BytebeatEngine.js) e l'uscita
 * instradata sul bus condiviso di AudioEngine, così registrazione ed export
 * catturano il bytebeat insieme a synth e batteria.
 *
 * Il controllo di sicurezza sulle formule sta in BytebeatPresets.js e viene
 * applicato in TRE punti: prima di suonare, prima di salvare in libreria e
 * prima di importare un file. Nessuna formula raggiunge il worker senza
 * essere passata di lì.
 *
 * Il bounce WAV offline vive in BytebeatOfflineEngine.js (bounceBytebeat):
 * modulo isolato che compila la formula in un AudioWorklet su un
 * OfflineAudioContext dedicato — stesso pattern di sicurezza, zero contatto
 * col grafo realtime.
 */
import { useState, useEffect, useRef, useCallback } from "react";
import EditableValue from "../components/EditableValue.jsx";
import { useTheme } from "../theme.js";
import { Exporter } from "../engine/Exporter.js";
import { bounceBytebeat } from "../engine/BytebeatOfflineEngine.js";
import {
  FACTORY_PRESETS, FACTORY_CATEGORIES, MODES, RATES,
  validateFormula, readUserPresets, writeUserPresets,
  makeUserPreset, sanitizeImportedPreset,
} from "../engine/BytebeatPresets.js";
import { isFounderLifetime } from "../engine/premiumStatus.js";

const FONT = "'Oswald','Inter',sans-serif";
const MONO = "'Space Mono',monospace";

// Demo non-Founder: 90s di audio dall'avvio della sessione, poi overlay di blocco
// finché la scheda non viene smontata e rimontata (nuova demo) o si diventa Founder.
const DEMO_MS = 90_000;

// Watchdog di sicurezza del bounce: se per qualunque motivo l'export non si
// chiude (share sheet che non risponde nel WebView), la UI torna subito
// utilizzabile — mai bloccata al 100% con il bottone spento.
const BOUNCE_WATCHDOG_MS = 90_000;

const DEFAULT_FORMULA = "((t>>7)|t|(t>>6))*10+4*(t&(t>>13)|(t>>6))";

export default function BytebeatPanel({
  bytebeat, initEngines, syncWithSequencer, onSyncChange,
}) {
  const C = useTheme();

  // Il motore vive in App e continua a suonare a pannello smontato: lo stato
  // iniziale della UI va quindi LETTO da lui, non ripartito dai default,
  // altrimenti rientrando nella scheda si vedrebbe "fermo" mentre suona.
  const running0 = bytebeat?.current?.isPlaying?.() ?? false;
  const cfg0     = bytebeat?.current?.getConfig?.() ?? null;

  const [formula, setFormula] = useState(cfg0?.code ?? DEFAULT_FORMULA);
  // Default STRETTI all'apertura: Bytebeat (8-bit) @ 8000 Hz. Se il motore è
  // già in esecuzione si legge la sua configurazione reale (cfg0).
  const [mode,    setMode]    = useState(cfg0?.mode ?? "8bit");
  const [rate,    setRate]    = useState(cfg0?.rate ?? 8000);
  const [volume,  setVolume]  = useState(0.7);
  const [playing, setPlaying] = useState(running0);
  const [error,   setError]   = useState("");
  const [toast,   setToast]   = useState("");

  // Bounce WAV offline (BytebeatOfflineEngine.js): stato di render dedicato.
  const [bouncing,       setBouncing]       = useState(false);
  const [bounceDur,      setBounceDur]      = useState(10);
  const [bounceProgress, setBounceProgress] = useState(0);

  const [userPresets, setUserPresets] = useState(() => readUserPresets());
  const [saveName,    setSaveName]    = useState("");
  const [showLib,     setShowLib]     = useState(false);
  const [libTab,      setLibTab]      = useState("fabbrica");
  const [search,      setSearch]      = useState("");

  // Alias del ref di App: tutte le letture restano `bbRef.current`, ma
  // l'oggetto puntato non appartiene più a questo componente.
  const bbRef     = bytebeat;
  const canvasRef = useRef(null);
  const rafRef    = useRef(0);
  const fileRef   = useRef(null);
  const bounceWatchdogRef = useRef(null);

  // ── Demo non-Founder (90s) ────────────────────────────────────────────────
  const [demoLocked, setDemoLocked] = useState(false);
  const demoTimerRef   = useRef(null);
  const demoStartedRef = useRef(false);
  useEffect(() => () => clearTimeout(demoTimerRef.current), []);

  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast(t => (t === msg ? "" : t)), 2400);
  }, []);

  // ── Oscilloscopio ─────────────────────────────────────────────────────────
  const draw = useCallback(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const dpr = window.devicePixelRatio || 1;
    const w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return;
    if (cv.width !== Math.round(w*dpr) || cv.height !== Math.round(h*dpr)) {
      cv.width = Math.round(w*dpr); cv.height = Math.round(h*dpr);
    }
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = C.sec;
    ctx.fillRect(0, 0, w, h);

    // Linea dello zero
    ctx.beginPath();
    ctx.moveTo(0, h/2); ctx.lineTo(w, h/2);
    ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.stroke();

    const scope = bbRef.current?.getScope();
    if (!scope || !scope.length) return;
    ctx.beginPath();
    for (let x = 0; x < w; x++) {
      const v = scope[Math.floor(x / w * scope.length)] ?? 0;
      const y = h/2 - Math.max(-1, Math.min(1, v)) * (h/2 - 2);
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = C.accent;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }, [C]);

  useEffect(() => {
    if (!playing) { cancelAnimationFrame(rafRef.current); draw(); return; }
    // Oscilloscopio a 30 fps statici: il costo è per frame e non per pixel,
    // e il motore consegna un blocco ogni ~100 ms, quindi a 60 fps la stessa
    // forma d'onda verrebbe ridisegnata identica più volte. rAF puro.
    const FRAME_MS = 1000 / 30;
    let last = 0;
    const loop = (t) => {
      rafRef.current = requestAnimationFrame(loop);
      if (t - last < FRAME_MS) return;
      last = t;
      draw();
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, [playing, draw]);

  useEffect(() => { draw(); }, [draw]);

  // Smontaggio (cambio scheda): si ferma SOLO il disegno. Il worker resta vivo
  // di proposito — è ciò che permette di far partire il bytebeat, passare alla
  // scheda REC e registrarlo, o di lasciarlo suonare mentre si lavora al synth.
  // Si ferma con FERMA da questa scheda, o chiudendo l'app.
  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  // Il motore può essersi fermato da solo mentre il pannello era smontato
  // (errore in una formula, watchdog): riallinea la UI al rientro.
  useEffect(() => {
    const eng = bbRef.current;
    if (!eng) return;
    eng.onError = (msg) => { setError(msg); setPlaying(false); };
    setPlaying(eng.isPlaying());
    return () => { if (eng.onError) eng.onError = null; };
  }, [bbRef]);

  useEffect(() => { bbRef.current?.setVolume(volume); }, [volume, bbRef]);

  // ── Transport ─────────────────────────────────────────────────────────────
  const stop = useCallback(() => {
    bbRef.current?.stop();
    setPlaying(false);
  }, []);

  const play = async () => {
    if (demoLocked && !isFounderLifetime()) return;   // demo scaduta: riapri la scheda
    setError("");
    // Prima barriera: la blocklist. Scatta PRIMA che la formula raggiunga il
    // worker, così il codice sospetto non viene proprio eseguito.
    const check = validateFormula(formula);
    if (!check.ok) { setError(check.reason); return; }

    initEngines?.();
    const bb = bbRef.current;
    if (!bb) { setError("Motore audio non pronto."); return; }
    bb.onError = (msg) => { setError(msg); setPlaying(false); };
    bb.setVolume(volume);

    const res = await bb.start({ code: formula, mode, rate, t: 0 });
    if (!res.ok) { setError(res.error); setPlaying(false); return; }
    setPlaying(true);

    if (!isFounderLifetime() && !demoStartedRef.current) {
      demoStartedRef.current = true;
      demoTimerRef.current = setTimeout(() => {
        bbRef.current?.stop();
        setPlaying(false);
        setDemoLocked(true);
      }, DEMO_MS);
    }
  };

  const toggle = () => { if (playing) stop(); else play(); };

  // ── Bounce WAV offline (modulo isolato BytebeatOfflineEngine.js) ──────────
  // Renderizza la formula su un OfflineAudioContext dedicato con la catena
  // master del live: non tocca il grafo realtime, la UI resta fluida.
  const handleBounce = async () => {
    if (bouncing) return;                       // niente trigger sovrapposti
    const check = validateFormula(formula);
    if (!check.ok) { setError(check.reason); return; }
    setError("");
    setBouncing(true);
    setBounceProgress(0);
    showToast("Bounce in corso…");

    // Watchdog di sicurezza: se l'export non si chiude, lo stato del bottone
    // torna subito utilizzabile (mai bloccati al 100%).
    bounceWatchdogRef.current = setTimeout(() => {
      setBouncing(false);
      setBounceProgress(0);
      showToast("Bounce: salvataggio non completato, riprova.");
    }, BOUNCE_WATCHDOG_MS);

    try {
      const res = await bounceBytebeat(formula, {
        mode, rate,
        durationSeconds: bounceDur,
        onProgress: (p) => setBounceProgress(p),
      });
      showToast(`Bounce ${res.duration.toFixed(1)}s: WAV scaricato`);
    } catch (err) {
      console.error("[Bytebeat Bounce]", err);
      const msg = err?.message ?? String(err);
      setError(`Bounce fallito: ${msg}`);
      showToast("Bounce fallito");
    } finally {
      if (bounceWatchdogRef.current) {
        clearTimeout(bounceWatchdogRef.current);
        bounceWatchdogRef.current = null;
      }
      setBouncing(false);
      setBounceProgress(0);
    }
  };

  const loadPreset = (p) => {
    stop();
    setFormula(p.code);
    setMode(p.mode === "8bit" ? "8bit" : "float");
    setRate(RATES.includes(Number(p.rate)) ? Number(p.rate) : 44100);
    setError("");
    setShowLib(false);
    showToast(`"${p.name}" caricato — premi AVVIA`);
  };

  // ── Libreria utente ───────────────────────────────────────────────────────
  const savePreset = () => {
    const check = validateFormula(formula);
    if (!check.ok) { setError(check.reason); return; }
    const name = saveName.trim() || `FORMULA ${userPresets.length + 1}`;
    const p = makeUserPreset({ name, code: formula, mode, rate });
    const dup = userPresets.findIndex(u => u.name.toLowerCase() === name.toLowerCase());
    const next = dup !== -1
      ? userPresets.map((u, i) => i === dup ? { ...p, id: u.id } : u)
      : [...userPresets, p];
    writeUserPresets(next);
    setUserPresets(next);
    setSaveName("");
    showToast(`"${name}" salvato in libreria`);
  };

  const deletePreset = (id) => {
    const next = userPresets.filter(p => p.id !== id);
    writeUserPresets(next);
    setUserPresets(next);
  };

  const downloadJSON = async (obj, filename) => {
    const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" });
    try {
      // Exporter.saveBlob gestisce già il salvataggio su Android/Capacitor
      // oltre al download del browser: stesso percorso degli export audio.
      await Exporter.saveBlob(blob, filename);
      showToast(`Salvato: ${filename}`);
    } catch (e) {
      showToast("Salvataggio non riuscito");
    }
  };

  const exportCurrent = () => {
    const check = validateFormula(formula);
    if (!check.ok) { setError(check.reason); return; }
    const name = saveName.trim() || "formula";
    downloadJSON(makeUserPreset({ name, code: formula, mode, rate }),
      `${name.replace(/[^\w\-]+/g, "_")}.nova-bytebeat.json`);
  };

  const exportLibrary = () => {
    if (!userPresets.length) { showToast("Libreria utente vuota"); return; }
    downloadJSON({
      version: 1,
      type: "nova-bytebeat-library",
      savedAt: new Date().toISOString(),
      presets: userPresets,
    }, "libreria.nova-bytebeat.json");
  };

  const importFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    let data;
    try { data = JSON.parse(await file.text()); }
    catch { showToast("File JSON non leggibile"); return; }

    // Accetta sia un preset singolo sia una libreria.
    const raw = Array.isArray(data) ? data
              : Array.isArray(data?.presets) ? data.presets
              : [data];

    // Ogni preset passa dalla STESSA blocklist prima di entrare in libreria:
    // un file importato non deve poter introdurre una formula che non
    // potresti scrivere a mano nel campo qui sopra.
    const accepted = [], rejected = [];
    for (const r of raw) {
      const p = sanitizeImportedPreset(r);
      if (p) accepted.push(p); else rejected.push(r?.name ?? "senza nome");
    }
    if (!accepted.length) {
      setError(`Nessun preset importabile. Scartati: ${rejected.length} (formula assente o bloccata dal controllo di sicurezza).`);
      return;
    }
    const next = [...userPresets, ...accepted];
    writeUserPresets(next);
    setUserPresets(next);
    setLibTab("utente");
    setShowLib(true);
    showToast(rejected.length
      ? `${accepted.length} importati, ${rejected.length} scartati per sicurezza`
      : `${accepted.length} preset importati`);
  };

  // ── Stili ─────────────────────────────────────────────────────────────────
  const label = {
    fontFamily: FONT, fontSize: 9.5, fontWeight: 600, letterSpacing: "0.12em",
    textTransform: "uppercase", color: C.dim,
  };
  const box = {
    background: C.sec, border: `1px solid ${C.line}`, borderRadius: 10,
    padding: "10px 12px", display: "flex", flexDirection: "column", gap: 10,
  };
  const selectStyle = {
    flex: 1, minWidth: 0, padding: "6px 8px", borderRadius: 6,
    background: C.bg, color: C.text, border: `1px solid ${C.line}`,
    fontFamily: FONT, fontSize: 11.5, fontWeight: 600,
  };
  const btn = (active, accent = C.accent) => ({
    padding: "7px 10px", borderRadius: 7, cursor: "pointer",
    background: active ? accent : "transparent",
    border: `1.5px solid ${active ? accent : C.line}`,
    color: active ? "#fff" : C.dim,
    fontFamily: FONT, fontSize: 10.5, fontWeight: 700,
    letterSpacing: "0.08em", textTransform: "uppercase",
    transition: "all 0.1s",
  });

  const shown = (libTab === "fabbrica" ? FACTORY_PRESETS : userPresets).filter(p => {
    const f = search.trim().toLowerCase();
    if (!f) return true;
    return p.name.toLowerCase().includes(f) || (p.cat ?? "").toLowerCase().includes(f);
  });

  return (
    <div style={{ flex: 1, minHeight: 0, position: "relative", display: "flex", flexDirection: "column" }}>
    <div style={{
      flex: 1, minHeight: 0, overflowY: "auto",
      background: C.bg, color: C.text,
      padding: "12px 12px 28px", display: "flex", flexDirection: "column", gap: 12,
    }}>
      {/* ── Transport ─────────────────────────────────────────────────────── */}
      <div style={{ display: "flex", gap: 8 }}>
        <button onClick={toggle} style={{ ...btn(playing), flex: 2, padding: "11px 0", fontSize: 12 }}>
          {playing ? "FERMA" : "AVVIA"}
        </button>
        <button onClick={() => setShowLib(s => !s)} style={{ ...btn(false), flex: 1, padding: "11px 0" }}>
          Libreria
        </button>
      </div>

      {/* ── Oscilloscopio ─────────────────────────────────────────────────── */}
      <canvas ref={canvasRef} style={{
        width: "100%", height: 110, display: "block",
        borderRadius: 10, border: `1px solid ${C.line}`,
      }} />

      {/* ── Partitura codice ──────────────────────────────────────────────── */}
      <div style={box}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={label}>Partitura codice</span>
          <span style={{ fontFamily: MONO, fontSize: 9, color: C.dim }}>{formula.length} car.</span>
        </div>

        {/* Avviso di sicurezza, deliberatamente accanto al campo di incolla */}
        <div style={{
          display: "flex", gap: 7, alignItems: "flex-start",
          background: C.bg, border: `1px solid ${C.yellow}`, borderRadius: 7,
          padding: "7px 9px",
        }}>
          <span style={{ fontSize: 12, lineHeight: 1.2 }}>⚠️</span>
          <span style={{ fontFamily: MONO, fontSize: 9.5, lineHeight: 1.5, color: C.text }}>
            Incolla codice solo da fonti fidate. Le formule girano isolate in un
            worker separato, senza accesso a rete, file o funzioni del
            dispositivo, e i comandi sospetti vengono bloccati prima
            dell'esecuzione.
          </span>
        </div>

        <textarea
          value={formula}
          onChange={e => { setFormula(e.target.value); setError(""); }}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          placeholder="Scrivi o incolla qui la formula, es. ((t>>7)|t|(t>>6))*10"
          style={{
            width: "100%", minHeight: 130, resize: "vertical",
            padding: "9px 10px", borderRadius: 7,
            background: C.bg, color: C.text, border: `1px solid ${C.line}`,
            fontFamily: MONO, fontSize: 11, lineHeight: 1.5,
            whiteSpace: "pre", overflowX: "auto",
          }}
        />

        {error && (
          <div style={{
            fontFamily: MONO, fontSize: 10, lineHeight: 1.5, color: "#fff",
            background: C.red, borderRadius: 7, padding: "8px 10px",
          }}>{error}</div>
        )}

        <div style={{ display: "flex", gap: 8 }}>
          <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ ...label, fontSize: 9 }}>Modo</span>
            <select value={mode} onChange={e => setMode(e.target.value)} style={selectStyle}>
              {MODES.map(m => <option key={m.key} value={m.key}>{m.label}</option>)}
            </select>
          </div>
          <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ ...label, fontSize: 9 }}>Hz</span>
            <select value={rate} onChange={e => setRate(parseInt(e.target.value, 10))} style={selectStyle}>
              {RATES.map(r => <option key={r} value={r}>{r}</option>)}
            </select>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <span style={label}>Volume</span>
            <EditableValue
              value={volume} min={0} max={1}
              onCommit={setVolume}
              format={v => Math.round(v * 100)}
              style={{ fontFamily: MONO, fontSize: 10.5, color: C.accent }}
            />
          </div>
          <input type="range" min={0} max={1} step={0.01} value={volume}
            onChange={e => setVolume(parseFloat(e.target.value))}
            style={{ width: "100%", accentColor: C.accent }} />
        </div>

        {/* Aggancio alla partenza del transport */}
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button onClick={() => onSyncChange?.(!syncWithSequencer)}
            style={{ ...btn(syncWithSequencer, C.teal), flex: 1 }}>
            {syncWithSequencer ? "Sync col Sequencer: ON" : "Sync col Sequencer: OFF"}
          </button>
        </div>
        <div style={{ fontFamily: MONO, fontSize: 9, color: C.dim, opacity: 0.8, lineHeight: 1.5 }}>
          Con il sync attivo, ogni Play del Sequencer fa ripartire la formula da
          t=0 agganciata allo stesso istante di inizio di batteria e tracce. Le
          formule non hanno un BPM, quindi coincide la partenza, non il ritmo.
        </div>
        <div style={{ fontFamily: MONO, fontSize: 9, color: C.dim, opacity: 0.8, lineHeight: 1.5 }}>
          Il motore continua a suonare anche cambiando scheda: la registrazione
          in REC cattura il bytebeat insieme a synth e batteria. L'isolamento in
          worker costa qualche decimo di secondo di ritardo su avvio e stop.
        </div>
      </div>

      {/* ── Bounce WAV offline (modulo isolato BytebeatOfflineEngine.js) ─── */}
      <div style={box}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ ...label, flex: 1 }}>Bounce WAV</span>
          <select
            value={bounceDur}
            onChange={e => setBounceDur(Number(e.target.value))}
            disabled={bouncing}
            title="Durata del render offline"
            style={{
              background: C.bg, color: C.teal, border: `1px solid ${C.line}`,
              borderRadius: 6, fontSize: 11.5, fontWeight: 700,
              fontFamily: FONT, padding: "4px 6px",
              cursor: bouncing ? "not-allowed" : "pointer",
              opacity: bouncing ? 0.6 : 1,
            }}
          >
            <option value={5}>5s</option>
            <option value={10}>10s</option>
            <option value={30}>30s</option>
            <option value={60}>60s</option>
            <option value={300}>5 min</option>
          </select>
        </div>
        <button onClick={handleBounce} disabled={bouncing}
          title="Render offline della formula in WAV (qualità piena), senza toccare l'audio live"
          style={{
            width: "100%", padding: "10px 0", borderRadius: 7,
            cursor: bouncing ? "not-allowed" : "pointer",
            background: C.bg, border: `1px solid ${bouncing ? C.line : C.teal}`,
            color: bouncing ? C.dim : C.teal,
            fontFamily: FONT, fontSize: 11.5, fontWeight: 800,
            letterSpacing: "0.08em", opacity: bouncing ? 0.6 : 1,
            transition: "border-color 0.15s, color 0.15s",
            touchAction: "manipulation",
          }}
        >
          {bouncing ? `⏳ BOUNCE ${Math.round(bounceProgress * 100)}%` : "🎛 BOUNCE WAV"}
        </button>
        <div style={{ fontSize: 10, color: C.dim, fontFamily: FONT, lineHeight: 1.4 }}>
          Renderizza la formula in WAV (qualità piena, {rate} Hz) su un contesto
          offline dedicato: la UI resta fluida e il bounce completa sempre, anche
          con formule lente o bloccate (eventuale coda di silenzio).
        </div>
      </div>

      {/* ── Salvataggio / file ────────────────────────────────────────────── */}
      <div style={box}>
        <span style={label}>Libreria utente</span>
        <div style={{ display: "flex", gap: 6 }}>
          <input value={saveName} onChange={e => setSaveName(e.target.value)}
            placeholder="Nome formula"
            style={{ ...selectStyle, fontWeight: 500 }} />
          <button onClick={savePreset}
            style={{ ...btn(false), color: C.accent, borderColor: C.accent }}>Salva</button>
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          <button onClick={exportCurrent}  style={{ ...btn(false), flex: 1 }}>Esporta questa</button>
          <button onClick={exportLibrary}  style={{ ...btn(false), flex: 1 }}>Esporta libreria</button>
          <button onClick={() => fileRef.current?.click()} style={{ ...btn(false), flex: 1 }}>Importa</button>
          <input ref={fileRef} type="file" accept=".json,application/json"
            onChange={importFile} style={{ display: "none" }} />
        </div>
      </div>

      {/* ── Libreria ──────────────────────────────────────────────────────── */}
      {showLib && (
        <div style={box}>
          <div style={{ display: "flex", gap: 6 }}>
            <button onClick={() => setLibTab("fabbrica")} style={{ ...btn(libTab === "fabbrica"), flex: 1 }}>
              Fabbrica ({FACTORY_PRESETS.length})
            </button>
            <button onClick={() => setLibTab("utente")} style={{ ...btn(libTab === "utente"), flex: 1 }}>
              Utente ({userPresets.length})
            </button>
          </div>
          <input value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Cerca per nome o categoria"
            style={{ ...selectStyle, fontWeight: 500 }} />

          <div style={{ display: "flex", flexDirection: "column", gap: 4, maxHeight: 340, overflowY: "auto" }}>
            {shown.length === 0 && (
              <span style={{ fontFamily: MONO, fontSize: 10, color: C.dim, opacity: 0.7 }}>
                Nessun risultato.
              </span>
            )}
            {shown.map((p, i) => (
              <div key={p.id ?? `f${i}`} style={{
                display: "flex", alignItems: "center", gap: 6,
                padding: "6px 8px", borderRadius: 7,
                background: C.bg, border: `1px solid ${C.line}`,
              }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{
                    fontFamily: FONT, fontSize: 11.5, fontWeight: 600, color: C.text,
                    whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
                  }}>{p.name}</div>
                  <div style={{ fontFamily: MONO, fontSize: 8.5, color: C.dim }}>
                    {p.cat} · {p.mode === "8bit" ? "8-bit" : "float"} · {p.rate} Hz
                    {p.savedAt ? ` · ${p.savedAt}` : ""}
                  </div>
                </div>
                <button onClick={() => loadPreset(p)}
                  style={{ ...btn(false, C.teal), color: C.teal, borderColor: C.teal, padding: "5px 8px", fontSize: 9 }}>
                  Carica
                </button>
                {libTab === "utente" && (
                  <>
                    <button onClick={() => downloadJSON(p, `${p.name.replace(/[^\w\-]+/g,"_")}.nova-bytebeat.json`)}
                      style={{ ...btn(false), padding: "5px 8px", fontSize: 9 }}>File</button>
                    <button onClick={() => deletePreset(p.id)}
                      style={{ ...btn(false, C.red), color: C.red, borderColor: C.red, padding: "5px 8px", fontSize: 9 }}>
                      Elim
                    </button>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {toast && (
        <div style={{
          position: "fixed", left: "50%", bottom: 24, transform: "translateX(-50%)",
          background: "#1A1A1A", color: "rgba(255,255,255,0.9)",
          padding: "9px 14px", borderRadius: 9, zIndex: 250,
          fontFamily: FONT, fontSize: 11, fontWeight: 600, letterSpacing: "0.04em",
          border: "1px solid rgba(255,255,255,0.14)",
        }}>{toast}</div>
      )}
    </div>

    {/* ── Overlay demo scaduta (non-Founder, 90s) ──────────────────────────── */}
    {demoLocked && !isFounderLifetime() && (
      <div style={{
        position: "absolute", inset: 0, zIndex: 20,
        background: "rgba(10,10,10,0.92)",
        display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
        gap: 10, padding: 24, textAlign: "center",
      }}>
        <span style={{ fontSize: 28 }}>🔒</span>
        <span style={{
          fontFamily: FONT, fontWeight: 800, fontSize: 14,
          letterSpacing: "0.08em", textTransform: "uppercase", color: "#F5F0E8",
        }}>Demo version — support to unlock</span>
        <span style={{
          fontFamily: FONT, fontSize: 11, color: "rgba(245,240,232,0.65)",
          letterSpacing: "0.03em", lineHeight: 1.5, maxWidth: 260,
        }}>Riapri questa scheda per un'altra demo da 90 secondi, oppure sblocca il Founder's Pass per l'accesso illimitato.</span>
      </div>
    )}
    </div>
  );
}
