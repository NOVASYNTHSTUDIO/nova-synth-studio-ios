/**
 * NOVA — components/SupportGateModal.jsx
 *
 * Popup "Supporta il progetto": informativa obbligatoria prima dell'acquisto
 * del Founder's Pass. Si applica SOLO al flusso di acquisto a pagamento.
 *
 * E' l'UNICO punto dell'app che chiama purchaseFounderPass(): i tre bottoni in
 * SynthPanel non avviano piu' l'acquisto da soli, aprono questo gate. Cosi' non
 * esiste percorso che arrivi al pagamento senza passare di qui.
 *
 * Perche' chi e' gia' Founder non lo vede: non incontra nemmeno i bottoni che
 * aprono il gate (sono dentro `!isPremium`, e il limite di slot che genera gli
 * altri due non scatta per chi e' premium). E l'unico percorso che assegna lo
 * status senza passare da purchaseFounderPass() e' checkExistingPurchase(),
 * che riconosce l'acquisto gia' presente sull'account Google — compresi i codici
 * promozionali Play riscattati dai beta tester storici.
 */
import { useMemo, useState } from "react";
import { useTheme } from "../theme.js";
import { purchaseFounderPass } from "../engine/purchases.js";
import {
  pickSupportGateLang, getSupportGateStrings,
  SUPPORT_GATE_LANGS, SUPPORT_GATE_LANG_NAMES,
  REQUIRED_CHECKS, DISCORD_URL, SITE_URL,
} from "../i18n/supportGate.js";

const FONT = "'Oswald','Inter','Helvetica Neue',system-ui,sans-serif";

/**
 * @param {() => void}          onClose     chiusura senza acquistare
 * @param {(result) => void}    onPurchased chiamato SOLO ad acquisto riuscito;
 *                                          riceve il result di purchaseFounderPass
 *                                          (con firstPurchase per il popup di benvenuto)
 */
