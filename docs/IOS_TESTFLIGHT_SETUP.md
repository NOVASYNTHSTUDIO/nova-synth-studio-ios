# NOVA Synth Studio iOS: dal codice a TestFlight (da zero)

Tutto si fa dal browser, nessun Mac. Fai un blocco alla volta.

## BLOCCO A: Apple Developer (developer.apple.com → Account)

1. **Team ID.** Account → *Membership details* → copia **Team ID** (10 caratteri). Servirà come Secret `APPLE_TEAM_ID`.
2. **Identificativo app.** *Certificates, Identifiers & Profiles* → *Identifiers* → **+** → *App IDs* → *App* → Bundle ID **Explicit** = `com.vibraniam.novasynth`. Descrizione: NOVA Synth. Salva.
   (Se esiste già perché hai creato l'app Apple in passato, salta.)

## BLOCCO B: App Store Connect (appstoreconnect.apple.com)

3. **Crea l'app.** *Apps* → **+** → *New App*: Piattaforme **iOS**, Nome "NOVA Synth Studio" (se occupato, scegline uno simile), Lingua primaria Italiano, Bundle ID `com.vibraniam.novasynth`, SKU a piacere (es. `novasynth-ios`).
4. **Chiave API.** *Users and Access* → *Integrations* → *App Store Connect API* → *Team Keys* → **+**. Nome "GitHub", ruolo **App Manager** (o Admin). Poi:
   - copia **Issuer ID** (in alto nella pagina) → Secret `ASC_ISSUER_ID`
   - copia **Key ID** della riga → Secret `ASC_KEY_ID`
   - **scarica il file `.p8`** (si scarica UNA sola volta, conservalo): il suo contenuto → Secret `ASC_KEY_P8`
5. **Tester.** *TestFlight* → *Internal Testing* → aggiungi te stesso (Apple ID che userai sull'iPad). Installa l'app **TestFlight** sull'iPad dall'App Store.

## BLOCCO C: GitHub Secrets

Repo `nova-synth-studio-ios` → *Settings* → *Secrets and variables* → *Actions* → *New repository secret*. Crea:

| Nome | Valore |
|---|---|
| `APPLE_TEAM_ID` | Team ID del punto 1 |
| `ASC_KEY_ID` | Key ID del punto 4 |
| `ASC_ISSUER_ID` | Issuer ID del punto 4 |
| `ASC_KEY_P8` | tutto il testo del file `.p8` (da `-----BEGIN PRIVATE KEY-----` a `-----END PRIVATE KEY-----`) |
| `REVENUECAT_IOS_KEY` | **facoltativo**: public key RevenueCat iOS (inizia con `appl_`). Senza, gli acquisti su iOS restano spenti. |

Non incollare mai questi valori in chat o nel codice.

## BLOCCO D: Lancio

6. Repo → scheda **Actions** → *iOS → TestFlight* → **Run workflow** → versione `1.0.0` → Run.
7. Dopo 15-30 minuti la build compare in App Store Connect → *TestFlight* (stato "Processing", poi pronta). Apri TestFlight sull'iPad e installa.

Firme e certificati li crea Apple da sola grazie alla chiave API: non devi generare nulla a mano.

## Note tecniche (iOS)

- Audio: l'app imposta la sessione audio "playback" (suona anche con lo switch silenzioso) e riprende dopo chiamate/interruzioni. **Da provare sull'iPad**, in particolare il registratore con microfono.
- Registratore: su iOS il formato è MP4/AAC (WebM non esiste su Safari).
- MIDI: Web MIDI non esiste nel WebView iOS, quindi niente MIDI da tastiera USB per ora (serve un plugin nativo CoreMIDI).
- Acquisti: serve prodotto "Founder's Pass" in App Store Connect + app RevenueCat iOS + entitlement `founder_pass` + key `appl_`.
- Build number = numero della run GitHub (sale da solo).
