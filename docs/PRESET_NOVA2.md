# NOVA 2 — 25 preset nuovi (gratuiti)

Definiti in `src/engine/SynthPresetsNova2.js`, accodati in fondo ai preset di fabbrica.
Nel modale **PRESET** stanno in tre categorie: **NOVA DEEP SPACE**, **GUITAR**, **NOVA ORCHESTRA**
(oppure cerca il nome con 🔍).

Livelli misurati con il motore vero dell'app (render offline, `tools/preset-lab`): picco tra
-3 e -10 dBFS sulla frase di prova, nessun clipping fino ad accordi di 9 note (TUTTI: 30 note).

## NOVA DEEP SPACE (ispirati ad Absynth)

| Preset | Carattere | Uso |
|---|---|---|
| AETHER CATHEDRAL | pad enorme e lento, voce /a/ al centro, shimmer, phaser che va e viene (21 s) | intro, finali, tappeto sotto tutto |
| ORBITAL DRIFT | vetro e campane che girano attorno (auto-pan 0.11 Hz, frequency shifter 0.4 Hz) | arpeggi lenti, accordi tenuti |
| BINAURAL DREAM | **cuffie**: un oscillatore per orecchio, battimento binaurale 1-4 Hz (secondo l'altezza) | ambient, meditativo, sotto la voce |
| BINAURAL ABYSS | **cuffie**: drone grave con battimento lento (1-4 Hz) dentro la testa | note lunghe gravi |
| ABYSSAL CHOIR | coro scuro (vocali O/U), formante, filtro che respira | parti epiche e cupe |
| NEBULA BREATH | respiro di rumore intonato, phaser e granular | transizioni, atmosfere |
| TIME CRYSTAL | campane pizzicate con coda congelata e scintille all'ottava | melodie lente, carillon spaziale |
| FROZEN AURORA | pad "ghiacciato" (granular freeze), larghezza stereo che respira (19 s) | sfondi lunghi |
| HELIOS WIND | PWM + sega digitale, filtro che si apre e chiude in ~20 s, phaser lento | build-up, crescendo |
| SPECTRAL TIDE | frequency shifter a 3 Hz che va e viene (17 s): marea di battimenti | momenti sospesi |
| DEEP SPACE DRONE | organo + sub profondissimi, attacco di 4 s | bordone sotto un intero brano |

## GUITAR (chitarre elettriche, anche con LARSEN)

| Preset | Carattere | Uso |
|---|---|---|
| LARSEN LEAD | solista distorta: tenendo la nota il feedback "sboccia" (1.6 s) | assoli, note lunghe |
| LARSEN HOWL | muro di feedback che ulula all'ottava sopra | climax, finali rumorosi |
| SKY BEND SOLO | assolo anni '70 con glide: le legature tirano la corda, eco lunga | assoli melodici lenti |
| EBOW INFINITE | sustain infinito tipo archetto elettrico | melodie lunghe e cantabili |
| CRUNCH POWER | ritmica crunch per power chord, larga | riff, accordi ritmici |
| CLEAN CHORUS GTR | chitarra pulita pizzicata con chorus | arpeggi, strofe |

Il larsen è ottenuto con: oscillatore 3 sinusoidale ad attacco lento (la nota che si innesca),
comb filter ad alto feedback (il fischio), distorsione, shimmer. Il comb è accordato su **LA**
(110/220 Hz): per altre tonalità cambiare **COMB FREQ** (es. MI = 165 Hz, RE = 147 Hz).
Monofonici con portamento (LARSEN LEAD, SKY BEND SOLO, EBOW INFINITE): suonare legato.

## NOVA ORCHESTRA

| Preset | Carattere | Uso |
|---|---|---|
| TIMPANI ABYSS | timpano profondissimo: battente + corpo + sub un'ottava sotto | colpi nei climax (note LA1-RE2) |
| TUTTI SYNTH ORCHESTRA | ottoni + archi + coro, livello per voce basso | accordi ENORMI (fino a 30 note, v. sotto) |
| STRINGS HORIZON | sezione d'archi larghissima, vibrato d'insieme ritardato | tappeti, melodie lente |
| TITAN BRASS STAB | colpo d'orchestra di ottoni synth | accenti, stacchi |
| CHOIR OF STARS | coro chiaro con shimmer | sopra l'orchestra nei climax |
| PROG GLIDE BASS | basso synth prog anni '70, grosso, glide tra le note | linee di basso con slittamenti |
| ABYSS SUB GLIDE | sub-basso sinusoidale con slittamenti lunghi | sostegno grave, cambi d'accordo |
| PROG PORTA LEAD | lead prog con portamento e vibrato ritardato | assoli synth |

## Limiti veri (verificati nel codice)

- **Polifonia per traccia**: 8 voci in STD, 32 in PRO, 4 in ECO. Un accordo da 30 note si
  ottiene solo in PRO, oppure dividendolo su più tracce del sequencer (4 tracce × 8 = 32 in STD).
- **Binaurale**: il motore non ha un panner 3D (HRTF). Il binaurale è il **battimento** tra due
  oscillatori a frequenze diverse, uno per orecchio: si sente solo in **cuffia**.
- **Modulazioni lente**: LFO (un solo LFO per synth, su pitch o filtro), auto-pan, phaser,
  chorus per oscillatore e 8 automazioni CYCLE (0.5-30 s).
- Nel motore non c'è una trasposizione d'ottava per oscillatore: le "ottave sopra" vengono da
  sub (−1 ottava), pitch shifter e shimmer (+1 ottava).
