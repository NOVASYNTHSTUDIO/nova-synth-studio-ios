/**
 * NOVA — config/founderArea.js
 *
 * Accesso all'area riservata founder su vibraniam.it, mostrato UNA volta sola
 * dopo un acquisto confermato (FounderWelcomeModal in SynthPanel.jsx).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * ATTENZIONE — QUESTA PASSWORD NON E' UN SEGRETO
 *
 * Il valore qui sotto viene compilato dentro il bundle JavaScript e spedito a
 * ogni utente che installa l'app: chiunque apra i file della build puo'
 * leggerlo, esattamente come prima che stesse in questo file. Isolarlo qui lo
 * rende gestibile — facile da ruotare, da escludere da un commit, da sostituire
 * con una lettura da variabile d'ambiente — ma NON lo protegge.
 *
 * Se l'area riservata deve essere davvero riservata, l'unica strada e' una
 * verifica lato server su vibraniam.it (l'app manda una prova d'acquisto, il
 * server risponde), non una stringa nel client.
 *
 * Valore attualmente IN PRODUZIONE, spostato senza modifiche da
 * SynthPanel.jsx:412. Nota: popup_testi_multilingua.md riporta una password
 * diversa ("vibraniam-founder35221"): non e' stata applicata qui perche'
 * cambiarla invaliderebbe l'accesso di chi l'ha gia' ricevuta. Da decidere.
 * ─────────────────────────────────────────────────────────────────────────────
 */
export const FOUNDER_URL      = "https://www.vibraniam.it/founder.html";
export const FOUNDER_PASSWORD = "vibraniam-founder587B";
