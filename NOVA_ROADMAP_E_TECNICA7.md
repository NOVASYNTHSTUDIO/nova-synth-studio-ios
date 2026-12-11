# NOVA Synth — Tecnica 7 (Modulazione Dinamica) + Checklist Completa

---

## TECNICA 7 — Da aggiungere a SOUND_DESIGN_GUIDE.md

### 7a. Delayed Vibrato (vibrato ritardato)
Il pitch LFO non parte subito col noteOn, ma dopo un ritardo (0.5–2s a seconda
dello strumento), spesso con un fade-in graduale invece di un attacco secco.
Parametri già esistenti nel motore per questo: `lfoDelay` / `lfoFadeTime`
(oggi usati solo su 4 preset "swell" — vanno estesi diffusamente a pad, archi,
voci, fiati sintetici).

### 7b. Dip-and-recover (calo e ripresa di brillantezza/volume)
Non uno stadio ADSR standard: il suono si "assesta" dopo l'attacco — cala
leggermente in volume/brillantezza e poi risale, dando un senso di respiro
naturale (tipico di archi, fiati, voci). Due modi per ottenerlo senza nuovi
parametri:
- Filter envelope che scende e poi risale (non solo si chiude)
- Automazione CYCLE lentissima (periodo 2–4s) su cutoff o volume — la stessa
  automazione introdotta per la prima volta nei 15 preset arricchiti del
  22/08/2026

### 7c. Morphing tra effetti nel tempo (idea più ambiziosa, DA VALUTARE)
L'idea di Christian: un oscillatore che si fonde con un altro, un effetto
(distorsione/chorus/flanger) che sale e poi lascia spazio a un altro filtro,
nel corso di pochi secondi — non un preset statico ma un timbro che
"racconta" nel tempo. Fattibile con crossfade di gain tra due catene effetti
in parallelo, automatizzato con CYCLE o un inviluppo dedicato. Costo in nodi
audio da valutare per voce × polifonia (vedi sezione fattibilità sotto).

---

## FATTIBILITÀ: FILTRO MULTIMODALE SU ANDROID

**Cosa esiste oggi sul motore Android/Web Audio (nova-synth):**
Filtro multi-modo con SELETTORE discreto (LP/HP/BP/Notch) — un solo tipo
attivo alla volta, cambiato da un menu.

**Cosa probabilmente esiste sulla versione Desktop (nova-synth-core, C++/JUCE):**
Verosimilmente un filtro che MORPHA in continuo tra i modi (non un selettore
ma un continuum), o più filtri attivi simultaneamente miscelati — DSP nativo
C++ ha budget di CPU molto più ampio di un telefono in un browser embedded.

**Perché non si porta 1:1 su Android:**
- Il motore Web Audio gira già a ~47ms/s di CPU con GEN attivo (misurato il
  21/08/2026), su 8 voci di polifonia
- Un filtro che morpha continuamente tra modi richiede TIPICAMENTE più
  BiquadFilterNode in parallelo con crossfade di gain automatizzato — questo
  MOLTIPLICA il numero di nodi filtro PER VOCE, non è un costo fisso
- Con 8 voci polifoniche, anche un raddoppio dei nodi filtro (es. da 1 a 2-3
  filtri paralleli per voce per il morphing) può essere il tipo di aumento
  di carico che ha già causato crepitii in passato (vedi il bug del
  22/08/2026 con GRAND PIANO: +7 nodi per voce × 8 voci = crepitii)

**Cosa è realisticamente fattibile su Android:**
- Morphing tra 2 (non di più) tipi di filtro alla volta, con crossfade
  automatizzato — costo contenuto, va testato su device fisico prima di
  generalizzare
- NON fattibile senza rischio: morphing simultaneo su più di 2-3 filtri,
  o applicato a tutte le 8 voci contemporaneamente con effetti aggiuntivi
  (chorus+flanger+distorsione che si alternano) — rischio concreto di
  ripetere il problema di performance già avuto

**Raccomandazione: prototipo circoscritto**
Prima di generalizzare, implementare il morphing 2-filtri su UN SOLO preset
pilota, testarlo sul device fisico (Oppo A77, hardware debole = buon test
di stress), misurare il carico reale, e SOLO DOPO decidere se estendere.

---

## CHECKLIST COMPLETA — URGENTE

1. **IAP vero (Google Play Billing)** — NON ANCORA COSTRUITO. Necessario
   prima della pubblicazione in produzione (deadline Founder's Pass:
   25/26 agosto 2026). Senza questo, nessun nuovo utente può pagare per
   sbloccare, nonostante l'annuncio pubblico dica il contrario.
2. **Decisione su data di pubblicazione** — valutare se il 25/26 agosto è
   realistico dato il punto 1, o se serve spostare la deadline.
3. **Push del lavoro di oggi su GitHub** — FATTO (commit dbe1b19).

## CHECKLIST — IMPORTANTE MA NON BLOCCANTE

4. **Inserimento numerico sugli slider** (Knob.jsx) — pianificato, non
   ancora implementato.
5. **Export/Import preset singolo (JSON)** — pianificato, non ancora
   implementato. Abilita editing "ad orecchio" senza dover leggere/simulare
   numeri, accelera la rifinitura dei preset rimanenti.
6. **Riascolto PWM LEAD** — FATTO, confermato "perfetto" (22/08/2026).
7. **Fix _startPitchShifter** (SynthEffects.js ~677) — click periodico su
   DIGITAL RAIN, stesso pattern di zipper noise già risolto altrove nel
   progetto. Bug noto, non ancora corretto.
8. **Due preset "GRAND PIANO" duplicati** — quello in ABSYNTH FX COLLECTION
   non è stato toccato, nome duplicato confonde il selettore. Da rinominare
   o rimuovere.

## CHECKLIST — LAVORO CREATIVO/SOUND DESIGN

9. **Applicare Tecnica 7** (delayed vibrato + dip-and-recover) sistematicamente
   ai preset con carattere "caldo" (pad, archi, ottoni, voci) — non ancora
   iniziato.
10. **Riprogettare altri strumenti acustici** con SOUND_DESIGN_GUIDE.md:
    RHODES EP, WURLITZER, HARPSICHORD, VIBRAPHONE, MARIMBA — non ancora
    iniziato.
11. **Prototipo filtro multimodale morphing** (2 filtri, un preset pilota) —
    da testare su device fisico prima di generalizzare.
12. **Audit sonoro dei restanti ~190 preset** (dei 221 totali, solo 32 sono
    stati toccati/verificati finora) — verificare che i fix del motore
    (rilascio, attacco) non abbiano effetti collaterali non previsti altrove.

## CHECKLIST — FUTURO/ESPANSIONE

13. **Pacchetti di preset condivisibili** (dopo il punto 5) — estensione
    naturale dell'export singolo.
14. **Vendita pacchetti preset come IAP aggiuntivo** — richiede prima il
    punto 1 (IAP base) funzionante, e una base utenti che li richieda.
15. **Prototipo hardware Daisy Seed** — progetto separato (nova-synth-daisy),
    menzionato come attività parallela di oggi (22/08/2026).
16. **nova-synth-video** (Remotion) — repo ancora vuoto, scopo non definito.

---

*Documento generato il 22/08/2026, sessione di lavoro su nova-synth.*
