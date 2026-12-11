/**
 * NOVA — EditableValue.jsx
 * Numero cliccabile/toccabile: mostra `format(value)` (o value grezzo), e al
 * click apre un <input> per digitare il valore preciso. Si edita sempre il
 * valore GREZZO del parametro (stesso dominio di min/max/onCommit) — mai la
 * stringa formattata (%, Hz derivati, notazioni custom tipo "L45"/"R70") —
 * così funziona anche con fmt non invertibili (curve non lineari, mapping
 * pos→Hz) senza dover invertire la trasformazione.
 * Conferma: Invio o blur → parse, clamp a [min,max], onCommit(clamped).
 * Annulla: Esc → nessuna modifica. Input non numerico/vuoto → ripristina
 * il valore precedente (non forza a 0).
 */
import { useEffect, useRef, useState } from "react";

export default function EditableValue({
  value, min, max, onCommit,
  format, precision = 2,
  style, inputStyle,
}) {
  const [editing, setEditing] = useState(false);
  const [draft,   setDraft]   = useState("");
  const inputRef = useRef(null);

  useEffect(() => {
    if (!editing) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [editing]);

  const startEdit = (e) => {
    e.stopPropagation();
    setDraft(Number(value).toFixed(precision));
    setEditing(true);
  };

  const commit = () => {
    const n = parseFloat(draft.replace(",", "."));
    if (Number.isFinite(n)) {
      onCommit(Math.max(min, Math.min(max, n)));
    }
    setEditing(false);
  };

  // Molte tastiere numeriche Android (inputMode="decimal") non hanno il
  // tasto meno: per i parametri con range negativo serve la tastiera
  // testuale, dove il meno è sempre raggiungibile.
  const allowNegative = min < 0;

  if (editing) {
    return (
      <input
        ref={inputRef}
        type="text"
        inputMode={allowNegative ? "text" : "decimal"}
        value={draft}
        onChange={e => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={e => {
          if (e.key === "Enter")  { e.preventDefault(); commit(); }
          if (e.key === "Escape") { e.preventDefault(); setEditing(false); }
        }}
        onPointerDown={e => e.stopPropagation()}
        onMouseDown={e => e.stopPropagation()}
        onClick={e => e.stopPropagation()}
        style={{
          width:"3.8em", textAlign:"center", ...style, ...inputStyle,
          background:"rgba(255,255,255,0.08)", outline:"none",
        }}
      />
    );
  }

  return (
    <span
      onClick={startEdit}
      onPointerDown={e => e.stopPropagation()}
      onMouseDown={e => e.stopPropagation()}
      style={{ cursor:"text", ...style }}
    >
      {format ? format(value) : Number(value).toFixed(precision)}
    </span>
  );
}
