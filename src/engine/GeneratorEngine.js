/**
 * NOVA — GeneratorEngine.js
 *
 * Motore del Generatore procedurale: SOLO logica generativa (leggi di moto +
 * mappatura sulla scala). Nessun accesso al DOM, nessun nodo Web Audio, nessun
 * rendering — `tick(dt)` avanza la simulazione e RESTITUISCE gli eventi nota,
 * il chiamante decide se suonarli (GeneratorPanel → AudioEngine) e come
 * disegnarli (Canvas2D). Stessa separazione fisica/rendering del prototipo:
 * se il disegno rallenta, al peggio si perdono fotogrammi, la generazione no.
 *
 * Le note escono come numeri MIDI, non come frequenze: l'intonazione (A4) la
 * applica SynthEngine a valle leggendo l'A4 globale (tuningState.js), quindi
 * non esiste un secondo sistema di accordatura qui dentro.
 */

// ── Scale (grado della scala = lato del poligono) ────────────────────────────
export const SCALES = {
  "Pentatonica maggiore":   [0,2,4,7,9],
  "Blues":                  [0,3,5,6,7,10],
  "Toni interi":            [0,2,4,6,8,10],
  "Maggiore (diatonica)":   [0,2,4,5,7,9,11],
  "Minore naturale":        [0,2,3,5,7,8,10],
  "Dorica (jazz)":          [0,2,3,5,7,9,10],
  "Minore armonica":        [0,2,3,5,7,8,11],
  "Diminuita (ottatonica)": [0,2,3,5,6,8,9,11],
  "Cromatica":              [0,1,2,3,4,5,6,7,8,9,10,11],
};

export const ROOT_MIDI = {
  "C2":36, "D2":38, "E2":40, "G2":43, "A2":45,
  "C3":48, "D3":50, "E3":52, "G3":55, "A3":57,
  "C4":60,
};

export const MOTION_MODES = [
  { key:"riflessione", label:"RIFLESSIONE", hint:"specchio" },
  { key:"orbitale",    label:"ORBITALE",    hint:"gravità"  },
  { key:"filotassi",   label:"FILOTASSI",   hint:"crescita" },
  { key:"frattale",    label:"FRATTALE",    hint:"1/f"      },
];

export const TUNING_PRESETS = [440, 432, 415, 528];

// ── Costanti del mondo fisico astratto (unità arbitrarie, non pixel) ─────────
export const WORLD_R = 200;
const GOLDEN_ANGLE   = Math.PI * (3 - Math.sqrt(5)); // ~137.5°, filotassi vera
const ROTATION_SPEED = 0.12;   // rad/s
const BPM_REF        = 96;     // velocità "naturale" già calibrata nel prototipo
const G_CONST        = 95000;
const PHYLLO_INTERVAL = 0.35;
const PHYLLO_MAX      = 89;
const FRAC_INTERVAL   = 0.28;
const BALL_R          = 9;
// Tempo minimo fra due note della stessa pallina (secondi di simulazione):
// rete di sicurezza contro i contatti che sfarfallano, v. _updateReflection.
// 0.1s = una 1/32 a 120 BPM, sotto la soglia di un rimbalzo musicalmente utile.
const CONTACT_REFRACTORY = 0.1;

// Passo di simulazione FISSO: il prototipo integrava col dt reale del frame,
// quindi lo stesso seme dava pattern diversi a seconda del frame rate. Qui il
// tempo reale viene accumulato e consumato a passi costanti, così il seme
// riproduce davvero la stessa sequenza (v. tick()).
const SIM_DT       = 1 / 120;
const MAX_SUBSTEPS = 16;       // tetto anti-spirale dopo un blocco lungo

// ── Utilità matematiche ─────────────────────────────────────────────────────
// PRNG deterministico (mulberry32): sostituisce Math.random del prototipo,
// altrimenti il "seme" salvato nell'export non riprodurrebbe nulla.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const randomSeed = () => (Math.random() * 0xFFFFFFFF) >>> 0;

