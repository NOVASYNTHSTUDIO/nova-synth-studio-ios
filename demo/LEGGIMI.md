# Brani dimostrativi NOVA (dicembre 2026)

Tutti i brani sono suonati e registrati dal **motore audio vero dell'app** (AudioEngine + DrumEngine + Sequencer, modalità PRO) con il banco `demo/render/render.mjs`. Per ogni brano ci sono:

- `.mp3`: la registrazione (256 kbps). Se il picco era sotto -1 dBFS è stato alzato solo con un guadagno lineare (nessuna compressione); il valore è nel `.render-report.json`.
- `.nova-project.json`: il progetto da aprire nell'app (SEQ → PROGETTI → IMPORTA FILE), con note, suoni incorporati, batteria e song.
- `.mid`: tutte le note (4 tracce + batteria GM), per qualsiasi DAW.
- `.check.json`: i controlli oggettivi (durata, limiti dell'app, polifonia per traccia, code degli accordi che stonano sull'accordo successivo).
- `.render-report.json`: i picchi misurati prima e dopo il limiter dell'app.

| Brano | Durata | Note |
|---|---|---|
| Prima Luce | 1:00 | originale, RE minore |
| Andalusian Drift v3 | 3:43 | giri di Christian; stacchi, basso con portamento, timpani, soli con pause, sequencer rimbalzanti |
| Orizzonte | 5:04 | ambient → groove → stacco corale → climax con ~30 note insieme |
| Il Viaggio | 10:00 | suite in 6 parti (Alba, Cammino, Rito, Spazio, Ascesa, Ritorno) |
| Bach, Aria BWV 1068 (v2) | 4:56 | tutte le note originali (Mutopia, CC BY-SA 3.0), ritornelli, groove trip-hop |
| Albinoni, Adagio Op. 9 n. 2 (v2) | 4:00 | note dalla riduzione per trio (vedi demo/sources); NON è l'"Adagio" di Giazotto |
| Mozart, Lacrimosa (v2) | 3:12 | le 4 voci originali del coro (completamento Süssmayr) |
| Beethoven, Inno alla gioia (v2) | 2:52 | tema in 4 esposizioni che crescono, come nella Nona |
| La Ruota del Destino | 2:26 | originale, ispirato allo stile corale epico |
| Pioggia su Neon City | 2:46 | originale, ispirato alle colonne sonore elettroniche anni '80 |

Crediti per il sito: "Elaborazioni di CHRISTIAN BROGI con VIBRANIAM NOVA SYNTH"; per i classici anche l'autore originale (pubblico dominio).

**Limiti veri dell'app da sapere**
- Gli accordi enormi (fino a ~30 note) richiedono **PRO**: in STANDARD ogni traccia ha 8 voci, in ECO 4 (e il riverbero grande è spento).
- Una song importata può avere più di 16 slot (il motore li suona tutti); dalla UI se ne aggiungono al massimo 16.
- Ogni bank dura 32 step; 32 bank synth × 4 tracce, 16 bank batteria. La batteria non ha eco: i "timpani" sono un synth (NOVA DEEP TIMPANI) o il tom basso accordato.
- Niente binaurale vero (HRTF) nell'app: la spazialità usa pan per oscillatore, stereo width, auto-pan lento, eco e riverberi grandi.
- La lunghezza a 32 step della batteria ora si salva nel progetto (fix in `Sequencer.js`); con build più vecchie la batteria ripete i primi 16 step.

Per rigenerare: `node demo/compose/<brano>.mjs`, poi `node demo/render/render.mjs demo/<file>.nova-project.json <uscita>.mp3`.

---

# Demo NOVA — "ANDALUSIAN DRIFT"

Sequenza completa (circa 2 minuti e mezzo) fatta apposta per l'app: pad lunghi e profondi, lead con glide (portamento), poi entra una batteria house/techno con percussioni tribali ed echi.

## Cosa c'è in questa cartella

| File | A cosa serve |
|---|---|
| `NOVA_Demo_Andalusian_Drift.nova-project.json` | **Progetto completo**: note, suoni, batteria, song. Si apre con PROGETTI → IMPORTA FILE (serve la build con la PR che aggiunge il pulsante). |
| `NOVA_Demo_Andalusian_Drift.mid` | **Piano B** per la build che hai già su TestFlight: solo note e batteria (senza suoni). Si apre con IMPORTA MIDI. |
| `NOVA_Demo_Andalusian_Drift.mp3` | **Ascolto da PC**: registrazione della demo suonata dal motore vero dell'app (in tempo reale, con echi e riverbero), 2:35. Basta fare doppio clic. |
| `build-demo.mjs` | Lo script che genera i due file (per modificare note/batteria: `node demo/build-demo.mjs`). |

