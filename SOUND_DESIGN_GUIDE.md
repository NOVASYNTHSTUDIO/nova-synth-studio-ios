# NOVA — Guida al sound design di strumenti acustici

Come costruire emulazioni credibili di strumenti reali con i parametri che il
motore NOVA ha **davvero**. Nasce dalla riprogettazione di `GRAND PIANO`
(2026-08-22), che è l'esempio di riferimento di ogni tecnica qui descritta.

Da usare come punto di partenza per gli altri strumenti acustici del set:
`RHODES EP`, `WURLITZER`, `HARPSICHORD`, `VIBRAPHONE`, `MARIMBA`, `MUSIC BOX`,
`BELLS`, `PIZZICATO`, `UPRIGHT PIANO`, `ELECTRIC PIANO`.

---

## Il principio di fondo

Un ADSR generico produce sempre un suono "da sintetizzatore", per quanto lo si
regoli bene. La differenza tra una tastiera che sembra un synth e una che sembra
uno strumento sta in **comportamenti fisici** che vanno riprodotti uno per uno.
Le sei tecniche qui sotto sono, in ordine, quelle che rendono di più.

---

## 1. Decadimento a due velocità (la tecnica che rende di più)

**La fisica.** Una corda pizzicata o percossa perde energia in due tempi: prima
in fretta (modi di vibrazione perpendicolari alla tavola armonica, che scaricano
subito energia nel ponte), poi molto più lentamente (modi paralleli). Nessuno
strumento a corda o a percussione **regge un volume fisso**: il "sustain" piatto
e alto è la firma acustica del sintetizzatore.

**Nel motore.** L'inviluppo a 7 stadi lo permette direttamente:

```
Decay  (veloce) → Sustain  = caduta iniziale rapida
Decay2 (lento)  → Sustain2 = coda lunga verso il silenzio
```

Esempio da `GRAND PIANO`, OSC1:

```js
osc1Decay:0.55, osc1Sustain:0.40,   // -60% in mezzo secondo
osc1Decay2:1.00, osc1Sustain2:0.0,  // poi 5 secondi fino al silenzio vero
```

**Attenzione ai valori.** `Decay2` è espresso 0–1 ma il motore lo **moltiplica
per 5**: `osc1Decay2:1.00` significa **5 secondi**, non uno. `Decay` e `Release`
sono invece già in secondi.

**Errore da evitare.** Mettere `Sustain:0` *e* `Decay2` insieme: se il livello è
già zero alla fine del Decay, il secondo stadio non ha più niente da far scendere
ed è codice morto. Il Decay2 serve **solo** se `Sustain > 0`. (Era esattamente il
difetto del vecchio `GRAND PIANO`: `Sustain:0.0` con `Decay2:3.0` inutilizzato, e
quindi una singola rampa lineare di 5 secondi — innaturale.)

**Effetto collaterale prezioso.** Con `Sustain2:0` la nota tenuta arriva davvero
al silenzio, e il preset diventa **immune al click di rilascio** (§6): non c'è
alcun livello da cui saltare.

---

## 2. Corde all'unisono: il detune che dà "vita"

**La fisica.** Ogni tasto di pianoforte comanda 2 o 3 corde accordate quasi
uguali. Il loro battimento lentissimo è ciò che rende il timbro vivo. Vale anche
per chitarra a 12 corde, mandolino, cori, sezioni d'archi.

**Nel motore.** `oscNDetune`, dove **il valore è in cent diviso 50**:

```
cent = oscNDetune × 50        oscNDetune = cent / 50
```

Frequenza di battimento fra due oscillatori: `Δf ≈ f × (2^(Δcent/1200) − 1)`.

**La finestra utile è stretta:**

| Distanza | Battimento su C4 | Resa |
|---|---|---|
| < 1 cent | < 0.15 Hz | inutile, troppo lento per essere percepito |
| **2–4 cent** | **0.3–0.6 Hz** | **coro naturale, "vivo"** |
| 5–10 cent | 0.8–1.6 Hz | vibrante, verso l'honky-tonk |
| > 15 cent | > 2.5 Hz | suona scordato |

`GRAND PIANO` usa −1.5 e +1.6 cent (3.1 cent di distanza → un battito ogni 2.1s).