function fibSequence(n) {
  const seq = [1, 1];
  while (seq.length < n) seq.push(seq[seq.length-1] + seq[seq.length-2]);
  return seq;
}

// Parola di Fibonacci: 0→"01", 1→"0", ricorsiva — auto-simile ad ogni zoom
function fibonacciWord(minLength) {
  let a = "0", b = "01";
  while (b.length < minLength) { const next = b + a; a = b; b = next; }
  return b;
}

// Rumore rosa (Voss-McCartney): correlazione nel tempo, non è rumore bianco
function makePinkNoise(numOctaves, rng) {
  const gens = new Array(numOctaves).fill(0).map(() => rng());
  let counter = 0;
  return function next() {
    counter++;
    let idx = 0, c = counter;
    while ((c & 1) === 0 && idx < numOctaves - 1) { c >>= 1; idx++; }
    gens[idx] = rng();
    let sum = 0;
    for (let i = 0; i < numOctaves; i++) sum += gens[i];
    return sum / numOctaves;
  };
}

// Lunghezza d'onda (nm, 400-700 visibile) → colore RGB reale
export function wavelengthToRGB(wl) {
  let r = 0, g = 0, b = 0;
  if      (wl >= 400 && wl < 440) { r = -(wl-440)/(440-400); g = 0; b = 1; }
  else if (wl >= 440 && wl < 490) { r = 0; g = (wl-440)/(490-440); b = 1; }
  else if (wl >= 490 && wl < 510) { r = 0; g = 1; b = -(wl-510)/(510-490); }
  else if (wl >= 510 && wl < 580) { r = (wl-510)/(580-510); g = 1; b = 0; }
  else if (wl >= 580 && wl < 645) { r = 1; g = -(wl-645)/(645-580); b = 0; }
  else if (wl >= 645 && wl <= 700){ r = 1; g = 0; b = 0; }
  const gamma = 0.8;
  const R = Math.round(255*Math.pow(Math.max(0,r), gamma));
  const G = Math.round(255*Math.pow(Math.max(0,g), gamma));
  const B = Math.round(255*Math.pow(Math.max(0,b), gamma));
  return `rgb(${R},${G},${B})`;
}

const NOTE_NAMES = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];
export const midiName = (m) => `${NOTE_NAMES[((m%12)+12)%12]}${Math.floor(m/12)-1}`;

// ── Motore ──────────────────────────────────────────────────────────────────
export class GeneratorEngine {
  constructor(opts = {}) {
    this.scaleName = opts.scaleName ?? "Pentatonica maggiore";
    this.rootKey   = opts.rootKey   ?? "C3";
    this.motion    = opts.motion    ?? "riflessione";
    this.ballCount = opts.ballCount ?? 4;
    this.bpm       = opts.bpm       ?? 120;
    this.seed      = opts.seed      ?? randomSeed();

    this.balls        = [];
    this.phylloPoints = [];
    this.fracSymbols  = [];
    this.edgeFlash    = [];
    this.rotationAngle = 0;

    this._fracWord = fibonacciWord(400);
    this._acc = 0; // accumulatore del passo fisso
    this.regenerate();
  }

  // ── Parametri (nessuno di questi resetta la simulazione da solo, tranne
  // quelli che cambiano la geometria del poligono o la popolazione) ──────────
  setScale(name)   { if (SCALES[name]) { this.scaleName = name; this.regenerate(); } }
  setRoot(key)     { if (ROOT_MIDI[key] !== undefined) this.rootKey = key; }
  setMotion(mode)  { this.motion = mode; this.regenerate(); }
  setBallCount(n)  { this.ballCount = Math.max(1, Math.min(8, Math.round(n))); this.regenerate(); }
  setBpm(v)        { this.bpm = Math.max(20, Math.min(300, v)); }
  setSeed(s)       { this.seed = s >>> 0; this.regenerate(); }