export default function SupportGateModal({ onClose, onPurchased }) {
  const C = useTheme();
  // All'apertura vince il rilevamento automatico dal dispositivo; da li' in poi
  // decide il selettore in testa al popup. Le spunte gia' fatte NON si perdono
  // cambiando lingua: `checks` ha 5 voci in tutte e 7 le lingue, quindi l'array
  // `checked` resta valido e viene solo ri-etichettato.
  const [lang, setLang] = useState(() => pickSupportGateLang());
  const t = useMemo(() => getSupportGateStrings(lang), [lang]);

  const [checked,    setChecked]    = useState(() => t.checks.map(() => false));
  const [purchasing, setPurchasing] = useState(false);
  const [error,      setError]      = useState("");

  // Solo le prime REQUIRED_CHECKS bloccano il pulsante: recensioni e Discord
  // restano facoltative (v. nota in i18n/supportGate.js).
  const requiredOk = checked.slice(0, REQUIRED_CHECKS).every(Boolean);

  const toggle = (i) => setChecked(prev => prev.map((v, j) => (j === i ? !v : v)));

  const handleContinue = async () => {
    if (!requiredOk || purchasing) return;
    setPurchasing(true);
    setError("");
    const result = await purchaseFounderPass();
    setPurchasing(false);
    if (result.success) { onPurchased?.(result); return; }
    if (result.cancelled) return;          // annullato da Play: il gate resta aperto
    setError(result.error || "Acquisto non riuscito");
  };

  const linkStyle = { color:C.accent, fontWeight:700, textDecoration:"underline" };

  return (
    <div
      style={{
        position:"fixed", inset:0, background:"rgba(0,0,0,0.82)", zIndex:210,
        display:"flex", alignItems:"center", justifyContent:"center", padding:16,
      }}
      onClick={e => { if (e.target === e.currentTarget && !purchasing) onClose?.(); }}
    >
      <div style={{
        width:"100%", maxWidth:400, maxHeight:"92vh",
        background:C.panel, border:`1px solid ${C.line}`, borderRadius:14,
        boxShadow:"0 10px 40px rgba(0,0,0,0.55)",
        display:"flex", flexDirection:"column", overflow:"hidden",
      }}>

        {/* ── Selettore lingua — sopra il titolo ──────────────────────────────
            <select> nativo di proposito: su Android il WebView apre il picker
            di sistema, che e' accessibile e usabile a una mano meglio di
            qualunque tendina disegnata a mano. Bloccato durante l'acquisto per
            non cambiare il testo dell'informativa mentre Play e' aperto. */}
        <div style={{
          padding:"10px 16px 9px", borderBottom:`1px solid ${C.line}`,
          display:"flex", alignItems:"center", gap:8,
        }}>
          <span aria-hidden="true" style={{ fontSize:13, lineHeight:1 }}>🌐</span>
          <select
            value={lang}
            onChange={e => setLang(e.target.value)}
            disabled={purchasing}
            aria-label="Language"
            style={{
              flex:1, background:C.sec, color:C.text,
              border:`1px solid ${C.line}`, borderRadius:7,
              padding:"5px 8px", fontFamily:FONT, fontSize:12, fontWeight:700,
              letterSpacing:"0.04em",
              cursor: purchasing ? "default" : "pointer",
              opacity: purchasing ? 0.6 : 1,
            }}>
            {SUPPORT_GATE_LANGS.map(code => (
              <option key={code} value={code}>{SUPPORT_GATE_LANG_NAMES[code]}</option>
            ))}
          </select>
        </div>

        {/* ── Testata ─────────────────────────────────────────────────────── */}
        <div style={{
          padding:"14px 16px 12px", borderBottom:`1px solid ${C.line}`,
          display:"flex", alignItems:"flex-start", gap:10,
        }}>
          <span style={{
            flex:1, fontFamily:FONT, fontWeight:800, fontSize:15, lineHeight:1.3,
            letterSpacing:"0.03em", color:C.text,
          }}>{t.title}</span>
          <button
            onClick={() => { if (!purchasing) onClose?.(); }}
            aria-label="Close"
            style={{
              flexShrink:0, background:"none", border:"none", cursor:"pointer",
              fontFamily:FONT, fontSize:18, lineHeight:1, color:C.dim, padding:0,
            }}>✕</button>
        </div>

        {/* ── Corpo scorrevole ────────────────────────────────────────────── */}
        <div style={{ overflowY:"auto", padding:"14px 16px", display:"flex", flexDirection:"column", gap:14 }}>

          <p style={{
            margin:0, fontFamily:FONT, fontSize:13, lineHeight:1.55, color:C.dim,
          }}>{t.intro}</p>

          {/* Checkbox */}
          <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
            {t.checks.map((text, i) => {
              const isOptional = i >= REQUIRED_CHECKS;
              return (
                <label key={i} style={{
                  display:"flex", alignItems:"flex-start", gap:9, cursor:"pointer",
                }}>
                  <input
                    type="checkbox"
                    checked={checked[i]}
                    onChange={() => toggle(i)}
                    style={{
                      flexShrink:0, width:17, height:17, marginTop:1,
                      accentColor:C.accent, cursor:"pointer",
                    }}
                  />
                  <span style={{
                    fontFamily:FONT, fontSize:12, lineHeight:1.5, color:C.text,
                  }}>
                    {text}
                    {isOptional && (
                      <span style={{
                        marginLeft:6, fontSize:10, fontWeight:700, color:C.dim,
                        letterSpacing:"0.08em", textTransform:"uppercase",
                      }}>({t.optional})</span>
                    )}
                    {i === t.checks.length - 1 && (
                      <>
                        {" "}
                        <a href={DISCORD_URL} target="_blank" rel="noopener noreferrer"
                          style={linkStyle} onClick={e => e.stopPropagation()}>Discord</a>
                      </>
                    )}
                  </span>
                </label>
              );
            })}
          </div>

          {/* Benefit */}
          <div style={{
            background:C.sec, border:`1px solid ${C.line}`, borderRadius:10,
            padding:"11px 13px", display:"flex", flexDirection:"column", gap:7,
          }}>
            <span style={{
              fontFamily:FONT, fontWeight:800, fontSize:11, color:C.accent,
              letterSpacing:"0.12em", textTransform:"uppercase",
            }}>{t.benefitsTitle}</span>
            {t.benefits.map((b, i) => (
              <div key={i} style={{ display:"flex", gap:7, alignItems:"flex-start" }}>
                <span style={{ color:C.accent, fontSize:12, lineHeight:1.5 }}>•</span>
                <span style={{
                  fontFamily:FONT, fontSize:11.5, lineHeight:1.5, color:C.text,
                }}>{b}</span>
              </div>
            ))}
          </div>

          <a href={SITE_URL} target="_blank" rel="noopener noreferrer" style={{
            ...linkStyle, fontFamily:FONT, fontSize:11.5, lineHeight:1.5,
          }}>{t.siteLink}</a>

          {error && (
            <div style={{
              padding:"8px 11px", borderRadius:7,
              background:"rgba(232,98,26,0.08)", border:"1px solid rgba(232,98,26,0.3)",
              fontFamily:FONT, fontSize:11.5, color:"#E8621A", letterSpacing:"0.03em",
            }}>{error}</div>
          )}
        </div>

        {/* ── Piede ───────────────────────────────────────────────────────── */}
        <div style={{ padding:"12px 16px 14px", borderTop:`1px solid ${C.line}` }}>
          <button
            onClick={handleContinue}
            disabled={!requiredOk || purchasing}
            style={{
              width:"100%", padding:"12px 0",
              background: requiredOk ? C.accent : "transparent",
              border: requiredOk ? "none" : `1.5px solid ${C.line}`,
              borderRadius:10,
              cursor: (!requiredOk || purchasing) ? "default" : "pointer",
              fontFamily:FONT, fontWeight:800, fontSize:13,
              letterSpacing:"0.1em", textTransform:"uppercase",
              color: requiredOk ? "#F5F0E8" : C.dim,
              opacity: purchasing ? 0.6 : 1,
            }}>
            {purchasing ? "…" : t.button}
          </button>
        </div>
      </div>
    </div>
  );
}
