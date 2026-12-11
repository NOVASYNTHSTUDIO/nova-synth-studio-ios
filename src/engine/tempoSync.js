// Conversioni divisione ritmica ↔ Hz per rate sincronizzati al BPM globale.
// quarterHz = BPM/60. Le terzine (T) sono 1.5× la divisione dritta corrispondente
// (3 note nel tempo di 2 → durata = 2/3, frequenza = 3/2).
export const SYNC_DIVISIONS = [
  { id: "1/1",   label: "1/1",   mult: 0.25 },
  { id: "1/2",   label: "1/2",   mult: 0.5 },
  { id: "1/4",   label: "1/4",   mult: 1 },
  { id: "1/8",   label: "1/8",   mult: 2 },
  { id: "1/16",  label: "1/16",  mult: 4 },
  { id: "1/32",  label: "1/32",  mult: 8 },
  { id: "1/4T",  label: "1/4T",  mult: 1.5 },
  { id: "1/8T",  label: "1/8T",  mult: 3 },
  { id: "1/16T", label: "1/16T", mult: 6 },
];

export function syncedRateHz(bpm, divisionId) {
  const div = SYNC_DIVISIONS.find(d => d.id === divisionId) ?? SYNC_DIVISIONS[3];
  return (Math.max(1, bpm) / 60) * div.mult;
}