  get scale()    { return SCALES[this.scaleName] ?? SCALES["Pentatonica maggiore"]; }
  get rootMidi() { return ROOT_MIDI[this.rootKey] ?? 48; }
  get sides()    { return this.scale.length; }
  get apothem()  { return WORLD_R * Math.cos(Math.PI / this.sides); }

  // Scala di velocità: 96 BPM = tempo "naturale" del prototipo, tutto il resto
  // accelera/rallenta proporzionalmente.
  get tempoScale() { return this.bpm / BPM_REF; }

  // ── Rigenerazione: rimette il mondo (e il PRNG) allo stato iniziale del seme
  regenerate() {
    const N = this.sides;
    this._rng = mulberry32(this.seed);
    this._pinkOctave    = makePinkNoise(6, this._rng);
    this._pinkDensity   = makePinkNoise(5, this._rng);
    this._pinkCoherence = makePinkNoise(6, this._rng);
    this._lastGlobalDegree = 0;

    this.edgeFlash = new Array(N).fill(0);
    this.rotationAngle = 0;
    this._acc = 0;
    this._simTime = 0;

    const count = this.ballCount;
    const apothem = this.apothem;
    const fibs = fibSequence(count + 3).slice(2);
    this.balls = [];
    for (let i = 0; i < count; i++) {
      const code = fibs[i];
      const posAngle = i * GOLDEN_ANGLE;
      const radius = apothem * 0.55 * Math.sqrt((i+1)/count);
      const px = radius*Math.cos(posAngle), py = radius*Math.sin(posAngle);
      const dirSign = (code % 2 === 0) ? 1 : -1;
      const velAngle = posAngle + dirSign*Math.PI/2;
      const speed = 70 + (code % 5) * 18;
      const wavelength = 400 + ((code * 47) % 300);
      this.balls.push({
        x: px, y: py,
        vx: Math.cos(velAngle)*speed, vy: Math.sin(velAngle)*speed,
        r: BALL_R,
        code,
        octaveShift: (Math.floor(code / 7) % 3) - 1,
        color: wavelengthToRGB(wavelength),
        flash: 0,
        prevSector: -1,
        contact: -1,      // lato attualmente toccato (-1 = in volo)
        silentUntil: 0,   // tempo di simulazione fino a cui non ri-triggera
      });
    }

    // Orbitale: velocità circolare di prima approssimazione, altrimenti le
    // palline partono in traiettoria balistica e cadono subito sul centro.
    if (this.motion === "orbitale") {
      for (const ball of this.balls) {
        const r = Math.max(20, Math.hypot(ball.x, ball.y));
        const vCirc = Math.sqrt(G_CONST / r) * (0.8 + (ball.code % 5) * 0.1);
        const dirSign = (ball.code % 2 === 0) ? 1 : -1;
        const posAngle = Math.atan2(ball.y, ball.x);
        const velAngle = posAngle + dirSign*Math.PI/2;
        ball.vx = Math.cos(velAngle)*vCirc;
        ball.vy = Math.sin(velAngle)*vCirc;
      }
    }

    this.phylloPoints = []; this._phylloIndex = 0; this._phylloTimer = 0;
    this._fracPos = 0; this._fracTimer = 0; this._fracDegree = 0;
    this.fracSymbols = [];
  }

  // ── Mappatura musicale ────────────────────────────────────────────────────
  // Memoria armonica condivisa fra tutte le leggi: tira le note vicine
  // all'ultima suonata invece di saltare a caso sulla scala.
  _harmonize(rawDegree) {
    const N = this.sides;
    const raw = ((rawDegree % N) + N) % N;
    const coherence = this._pinkCoherence();
    if (coherence < 0.5) { this._lastGlobalDegree = raw; return raw; }
    let diff = raw - this._lastGlobalDegree;
    diff = (((diff + N/2) % N) + N) % N - N/2;
    const maxStep = 2;
    const out = (Math.abs(diff) <= maxStep)
      ? raw
      : ((this._lastGlobalDegree + Math.sign(diff)*maxStep) % N + N) % N;
    this._lastGlobalDegree = out;
    return out;
  }

