/**
 * NOVA — padAutomation.js
 * Struttura dati per l'automazione del Motion Pad (vedi MotionPad.jsx),
 * registrata per synth bank + asse:
 *
 *   padAutomation[bank] = {
 *     x: { target: "off" | <chiave MOTION_TARGETS>, values: Array(32) di number|null },
 *     y: { target, values },
 *   }
 *
 * Un solo target per asse per bank (non per-step) — riassegnarlo ri-etichetta
 * l'intera lane, i valori già registrati restano ma vanno reinterpretati contro
 * il nuovo target (stesso compromesso non distruttivo del resto del sequencer).
 *
 * Tenuta SEPARATA da grids/metas/stepLens — MAI dentro allGrids/pianoGrid.
 * Persistita solo quando l'utente salva un pattern/bank esistente (vedi
 * handleMelodicConfirmSave/handleMelodicLoadKit in SequencerPanel.jsx, campo
 * kit.bankPadAutomation), non in streaming continuo.
 */

// = MASTER_STEPS del master clock in Sequencer.js (32 = subdivision massima 16 × 2)
export const PAD_AUTOMATION_STEPS = 32;
// = NUM_BANKS in SequencerPanel.jsx / range di setActiveSynthBank in Sequencer.js
export const NUM_SYNTH_BANKS = 32;

export const makeEmptyAxisAutomation = () => ({
  target: "off",
  values: Array(PAD_AUTOMATION_STEPS).fill(null),
});

export const makeEmptyBankAutomation = () => ({
  x: makeEmptyAxisAutomation(),
  y: makeEmptyAxisAutomation(),
});

export const makeEmptyPadAutomation = () =>
  Array.from({ length: NUM_SYNTH_BANKS }, makeEmptyBankAutomation);

// Copia difensiva di un bankAutomation letto da JSON (kit salvato/localStorage):
// applica i default per campi mancanti/malformati — retrocompatibile con i kit
// salvati prima dell'introduzione del Motion Pad (che non hanno bankPadAutomation).
export function sanitizeBankAutomation(data) {
  const empty = makeEmptyBankAutomation();
  if (!data || typeof data !== "object") return empty;
  const axis = (key) => {
    const src = data[key];
    if (!src || typeof src !== "object") return empty[key];
    const values = Array.isArray(src.values)
      ? Array.from({ length: PAD_AUTOMATION_STEPS }, (_, i) =>
          typeof src.values[i] === "number" ? src.values[i] : null)
      : empty[key].values;
    return { target: typeof src.target === "string" ? src.target : "off", values };
  };
  return { x: axis("x"), y: axis("y") };
}