**Questo NON è un LFO.** È accordatura statica. Usare `lfoDepth` con target Pitch
produce un vibrato, che è tutt'altra cosa e su uno strumento a corde percosse
suona sbagliato. Attenzione: `lfoDepth` viene moltiplicato per **600 cent**, per
cui `lfoDepth:0.08` sono 48 cent, quasi un quarto di tono — quasi sempre troppo
(era il difetto di `PWM LEAD`).

**Occhio anche al chorus per-oscillatore**: `oscNChorusDepth` modula un delay e
quindi produce anch'esso oscillazione di intonazione — a depth 0.5 arriva a
±89 cent sul segnale wet. Se uno strumento acustico "ondeggia" troppo, il
colpevole è quasi sempre lì, non nel detune.

---

## 3. Inarmonicità: le parziali non stanno sulla serie armonica

**La fisica.** Le corde reali sono rigide, non ideali: le loro parziali cadono
**sopra** i multipli interi della fondamentale (`fₙ = n·f₀·√(1+Bn²)`). È per
questo che gli accordatori "stirano" l'accordatura dei pianoforti. Su campane,
vibrafoni e marimbe la deviazione è molto più forte e del tutto inarmonica.

**Nel motore.** `oscNDetune` non ha alcun clamp, quindi un oscillatore si può
accordare su una parziale superiore: **`detune = 24` è esattamente un'ottava**
(24 × 50 = 1200 cent). Da lì si aggiunge lo stiramento:

```js
osc3Detune:24.12,   // ottava + 6 cent = seconda parziale stirata (pianoforte)
```

Valori indicativi per la seconda parziale: **+4…+8 cent** per il pianoforte (oltre
i ~15 inizia a suonare stonato). Per strumenti a barre/campane si può osare molto
di più, perché lì l'inarmonicità è parte dell'identità:

| detune | Intervallo |
|---|---|
| 24 | ottava |
| 38.04 | ottava + quinta (parziale 3) |
| 48 | due ottave (parziale 4) |
| 65.6 | due ottave + terza magg. (parziale 5) |

**Preferire questa via alla FM** per l'inarmonicità: vedi §5.

---

## 4. Transiente d'attacco: il colpo prima della nota

**La fisica.** Nei primi millisecondi si sente il *meccanismo*, non la nota: il
feltro del martelletto, il plettro, la mazzuola, l'unghia. È un rumore
larghissimo di banda che si spegne in poche decine di millisecondi.

**Nel motore, la via migliore è il rumore** — e c'è un dettaglio che la rende
comodissima:

> Il generatore di rumore usa **sempre le chiavi d'inviluppo GLOBALI**
> (`attack`/`hold`/`decay`/`sustain`/`release`). Se tutti gli oscillatori hanno
> il proprio inviluppo per-OSC, l'inviluppo globale finisce per governare
> **soltanto il rumore**, e diventa un inviluppo dedicato al transiente.

```js
noiseMix:0.16, noiseColor:0.35, noiseQ:1.2, noiseTune:2.2,
attack:0.001, hold:0, decay:0.045, sustain:0.0, release:0.05,
```

- `noiseTune` posiziona la banda a `freq × (1 + noiseTune)`, quindi **segue la
  nota**: i bassi ricevono un tonfo grave, gli acuti uno schiocco. Corretto.
- `noiseQ` basso (1–2) = colpo largo; alto (>5) = "ping" accordato.
- Il guadagno reale è `noiseMix × 0.4`: `0.16` → `0.064`. Serve un accenno, non
  un fruscio — se si sente il rumore *come rumore*, è troppo.
- `sustain:0` è obbligatorio, altrimenti resta un sibilo per tutta la nota.

**Attenzione**: il SUB legge le chiavi globali `hold`/`decay2`/`sustain2`. Se
`subMix > 0` l'inviluppo globale non è più solo del rumore. Tenere `subMix:0`
quando si usa questa tecnica.

### ⚠️ `oscNDrive` NON serve a questo — fa il contrario