  // Grado della scala + ottava → nota MIDI (l'A4 lo applica SynthEngine)
  _degreeToMidi(degree, octaveShift) {
    const scale = this.scale;
    const semitone = scale[((degree % scale.length) + scale.length) % scale.length] + 12*octaveShift;
    return Math.max(0, Math.min(127, this.rootMidi + semitone));
  }

  _sectorIndex(bx, by) {
    const N = this.sides;
    let rel = Math.atan2(by, bx) - this.rotationAngle + Math.PI/2;
    rel = ((rel % (2*Math.PI)) + 2*Math.PI) % (2*Math.PI);
    return Math.floor(rel / (2*Math.PI/N));
  }

  // Costruisce l'evento nota e accende i flash visivi. `pan` viaggia con
  // l'evento per il disegno: il percorso live del synth non ha un pan per
  // nota, quindi non viene usato in audio (v. GeneratorPanel).
  _emit(out, { degree, octaveShift, x, velocity, source, code }) {
    const midi = this._degreeToMidi(degree, octaveShift);
    this.edgeFlash[degree] = 1;
    out.push({
      midi, degree, velocity, source,
      code: code ?? 0,
      pan: Math.max(-1, Math.min(1, x / this.apothem)),
    });
  }

  // ── Leggi di moto ─────────────────────────────────────────────────────────
  // Rimbalzo sui lati del poligono. Due differenze rispetto al prototipo, non
  // estetiche ma di tenuta: là una pallina spinta oltre un vertice (dalle
  // collisioni fra palline o dal poligono che ruota) restava incastrata FUORI e
  // ri-triggerava una nota ad ogni passo — misurato ~150 note/s per una decina
  // di secondi, dopo circa mezzo minuto di simulazione.
  //   1. si risolvono TUTTI i muri penetrati nel passo, non solo il primo:
  //      nell'angolo servono due correzioni per rientrare;
  //   2. la velocità si riflette solo se sta ENTRANDO nel muro (vDotN > 0),
  //      altrimenti una pallina già in uscita veniva rispedita dentro.
  // La nota resta UNA per passo, come nel prototipo: il rimbalzo d'angolo non
  // deve suonare doppio.
  _updateReflection(ball, dt, out) {
    const N = this.sides, apothem = this.apothem;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;

    let hitDegree = -1;
    for (let pass = 0; pass < 2; pass++) {
      let penetrated = false;
      for (let i = 0; i < N; i++) {
        const a = this.rotationAngle + (i + 0.5) * (2*Math.PI/N) - Math.PI/2;
        const nx = Math.cos(a), ny = Math.sin(a);
        const d = ball.x*nx + ball.y*ny;
        if (d + ball.r <= apothem) continue;
        const vDotN = ball.vx*nx + ball.vy*ny;
        if (vDotN > 0) { ball.vx -= 2*vDotN*nx; ball.vy -= 2*vDotN*ny; }
        const overlap = d + ball.r - apothem;
        ball.x -= overlap*nx;
        ball.y -= overlap*ny;
        penetrated = true;
        if (hitDegree === -1) hitDegree = i;
      }
      if (!penetrated) break;
    }

    // Nota sul FRONTE del contatto, non sullo stato: una pallina che ha perso
    // velocità nelle collisioni finisce per strisciare lungo un lato restando
    // in penetrazione ~0 per secondi, e "sta toccando il muro" diventerebbe una
    // nota ad ogni passo (misurato: ~150 note/s, una per passo di simulazione).
    // Finché resta appoggiata allo stesso lato non ri-suona; il tempo di
    // guardia copre il caso limite in cui la penetrazione oscilla intorno allo
    // zero e il contatto risulta perso e riacquistato ad ogni passo.
    if (hitDegree === -1) {
      ball.contact = -1;
      return;
    }
    if (hitDegree === ball.contact || this._simTime < ball.silentUntil) {
      ball.contact = hitDegree;
      return;
    }
    ball.contact = hitDegree;
    ball.silentUntil = this._simTime + CONTACT_REFRACTORY;
    ball.flash = 1;
    this._emit(out, {
      degree: this._harmonize(hitDegree), octaveShift: ball.octaveShift,
      x: ball.x, velocity: 0.8, source: "muro", code: ball.code,
    });
  }