## Come aprire il progetto completo (build nuova)

1. Metti il file `.nova-project.json` nell'iPad (app **File**, iCloud Drive, oppure AirDrop).
2. Apri **NOVA Synth Studio** → tocca la scheda **SEQ**.
3. Scorri fino alla riga **PROJECT** → tocca **PROGETTI**.
4. Tocca **IMPORTA FILE** (in alto a destra) → scegli `NOVA_Demo_Andalusian_Drift.nova-project.json`.
5. Compare "Caricare …?" → tocca **CARICA**. (Sostituisce il lavoro corrente: se serve, salvalo prima con SALVA.)
6. Premi **▶**. La modalità SONG è già attiva: parte da sola e si ferma alla fine.
7. Per tenerlo tra i tuoi progetti: **SALVA** (riga PROJECT).

Consiglio: in alto scegli **STD** (o **PRO**) e non ECO: ECO dimezza la polifonia e spegne il riverbero grande.

## Piano B: solo MIDI (build già su TestFlight)

1. Scheda **SEQ** → riga con SAV / PATTERNS → **IMPORTA MIDI** → scegli `NOVA_Demo_Andalusian_Drift.mid`.
2. Imposta **BPM 58** (il MIDI non trasporta il tempo) e **SUBDIV 16**.
3. Le 4 tracce suonano col suono del pannello SYNTH (tutte lo stesso): scegli un pad (es. DREAM PAD) e premi ▶ in modalità SONG.

## Com'è fatta la song (1 giro = 8,3 secondi)

| Giri | Cosa succede |
|---|---|
| 1–4 | LA-FA-SOL-MI ×2, poi LA-FA-SOL-RE ×2 — solo pad (TITAN RISE) e drone (ABYSS GATE) |
| 5–8 | Stessa sequenza, entra il lead con glide (NOVA GLIDE LEAD) |
| 9–12 | **Entra la batteria** (cassa a croce, charleston, clap) + basso (TECHNO BASS) + percussioni con eco (NOVA TRIBAL ECHO), tom 3+3+2 tribali |
| 13–16 | **Ritornello**: FA-SOL-LA-MI, melodia più alta e discendente, pad GLASS CATHEDRAL, piatto, cowbell, rullata |
| 17 | Break: solo percussioni con echi, niente cassa |
| 18 | Chiusura: pad e drone su LA |

Accordi: LA minore, FA, SOL, MI maggiore (SOL# = cadenza andalusa) e, nella seconda metà del giro, RE maggiore (FA#).

## Preset nuovi (gratuiti, categoria VIBRANIAM ORIGINALS)

NOVA DEEP DRIFT (pad lento), NOVA GLIDE LEAD (lead legato con glide lungo), NOVA TRIBAL ECHO (percussione tonale con eco).
Gli altri suoni usati sono preset esistenti (alcuni premium: nel progetto sono incorporati, quindi suonano comunque).

## Limiti da conoscere (verificati nel codice)

- **Song**: massimo 16 slot, ognuno ripetibile da 1 a 32 volte; ogni bank dura sempre 8 beat (2 battute). Per questo ogni "giro" della demo è un bank intero con 4 accordi da 2 beat.
- **Banchi**: 32 bank synth (4 tracce ciascuno) e 16 bank batteria. Batteria: 12 voci, volume/tune/decay per voce.
- **Batteria**: ha solo un riverbero piccolo fisso, **nessun delay/eco**. Gli "echi tribali" sono quindi: colpi fantasma scritti nel pattern, code lunghe di tom/cowbell (kit ANALOG) e la traccia T4 con un preset a eco.
- **Registrare con echi**: usa **REC** (registra l'audio vero in tempo reale). **BOUNCE WAV** è offline, suona solo il bank attivo (max 16 battute) e **non** include echo/delay di traccia né il riverbero master.
- **Export audio**: WAV gratuito; MP3, "FLAC" e MIDI richiedono il Founder's Pass. MP3 scarica l'encoder da internet. "FLAC" in realtà è un WAV a 24 bit con estensione .flac. L'export MIDI oggi non include le note delle tracce synth (solo la batteria del bank attivo).
- **Progetti salvati**: 3 gratis / 10 premium, salvati solo dentro l'app (si perdono se disinstalli). Con la PR: pulsante ⬇ per esportare e IMPORTA FILE per riaprire da file.