Sembra la scorciatoia ovvia ("il waveshaper distorce di più a volume alto, quindi
l'attacco è ricco e la coda si ripulisce"). **È falso, ed è un errore che è
costato una sessione di debug** (2026-08-22: GRAND PIANO con `osc1Drive:0.08`
distorceva come un amplificatore per chitarra sugli accordi).

La curva è `tanh(k·x)/tanh(k)` con `k = 1 + amount×50`, **normalizzata a 1 in
ingresso pieno**. Non attenua i segnali forti: **amplifica quelli deboli**, con
guadagno per piccoli segnali pari a `k/tanh(k)` — fino a **5×** già a
`amount:0.08`. Su un inviluppo che decade, l'effetto è di tenere la coda quasi a
fondo scala:

| `osc1Drive` | picco | coda a 3s | dinamica picco:coda |
|---|---|---|---|
| **0 (assente)** | 0.605 | 0.124 | **4.9 : 1** |
| 0.02 | 0.868 | 0.252 | 3.4 : 1 |
| 0.05 | 0.973 | 0.409 | 2.4 : 1 |
| 0.08 | 0.995 | 0.551 | 1.8 : 1 |

Il waveshaper **non ha memoria**: non sa distinguere l'attacco dalla coda, e
comprime sempre il rapporto fra i due. Non esiste un valore che saturi "solo il
transiente" — qualunque valore non nullo lavora **contro** il decadimento a due
velocità (§1), che è la tecnica che più conta.

Su uno strumento percosso o pizzicato, quindi: `oscNDrive` **non si usa**. Resta
utile solo dove una saturazione costante è voluta e il livello è stabile (bassi
di sintesi, lead, organi).

---

## 5. FM: quando conviene e quando no

La FM è potentissima per timbri metallici (campane, Rhodes, DX7), ma nel motore
NOVA ha **un costo preciso** da conoscere prima di sceglierla:

> Quando `fmAmount > 0.001`, OSC2 diventa il modulante e il motore **ignora sia
> `osc1Detune` sia `osc2Detune`**. La tecnica §2 (corde all'unisono) diventa
> impossibile fra OSC1 e OSC2.

**Quindi:**

- **Strumenti a corda dove conta l'unisono** (pianoforte, chitarra, archi):
  niente FM. L'inarmonicità si ottiene meglio accordando OSC3 su una parziale
  stirata (§3), che è più controllabile e non costa il detune.
- **Strumenti metallici dove conta l'inarmonicità** (campane, Rhodes,
  vibrafono): la FM è la scelta giusta, e la rinuncia all'unisono non pesa.

Se si usa la FM:

- `fmAmount` 0–100, indice `β = fmAmount/100 × 2`. Sopra ~40 il timbro diventa
  rumoroso e la fondamentale si perde.
- **`fmEnvelope` è quasi obbligatorio**: fa decadere la profondità FM nel tempo,
  cioè attacco metallico che si addolcisce. Senza, la modulazione resta a fondo
  scala per sempre e il suono resta "vetroso" e statico.
- **Il modulante dovrebbe essere una sinusoide.** In FM mode il motore usa solo
  le waveform base (`waveType`), e un dente di sega come modulante sparpaglia
  l'energia su decine di bande inarmoniche: il risultato tipico è un suono che
  sembra "sparito". (È esattamente ciò che succede applicando FM a `STRINGS`, che
  ha `osc2Wave:"Saw"`.)
- Rapporti leggermente non interi (`fmRatio:2.01` invece di `2.0`) danno battimenti
  lenti e vita al timbro; scostamenti maggiori scivolano nel dissonante in fretta.

---

## 6. Rilascio senza click

Il bug del motore che faceva "tic" al rilascio di ogni nota tenuta è stato
corretto il 2026-08-22 in `SynthEngine._releasePooled` (la rampa di rilascio non
era ancorata al valore corrente e partiva con un salto tanto più grande quanto
più a lungo la nota era stata tenuta). **Non serve più compensarlo nei preset.**

Restano comunque valide due regole di igiene:

- `Release` minimo utile **0.02s** (il motore lo impone comunque). Sotto i ~0.05s
  il taglio si sente come uno scatto anche senza bug, su livelli alti.
- Uno strumento con `Sustain2:0` (§1) è **immune per costruzione**: quando la nota
  è già arrivata al silenzio non c'è alcun livello da cui saltare. È un motivo in
  più per preferire il decadimento a due velocità su tutto ciò che è percosso o
  pizzicato.

---

## Ricetta rapida per uno strumento percosso/pizzicato

```js
// 1. due "corde" all'unisono, 2-4 cent di distanza (MAI oscNDrive qui: v. §4)
osc1Wave:"Triangle", osc1Mix:0.90, osc1Detune:-0.030, osc1Pan:-0.18,
osc2Wave:"Triangle", osc2Mix:0.52, osc2Detune: 0.032, osc2Pan: 0.18,
// 2. una parziale superiore stirata, che si spegne PRIMA della fondamentale
osc3Wave:"SoftSine", osc3Mix:0.22, osc3Detune:24.12, osc3Pan:0.0,

// 3. decadimento a due velocità, parziali alte più corte
osc1Decay:0.55, osc1Sustain:0.40, osc1Decay2:1.00, osc1Sustain2:0.0, osc1Release:0.22,
osc3Decay:0.30, osc3Sustain:0.16, osc3Decay2:0.55, osc3Sustain2:0.0, osc3Release:0.18,

// 4. transiente: inviluppo globale = solo il rumore
noiseMix:0.16, noiseColor:0.35, noiseQ:1.2, noiseTune:2.2,
attack:0.001, hold:0, decay:0.045, sustain:0.0, release:0.05,

// 5. il filtro si chiude mentre la nota decade
filterCutoff:0.75, filterResonance:0.0,
filterEnvAmount:0.42, filterEnvAttack:0.003, filterEnvDecay:0.85, filterEnvSustain:0.18,
```

---

## Tabella di conversione dei parametri

Da tenere sott'occhio: quasi tutti gli errori di taratura nascono qui.

| Parametro | Unità reale | Nota |
|---|---|---|
| `oscNDetune` | **× 50 = cent** | `24` = un'ottava esatta. Nessun clamp |
| `oscNDecay2` | **× 5 = secondi** | `1.0` = 5 secondi, non 1 |
| `Decay`, `Attack`, `Release` | secondi | min: attack/decay 0.003s, release 0.02s |
| `lfoDepth` (Pitch) | **× 600 = cent** | `0.08` = 48 cent, quasi sempre troppo |
| `lfoDepth` (Filter) | × 3000 = Hz | |
| `oscNChorusDepth` | `× 0.008s` di sweep | modula anche l'intonazione, fino a ±89 cent |
| `noiseMix` | **× 0.4** = guadagno | `0.16` → `0.064` |
| `noiseTune` | banda a `freq × (1+v)` | segue la nota |
| `filterCutoff` | `30 × 700^v` Hz | `0.75` ≈ 4083 Hz |
| `filterEnv` | `80 × 800^v` Hz | ⚠️ **curva diversa** dal cutoff base: i due non sono confrontabili direttamente |
| `fmAmount` | `β = v/100 × 2` | oltre ~40 la fondamentale si perde |
| `reverbDecay` | 0–1 in UI | i preset possono arrivare a 2.0 |

## Trappole del motore da ricordare

- **FM disattiva il detune** di OSC1 e OSC2 (§5).
- **Il rumore usa l'inviluppo globale**; il SUB ne usa `hold`/`decay2`/`sustain2` (§4).
- **`osc1FilterType` non esiste**: viene passato a `OscFX.setParam` che non lo
  gestisce — no-op silenzioso (presente per errore in `PLUCK`, `CLAVINET FUNK`,
  `DIGITAL STORM`).
- **`stereoWidthMix` non esiste**: la chiave giusta è `stereoWidth` (errore
  corretto in 17 preset il 2026-08-22).
- **Le parziali alte devono spegnersi prima** delle basse. Un inviluppo uguale su
  tutti gli oscillatori è il modo più rapido per far suonare finto uno strumento
  acustico.

---

## Gain staging: quanto può essere alto un preset

La somma dei picchi di un preset è `Σ(oscNMix) × volume × velocity`, e il rumore
aggiunge `noiseMix × 0.4`. Con `volume:0.84` e velocity 0.8, tre oscillatori a
0.90/0.52/0.22 danno già **1.15 su una nota sola** — e un accordo di quattro note
moltiplica per quattro.

**Esiste un limiter finale di protezione** (`AudioEngine._finalLimiter`: soglia
−1 dB, knee 0, ratio 20, attack 3ms, release 100ms) subito prima di
`ctx.destination`, quindi l'uscita non taglia mai in modo duro. Ma attenzione:

> Il limiter finale **non può annullare una distorsione generata a monte**.

La Soft Saturation (`softSatNode`, sempre attiva nel dry path *dentro*
`SynthEffects`, prima del masterGain) è anch'essa una `tanh`: se le arriva un
segnale 2-4× oltre il suo ginocchio, satura — e quella distorsione è già dentro
il segnale quando il limiter lo riceve. In più il limiter stesso, colpito così
sopra soglia, pompa in modo udibile.

Quindi: **il livello va tenuto sotto controllo nel preset**, non delegato alla
protezione a valle. Un buon obiettivo è che la fase di *sustain* di una singola
nota resti sotto ~0.4, così un accordo di quattro note non supera ~1.5.
