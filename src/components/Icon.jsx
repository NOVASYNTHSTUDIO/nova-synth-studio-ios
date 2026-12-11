/**
 * NOVA — Icon.jsx
 * Icone SVG inline (24×24 viewport) — estratto da SynthPanel.jsx così da poter
 * essere riusato anche fuori dai panel (es. bottom bar persistente in App.jsx).
 */
export default function Icon({ name, size = 16, color = "currentColor", style }) {
  const paths = {
    // Oscillatore: onda sinusoidale
    osc: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round"><path d="M2 12 C5 5 7 5 9 12 C11 19 13 19 15 12 C17 5 19 5 22 12"/></svg>,
    // Filtro: imbuto
    filter: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 5h18l-7 9v5l-4-2v-3L3 5z"/></svg>,
    // ADSR: inviluppo
    adsr: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round"><polyline points="2,18 6,6 9,10 13,10 17,18 22,18"/></svg>,
    // LFO: onda triangolare bassa freq
    lfo: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round"><polyline points="2,14 6,6 10,14 14,6 18,14 22,14"/></svg>,
    // EQ: tre bande verticali
    eq: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round"><line x1="5" y1="18" x2="5" y2="10"/><line x1="12" y1="18" x2="12" y2="6"/><line x1="19" y1="18" x2="19" y2="13"/><circle cx="5" cy="9" r="1.5" fill={color} stroke="none"/><circle cx="12" cy="5" r="1.5" fill={color} stroke="none"/><circle cx="19" cy="12" r="1.5" fill={color} stroke="none"/></svg>,
    // Chorus: cerchi concentrici
    chorus: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2"><circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="11"/></svg>,
    // Distortion: onda clippata
    dist: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round"><polyline points="2,15 6,15 8,6 10,18 12,18 14,6 16,18 18,15 22,15"/></svg>,
    // Delay: freccia circolare
    delay: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round"><path d="M12 4 C16.4 4 20 7.6 20 12 C20 16.4 16.4 20 12 20"/><polyline points="8,16 12,20 8,24" style={{transform:"translateY(-4px)"}}/><line x1="8" y1="12" x2="16" y2="12"/><line x1="12" y1="8" x2="12" y2="16"/></svg>,
    // Reverb: camera/spazio
    reverb: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round"><path d="M3 18 L12 6 L21 18"/><path d="M6 18 L12 10 L18 18"/><path d="M9 18 L12 14 L15 18"/></svg>,
    // Flanger: doppia onda
    flanger: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round"><path d="M2 10 C5 4 7 4 9 10 C11 16 13 16 15 10 C17 4 19 4 22 10"/><path d="M2 14 C5 8 7 8 9 14 C11 20 13 20 15 14 C17 8 19 8 22 14" opacity="0.5"/></svg>,
    // Phasing: rotazione
    phasing: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round"><path d="M12 3 A9 9 0 1 1 3 12"/><polyline points="3,8 3,12 7,12"/></svg>,
    // Preset: lista
    preset: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="15" y2="18"/></svg>,
    // Save: floppy
    save: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17,21 17,13 7,13 7,21"/><polyline points="7,3 7,8 15,8"/></svg>,
    // Chevron down/up
    chevD: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round"><polyline points="6,9 12,15 18,9"/></svg>,
    chevU: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round"><polyline points="18,15 12,9 6,15"/></svg>,
    // Power on/off
    power: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round"><path d="M12 2v10"/><path d="M19.1 4.9A10 10 0 1 1 4.9 4.9"/></svg>,
    // Onda quad
    sqwave: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="2,16 2,8 8,8 8,16 14,16 14,8 20,8 20,16 22,16"/></svg>,
    // Sub oscillatore
    sub: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round"><path d="M2 12 C4 7 6 7 8 12 C10 17 12 17 14 12 C16 7 18 7 20 12"/><line x1="2" y1="18" x2="22" y2="18" strokeDasharray="2 3" opacity="0.5"/></svg>,
    // Ottava su/giù
    octU: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round"><polyline points="12,5 12,19"/><polyline points="6,11 12,5 18,11"/></svg>,
    octD: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round"><polyline points="12,19 12,5"/><polyline points="6,13 12,19 18,13"/></svg>,
    // Hold (lucchetto)
    hold: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>,
    // MultiTap
    multi: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round"><line x1="4" y1="12" x2="8" y2="12"/><line x1="10" y1="12" x2="14" y2="12"/><line x1="16" y1="12" x2="20" y2="12"/><circle cx="9" cy="12" r="1.5" fill={color} stroke="none"/><circle cx="15" cy="12" r="1.5" fill={color} stroke="none"/><circle cx="21" cy="12" r="1.5" fill={color} stroke="none"/></svg>,
    // FM: onda modulante che piega la portante
    fm: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round"><path d="M1 12 C3 6 5 6 7 12 C9 18 11 18 13 12"/><line x1="13" y1="12" x2="16" y2="12"/><polyline points="15,9 18,12 15,15"/><path d="M18 8 C19 5 20 5 21 8 C22 11 23 11 24 8" strokeWidth="1.5" opacity="0.7"/></svg>,
    // Stereo Widener: frecce laterali
    stereo: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round"><line x1="12" y1="12" x2="4" y2="12"/><polyline points="7,9 4,12 7,15"/><line x1="12" y1="12" x2="20" y2="12"/><polyline points="17,9 20,12 17,15"/></svg>,
    // Shimmer: stelle/scintille
    shimmer: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round"><line x1="12" y1="2" x2="12" y2="6"/><line x1="12" y1="18" x2="12" y2="22"/><line x1="4.93" y1="4.93" x2="7.76" y2="7.76"/><line x1="16.24" y1="16.24" x2="19.07" y2="19.07"/><line x1="2" y1="12" x2="6" y2="12"/><line x1="18" y1="12" x2="22" y2="12"/><circle cx="12" cy="12" r="3"/></svg>,
    noise: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round"><line x1="2" y1="6" x2="4" y2="6"/><line x1="6" y1="4" x2="6" y2="8"/><line x1="8" y1="6" x2="10" y2="6"/><line x1="12" y1="3" x2="12" y2="9"/><line x1="14" y1="6" x2="16" y2="6"/><line x1="18" y1="4" x2="18" y2="8"/><line x1="20" y1="6" x2="22" y2="6"/><line x1="2" y1="14" x2="4" y2="14"/><line x1="6" y1="12" x2="6" y2="16"/><line x1="8" y1="14" x2="10" y2="14"/><line x1="12" y1="11" x2="12" y2="17"/><line x1="14" y1="14" x2="16" y2="14"/><line x1="18" y1="12" x2="18" y2="16"/><line x1="20" y1="14" x2="22" y2="14"/></svg>,
    saturation: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round"><path d="M2 12 C4 12 4 6 6 6 C8 6 8 18 10 18 C12 18 12 8 14 8 C16 8 16 16 18 16 C20 16 20 12 22 12"/></svg>,
    // Ring Modulator: cerchio con linea traversa e orbite
    ringmod: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="3"/><path d="M12 2 C17 2 22 6.5 22 12 C22 17.5 17 22 12 22"/><path d="M12 2 C7 2 2 6.5 2 12 C2 17.5 7 22 12 22"/><line x1="2" y1="12" x2="22" y2="12"/></svg>,
    wavefold: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round"><path d="M2 12 L6 4 L10 20 L14 4 L18 20 L22 12"/></svg>,
    granular: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="7" r="2"/><circle cx="19" cy="12" r="2"/><circle cx="12" cy="17" r="2"/><line x1="7" y1="12" x2="10" y2="9"/><line x1="14" y1="9" x2="17" y2="12"/><line x1="17" y1="12" x2="14" y2="15"/><line x1="10" y1="15" x2="7" y2="12"/></svg>,
    comb: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round"><line x1="4" y1="20" x2="4" y2="8"/><line x1="8" y1="20" x2="8" y2="5"/><line x1="12" y1="20" x2="12" y2="8"/><line x1="16" y1="20" x2="16" y2="5"/><line x1="20" y1="20" x2="20" y2="8"/><line x1="2" y1="20" x2="22" y2="20"/></svg>,
    pitch: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round"><path d="M12 20 L12 4"/><path d="M8 8 L12 4 L16 8"/><path d="M8 16 L12 20 L16 16"/></svg>,
    bitcrush: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round"><polyline points="2,18 5,18 5,10 8,10 8,14 11,14 11,6 14,6 14,14 17,14 17,10 20,10 20,18 22,18"/></svg>,
    autopan: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round"><path d="M5 12 C5 8 8 5 12 5 C16 5 19 8 19 12"/><path d="M2 12 L5 9 L8 12"/><path d="M22 12 L19 15 L16 12"/></svg>,
    formant: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round"><path d="M3 18 C3 18 5 6 7 12 C9 18 11 6 12 12 C13 18 15 6 17 12 C19 18 21 10 21 10"/></svg>,
    // Frequency Shifter: onda che si spezza/disallinea
    freqshift: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round"><path d="M2 8 C5 3 7 3 9 8 C11 13 13 13 15 8"/><path d="M15 16 C17 11 19 11 21 16 C22.5 19.5 23 19.5 24 18" opacity="0.55"/></svg>,
    // Phaser: onde concentriche con notch (diverso dai cerchi pieni del chorus)
    phaser: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round"><path d="M2 12 C2 7 6.5 3 12 3 C17.5 3 22 7 22 12"/><path d="M5 12 C5 8.7 8.1 6 12 6 C15.9 6 19 8.7 19 12" opacity="0.6"/><line x1="12" y1="16" x2="12" y2="20"/><line x1="9" y1="18" x2="15" y2="18"/></svg>,
    // Tremolo: onda sinusoidale con ampiezza pulsante
    tremolo: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round"><line x1="4" y1="4" x2="4" y2="20"/><line x1="20" y1="4" x2="20" y2="20"/><path d="M4 12 C7 6 9 6 12 12 C15 18 17 18 20 12"/></svg>,
    // Sample & Hold: gradini casuali (diverso dal sine fluido)
    sh: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="2,16 6,16 6,6 10,6 10,19 14,19 14,9 18,9 18,14 22,14"/></svg>,
    // Vocoder: microfono + banco di bande (bandpass filter bank)
    vocoder: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="2" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><line x1="12" y1="18" x2="12" y2="22"/><line x1="8" y1="22" x2="16" y2="22"/></svg>,
    // Settings: ingranaggio
    gear: <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>,
  };
  return (
    <span style={{ display:"inline-flex", alignItems:"center", justifyContent:"center",
      width:size, height:size, flexShrink:0, ...style }}>
      {paths[name] ?? null}
    </span>
  );
}