  _updateOrbital(ball, dt, out) {
    const apothem = this.apothem;
    const r = Math.max(20, Math.hypot(ball.x, ball.y));
    const ax = -G_CONST * ball.x / (r*r*r);
    const ay = -G_CONST * ball.y / (r*r*r);
    ball.vx += ax*dt; ball.vy += ay*dt;
    ball.x += ball.vx*dt; ball.y += ball.vy*dt;

    const r2 = Math.hypot(ball.x, ball.y);
    if (r2 > apothem*1.15) {
      const scale = (apothem*1.1)/r2;
      ball.x *= scale; ball.y *= scale;
    }
    // Stessa guardia del rimbalzo: una pallina che orbita esattamente sul
    // confine fra due settori lo attraversa avanti e indietro ad ogni passo.
    const sector = this._sectorIndex(ball.x, ball.y);
    if (sector !== ball.prevSector && this._simTime >= ball.silentUntil) {
      ball.silentUntil = this._simTime + CONTACT_REFRACTORY;
      ball.flash = 1;
      this._emit(out, {
        degree: this._harmonize(sector), octaveShift: ball.octaveShift,
        x: ball.x, velocity: 0.8, source: "settore", code: ball.code,
      });
      ball.prevSector = sector;
    }
  }

  _spawnPhylloPoint(out) {
    const N = this.sides, apothem = this.apothem;
    const n = this._phylloIndex % PHYLLO_MAX;
    const fibs = fibSequence(20);
    const code = fibs[n % fibs.length];
    const posAngle = n * GOLDEN_ANGLE;
    const radius = apothem * 0.92 * Math.sqrt((n+1)/PHYLLO_MAX);
    const px = radius*Math.cos(posAngle), py = radius*Math.sin(posAngle);
    const wavelength = 400 + ((code * 47) % 300);
    this.phylloPoints[n] = { x: px, y: py, code, color: wavelengthToRGB(wavelength) };

    this._emit(out, {
      degree: this._harmonize(n % N), octaveShift: 0,
      x: px, velocity: 0.75, source: "filotassi", code,
    });
    this._phylloIndex++;
    if (this._phylloIndex >= PHYLLO_MAX) { this.phylloPoints = []; this._phylloIndex = 0; }
  }

  _updateFractal(dt, out) {
    const N = this.sides;
    this._fracTimer += dt;
    if (this._fracTimer < FRAC_INTERVAL) return;
    this._fracTimer -= FRAC_INTERVAL;

    const symbol = this._fracWord[this._fracPos % this._fracWord.length];
    this._fracPos++;
    this.fracSymbols.push(symbol);
    if (this.fracSymbols.length > 48) this.fracSymbols.shift();

    this._fracDegree += (symbol === "0") ? 1 : 3;
    const octaveNoise = this._pinkOctave();
    const densityNoise = this._pinkDensity();
    if (densityNoise >= 0.72) return; // silenzio: la densità è anch'essa 1/f

    const octaveShift = Math.floor(octaveNoise * 3) - 1;
    const degShown = ((this._fracDegree % N) + N) % N;
    this._emit(out, {
      degree: degShown, octaveShift,
      x: Math.sin(this._fracPos * 0.31) * this.apothem,
      velocity: 0.68, source: `frattale ${symbol}`, code: this._fracPos,
    });
    this._lastGlobalDegree = degShown;
  }

  // ── Un passo di simulazione a dt fisso ────────────────────────────────────
  _step(dt, out) {
    const N = this.sides;
    this._simTime += dt;
    this.rotationAngle += ROTATION_SPEED * dt;

    if (this.motion === "filotassi") {
      this._phylloTimer += dt;
      if (this._phylloTimer >= PHYLLO_INTERVAL) {
        this._phylloTimer -= PHYLLO_INTERVAL;
        this._spawnPhylloPoint(out);
      }
    } else if (this.motion === "frattale") {
      this._updateFractal(dt, out);
    } else {
      for (const ball of this.balls) {
        if (this.motion === "orbitale") this._updateOrbital(ball, dt, out);
        else                            this._updateReflection(ball, dt, out);
        ball.flash = Math.max(0, ball.flash - dt * 2.5);
      }
      // Collisioni fra palline → armonia a due voci
      for (let i = 0; i < this.balls.length; i++) {
        for (let j = i+1; j < this.balls.length; j++) {
          const a = this.balls[i], b = this.balls[j];
          const dx = b.x-a.x, dy = b.y-a.y;
          const dist = Math.hypot(dx, dy);
          const minDist = a.r + b.r;
          if (dist <= 0 || dist >= minDist) continue;
          const nx = dx/dist, ny = dy/dist;
          const avn = a.vx*nx + a.vy*ny, bvn = b.vx*nx + b.vy*ny;
          // Stesso motivo del rimbalzo sui muri: scambiare le componenti
          // normali di due palline che si stanno GIÀ allontanando le rimanda
          // l'una contro l'altra, e la coppia resta agganciata a suonare
          // "armonia" ad ogni passo. Si separano e basta.
          const overlap = (minDist-dist)/2;
          a.x -= nx*overlap; a.y -= ny*overlap;
          b.x += nx*overlap; b.y += ny*overlap;
          if (avn - bvn <= 0) continue;
          a.vx += (bvn-avn)*nx; a.vy += (bvn-avn)*ny;
          b.vx += (avn-bvn)*nx; b.vy += (avn-bvn)*ny;
          // La fisica sopra si risolve sempre; la NOTA passa dalla stessa
          // guardia dei muri. Serve soprattutto in orbitale, dove la gravità
          // impila le palline al centro e la coppia resta a contatto: senza
          // guardia sono due note per passo, misurate ~400/s di media con sei
          // palline (picchi oltre 2000/s).
          if (this._simTime < a.silentUntil || this._simTime < b.silentUntil) continue;
          a.silentUntil = this._simTime + CONTACT_REFRACTORY;
          b.silentUntil = this._simTime + CONTACT_REFRACTORY;
          a.flash = 1; b.flash = 1;
          this._emit(out, {
            degree: this._harmonize(a.code % N), octaveShift: a.octaveShift,
            x: a.x, velocity: 0.7, source: "armonia", code: a.code,
          });
          this._emit(out, {
            degree: this._harmonize(b.code % N), octaveShift: b.octaveShift,
            x: b.x, velocity: 0.7, source: "armonia", code: b.code,
          });
        }
      }
    }

    for (let i = 0; i < N; i++) this.edgeFlash[i] = Math.max(0, this.edgeFlash[i] - dt*2.5);
  }

  /**
   * Avanza la simulazione di `realDt` secondi di tempo reale e restituisce gli
   * eventi nota prodotti: [{ midi, degree, velocity, pan, source, code }].
   * Il tempo viene consumato a passi FISSI (SIM_DT), scalati dal BPM.
   */
  tick(realDt) {
    const out = [];
    const dt = Math.min(Math.max(realDt, 0), 0.25) * this.tempoScale;
    this._acc += dt;
    let steps = 0;
    while (this._acc >= SIM_DT && steps < MAX_SUBSTEPS) {
      this._step(SIM_DT, out);
      this._acc -= SIM_DT;
      steps++;
    }
    if (steps >= MAX_SUBSTEPS) this._acc = 0; // scarto l'arretrato, niente spirale
    return out;
  }
}
