/**
 * ============================================================
 *  NOVA  —  SynthPresets.js  v2.0
 *  120 preset professionali divisi per categoria
 * ============================================================
 */
import { isPremiumUnlocked } from './premiumStatus.js';
import { Exporter } from './Exporter.js';
import { NOVA2_PRESETS } from './SynthPresetsNova2.js';

export const WAVE_TYPES = {
  Saw:"sawtooth", Square:"square", Triangle:"triangle", Sine:"sine",
};

export const FREQ = {};
for (let m = 36; m <= 96; m++) FREQ[m] = 440 * Math.pow(2, (m - 69) / 12);
export const REF_FREQ = 261.63;

export const KEY_MAP = {
  z:60,s:61,x:62,d:63,c:64,v:65,g:66,b:67,h:68,n:69,j:70,m:71,
  q:72,"2":73,w:74,"3":75,e:76,r:77,"5":78,t:79,"6":80,y:81,"7":82,u:83,
  ",":72,l:73,".":74,";":75,
};

export const DEFAULTS = {
  osc1Wave:"Saw",  osc1Mix:0.85, osc1Detune:0, osc1Pan:-0.2, osc1FilterFreq:0, osc1Drive:0, osc1ChorusDepth:0, osc1ChorusRate:0.5,
  osc2Wave:"Saw",  osc2Mix:0.0,  osc2Detune:0, osc2Pan: 0.0, osc2FilterFreq:0, osc2Drive:0, osc2ChorusDepth:0, osc2ChorusRate:0.5,
  osc3Wave:"Sine", osc3Mix:0.0,  osc3Detune:0, osc3Pan: 0.2, osc3FilterFreq:0, osc3Drive:0, osc3ChorusDepth:0, osc3ChorusRate:0.5,
  subMix:0.0,
  // ADSR globale (usato come fallback se per-OSC non definito)
  attack:0.03, decay:0.12, sustain:0.80, release:0.35,
  // ADSR per oscillatore (indipendenti)
  osc1Attack:0.03, osc1Hold:0, osc1Decay:0.12, osc1Sustain:0.80, osc1Decay2:0, osc1Sustain2:0, osc1Release:0.35,
  osc2Attack:0.03, osc2Hold:0, osc2Decay:0.12, osc2Sustain:0.80, osc2Decay2:0, osc2Sustain2:0, osc2Release:0.35,
  osc3Attack:0.03, osc3Hold:0, osc3Decay:0.12, osc3Sustain:0.80, osc3Decay2:0, osc3Sustain2:0, osc3Release:0.35,
  subAttack: 0.03, subDecay: 0.12, subSustain: 0.80, subRelease: 0.35,
  lfoRate:0.5, lfoDepth:0.0, lfoTarget:"Pitch",
  // Vibrato "swell": ritardo (s) prima che il LFO parta + tempo di fade-in (s) della depth,
  // ritriggerato ad ogni noteOn — 0/0 (default) = comportamento invariato per tutti i preset esistenti
  lfoDelay:0, lfoFadeTime:0,
  // Modalità monofonica/legato: se true, una nota che arriva mentre la precedente
  // è ancora in release naturale la chiude con un fade rapido (50-80ms) invece di
  // lasciarla scendere con il release lungo — default false = invariato per tutti
  // i preset esistenti (vedi SynthEngine.js noteOn/_release)
  monophonic:false,
  // lfoWave: "Sine" (default, invariato) | "S&H" (Sample & Hold — scatti casuali)
  lfoWave:"Sine",
  lfoRateSync:false, lfoRateSyncDiv:"1/8",
  filterCutoff:1.0, filterResonance:0.0,
  // Tipo filtro: "lowpass" (default, invariato per i preset esistenti) |
  // "highpass" | "bandpass" | "notch" — nomi = BiquadFilterNode.type nativi
  filterType:"lowpass",
  eqLow:0.5, eqMid:0.5, eqHigh:0.5,
  chorus:0.0, chorusRate:0.5, chorusDepth:0.0,
  delayMix:0.0, delayTime:0.35, delayFeedback:0.35,
  multiTapMix:0.0, multiTapBPM:120, multiTapTaps:3,
  flangerMix:0.0, flangerDepth:0.5, flangerRate:0.5,
  distortionMix:0.0, distortionDrive:0.5,
  reverbMix:0.0, reverbType:"plate", reverbDecay:0.6, reverbPreDelay:0.02,
  // ON/OFF per oscillatore
  osc1Active:true, osc2Active:true, osc3Active:true, subActive:true,
  // Leslie profondita' (0=minima 1=massima)
  leslieDepth:0.7,
  leslieMode:0, pitchBendRange:2, pitchBendValue:0, volume:0.85,
  // Nuovi FX
  // Noise Oscillator
  noiseMix:0.0, noiseColor:0.5, noiseQ:0.8, noiseTune:0,
  // Soft Saturation
  softSatAmount:0.1,
  stereoWidth:0.0,
  shimmerAmount:0.0,
  ringMix:0.0, ringFreq:440,
  wavefoldMix:0.0, wavefoldAmount:0.5,
  granularMix:0.0, granularFreeze:0.85,
  combMix:0.0, combFreq:220, combFeedback:0.7,
  pitchMix:0.0, pitchShift:0,
  bitMix:0.0, bitDepth:8,
  autoPanMix:0.0, autoPanRate:1.0, autoPanDepth:0.8,
  formantMix:0.0, formantVowel:0,
  // Frequency Shifter (SSB approssimato, diverso dal Pitch Shifter)
  // freqShiftFine si SOMMA a freqShiftAmount per lo shift finale (coarse/fine tune)
  freqShiftMix:0.0, freqShiftAmount:0, freqShiftFine:0,
  // Phaser (allpass in cascata, diverso dal Flanger)
  phaserMix:0.0, phaserRate:0.5, phaserDepth:0.5, phaserFeedback:0.0,
  // Tremolo (AM di ampiezza, diverso dall'Auto-Pan)
  tremoloMix:0.0, tremoloRate:5.0, tremoloWave:0,
  tremoloRateSync:false, tremoloRateSyncDiv:"1/8",
  // FM Synthesis (OSC2 modula la frequenza di OSC1)
  // fmVel: quanto la velocity apre l'indice FM (0 = spento, come prima).
  // Serve agli strumenti a corda percossa: un tocco piu' forte deve produrre
  // piu' armoniche, non solo piu' volume. Vedi SynthEngine._programVoice.
  fmAmount:0, fmRatio:1.0, fmEnvelope:0, fmFeedback:0, fmVel:0,
  // Filter Envelope
  filterEnvAmount:0, filterEnvAttack:0.05, filterEnvDecay:0.3, filterEnvSustain:0.3,
  portamento: 0,
  // Automazione ciclica per-parametro (8 knob CYCLE): valore = durata ciclo in
  // secondi (0 = OFF, invariato; range utile 0.5-30). Il parametro sale da 0 al
  // valore del knob principale e riscende, in loop, per la durata impostata.
  softSatMixCycle:0, widenerMixCycle:0, freqShiftMixCycle:0,
  phaserMixCycle:0, phaserRateCycle:0, combFreqCycle:0,
  wavefolderMixCycle:0, wavefolderFoldCycle:0,
};

// ─── Shorthand per preset (tutti i campi non specificati prendono DEFAULTS) ──
const P = (name, o) => ({ name, ...o });
const DEF = DEFAULTS;

export const FACTORY = [

  // ════════════════════════════════════════════════════════
  //  LEADS  (20)
  // ════════════════════════════════════════════════════════

  P("MOOG LEAD",{
    osc1Wave:"Saw",osc1Mix:1.0,osc1Detune:0,
    osc2Wave:"Square",osc2Mix:0.5,osc2Detune:0,
    osc3Wave:"Sine",osc3Mix:0.0,subMix:0.1,
    attack:0.01,decay:0.18,sustain:0.75,release:0.25,
    filterCutoff:0.72,filterResonance:0.25,
    // Filter envelope: è la firma del ladder Moog, il cutoff si apre di scatto
    // sull'attacco e ricade sul sustain.
    filterEnvAmount:0.45,filterEnvAttack:0.008,filterEnvDecay:0.22,filterEnvSustain:0.35,
    eqLow:0.5,eqMid:0.6,eqHigh:0.5,
    chorus:0.0,delayMix:0.1,delayTime:0.3,delayFeedback:0.3,
    reverbMix:0.1,reverbType:"plate",reverbDecay:0.4,
    // Wavefolder tenuto basso: aggiunge la grana armonica dell'overdrive del
    // ladder senza spostare il timbro verso il digitale. Il FOLD respira lento.
    wavefoldMix:0.18,wavefoldAmount:0.3,wavefolderFoldCycle:9,
    // Il Minimoog è monofonico con glide: qui la coda di release non si
    // sovrappone più alla nota nuova e le legature scivolano.
    monophonic:true,portamento:0.05,
    distortionMix:0.05,leslieMode:0,volume:0.85,
  }),

  P("JUPITER LEAD",{
    osc1Wave:"Saw",osc1Mix:1.0,osc1Detune:0,
    osc2Wave:"Saw",osc2Mix:0.7,osc2Detune:0.08,
    osc3Wave:"Square",osc3Mix:0.3,osc3Detune:0,subMix:0.0,
    attack:0.01,decay:0.15,sustain:0.80,release:0.3,
    filterCutoff:0.85,filterResonance:0.15,
    eqLow:0.5,eqMid:0.55,eqHigh:0.55,
    chorus:0.4,chorusRate:0.6,chorusDepth:0.3,
    delayMix:0.15,delayTime:0.375,delayFeedback:0.35,
    reverbMix:0.12,reverbType:"plate",reverbDecay:0.45,
    distortionMix:0.0,leslieMode:0,volume:0.85,
  }),

  P("PROPHET LEAD",{
    osc1Wave:"Saw",osc1Mix:0.9,osc1Detune:0,
    osc2Wave:"Saw",osc2Mix:0.6,osc2Detune:0.05,
    osc3Wave:"Sine",osc3Mix:0.0,subMix:0.0,
    attack:0.02,decay:0.2,sustain:0.70,release:0.35,
    filterCutoff:0.78,filterResonance:0.2,
    eqLow:0.48,eqMid:0.55,eqHigh:0.52,
    chorus:0.2,chorusRate:0.4,chorusDepth:0.2,
    delayMix:0.2,delayTime:0.333,delayFeedback:0.4,
    reverbMix:0.15,reverbType:"plate",reverbDecay:0.5,
    distortionMix:0.0,leslieMode:0,volume:0.85,
  }),

  P("TB303 ACID",{
    osc1Wave:"Saw", osc1Mix:1.0, osc1Pan:0, osc1Drive:0.5, osc1FilterFreq:0.6,
    osc2Wave:"Square", osc2Mix:0.3, osc2Detune:0.02, osc2Pan:0,
    osc3Wave:"Sine", osc3Mix:0.1, osc3Pan:0,
    osc1Attack:0.001, osc1Hold:0, osc1Decay:0.3, osc1Sustain:0.4, osc1Decay2:0, osc1Sustain2:0.4, osc1Release:0.1,
    osc2Attack:0.001, osc2Hold:0, osc2Decay:0.2, osc2Sustain:0.3, osc2Decay2:0, osc2Sustain2:0.3, osc2Release:0.08,
    attack:0.001, decay:0.3, sustain:0.4, release:0.1,
    filterCutoff:0.45, filterResonance:0.65,
    filterEnvAmount:0.5, filterEnvAttack:0.005, filterEnvDecay:0.25, filterEnvSustain:0.3,
    lfoRate:0, lfoDepth:0,
    distortionMix:0.15, distortionDrive:0.6,
    reverbMix:0.08, reverbType:"plate", reverbDecay:0.4,
    delayMix:0.2, delayTime:0.375, delayFeedback:0.4,
    eqLow:0.55, eqMid:0.52, eqHigh:0.48,
    volume:0.82,
  }),

  P("CS80 LEAD",{
    osc1Wave:"Saw",osc1Mix:1.0,osc1Detune:0,
    osc2Wave:"Saw",osc2Mix:0.8,osc2Detune:0.06,
    osc3Wave:"Square",osc3Mix:0.3,osc3Detune:0,subMix:0.15,
    attack:0.05,decay:0.3,sustain:0.85,release:0.5,
    filterCutoff:0.80,filterResonance:0.18,
    eqLow:0.52,eqMid:0.58,eqHigh:0.5,
    chorus:0.3,chorusRate:0.5,chorusDepth:0.25,
    delayMix:0.1,delayTime:0.4,delayFeedback:0.35,
    reverbMix:0.2,reverbType:"plate",reverbDecay:0.55,
    distortionMix:0.05,leslieMode:0,volume:0.85,
  }),

  P("SUPERSAW LEAD",{
    osc1Wave:"Saw", osc1Mix:0.9, osc1Pan:-0.3, osc1ChorusDepth:0.4, osc1ChorusRate:0.8,
    osc2Wave:"Saw", osc2Mix:0.85, osc2Detune:0.015, osc2Pan:0.3, osc2ChorusDepth:0.35, osc2ChorusRate:1.1,
    osc3Wave:"Saw", osc3Mix:0.6, osc3Detune:-0.012, osc3Pan:0,
    osc1Attack:0.008, osc1Hold:0, osc1Decay:0.1, osc1Sustain:0.9, osc1Decay2:0, osc1Sustain2:0.9, osc1Release:0.3,
    osc2Attack:0.01, osc2Hold:0, osc2Decay:0.1, osc2Sustain:0.88, osc2Decay2:0, osc2Sustain2:0.88, osc2Release:0.3,
    osc3Attack:0.012, osc3Hold:0, osc3Decay:0.1, osc3Sustain:0.85, osc3Decay2:0, osc3Sustain2:0.85, osc3Release:0.3,
    attack:0.008, decay:0.1, sustain:0.9, release:0.3,
    filterCutoff:0.75, filterResonance:0.1,
    stereoWidth:0.5,
    reverbMix:0.15, reverbType:"plate", reverbDecay:0.6,
    chorus:0.3, chorusRate:0.6, chorusDepth:0.2,
    eqLow:0.48, eqMid:0.5, eqHigh:0.55,
    volume:0.80,
  }),

  P("SYNC LEAD",{
    osc1Wave:"Saw", osc1Mix:0.9, osc1Pan:-0.15, osc1Drive:0.3,
    osc2Wave:"Saw", osc2Mix:0.7, osc2Detune:0.02, osc2Pan:0.15, osc2Drive:0.2,
    osc3Wave:"Square", osc3Mix:0.3, osc3Pan:0,
    osc1Attack:0.002, osc1Hold:0, osc1Decay:0.15, osc1Sustain:0.85, osc1Decay2:0, osc1Sustain2:0.85, osc1Release:0.2,
    osc2Attack:0.003, osc2Hold:0, osc2Decay:0.15, osc2Sustain:0.82, osc2Decay2:0, osc2Sustain2:0.82, osc2Release:0.2,
    attack:0.002, decay:0.15, sustain:0.85, release:0.2,
    filterCutoff:0.70, filterResonance:0.2,
    filterEnvAmount:0.3, filterEnvAttack:0.01, filterEnvDecay:0.2, filterEnvSustain:0.3,
    lfoRate:4.0, lfoDepth:0.15, lfoTarget:"Pitch",
    reverbMix:0.12, reverbType:"plate", reverbDecay:0.5,
    eqLow:0.5, eqMid:0.52, eqHigh:0.52,
    volume:0.82,
  }),

  P("SCREAMING LEAD",{
    osc1Wave:"Saw",osc1Mix:1.0,osc1Detune:0,
    osc2Wave:"Square",osc2Mix:0.6,osc2Detune:0.04,
    osc3Wave:"Saw",osc3Mix:0.4,osc3Detune:0.08,subMix:0.0,
    attack:0.005,decay:0.08,sustain:0.9,release:0.2,
    filterCutoff:0.92,filterResonance:0.3,
    eqLow:0.45,eqMid:0.65,eqHigh:0.62,
    chorus:0.1,delayMix:0.15,delayTime:0.333,delayFeedback:0.4,
    reverbMix:0.08,reverbType:"plate",reverbDecay:0.35,
    distortionMix:0.35,distortionDrive:0.7,leslieMode:0,volume:0.80,
  }),

  P("PWM LEAD",{
    osc1Wave:"PWM", osc1Mix:0.9, osc1Pan:-0.2,
    osc2Wave:"PWM", osc2Mix:0.75, osc2Detune:0.018, osc2Pan:0.2,
    osc3Wave:"Sine", osc3Mix:0.2, osc3Pan:0,
    osc1Attack:0.005, osc1Hold:0, osc1Decay:0.2, osc1Sustain:0.88, osc1Decay2:0, osc1Sustain2:0.88, osc1Release:0.25,
    osc2Attack:0.008, osc2Hold:0, osc2Decay:0.2, osc2Sustain:0.85, osc2Decay2:0, osc2Sustain2:0.85, osc2Release:0.25,
    attack:0.005, decay:0.2, sustain:0.88, release:0.25,
    filterCutoff:0.72, filterResonance:0.08,
    // lfoDepth va moltiplicato per 600 cent dal motore: 0.08 dava 48 cent,
    // quasi un quarto di tono — il preset suonava stonato. 0.015 = 9 cent,
    // un vibrato percepibile come tale e non come intonazione sbagliata.
    lfoRate:0.5, lfoDepth:0.015, lfoTarget:"Pitch",
    chorus:0.25, chorusRate:0.5, chorusDepth:0.2,
    reverbMix:0.18, reverbType:"plate", reverbDecay:0.7,
    stereoWidth:0.3,
    eqLow:0.5, eqMid:0.5, eqHigh:0.52,
    volume:0.82,
  }),

  P("FUNKY LEAD",{
    osc1Wave:"Square",osc1Mix:0.9,osc1Detune:0,
    osc2Wave:"Saw",osc2Mix:0.4,osc2Detune:0,
    osc3Wave:"Sine",osc3Mix:0.0,subMix:0.15,
    attack:0.005,decay:0.2,sustain:0.5,release:0.2,
    filterCutoff:0.65,filterResonance:0.4,
    eqLow:0.55,eqMid:0.6,eqHigh:0.5,
    chorus:0.15,delayMix:0.1,delayTime:0.25,delayFeedback:0.25,
    reverbMix:0.08,reverbType:"plate",reverbDecay:0.3,
    distortionMix:0.1,leslieMode:0,volume:0.85,
  }),

  P("ARP ODYSSEY",{
    osc1Wave:"Saw",osc1Mix:1.0,osc1Detune:0,
    osc2Wave:"Square",osc2Mix:0.7,osc2Detune:0.02,
    osc3Wave:"Sine",osc3Mix:0.0,subMix:0.0,
    attack:0.01,decay:0.22,sustain:0.65,release:0.3,
    filterCutoff:0.70,filterResonance:0.28,
    eqLow:0.5,eqMid:0.58,eqHigh:0.52,
    chorus:0.1,delayMix:0.12,delayTime:0.3,delayFeedback:0.3,
    reverbMix:0.12,reverbType:"plate",reverbDecay:0.4,
    distortionMix:0.08,leslieMode:0,volume:0.85,
  }),

  P("KORG MS20",{
    osc1Wave:"Saw",osc1Mix:1.0,osc1Detune:0,
    osc2Wave:"Square",osc2Mix:0.6,osc2Detune:0.03,
    osc3Wave:"Sine",osc3Mix:0.0,subMix:0.2,
    attack:0.008,decay:0.3,sustain:0.6,release:0.25,
    filterCutoff:0.62,filterResonance:0.45,
    eqLow:0.55,eqMid:0.55,eqHigh:0.48,
    chorus:0.0,delayMix:0.08,delayTime:0.28,delayFeedback:0.28,
    reverbMix:0.08,reverbType:"plate",reverbDecay:0.35,
    distortionMix:0.12,distortionDrive:0.55,leslieMode:0,volume:0.85,
  }),

  P("FLANGER LEAD",{
    osc1Wave:"Saw",osc1Mix:1.0,osc1Detune:0,
    osc2Wave:"Saw",osc2Mix:0.6,osc2Detune:0.05,
    osc3Wave:"Sine",osc3Mix:0.0,subMix:0.0,
    attack:0.01,decay:0.15,sustain:0.82,release:0.3,
    filterCutoff:0.85,filterResonance:0.1,
    filterEnvAmount:0.3,filterEnvAttack:0.01,filterEnvDecay:0.18,filterEnvSustain:0.4,
    eqLow:0.5,eqMid:0.5,eqHigh:0.55,
    chorus:0.0,flangerMix:0.6,flangerDepth:0.7,flangerRate:0.4,
    // Flanger + Phaser impilati: è lo stack di modulazione anni '70. Il RATE del
    // phaser cicla fino a fermarsi e ripartire, così i due notch non restano mai
    // in fase tra loro e lo sweep non diventa mai periodico prevedibile.
    phaserMix:0.35,phaserRate:0.6,phaserDepth:0.55,phaserFeedback:0.3,phaserRateCycle:12,
    delayMix:0.1,delayTime:0.333,delayFeedback:0.35,
    reverbMix:0.1,reverbType:"plate",reverbDecay:0.4,
    stereoWidth:0.3,
    distortionMix:0.0,leslieMode:0,volume:0.85,
  }),

  P("PORTAMENTO LEAD",{
    osc1Wave:"Saw",osc1Mix:1.0,osc1Detune:0,
    osc2Wave:"Sine",osc2Mix:0.3,osc2Detune:0,
    osc3Wave:"Sine",osc3Mix:0.0,subMix:0.1,
    attack:0.08,decay:0.2,sustain:0.88,release:0.5,
    portamento:0.12,
    filterCutoff:0.82,filterResonance:0.12,
    eqLow:0.5,eqMid:0.52,eqHigh:0.5,
    chorus:0.3,chorusRate:0.5,chorusDepth:0.25,
    delayMix:0.2,delayTime:0.4,delayFeedback:0.4,
    reverbMix:0.2,reverbType:"plate",reverbDecay:0.5,
    distortionMix:0.0,leslieMode:0,volume:0.85,
  }),

  P("DIRTY LEAD",{
    osc1Wave:"Square",osc1Mix:1.0,osc1Detune:0,
    osc2Wave:"Saw",osc2Mix:0.8,osc2Detune:0.06,
    osc3Wave:"Square",osc3Mix:0.4,osc3Detune:0.12,subMix:0.0,
    attack:0.005,decay:0.1,sustain:0.88,release:0.2,
    filterCutoff:0.80,filterResonance:0.22,
    eqLow:0.52,eqMid:0.62,eqHigh:0.55,
    chorus:0.1,delayMix:0.1,delayTime:0.3,delayFeedback:0.3,
    reverbMix:0.08,reverbType:"plate",reverbDecay:0.35,
    distortionMix:0.4,distortionDrive:0.72,leslieMode:0,volume:0.80,
  }),

  P("AIRY LEAD",{
    osc1Wave:"Triangle",osc1Mix:0.8,osc1Detune:0,
    osc2Wave:"Sine",osc2Mix:0.5,osc2Detune:0.04,
    osc3Wave:"Sine",osc3Mix:0.2,osc3Detune:0,subMix:0.0,
    attack:0.05,decay:0.25,sustain:0.75,release:0.6,
    filterCutoff:0.9,filterResonance:0.05,
    eqLow:0.42,eqMid:0.5,eqHigh:0.62,
    chorus:0.4,chorusRate:0.6,chorusDepth:0.3,
    delayMix:0.25,delayTime:0.375,delayFeedback:0.4,
    reverbMix:0.35,reverbType:"plate",reverbDecay:0.6,
    distortionMix:0.0,leslieMode:0,volume:0.85,
  }),

  P("OBX LEAD",{
    osc1Wave:"Saw",osc1Mix:1.0,osc1Detune:0,
    osc2Wave:"Saw",osc2Mix:0.85,osc2Detune:0.07,
    osc3Wave:"Square",osc3Mix:0.35,osc3Detune:0,subMix:0.0,
    attack:0.02,decay:0.18,sustain:0.85,release:0.4,
    filterCutoff:0.82,filterResonance:0.18,
    eqLow:0.5,eqMid:0.58,eqHigh:0.52,
    chorus:0.35,chorusRate:0.55,chorusDepth:0.3,
    delayMix:0.15,delayTime:0.333,delayFeedback:0.38,
    reverbMix:0.15,reverbType:"plate",reverbDecay:0.5,
    distortionMix:0.0,leslieMode:0,volume:0.85,
  }),

  P("TECHNO LEAD",{
    osc1Wave:"Square",osc1Mix:1.0,osc1Detune:0,
    osc2Wave:"Saw",osc2Mix:0.7,osc2Detune:0.04,
    osc3Wave:"Sine",osc3Mix:0.0,subMix:0.0,
    attack:0.005,decay:0.12,sustain:0.9,release:0.15,
    filterCutoff:0.78,filterResonance:0.38,
    filterEnvAmount:0.4,filterEnvAttack:0.004,filterEnvDecay:0.14,filterEnvSustain:0.45,
    eqLow:0.5,eqMid:0.55,eqHigh:0.5,
    chorus:0.1,delayMix:0.12,delayTime:0.25,delayFeedback:0.35,
    reverbMix:0.06,reverbType:"plate",reverbDecay:0.3,
    // Comb accordato in zona medio-bassa: dà la risonanza metallica tipica del
    // techno. La FREQ ciclata su 6s è il movimento che il preset non aveva.
    combMix:0.28,combFreq:180,combFeedback:0.62,combFreqCycle:6,
    // Lead techno suonato in mono, con glide corto tra le note legate.
    monophonic:true,portamento:0.03,
    distortionMix:0.12,leslieMode:0,volume:0.85,
  }),

  P("TRANCE LEAD",{
    osc1Wave:"Saw", osc1Mix:1.0, osc1Pan:-0.25, osc1ChorusDepth:0.3, osc1ChorusRate:0.6,
    osc2Wave:"Saw", osc2Mix:0.9, osc2Detune:0.012, osc2Pan:0.25, osc2ChorusDepth:0.25, osc2ChorusRate:0.8,
    osc3Wave:"Square", osc3Mix:0.3, osc3Detune:-0.008, osc3Pan:0,
    osc1Attack:0.003, osc1Hold:0, osc1Decay:0.12, osc1Sustain:0.92, osc1Decay2:0, osc1Sustain2:0.92, osc1Release:0.25,
    osc2Attack:0.004, osc2Hold:0, osc2Decay:0.12, osc2Sustain:0.90, osc2Decay2:0, osc2Sustain2:0.90, osc2Release:0.25,
    attack:0.003, decay:0.12, sustain:0.92, release:0.25,
    filterCutoff:0.78, filterResonance:0.12,
    filterEnvAmount:0.2, filterEnvAttack:0.01, filterEnvDecay:0.15, filterEnvSustain:0.3,
    stereoWidth:0.45,
    reverbMix:0.2, reverbType:"plate", reverbDecay:0.8,
    delayMix:0.15, delayTime:0.25, delayFeedback:0.35,
    eqLow:0.48, eqMid:0.5, eqHigh:0.55,
    volume:0.82,
  }),

  P("UNISON LEAD",{
    osc1Wave:"Saw",osc1Mix:1.0,osc1Detune:0,
    osc2Wave:"Saw",osc2Mix:0.95,osc2Detune:0.12,
    osc3Wave:"Saw",osc3Mix:0.9,osc3Detune:0.08,subMix:0.0,
    attack:0.01,decay:0.12,sustain:0.92,release:0.4,
    filterCutoff:0.86,filterResonance:0.12,
    eqLow:0.5,eqMid:0.5,eqHigh:0.58,
    chorus:0.6,chorusRate:1.0,chorusDepth:0.5,
    delayMix:0.2,delayTime:0.333,delayFeedback:0.4,
    reverbMix:0.2,reverbType:"plate",reverbDecay:0.5,
    distortionMix:0.0,leslieMode:0,volume:0.80,
  }),

  // ════════════════════════════════════════════════════════
  //  PADS  (20)
  // ════════════════════════════════════════════════════════

  P("JUNO PAD",{
    osc1Wave:"Saw",osc1Mix:0.9,osc1Detune:0,
    osc2Wave:"Saw",osc2Mix:0.6,osc2Detune:0.05,
    osc3Wave:"Square",osc3Mix:0.2,osc3Detune:0,subMix:0.15,
    attack:0.28,decay:0.2,sustain:0.82,release:0.75,
    filterCutoff:0.82,filterResonance:0.0,
    eqLow:0.55,eqMid:0.5,eqHigh:0.45,
    chorus:0.7,chorusRate:0.4,chorusDepth:0.35,
    delayMix:0.1,delayTime:0.4,delayFeedback:0.35,
    reverbMix:0.3,reverbType:"plate",reverbDecay:0.7,
    distortionMix:0.0,leslieMode:0,volume:0.85,
  }),

  P("JUPITER PAD",{
    osc1Wave:"Saw",osc1Mix:0.85,osc1Detune:0,
    osc2Wave:"Saw",osc2Mix:0.75,osc2Detune:0.07,
    osc3Wave:"Triangle",osc3Mix:0.3,osc3Detune:0,subMix:0.1,
    attack:0.4,decay:0.3,sustain:0.88,release:1.0,
    filterCutoff:0.78,filterResonance:0.05,
    eqLow:0.5,eqMid:0.5,eqHigh:0.48,
    chorus:0.55,chorusRate:0.5,chorusDepth:0.3,
    delayMix:0.12,delayTime:0.45,delayFeedback:0.38,
    reverbMix:0.35,reverbType:"bigplate",reverbDecay:0.75,
    distortionMix:0.0,leslieMode:0,volume:0.85,
  }),

  P("CS80 PAD",{
    osc1Wave:"Saw",osc1Mix:0.9,osc1Detune:0,
    osc2Wave:"Saw",osc2Mix:0.8,osc2Detune:0.06,
    osc3Wave:"Square",osc3Mix:0.25,osc3Detune:0,subMix:0.1,
    attack:0.5,decay:0.4,sustain:0.9,release:1.2,
    filterCutoff:0.75,filterResonance:0.08,
    eqLow:0.52,eqMid:0.52,eqHigh:0.48,
    chorus:0.5,chorusRate:0.45,chorusDepth:0.3,
    delayMix:0.1,delayTime:0.5,delayFeedback:0.38,
    reverbMix:0.4,reverbType:"bigplate",reverbDecay:0.8,
    distortionMix:0.0,leslieMode:0,volume:0.85,
  }),

  P("WARM PAD",{
    osc1Wave:"Triangle", osc1Mix:0.85, osc1Pan:-0.25, osc1ChorusDepth:0.3, osc1ChorusRate:0.3,
    osc2Wave:"Sine", osc2Mix:0.7, osc2Detune:0.012, osc2Pan:0.25, osc2ChorusDepth:0.25, osc2ChorusRate:0.4,
    osc3Wave:"SoftSine", osc3Mix:0.4, osc3Pan:0,
    osc1Attack:0.6, osc1Hold:0, osc1Decay:0.3, osc1Sustain:0.85, osc1Decay2:0, osc1Sustain2:0.85, osc1Release:0.8,
    osc2Attack:0.8, osc2Hold:0, osc2Decay:0.3, osc2Sustain:0.82, osc2Decay2:0, osc2Sustain2:0.82, osc2Release:1.0,
    osc3Attack:1.0, osc3Hold:0, osc3Decay:0.4, osc3Sustain:0.78, osc3Decay2:0, osc3Sustain2:0.78, osc3Release:1.2,
    attack:0.6, decay:0.3, sustain:0.85, release:0.8,
    filterCutoff:0.65, filterResonance:0.05,
    chorus:0.3, chorusRate:0.4, chorusDepth:0.2,
    reverbMix:0.35, reverbType:"hall", reverbDecay:1.2,
    stereoWidth:0.35,
    eqLow:0.55, eqMid:0.5, eqHigh:0.45,
    volume:0.80,
  }),

  P("SPACE PAD",{
    osc1Wave:"Saw",osc1Mix:0.7,osc1Detune:0,
    osc2Wave:"Triangle",osc2Mix:0.6,osc2Detune:0.08,
    osc3Wave:"Sine",osc3Mix:0.4,osc3Detune:0.05,subMix:0.0,
    attack:0.8,decay:0.5,sustain:0.82,release:1.5,
    filterCutoff:0.68,filterResonance:0.12,
    eqLow:0.45,eqMid:0.5,eqHigh:0.58,
    chorus:0.6,chorusRate:0.3,chorusDepth:0.4,
    delayMix:0.3,delayTime:0.6,delayFeedback:0.5,
    reverbMix:0.55,reverbType:"bigplate",reverbDecay:0.9,
    distortionMix:0.0,leslieMode:0,volume:0.82,
  }),

  P("CHOIR PAD",{
    osc1Wave:"Saw",osc1Mix:0.8,osc1Detune:0,
    osc2Wave:"Saw",osc2Mix:0.7,osc2Detune:0.09,
    osc3Wave:"Triangle",osc3Mix:0.5,osc3Detune:0.05,subMix:0.0,
    attack:0.6,decay:0.4,sustain:0.88,release:1.2,
    filterCutoff:0.72,filterResonance:0.05,
    eqLow:0.48,eqMid:0.55,eqHigh:0.52,
    chorus:0.65,chorusRate:0.5,chorusDepth:0.4,
    delayMix:0.15,delayTime:0.5,delayFeedback:0.4,
    reverbMix:0.5,reverbType:"bigplate",reverbDecay:0.85,
    distortionMix:0.0,leslieMode:0,volume:0.82,
  }),

  P("DARK PAD",{
    osc1Wave:"Square",osc1Mix:0.8,osc1Detune:0,
    osc2Wave:"Saw",osc2Mix:0.6,osc2Detune:0.07,
    osc3Wave:"Triangle",osc3Mix:0.3,osc3Detune:0,subMix:0.3,
    attack:0.5,decay:0.5,sustain:0.85,release:1.4,
    filterCutoff:0.45,filterResonance:0.1,
    eqLow:0.62,eqMid:0.48,eqHigh:0.38,
    chorus:0.4,chorusRate:0.3,chorusDepth:0.3,
    delayMix:0.2,delayTime:0.6,delayFeedback:0.45,
    reverbMix:0.5,reverbType:"bigplate",reverbDecay:0.9,
    distortionMix:0.05,leslieMode:0,volume:0.82,
  }),

  P("CINEMATIC PAD",{
    osc1Wave:"Saw",osc1Mix:0.85,osc1Detune:0,
    osc2Wave:"Saw",osc2Mix:0.75,osc2Detune:0.06,
    osc3Wave:"Sine",osc3Mix:0.35,osc3Detune:0,subMix:0.2,
    attack:1.0,decay:0.6,sustain:0.9,release:2.0,
    filterCutoff:0.72,filterResonance:0.05,
    eqLow:0.52,eqMid:0.5,eqHigh:0.5,
    chorus:0.5,chorusRate:0.4,chorusDepth:0.35,
    delayMix:0.2,delayTime:0.5,delayFeedback:0.45,
    reverbMix:0.6,reverbType:"bigplate",reverbDecay:0.92,
    distortionMix:0.0,leslieMode:0,volume:0.82,
  }),

  P("CRYSTAL PAD",{
    osc1Wave:"Triangle",osc1Mix:0.7,osc1Detune:0,
    osc2Wave:"Triangle",osc2Mix:0.6,osc2Detune:0.05,
    osc3Wave:"Sine",osc3Mix:0.4,osc3Detune:0.08,subMix:0.0,
    attack:0.3,decay:0.4,sustain:0.75,release:1.0,
    filterCutoff:0.88,filterResonance:0.08,
    eqLow:0.4,eqMid:0.5,eqHigh:0.68,
    chorus:0.5,chorusRate:0.7,chorusDepth:0.35,
    delayMix:0.25,delayTime:0.375,delayFeedback:0.4,
    reverbMix:0.45,reverbType:"plate",reverbDecay:0.7,
    distortionMix:0.0,leslieMode:0,volume:0.82,
  }),

  P("SHIMMER PAD",{
    osc1Wave:"Triangle", osc1Mix:0.75, osc1Pan:-0.3, osc1ChorusDepth:0.4, osc1ChorusRate:0.25,
    osc2Wave:"SoftSine", osc2Mix:0.65, osc2Detune:0.015, osc2Pan:0.3, osc2ChorusDepth:0.35, osc2ChorusRate:0.3,
    osc3Wave:"Sine", osc3Mix:0.35, osc3Pan:0,
    osc1Attack:0.8, osc1Hold:0, osc1Decay:0.5, osc1Sustain:0.80, osc1Decay2:0, osc1Sustain2:0.80, osc1Release:1.2,
    osc2Attack:1.0, osc2Hold:0, osc2Decay:0.5, osc2Sustain:0.78, osc2Decay2:0, osc2Sustain2:0.78, osc2Release:1.4,
    osc3Attack:1.2, osc3Hold:0, osc3Decay:0.6, osc3Sustain:0.72, osc3Decay2:0, osc3Sustain2:0.72, osc3Release:1.6,
    attack:0.8, decay:0.5, sustain:0.80, release:1.2,
    filterCutoff:0.62, filterResonance:0.04,
    shimmerAmount:0.12,
    reverbMix:0.40, reverbType:"hall", reverbDecay:1.4,
    stereoWidth:0.45,
    eqLow:0.5, eqMid:0.5, eqHigh:0.48,
    volume:0.78,
  }),

  P("EVOLVING PAD",{
    osc1Wave:"Saw",osc1Mix:0.75,osc1Detune:0,
    osc2Wave:"Square",osc2Mix:0.6,osc2Detune:0.08,
    osc3Wave:"Triangle",osc3Mix:0.4,osc3Detune:0.04,subMix:0.1,
    attack:1.5,decay:0.8,sustain:0.85,release:2.0,
    filterCutoff:0.65,filterResonance:0.15,
    lfoTarget:"Filter",lfoRate:0.2,lfoDepth:0.35,
    eqLow:0.5,eqMid:0.5,eqHigh:0.5,
    chorus:0.55,chorusRate:0.35,chorusDepth:0.4,
    delayMix:0.25,delayTime:0.6,delayFeedback:0.5,
    reverbMix:0.55,reverbType:"bigplate",reverbDecay:0.9,
    distortionMix:0.0,leslieMode:0,volume:0.80,
  }),

  P("VELVET PAD",{
    osc1Wave:"Triangle",osc1Mix:0.85,osc1Detune:0,
    osc2Wave:"Triangle",osc2Mix:0.7,osc2Detune:0.05,
    osc3Wave:"Sine",osc3Mix:0.3,osc3Detune:0,subMix:0.15,
    attack:0.45,decay:0.35,sustain:0.88,release:1.1,
    filterCutoff:0.72,filterResonance:0.0,
    eqLow:0.55,eqMid:0.5,eqHigh:0.45,
    chorus:0.5,chorusRate:0.45,chorusDepth:0.3,
    delayMix:0.1,delayTime:0.45,delayFeedback:0.35,
    reverbMix:0.45,reverbType:"bigplate",reverbDecay:0.82,
    distortionMix:0.0,leslieMode:0,volume:0.85,
  }),

  P("GHOST PAD",{
    osc1Wave:"Square",osc1Mix:0.6,osc1Detune:0,
    osc2Wave:"Triangle",osc2Mix:0.5,osc2Detune:0.09,
    osc3Wave:"Sine",osc3Mix:0.35,osc3Detune:0,subMix:0.0,
    attack:0.7,decay:0.6,sustain:0.8,release:1.8,
    filterCutoff:0.55,filterResonance:0.08,
    eqLow:0.45,eqMid:0.48,eqHigh:0.55,
    chorus:0.6,chorusRate:0.3,chorusDepth:0.4,
    delayMix:0.35,delayTime:0.5,delayFeedback:0.55,
    reverbMix:0.6,reverbType:"bigplate",reverbDecay:0.92,
    distortionMix:0.0,leslieMode:0,volume:0.78,
  }),

  P("SOFT PAD",{
    osc1Wave:"Sine", osc1Mix:0.80, osc1Pan:-0.2, osc1ChorusDepth:0.3, osc1ChorusRate:0.3,
    osc2Wave:"SoftSine", osc2Mix:0.70, osc2Detune:0.01, osc2Pan:0.2, osc2ChorusDepth:0.25, osc2ChorusRate:0.35,
    osc3Wave:"Triangle", osc3Mix:0.35, osc3Pan:0,
    osc1Attack:0.4, osc1Hold:0, osc1Decay:0.3, osc1Sustain:0.85, osc1Decay2:0, osc1Sustain2:0.85, osc1Release:0.8,
    osc2Attack:0.6, osc2Hold:0, osc2Decay:0.3, osc2Sustain:0.82, osc2Decay2:0, osc2Sustain2:0.82, osc2Release:1.0,
    osc3Attack:0.8, osc3Hold:0, osc3Decay:0.4, osc3Sustain:0.78, osc3Decay2:0, osc3Sustain2:0.78, osc3Release:1.2,
    attack:0.4, decay:0.3, sustain:0.85, release:0.8,
    filterCutoff:0.62, filterResonance:0.03,
    reverbMix:0.32, reverbType:"hall", reverbDecay:1.1,
    stereoWidth:0.3,
    eqLow:0.53, eqMid:0.5, eqHigh:0.45,
    volume:0.80,
  }),

  P("NEBULA PAD",{
    osc1Wave:"Saw",osc1Mix:0.7,osc1Detune:0,
    osc2Wave:"Saw",osc2Mix:0.65,osc2Detune:0.1,
    osc3Wave:"Square",osc3Mix:0.35,osc3Detune:0.06,subMix:0.0,
    attack:1.2,decay:0.8,sustain:0.85,release:2.5,
    filterCutoff:0.60,filterResonance:0.18,
    lfoTarget:"Filter",lfoRate:0.15,lfoDepth:0.28,
    eqLow:0.48,eqMid:0.5,eqHigh:0.55,
    chorus:0.65,chorusRate:0.25,chorusDepth:0.45,
    delayMix:0.35,delayTime:0.7,delayFeedback:0.55,
    reverbMix:0.65,reverbType:"bigplate",reverbDecay:0.95,
    distortionMix:0.0,leslieMode:0,volume:0.78,
  }),

  P("DIGITAL PAD",{
    osc1Wave:"Square",osc1Mix:0.85,osc1Detune:0,
    osc2Wave:"Square",osc2Mix:0.65,osc2Detune:0.06,
    osc3Wave:"Triangle",osc3Mix:0.3,osc3Detune:0,subMix:0.0,
    attack:0.2,decay:0.25,sustain:0.85,release:0.7,
    filterCutoff:0.80,filterResonance:0.1,
    eqLow:0.45,eqMid:0.52,eqHigh:0.58,
    chorus:0.35,chorusRate:0.6,chorusDepth:0.25,
    delayMix:0.2,delayTime:0.333,delayFeedback:0.4,
    reverbMix:0.3,reverbType:"plate",reverbDecay:0.65,
    distortionMix:0.0,leslieMode:0,volume:0.85,
  }),

  P("ANALOG PAD",{
    osc1Wave:"Saw",osc1Mix:0.88,osc1Detune:0,
    osc2Wave:"Saw",osc2Mix:0.72,osc2Detune:0.07,
    osc3Wave:"Sine",osc3Mix:0.2,osc3Detune:0,subMix:0.2,
    attack:0.35,decay:0.25,sustain:0.85,release:0.85,
    filterCutoff:0.76,filterResonance:0.08,
    eqLow:0.55,eqMid:0.5,eqHigh:0.45,
    chorus:0.5,chorusRate:0.45,chorusDepth:0.3,
    delayMix:0.1,delayTime:0.4,delayFeedback:0.35,
    reverbMix:0.35,reverbType:"bigplate",reverbDecay:0.75,
    distortionMix:0.0,leslieMode:0,volume:0.85,
  }),

  P("AMBIENT PAD",{
    osc1Wave:"Sine", osc1Mix:0.7, osc1Pan:-0.35, osc1ChorusDepth:0.5, osc1ChorusRate:0.2,
    osc2Wave:"Triangle", osc2Mix:0.6, osc2Detune:0.02, osc2Pan:0.35, osc2ChorusDepth:0.45, osc2ChorusRate:0.25,
    osc3Wave:"SoftSine", osc3Mix:0.4, osc3Pan:0,
    osc1Attack:1.2, osc1Hold:0, osc1Decay:0.8, osc1Sustain:0.75, osc1Decay2:0, osc1Sustain2:0.75, osc1Release:1.5,
    osc2Attack:1.5, osc2Hold:0, osc2Decay:0.8, osc2Sustain:0.72, osc2Decay2:0, osc2Sustain2:0.72, osc2Release:1.8,
    osc3Attack:2.0, osc3Hold:0, osc3Decay:1.0, osc3Sustain:0.68, osc3Decay2:0, osc3Sustain2:0.68, osc3Release:2.0,
    attack:1.2, decay:0.8, sustain:0.75, release:1.5,
    filterCutoff:0.55, filterResonance:0.03,
    reverbMix:0.50, reverbType:"hall", reverbDecay:1.5,
    stereoWidth:0.5,
    eqLow:0.52, eqMid:0.5, eqHigh:0.45,
    volume:0.75,
  }),

  P("LUSH PAD",{
    osc1Wave:"Saw", osc1Mix:0.7, osc1Pan:-0.3, osc1ChorusDepth:0.45, osc1ChorusRate:0.35,
    osc2Wave:"Triangle", osc2Mix:0.65, osc2Detune:0.018, osc2Pan:0.3, osc2ChorusDepth:0.4, osc2ChorusRate:0.4,
    osc3Wave:"SoftSine", osc3Mix:0.4, osc3Pan:0,
    osc1Attack:0.5, osc1Hold:0, osc1Decay:0.4, osc1Sustain:0.82, osc1Decay2:0, osc1Sustain2:0.82, osc1Release:1.0,
    osc2Attack:0.7, osc2Hold:0, osc2Decay:0.4, osc2Sustain:0.80, osc2Decay2:0, osc2Sustain2:0.80, osc2Release:1.2,
    osc3Attack:0.9, osc3Hold:0, osc3Decay:0.5, osc3Sustain:0.75, osc3Decay2:0, osc3Sustain2:0.75, osc3Release:1.4,
    attack:0.5, decay:0.4, sustain:0.82, release:1.0,
    filterCutoff:0.68, filterResonance:0.06,
    chorus:0.35, chorusRate:0.45, chorusDepth:0.25,
    reverbMix:0.38, reverbType:"hall", reverbDecay:1.3,
    stereoWidth:0.4,
    eqLow:0.52, eqMid:0.5, eqHigh:0.46,
    volume:0.78,
  }),

  P("DREAM PAD",{
    osc1Wave:"SoftSine", osc1Mix:0.75, osc1Pan:-0.3, osc1ChorusDepth:0.5, osc1ChorusRate:0.2,
    osc2Wave:"Triangle", osc2Mix:0.65, osc2Detune:0.014, osc2Pan:0.3, osc2ChorusDepth:0.45, osc2ChorusRate:0.25,
    osc3Wave:"Sine", osc3Mix:0.35, osc3Pan:0,
    osc1Attack:1.0, osc1Hold:0, osc1Decay:0.6, osc1Sustain:0.78, osc1Decay2:0, osc1Sustain2:0.78, osc1Release:1.4,
    osc2Attack:1.3, osc2Hold:0, osc2Decay:0.6, osc2Sustain:0.75, osc2Decay2:0, osc2Sustain2:0.75, osc2Release:1.6,
    osc3Attack:1.6, osc3Hold:0, osc3Decay:0.8, osc3Sustain:0.70, osc3Decay2:0, osc3Sustain2:0.70, osc3Release:1.8,
    attack:1.0, decay:0.6, sustain:0.78, release:1.4,
    filterCutoff:0.58, filterResonance:0.04,
    shimmerAmount:0.10,
    reverbMix:0.45, reverbType:"hall", reverbDecay:1.4,
    stereoWidth:0.45,
    eqLow:0.52, eqMid:0.5, eqHigh:0.44,
    volume:0.76,
  }),

  // ════════════════════════════════════════════════════════
  //  BASS  (15)
  // ════════════════════════════════════════════════════════

  P("808 BASS",{
    osc1Wave:"Sine", osc1Mix:1.0, osc1Pan:0,
    osc2Wave:"Triangle", osc2Mix:0.35, osc2Detune:0.003, osc2Pan:0,
    osc3Wave:"Sine", osc3Mix:0.15, osc3Pan:0,
    subMix:0.5,
    osc1Attack:0.003, osc1Hold:0.01, osc1Decay:3.0, osc1Sustain:0.0, osc1Decay2:1.5, osc1Sustain2:0.0, osc1Release:0.18,
    osc2Attack:0.004, osc2Hold:0, osc2Decay:1.5, osc2Sustain:0.0, osc2Decay2:0.5, osc2Sustain2:0.0, osc2Release:0.15,
    osc3Attack:0.005, osc3Hold:0, osc3Decay:0.8, osc3Sustain:0.0, osc3Decay2:0, osc3Sustain2:0.0, osc3Release:0.12,
    subAttack:0.003, subDecay:3.0, subSustain:0.0, subRelease:0.18,
    attack:0.003, decay:3.0, sustain:0.0, release:0.18,
    filterCutoff:0.35, filterResonance:0.12,
    distortionMix:0.06, distortionDrive:0.25,
    reverbMix:0.12, reverbType:"room", reverbDecay:0.5,
    eqLow:0.65, eqMid:0.45, eqHigh:0.35,
    volume:0.85,
  }),

  P("MINIMOOG BASS",{
    osc1Wave:"Saw", osc1Mix:1.0, osc1Pan:0, osc1Drive:0.2,
    osc2Wave:"Saw", osc2Mix:0.6, osc2Detune:0.012, osc2Pan:0,
    osc3Wave:"Square", osc3Mix:0.25, osc3Detune:-0.008, osc3Pan:0,
    subMix:0.25,
    osc1Attack:0.003, osc1Hold:0.01, osc1Decay:3.0, osc1Sustain:0.0, osc1Decay2:1.5, osc1Sustain2:0.0, osc1Release:0.18,
    osc2Attack:0.004, osc2Hold:0, osc2Decay:1.5, osc2Sustain:0.0, osc2Decay2:0.5, osc2Sustain2:0.0, osc2Release:0.15,
    osc3Attack:0.005, osc3Hold:0, osc3Decay:0.8, osc3Sustain:0.0, osc3Decay2:0, osc3Sustain2:0.0, osc3Release:0.12,
    subAttack:0.003, subDecay:3.0, subSustain:0.0, subRelease:0.18,
    attack:0.003, decay:3.0, sustain:0.0, release:0.18,
    filterCutoff:0.48, filterResonance:0.22,
    reverbMix:0.14, reverbType:"room", reverbDecay:0.5,
    eqLow:0.62, eqMid:0.48, eqHigh:0.38,
    volume:0.84,
  }),

  P("TB303 BASS",{
    osc1Wave:"Saw", osc1Mix:1.0, osc1Pan:0, osc1Drive:0.3, osc1FilterFreq:0.5,
    osc2Wave:"Square", osc2Mix:0.18, osc2Pan:0,
    osc1Attack:0.003, osc1Hold:0, osc1Decay:3.0, osc1Sustain:0.0, osc1Decay2:1.5, osc1Sustain2:0.0, osc1Release:0.18,
    osc2Attack:0.004, osc2Hold:0, osc2Decay:1.5, osc2Sustain:0.0, osc2Decay2:0.5, osc2Sustain2:0.0, osc2Release:0.15,
    // subMix non impostato (resta 0.0 dai DEFAULTS): questo preset non usa il
    // sub-oscillatore, l'inviluppo qui sotto è solo preventivo/coerente con
    // gli altri bassi, oggi non produce alcun suono udibile.
    subAttack:0.003, subDecay:3.0, subSustain:0.0, subRelease:0.18,
    attack:0.003, decay:3.0, sustain:0.0, release:0.18,
    filterCutoff:0.40, filterResonance:0.68,
    distortionMix:0.18, distortionDrive:0.45,
    delayMix:0.10, delayTime:0.375, delayFeedback:0.32,
    reverbMix:0.10, reverbType:"room", reverbDecay:0.4,
    eqLow:0.60, eqMid:0.50, eqHigh:0.40,
    volume:0.82,
  }),

  P("DEEP BASS",{
    osc1Wave:"Sine", osc1Mix:1.0, osc1Pan:0,
    osc2Wave:"Triangle", osc2Mix:0.4, osc2Detune:0.005, osc2Pan:0,
    osc3Wave:"Sine", osc3Mix:0.15, osc3Pan:0,
    subMix:0.6,
    osc1Attack:0.003, osc1Hold:0.01, osc1Decay:3.0, osc1Sustain:0.0, osc1Decay2:1.5, osc1Sustain2:0.0, osc1Release:0.18,
    osc2Attack:0.004, osc2Hold:0, osc2Decay:1.5, osc2Sustain:0.0, osc2Decay2:0.5, osc2Sustain2:0.0, osc2Release:0.15,
    osc3Attack:0.005, osc3Hold:0, osc3Decay:0.8, osc3Sustain:0.0, osc3Decay2:0, osc3Sustain2:0.0, osc3Release:0.12,
    subAttack:0.003, subDecay:3.0, subSustain:0.0, subRelease:0.18,
    attack:0.003, decay:3.0, sustain:0.0, release:0.18,
    filterCutoff:0.28, filterResonance:0.08,
    reverbMix:0.12, reverbType:"room", reverbDecay:0.5,
    eqLow:0.68, eqMid:0.44, eqHigh:0.32,
    volume:0.85,
  }),

  P("PUNCHY BASS",{
    osc1Wave:"Saw", osc1Mix:1.0, osc1Pan:0, osc1Drive:0.18,
    osc2Wave:"Square", osc2Mix:0.4, osc2Detune:0.008, osc2Pan:0,
    subMix:0.3,
    osc1Attack:0.003, osc1Hold:0.01, osc1Decay:3.0, osc1Sustain:0.0, osc1Decay2:1.5, osc1Sustain2:0.0, osc1Release:0.18,
    osc2Attack:0.004, osc2Hold:0, osc2Decay:1.5, osc2Sustain:0.0, osc2Decay2:0.5, osc2Sustain2:0.0, osc2Release:0.15,
    attack:0.003, decay:3.0, sustain:0.0, release:0.18,
    filterCutoff:0.52, filterResonance:0.18,
    reverbMix:0.12, reverbType:"room", reverbDecay:0.4,
    eqLow:0.62, eqMid:0.50, eqHigh:0.38,
    volume:0.84,
  }),

  P("GROWL BASS",{
    osc1Wave:"Saw",osc1Mix:1.0,osc1Detune:0,
    osc2Wave:"Square",osc2Mix:0.8,osc2Detune:0.03,
    osc3Wave:"Saw",osc3Mix:0.4,osc3Detune:0.06,subMix:0.4,
    osc1Attack:0.003, osc1Hold:0.01, osc1Decay:3.0, osc1Sustain:0.0, osc1Decay2:1.5, osc1Sustain2:0.0, osc1Release:0.18,
    osc2Attack:0.004, osc2Hold:0, osc2Decay:1.5, osc2Sustain:0.0, osc2Decay2:0.5, osc2Sustain2:0.0, osc2Release:0.15,
    osc3Attack:0.005, osc3Hold:0, osc3Decay:0.8, osc3Sustain:0.0, osc3Decay2:0, osc3Sustain2:0.0, osc3Release:0.12,
    attack:0.003, decay:3.0, sustain:0.0, release:0.18,
    filterCutoff:0.58,filterResonance:0.35,
    eqLow:0.62,eqMid:0.58,eqHigh:0.42,
    chorus:0.0,delayMix:0.06,delayTime:0.25,delayFeedback:0.25,
    reverbMix:0.05,distortionMix:0.25,distortionDrive:0.65,
    leslieMode:0,volume:0.85,
  }),

  P("WOBBLE BASS",{
    osc1Wave:"Saw",osc1Mix:1.0,osc1Detune:0,
    osc2Wave:"Square",osc2Mix:0.6,osc2Detune:0.02,
    osc3Wave:"Sine",osc3Mix:0.0,subMix:0.5,
    osc1Attack:0.003, osc1Hold:0.01, osc1Decay:3.0, osc1Sustain:0.0, osc1Decay2:1.5, osc1Sustain2:0.0, osc1Release:0.18,
    osc2Attack:0.004, osc2Hold:0, osc2Decay:1.5, osc2Sustain:0.0, osc2Decay2:0.5, osc2Sustain2:0.0, osc2Release:0.15,
    attack:0.003, decay:3.0, sustain:0.0, release:0.18,
    filterCutoff:0.55,filterResonance:0.45,
    lfoTarget:"Filter",lfoRate:2.0,lfoDepth:0.5,
    eqLow:0.62,eqMid:0.5,eqHigh:0.4,
    chorus:0.0,delayMix:0.0,reverbMix:0.0,
    distortionMix:0.15,distortionDrive:0.55,leslieMode:0,volume:0.85,
  }),

  P("HOUSE BASS",{
    osc1Wave:"Saw", osc1Mix:1.0, osc1Pan:0, osc1Drive:0.12,
    osc2Wave:"Square", osc2Mix:0.35, osc2Detune:0.010, osc2Pan:0,
    subMix:0.28,
    osc1Attack:0.003, osc1Hold:0.01, osc1Decay:3.0, osc1Sustain:0.0, osc1Decay2:1.5, osc1Sustain2:0.0, osc1Release:0.18,
    osc2Attack:0.004, osc2Hold:0, osc2Decay:1.5, osc2Sustain:0.0, osc2Decay2:0.5, osc2Sustain2:0.0, osc2Release:0.15,
    attack:0.003, decay:3.0, sustain:0.0, release:0.18,
    filterCutoff:0.50, filterResonance:0.16,
    reverbMix:0.12, reverbType:"room", reverbDecay:0.4,
    eqLow:0.62, eqMid:0.50, eqHigh:0.38,
    volume:0.84,
  }),

  P("TECHNO BASS",{
    osc1Wave:"Saw", osc1Mix:1.0, osc1Pan:0, osc1Drive:0.28, osc1FilterFreq:0.55,
    osc2Wave:"Saw", osc2Mix:0.5, osc2Detune:0.015, osc2Pan:0,
    subMix:0.22,
    osc1Attack:0.003, osc1Hold:0.01, osc1Decay:3.0, osc1Sustain:0.0, osc1Decay2:1.5, osc1Sustain2:0.0, osc1Release:0.18,
    osc2Attack:0.004, osc2Hold:0, osc2Decay:1.5, osc2Sustain:0.0, osc2Decay2:0.5, osc2Sustain2:0.0, osc2Release:0.15,
    attack:0.003, decay:3.0, sustain:0.0, release:0.18,
    filterCutoff:0.44, filterResonance:0.28,
    distortionMix:0.14, distortionDrive:0.38,
    reverbMix:0.10, reverbType:"room", reverbDecay:0.4,
    eqLow:0.62, eqMid:0.50, eqHigh:0.38,
    volume:0.83,
  }),

  P("RUBBER BASS",{
    osc1Wave:"Triangle",osc1Mix:0.9,osc1Detune:0,
    osc2Wave:"Sine",osc2Mix:0.6,osc2Detune:0,
    osc3Wave:"Sine",osc3Mix:0.0,subMix:0.7,
    osc1Attack:0.003, osc1Hold:0.01, osc1Decay:3.0, osc1Sustain:0.0, osc1Decay2:1.5, osc1Sustain2:0.0, osc1Release:0.18,
    osc2Attack:0.004, osc2Hold:0, osc2Decay:1.5, osc2Sustain:0.0, osc2Decay2:0.5, osc2Sustain2:0.0, osc2Release:0.15,
    attack:0.003, decay:3.0, sustain:0.0, release:0.18,
    filterCutoff:0.45,filterResonance:0.15,
    eqLow:0.7,eqMid:0.48,eqHigh:0.35,
    chorus:0.0,delayMix:0.0,reverbMix:0.02,
    distortionMix:0.0,leslieMode:0,volume:0.88,
  }),

  P("SLAP BASS",{
    osc1Wave:"Square", osc1Mix:0.9, osc1Pan:0, osc1Drive:0.5, osc1FilterFreq:0.6,
    osc2Wave:"Saw", osc2Mix:0.7, osc2Detune:0.006, osc2Pan:0,
    osc3Wave:"Sine", osc3Mix:0.5, osc3Pan:0,
    subMix:0.35,
    osc1Attack:0.001, osc1Hold:0, osc1Decay:0.5, osc1Sustain:0.0, osc1Decay2:0.2, osc1Sustain2:0.0, osc1Release:0.08,
    osc2Attack:0.001, osc2Hold:0, osc2Decay:0.5, osc2Sustain:0.0, osc2Decay2:0.2, osc2Sustain2:0.0, osc2Release:0.08,
    osc3Attack:0.001, osc3Hold:0, osc3Decay:0.5, osc3Sustain:0.0, osc3Decay2:0.2, osc3Sustain2:0.0, osc3Release:0.08,
    attack:0.001, decay:0.5, sustain:0.0, release:0.08,
    filterCutoff:0.65, filterResonance:0.35,
    distortionMix:0.12, distortionDrive:0.4,
    reverbMix:0.10, reverbType:"room", reverbDecay:0.4,
    eqLow:0.62, eqMid:0.55, eqHigh:0.48,
    volume:0.88,
  }),

  P("ANALOG BASS",{
    osc1Wave:"Saw", osc1Mix:0.9, osc1Pan:0, osc1Drive:0.12,
    osc2Wave:"Triangle", osc2Mix:0.45, osc2Detune:0.008, osc2Pan:0,
    osc3Wave:"Sine", osc3Mix:0.25, osc3Pan:0,
    subMix:0.28,
    osc1Attack:0.003, osc1Hold:0.01, osc1Decay:3.0, osc1Sustain:0.0, osc1Decay2:1.5, osc1Sustain2:0.0, osc1Release:0.18,
    osc2Attack:0.004, osc2Hold:0, osc2Decay:1.5, osc2Sustain:0.0, osc2Decay2:0.5, osc2Sustain2:0.0, osc2Release:0.15,
    osc3Attack:0.005, osc3Hold:0, osc3Decay:0.8, osc3Sustain:0.0, osc3Decay2:0, osc3Sustain2:0.0, osc3Release:0.12,
    attack:0.003, decay:3.0, sustain:0.0, release:0.18,
    filterCutoff:0.48, filterResonance:0.14,
    reverbMix:0.14, reverbType:"room", reverbDecay:0.5,
    eqLow:0.62, eqMid:0.48, eqHigh:0.38,
    volume:0.84,
  }),

  P("SUB BASS",{
    osc1Wave:"Sine", osc1Mix:1.0, osc1Pan:0,
    osc2Wave:"Sine", osc2Mix:0.25, osc2Detune:0.002, osc2Pan:0,
    subMix:0.7,
    osc1Attack:0.003, osc1Hold:0.01, osc1Decay:3.0, osc1Sustain:0.0, osc1Decay2:1.5, osc1Sustain2:0.0, osc1Release:0.18,
    osc2Attack:0.004, osc2Hold:0, osc2Decay:1.5, osc2Sustain:0.0, osc2Decay2:0.5, osc2Sustain2:0.0, osc2Release:0.15,
    attack:0.003, decay:3.0, sustain:0.0, release:0.18,
    filterCutoff:0.22, filterResonance:0.05,
    reverbMix:0.08, reverbType:"room", reverbDecay:0.4,
    eqLow:0.72, eqMid:0.40, eqHigh:0.28,
    volume:0.85,
  }),

  P("PLUCK BASS",{
    osc1Wave:"Saw",osc1Mix:1.0,osc1Detune:0,
    osc2Wave:"Square",osc2Mix:0.4,osc2Detune:0,
    osc3Wave:"Sine",osc3Mix:0.0,subMix:0.35,
    osc1Attack:0.002, osc1Hold:0, osc1Decay:0.8, osc1Sustain:0.0, osc1Decay2:0.3, osc1Sustain2:0.0, osc1Release:0.15,
    osc2Attack:0.002, osc2Hold:0, osc2Decay:0.8, osc2Sustain:0.0, osc2Decay2:0.3, osc2Sustain2:0.0, osc2Release:0.15,
    attack:0.002, decay:0.8, sustain:0.0, release:0.15,
    filterCutoff:0.60,filterResonance:0.25,
    eqLow:0.62,eqMid:0.55,eqHigh:0.42,
    chorus:0.0,delayMix:0.1,delayTime:0.2,delayFeedback:0.25,
    reverbMix:0.06,distortionMix:0.0,leslieMode:0,volume:0.88,
  }),

  P("REESE BASS",{
    osc1Wave:"Saw",osc1Mix:1.0,osc1Detune:0,
    osc2Wave:"Saw",osc2Mix:0.9,osc2Detune:0.08,
    osc3Wave:"Square",osc3Mix:0.3,osc3Detune:0,subMix:0.5,
    osc1Attack:0.003, osc1Hold:0.01, osc1Decay:3.0, osc1Sustain:0.0, osc1Decay2:1.5, osc1Sustain2:0.0, osc1Release:0.18,
    osc2Attack:0.004, osc2Hold:0, osc2Decay:1.5, osc2Sustain:0.0, osc2Decay2:0.5, osc2Sustain2:0.0, osc2Release:0.15,
    osc3Attack:0.005, osc3Hold:0, osc3Decay:0.8, osc3Sustain:0.0, osc3Decay2:0, osc3Sustain2:0.0, osc3Release:0.12,
    attack:0.003, decay:3.0, sustain:0.0, release:0.18,
    filterCutoff:0.48,filterResonance:0.15,
    eqLow:0.65,eqMid:0.5,eqHigh:0.38,
    chorus:0.15,chorusRate:0.3,chorusDepth:0.2,
    delayMix:0.0,reverbMix:0.0,
    distortionMix:0.1,leslieMode:0,volume:0.85,
  }),

  // ════════════════════════════════════════════════════════
  //  ORGANS  (10)
  // ════════════════════════════════════════════════════════

  P("HAMMOND B3",{
    osc1Wave:"Organ", osc1Mix:0.9, osc1Pan:-0.15, osc1ChorusDepth:0.3, osc1ChorusRate:0.8,
    osc2Wave:"Organ", osc2Mix:0.7, osc2Detune:0.008, osc2Pan:0.15, osc2ChorusDepth:0.25, osc2ChorusRate:1.0,
    // OSC3 — ritocco mirato: percussione (tratto distintivo del vero B3), ottava sopra,
    // decay rapido, sustain 0. Mix alzato da 0.3 a 0.4 per renderla udibile; il resto
    // del preset (chorus OSC1/2, reverb, leslie, EQ) resta invariato.
    osc3Wave:"SoftSine", osc3Mix:0.4, osc3Pan:0, osc3Detune:24,
    osc3Attack:0.001, osc3Decay:0.09, osc3Sustain:0.0, osc3Release:0.03,
    osc1Attack:0.008, osc1Hold:0, osc1Decay:0.1, osc1Sustain:0.95, osc1Decay2:0, osc1Sustain2:0.95, osc1Release:0.08,
    osc2Attack:0.012, osc2Hold:0, osc2Decay:0.1, osc2Sustain:0.90, osc2Decay2:0, osc2Sustain2:0.90, osc2Release:0.08,
    attack:0.008, decay:0.1, sustain:0.95, release:0.08,
    leslieMode:1,
    filterCutoff:0.85, filterResonance:0.05,
    reverbMix:0.15, reverbType:"room", reverbDecay:0.5,
    eqLow:0.55, eqMid:0.52, eqHigh:0.48,
    volume:0.86,
  }),

  P("HAMMOND ROCK",{
    // OSC1 — fondamentale sostenuta: wavetable "Organ" (drawbar), non più Sine puro.
    osc1Wave:"Organ",osc1Mix:1.0,osc1Detune:0,
    osc1Attack:0.004,osc1Decay:0.02,osc1Sustain:1.0,osc1Release:0.05,
    // OSC2 — percussione netta e decisa: un'ottava sopra, Square (più grintosa del
    // Triangle di PERC ORGAN), decay rapido, sustain 0 — click deciso da rock organ.
    osc2Wave:"Square",osc2Mix:0.5,osc2Detune:24,
    osc2Attack:0.001,osc2Decay:0.07,osc2Sustain:0.0,osc2Release:0.03,
    // OSC3 — unisono in fondamentale (non ottava sopra, a differenza di PERC ORGAN)
    // per corpo/spessore sotto la distorsione, layering diverso per non clonare PERC ORGAN.
    osc3Wave:"Sine",osc3Mix:0.3,osc3Detune:0,
    osc3Attack:0.005,osc3Decay:0.02,osc3Sustain:1.0,osc3Release:0.05,
    subMix:0.25,
    attack:0.004,decay:0.02,sustain:1.0,release:0.05,
    filterCutoff:1.0,filterResonance:0.0,
    eqLow:0.58,eqMid:0.65,eqHigh:0.6,
    chorus:0.0,delayMix:0.0,reverbMix:0.1,
    distortionMix:0.38,distortionDrive:0.7,leslieMode:2,volume:0.83,
  }),

  P("FARFISA",{
    // NESSUNA percussione (tratto storico distintivo) — sustain pieno, solo unisono.
    osc1Wave:"Square",osc1Mix:0.9,osc1Detune:0,
    osc2Wave:"Square",osc2Mix:0.5,osc2Detune:0,
    osc3Wave:"Sine",osc3Mix:0.25,osc3Detune:0,subMix:0.06,
    attack:0.005,decay:0.01,sustain:1.0,release:0.04,
    // Filtro leggermente più chiuso + risonanza per un timbro sottile/nasale/scavato.
    filterCutoff:0.78,filterResonance:0.12,
    eqLow:0.46,eqMid:0.42,eqHigh:0.6,
    // Chorus più presente: il "battimento" ondulante viene dalla modulazione,
    // non da detune statico tra oscillatori (a differenza di VOX ORGAN).
    chorus:0.35,chorusRate:0.5,chorusDepth:0.3,
    delayMix:0.0,reverbMix:0.1,
    distortionMix:0.08,leslieMode:1,volume:0.85,
  }),

  P("VOX ORGAN",{
    // NESSUNA percussione (tratto storico distintivo, come Farfisa).
    osc1Wave:"Square",osc1Mix:0.85,osc1Detune:0,
    // Leggero detune tra OSC1/OSC2 (pochi cents, non un'ottava) invece dell'unisono
    // perfetto: battimento/shimmer statico tipico Vox Continental, distinto dal
    // wobble di Farfisa che viene solo dal chorus.
    osc2Wave:"Square",osc2Mix:0.6,osc2Detune:0.18,
    osc3Wave:"Square",osc3Mix:0.3,osc3Detune:0,subMix:0.15,
    attack:0.005,decay:0.01,sustain:1.0,release:0.04,
    filterCutoff:0.92,filterResonance:0.08,
    eqLow:0.5,eqMid:0.6,eqHigh:0.58,
    chorus:0.4,chorusRate:0.6,chorusDepth:0.32,
    delayMix:0.1,reverbMix:0.12,
    distortionMix:0.08,leslieMode:1,volume:0.85,
  }),

  P("JAZZ ORGAN",{
    // OSC1 — fondamentale calda e sostenuta.
    osc1Wave:"Sine",osc1Mix:1.0,osc1Detune:0,
    osc1Attack:0.004,osc1Decay:0.02,osc1Sustain:1.0,osc1Release:0.08,
    // OSC2 — percussione presente ma delicata (stile B3 jazz classico): ottava sopra
    // come PERC ORGAN, ma mix più contenuto e decay più lungo per un tocco meno aggressivo.
    osc2Wave:"Sine",osc2Mix:0.3,osc2Detune:24,
    osc2Attack:0.001,osc2Decay:0.13,osc2Sustain:0.0,osc2Release:0.05,
    // OSC3 — corpo/calore in unisono, rinforza il sostenuto lasciato libero da OSC2.
    osc3Wave:"Sine",osc3Mix:0.35,osc3Detune:0,
    osc3Attack:0.004,osc3Decay:0.02,osc3Sustain:1.0,osc3Release:0.08,
    subMix:0.22,
    attack:0.004,decay:0.02,sustain:1.0,release:0.08,
    filterCutoff:0.95,filterResonance:0.0,
    eqLow:0.52,eqMid:0.58,eqHigh:0.48,
    chorus:0.0,delayMix:0.0,reverbMix:0.2,reverbType:"plate",reverbDecay:0.5,
    distortionMix:0.05,leslieMode:1,volume:0.85,
  }),

  P("GOSPEL ORGAN",{
    // OSC1+OSC2 — drawbar carichi, entrambi sostenuti pieni per massima ricchezza.
    osc1Wave:"Sine",osc1Mix:1.0,osc1Detune:0,
    osc1Attack:0.004,osc1Decay:0.02,osc1Sustain:1.0,osc1Release:0.1,
    osc2Wave:"Sine",osc2Mix:0.9,osc2Detune:0,
    osc2Attack:0.004,osc2Decay:0.02,osc2Sustain:1.0,osc2Release:0.1,
    // OSC3 — drawbar all'ottava sopra CON punch percussivo integrato: decade
    // rapidamente da un picco pieno a un sustain comunque sostanzioso (0.55, non 0
    // come PERC ORGAN) — resta sempre presente nel pieno, a differenza degli altri
    // organi con percussione "silenziosa", per restare "pieno, imponente".
    osc3Wave:"Square",osc3Mix:0.5,osc3Detune:24,
    osc3Attack:0.001,osc3Decay:0.1,osc3Sustain:0.55,osc3Release:0.15,
    subMix:0.4,
    attack:0.004,decay:0.02,sustain:1.0,release:0.1,
    filterCutoff:1.0,filterResonance:0.0,
    eqLow:0.62,eqMid:0.62,eqHigh:0.52,
    chorus:0.0,delayMix:0.0,reverbMix:0.3,reverbType:"bigplate",reverbDecay:0.7,
    distortionMix:0.18,distortionDrive:0.55,leslieMode:2,volume:0.85,
  }),

  P("PERC ORGAN",{
    // OSC1 — fondamentale sostenuta: wavetable "Organ" (drawbar Hammond, non più Sine puro),
    // attacco quasi immediato, sustain pieno finché il tasto resta premuto.
    osc1Wave:"Organ",osc1Mix:1.0,osc1Detune:0,
    osc1Attack:0.003,osc1Decay:0.02,osc1Sustain:1.0,osc1Release:0.06,
    // OSC2 — transiente percussivo: un'ottava sopra la fondamentale (osc2Detune:24 = +1200 cent),
    // attacco istantaneo, decay rapido (90ms), sustain 0 — silenzio dopo il click, non contribuisce al sostenuto.
    osc2Wave:"Triangle",osc2Mix:0.45,osc2Detune:24,
    osc2Attack:0.001,osc2Decay:0.09,osc2Sustain:0.0,osc2Release:0.03,
    // OSC3 — secondo drawbar sostenuto, un'ottava sopra come OSC2 ma con sustain pieno (non percussivo):
    // aggiunge corpo/brillantezza al sostenuto, distinto dal click transitorio di OSC2.
    osc3Wave:"Sine",osc3Mix:0.35,osc3Detune:24,
    osc3Attack:0.003,osc3Decay:0.02,osc3Sustain:1.0,osc3Release:0.06,
    subMix:0.12,
    // Fallback globale (usato dal sub-oscillatore): allineato al sostenuto di OSC1/OSC3.
    attack:0.003,decay:0.02,sustain:1.0,release:0.06,
    filterCutoff:1.0,filterResonance:0.0,
    eqLow:0.5,eqMid:0.58,eqHigh:0.58,
    chorus:0.0,delayMix:0.0,reverbMix:0.15,reverbType:"plate",reverbDecay:0.4,
    distortionMix:0.06,leslieMode:0,volume:0.88,
  }),

  P("PIPE ORGAN",{
    osc1Wave:"Sine",osc1Mix:1.0,osc1Detune:0,
    osc2Wave:"Square",osc2Mix:0.4,osc2Detune:0,
    osc3Wave:"Sine",osc3Mix:0.6,osc3Detune:0,subMix:0.5,
    attack:0.04,decay:0.01,sustain:1.0,release:0.15,
    filterCutoff:0.88,filterResonance:0.0,
    // Envelope di filtro appena accennato: imita il "chiff" d'aria all'attacco
    // della canna, non è uno sweep — un organo non ha un VCF che spazza.
    filterEnvAmount:0.12,filterEnvAttack:0.02,filterEnvDecay:0.1,filterEnvSustain:0.85,
    eqLow:0.55,eqMid:0.5,eqHigh:0.48,
    chorus:0.0,delayMix:0.0,reverbMix:0.55,reverbType:"bigplate",reverbDecay:0.92,
    // Formant su vocale O: è il registro "vox humana" degli organi da chiesa,
    // canne costruite apposta per avvicinarsi alla voce.
    formantMix:0.22,formantVowel:3,
    // La larghezza respira su 24s: l'aria che si muove in navata, non un effetto.
    stereoWidth:0.45,widenerMixCycle:24,
    distortionMix:0.0,leslieMode:0,volume:0.85,
  }),

  P("DRAWBAR FULL",{
    // OSC1 — fondamentale: wavetable "Organ" (già ricca di armoniche 1,2,3,4,6,8,9,10).
    osc1Wave:"Organ",osc1Mix:1.0,osc1Detune:0,
    osc1Attack:0.003,osc1Decay:0.02,osc1Sustain:1.0,osc1Release:0.06,
    // OSC2 — drawbar all'ottava sopra, sempre sostenuto (NESSUNA percussione: il
    // focus è la ricchezza armonica continua, non l'attacco).
    osc2Wave:"Sine",osc2Mix:0.9,osc2Detune:24,
    osc2Attack:0.003,osc2Decay:0.02,osc2Sustain:1.0,osc2Release:0.06,
    // OSC3 — drawbar all'ottava+quinta sopra (2 2/3', detune:38 = +19 semitoni),
    // il layer che rende questo preset il più denso/brillante della categoria.
    osc3Wave:"Sine",osc3Mix:0.75,osc3Detune:38,
    osc3Attack:0.003,osc3Decay:0.02,osc3Sustain:1.0,osc3Release:0.06,
    subMix:0.5,
    attack:0.003,decay:0.02,sustain:1.0,release:0.06,
    filterCutoff:1.0,filterResonance:0.0,
    eqLow:0.58,eqMid:0.62,eqHigh:0.62,
    chorus:0.0,delayMix:0.0,reverbMix:0.15,
    distortionMix:0.2,distortionDrive:0.6,leslieMode:2,volume:0.8,
  }),

  P("COMBO ORGAN",{
    // Carattere deliberatamente neutro/generico: nessuna percussione, nessun tratto
    // estremo (né il nasale di Farfisa né lo shimmer di Vox) — solo un tocco di
    // chorus leggero per dargli vita, mix di forme d'onda già presente per varietà timbrica.
    osc1Wave:"Square",osc1Mix:0.8,osc1Detune:0,
    osc2Wave:"Triangle",osc2Mix:0.5,osc2Detune:0,
    osc3Wave:"Sine",osc3Mix:0.3,osc3Detune:0,subMix:0.1,
    attack:0.005,decay:0.01,sustain:1.0,release:0.04,
    filterCutoff:0.92,filterResonance:0.08,
    eqLow:0.5,eqMid:0.55,eqHigh:0.52,
    chorus:0.18,chorusRate:0.55,chorusDepth:0.15,
    delayMix:0.0,reverbMix:0.12,
    distortionMix:0.1,leslieMode:1,volume:0.85,
  }),

  // ════════════════════════════════════════════════════════
  //  KEYS & PIANO  (10)
  // ════════════════════════════════════════════════════════

  P("RHODES EP",{
    osc1Wave:"Triangle", osc1Mix:0.85, osc1Pan:-0.15,
    osc2Wave:"Sine", osc2Mix:0.55, osc2Detune:0.004, osc2Pan:0.15,
    osc3Wave:"SoftSine", osc3Mix:0.25, osc3Pan:0,
    osc1Attack:0.002, osc1Hold:0.005, osc1Decay:3.0, osc1Sustain:0.0, osc1Decay2:1.5, osc1Sustain2:0.0, osc1Release:0.35,
    osc2Attack:0.002, osc2Hold:0.003, osc2Decay:2.2, osc2Sustain:0.0, osc2Decay2:1.0, osc2Sustain2:0.0, osc2Release:0.4,
    osc3Attack:0.003, osc3Hold:0.002, osc3Decay:1.5, osc3Sustain:0.0, osc3Decay2:0.5, osc3Sustain2:0.0, osc3Release:0.5,
    attack:0.002, decay:3.0, sustain:0.0, release:0.35,
    filterCutoff:0.82, filterResonance:0.02,
    filterEnvAmount:0.12, filterEnvAttack:0.002, filterEnvDecay:0.5, filterEnvSustain:0.3,
    chorus:0.22, chorusRate:0.4, chorusDepth:0.15,
    reverbMix:0.18, reverbType:"room", reverbDecay:0.8,
    eqLow:0.52, eqMid:0.50, eqHigh:0.48,
    volume:0.82,
  }),

  P("WURLITZER",{
    osc1Wave:"Triangle", osc1Mix:0.88, osc1Pan:-0.10, osc1Drive:0.12,
    osc2Wave:"Sine", osc2Mix:0.50, osc2Detune:0.006, osc2Pan:0.10,
    osc3Wave:"Sine", osc3Mix:0.18, osc3Pan:0,
    osc1Attack:0.001, osc1Hold:0.004, osc1Decay:2.5, osc1Sustain:0.0, osc1Decay2:1.2, osc1Sustain2:0.0, osc1Release:0.28,
    osc2Attack:0.002, osc2Hold:0.002, osc2Decay:1.8, osc2Sustain:0.0, osc2Decay2:0.8, osc2Sustain2:0.0, osc2Release:0.32,
    osc3Attack:0.003, osc3Hold:0.001, osc3Decay:1.2, osc3Sustain:0.0, osc3Decay2:0.4, osc3Sustain2:0.0, osc3Release:0.25,
    attack:0.001, decay:2.5, sustain:0.0, release:0.28,
    filterCutoff:0.78, filterResonance:0.04,
    filterEnvAmount:0, filterEnvAttack:0, filterEnvDecay:0, filterEnvSustain:0.3,
    reverbMix:0.15, reverbType:"room", reverbDecay:0.7,
    eqLow:0.52, eqMid:0.52, eqHigh:0.48,
    volume:0.82,
  }),

  P("CLAVINET",{
    osc1Wave:"Clavinet", osc1Mix:1.0, osc1Pan:-0.1, osc1Drive:0.35,
    osc2Wave:"Square", osc2Mix:0.3, osc2Detune:0.01, osc2Pan:0.1,
    osc1Attack:0.001, osc1Hold:0, osc1Decay:0.3, osc1Sustain:0.15, osc1Decay2:0, osc1Sustain2:0.0, osc1Release:0.08,
    osc2Attack:0.001, osc2Hold:0, osc2Decay:0.2, osc2Sustain:0.1, osc2Decay2:0, osc2Sustain2:0.0, osc2Release:0.06,
    attack:0.001, decay:0.3, sustain:0.15, release:0.08,
    filterCutoff:0.72, filterResonance:0.15,
    filterEnvAmount:0, filterEnvAttack:0, filterEnvDecay:0, filterEnvSustain:0.3,
    reverbMix:0.08, reverbType:"room", reverbDecay:0.4,
    eqLow:0.52, eqMid:0.55, eqHigh:0.50,
    volume:0.84,
  }),

  // ── GRAND PIANO — riprogettato con tecniche di modellazione fisica ────────
  // Ogni blocco qui sotto imita un comportamento misurabile di un pianoforte
  // vero. La guida generale è in SOUND_DESIGN_GUIDE.md.
  P("GRAND PIANO",{
    // (1) LE CORDE ALL'UNISONO — un tasto comanda 2-3 corde accordate quasi
    // uguali: è il loro battimento lentissimo a rendere il timbro "vivo" invece
    // che sintetico. OSC1/OSC2 sono le due corde principali, 3.1 cent di
    // distanza = un battito ogni ~2s su C4. Oltre i ~5 cent si sente come
    // scordato (effetto honky-tonk), sotto i ~2 cent il battito è troppo lento
    // per essere percepito: 3 cent è il centro della finestra utile.
    // NIENTE osc1Drive qui, ed è una scelta ragionata: la curva del drive è
    // tanh(k·x)/tanh(k), normalizzata a 1 in ingresso pieno. Non attenua i
    // segnali forti — AMPLIFICA quelli deboli (guadagno k/tanh(k), fino a 5×).
    // Su un pianoforte è esattamente il contrario di quel che serve: tiene la
    // coda quasi a fondo scala e annulla il decadimento a due velocità. Nessun
    // valore risolve, perché il waveshaper non ha memoria e comprime sempre il
    // rapporto picco/coda (a 0.08 lo portava da 4.9:1 a 1.8:1).
    osc1Wave:"Triangle", osc1Mix:0.90, osc1Detune:-0.030, osc1Pan:-0.18,
    osc2Wave:"Triangle", osc2Mix:0.52, osc2Detune: 0.032, osc2Pan: 0.18,
    // (2) INARMONICITÀ — OSC3 non è una terza corda ma la SECONDA PARZIALE,
    // accordata 6 cent più CRESCENTE dell'ottava esatta (detune 24.12 = 1206
    // cent). Le corde di pianoforte sono rigide: le loro parziali cadono sempre
    // sopra la serie armonica teorica, ed è per questo che gli accordatori
    // "stirano" l'accordatura. Qui è ottenuto con l'accordatura di un
    // oscillatore invece che con la FM — vedi la nota sul compromesso in fondo.
    osc3Wave:"SoftSine", osc3Mix:0.22, osc3Detune:24.12, osc3Pan:0.0,

    // (3) DECADIMENTO A DUE VELOCITÀ — è la differenza più udibile rispetto a
    // un ADSR generico. La corda perde in fretta l'energia dei modi verticali
    // (Decay veloce), poi resta la coda lunga dei modi orizzontali (Decay2).
    // Un piano non "regge" MAI un volume fisso: entrambi gli Sustain2 sono a 0,
    // la nota tenuta arriva davvero al silenzio come sullo strumento vero.
    // Le parziali alte si spengono prima delle basse: OSC3 ha tempi più corti.
    osc1Attack:0.001, osc1Hold:0.006, osc1Decay:0.55, osc1Sustain:0.40, osc1Decay2:1.00, osc1Sustain2:0.0, osc1Release:0.22,
    osc2Attack:0.001, osc2Hold:0.005, osc2Decay:0.48, osc2Sustain:0.34, osc2Decay2:0.90, osc2Sustain2:0.0, osc2Release:0.25,
    osc3Attack:0.002, osc3Hold:0.003, osc3Decay:0.30, osc3Sustain:0.16, osc3Decay2:0.55, osc3Sustain2:0.0, osc3Release:0.18,

    // (4) IL COLPO DEL MARTELLETTO — i tre oscillatori hanno inviluppi propri,
    // quindi l'inviluppo GLOBALE qui sotto governa esclusivamente il rumore
    // (v. SynthEngine, il noise legge sempre le chiavi globali): 3ms di attacco
    // e 45ms di decadimento a zero, cioè un tonfo secco e non una coda di
    // fruscio. Il bandpass segue la nota (freq × 3.2), così i bassi hanno un
    // tonfo grave e gli acuti uno schiocco, come nella realtà.
    noiseMix:0.16, noiseColor:0.35, noiseQ:1.2, noiseTune:2.2,
    attack:0.001, hold:0, decay:0.045, sustain:0.0, release:0.05,

    // (5) IL FILTRO CHE SI CHIUDE NEL TEMPO — subito dopo il colpo la corda è
    // ricchissima di armoniche, che si estinguono più in fretta della
    // fondamentale: il suono si scurisce mentre decade. Nessuna risonanza, un
    // pianoforte non ha un picco di filtro.
    filterCutoff:0.75, filterResonance:0.0,
    filterEnvAmount:0.42, filterEnvAttack:0.003, filterEnvDecay:0.85, filterEnvSustain:0.18,

    // Cassa armonica: leggera scavatura dei medi (i medi in eccesso rendono il
    // piano "scatolare"), presenza in alto per il contatto del martelletto.
    eqLow:0.54, eqMid:0.47, eqHigh:0.56,
    softSatAmount:0.14,
    stereoWidth:0.30,
    reverbMix:0.22, reverbType:"hall", reverbDecay:1.1, reverbPreDelay:0.02,
    volume:0.84,
  }),

  P("HARPSICHORD",{
    osc1Wave:"Saw", osc1Mix:0.9, osc1Pan:-0.1,
    osc2Wave:"Square", osc2Mix:0.45, osc2Detune:0.005, osc2Pan:0.1,
    osc3Wave:"Triangle", osc3Mix:0.2, osc3Detune:0.008, osc3Pan:0,
    osc1Attack:0.001, osc1Hold:0.005, osc1Decay:2.5, osc1Sustain:0.0, osc1Decay2:1.2, osc1Sustain2:0.0, osc1Release:0.06,
    osc2Attack:0.001, osc2Hold:0.003, osc2Decay:1.8, osc2Sustain:0.0, osc2Decay2:0.6, osc2Sustain2:0.0, osc2Release:0.05,
    osc3Attack:0.001, osc3Hold:0.002, osc3Decay:1.2, osc3Sustain:0.0, osc3Decay2:0.3, osc3Sustain2:0.0, osc3Release:0.04,
    attack:0.001, decay:2.5, sustain:0.0, release:0.06,
    filterCutoff:0.82, filterResonance:0.06,
    filterEnvAmount:0, filterEnvAttack:0.45, filterEnvDecay:0.94, filterEnvSustain:0.3,
    reverbMix:0.18, reverbType:"room", reverbDecay:0.7,
    eqLow:0.48, eqMid:0.52, eqHigh:0.52,
    volume:0.82,
  }),

  P("VIBRAPHONE",{
    osc1Wave:"Sine", osc1Mix:0.9, osc1Pan:-0.2,
    osc2Wave:"Triangle", osc2Mix:0.4, osc2Detune:0.008, osc2Pan:0.2,
    osc3Wave:"Sine", osc3Mix:0.15, osc3Pan:0,
    osc1Attack:0.001, osc1Hold:0.02, osc1Decay:1.0, osc1Sustain:0.0, osc1Decay2:0, osc1Sustain2:0.0, osc1Release:0.5,
    osc2Attack:0.001, osc2Hold:0.01, osc2Decay:0.8, osc2Sustain:0.0, osc2Decay2:0, osc2Sustain2:0.0, osc2Release:0.4,
    osc3Attack:0.002, osc3Hold:0, osc3Decay:0.6, osc3Sustain:0.0, osc3Decay2:0, osc3Sustain2:0.0, osc3Release:0.3,
    attack:0.001, decay:1.0, sustain:0.0, release:0.5,
    filterCutoff:0.88, filterResonance:0.0,
    lfoRate:4.5, lfoDepth:0.05, lfoTarget:"Pitch",
    reverbMix:0.25, reverbType:"hall", reverbDecay:0.9,
    eqLow:0.48, eqMid:0.50, eqHigh:0.52,
    volume:0.80,
  }),

  P("MUSIC BOX",{
    osc1Wave:"Sine", osc1Mix:0.85, osc1Pan:-0.15,
    osc2Wave:"SoftSine", osc2Mix:0.35, osc2Detune:0.005, osc2Pan:0.15,
    osc1Attack:0.001, osc1Hold:0, osc1Decay:0.5, osc1Sustain:0.0, osc1Decay2:0, osc1Sustain2:0.0, osc1Release:0.2,
    osc2Attack:0.001, osc2Hold:0, osc2Decay:0.6, osc2Sustain:0.0, osc2Decay2:0, osc2Sustain2:0.0, osc2Release:0.25,
    attack:0.001, decay:0.5, sustain:0.0, release:0.2,
    filterCutoff:0.90, filterResonance:0.0,
    reverbMix:0.20, reverbType:"room", reverbDecay:0.6,
    eqLow:0.45, eqMid:0.50, eqHigh:0.55,
    volume:0.78,
  }),

  P("BELLS",{
    osc1Wave:"Bell", osc1Mix:0.85, osc1Pan:-0.2,
    osc2Wave:"Bell", osc2Mix:0.55, osc2Detune:0.025, osc2Pan:0.2,
    osc3Wave:"Sine", osc3Mix:0.2, osc3Pan:0,
    osc1Attack:0.001, osc1Hold:0, osc1Decay:0.9, osc1Sustain:0.0, osc1Decay2:0, osc1Sustain2:0.0, osc1Release:0.5,
    osc2Attack:0.001, osc2Hold:0, osc2Decay:1.1, osc2Sustain:0.0, osc2Decay2:0, osc2Sustain2:0.0, osc2Release:0.6,
    osc3Attack:0.003, osc3Hold:0, osc3Decay:0.7, osc3Sustain:0.0, osc3Decay2:0, osc3Sustain2:0.0, osc3Release:0.4,
    attack:0.001, decay:0.9, sustain:0.0, release:0.5,
    filterCutoff:0.90, filterResonance:0.0,
    reverbMix:0.28, reverbType:"hall", reverbDecay:1.0,
    stereoWidth:0.3,
    eqLow:0.45, eqMid:0.50, eqHigh:0.55,
    volume:0.78,
  }),

  P("MARIMBA",{
    osc1Wave:"Triangle", osc1Mix:0.9, osc1Pan:-0.15,
    osc2Wave:"Sine", osc2Mix:0.45, osc2Detune:0.006, osc2Pan:0.15,
    osc3Wave:"Sine", osc3Mix:0.15, osc3Pan:0,
    osc1Attack:0.001, osc1Hold:0, osc1Decay:0.4, osc1Sustain:0.0, osc1Decay2:0, osc1Sustain2:0.0, osc1Release:0.15,
    osc2Attack:0.001, osc2Hold:0, osc2Decay:0.5, osc2Sustain:0.0, osc2Decay2:0, osc2Sustain2:0.0, osc2Release:0.2,
    osc3Attack:0.002, osc3Hold:0, osc3Decay:0.3, osc3Sustain:0.0, osc3Decay2:0, osc3Sustain2:0.0, osc3Release:0.12,
    attack:0.001, decay:0.4, sustain:0.0, release:0.15,
    filterCutoff:0.85, filterResonance:0.0,
    reverbMix:0.18, reverbType:"room", reverbDecay:0.5,
    eqLow:0.50, eqMid:0.52, eqHigh:0.50,
    volume:0.80,
  }),

  P("DX7 E.PIANO",{
    osc1Wave:"Sine", osc1Mix:0.9, osc1Pan:-0.10,
    osc2Wave:"Sine", osc2Mix:0.6, osc2Detune:0.002, osc2Pan:0.10,
    osc3Wave:"Sine", osc3Mix:0.3, osc3Pan:0,
    osc1Attack:0.001, osc1Hold:0.003, osc1Decay:3.5, osc1Sustain:0.0, osc1Decay2:2.0, osc1Sustain2:0.0, osc1Release:0.38,
    osc2Attack:0.001, osc2Hold:0.002, osc2Decay:2.5, osc2Sustain:0.0, osc2Decay2:1.2, osc2Sustain2:0.0, osc2Release:0.45,
    osc3Attack:0.002, osc3Hold:0.001, osc3Decay:1.8, osc3Sustain:0.0, osc3Decay2:0.6, osc3Sustain2:0.0, osc3Release:0.35,
    attack:0.001, decay:3.5, sustain:0.0, release:0.38,
    fmAmount:8.39, fmRatio:2, fmEnvelope:50, fmFeedback:12,
    lfoTarget:"Pitch", lfoRate:7.46, lfoDepth:0.03, lfoDelay:0.98, lfoFadeTime:3.36,
    filterCutoff:0.85, filterResonance:0.0,
    reverbMix:0.18, reverbType:"room", reverbDecay:0.8,
    eqLow:0.50, eqMid:0.50, eqHigh:0.50,
    volume:0.82,
  }),

  // ════════════════════════════════════════════════════════
  //  STRINGS  (10)
  // ════════════════════════════════════════════════════════

  P("STRINGS",{
    osc1Wave:"Saw", osc1Mix:0.70, osc1Pan:-0.35, osc1Drive:0.0, osc1ChorusDepth:0.4, osc1ChorusRate:0.4,
    osc2Wave:"Saw", osc2Mix:0.60, osc2Detune:0.012, osc2Pan:0.35, osc2Drive:0.0, osc2ChorusDepth:0.35, osc2ChorusRate:0.5,
    osc3Wave:"Triangle", osc3Mix:0.25, osc3Detune:-0.008, osc3Pan:0, osc3Drive:0.0,
    osc1Attack:0.20, osc1Hold:0, osc1Decay:0.4, osc1Sustain:0.85, osc1Decay2:0, osc1Sustain2:0.85, osc1Release:0.45,
    osc2Attack:0.28, osc2Hold:0, osc2Decay:0.4, osc2Sustain:0.82, osc2Decay2:0, osc2Sustain2:0.82, osc2Release:0.55,
    osc3Attack:0.35, osc3Hold:0, osc3Decay:0.5, osc3Sustain:0.78, osc3Decay2:0, osc3Sustain2:0.78, osc3Release:0.65,
    attack:0.20, decay:0.4, sustain:0.85, release:0.45,
    filterCutoff:0.75, filterResonance:0.03,
    lfoRate:4.5, lfoDepth:0.04, lfoTarget:"Pitch",
    chorus:0.28, chorusRate:0.45, chorusDepth:0.18,
    reverbMix:0.32, reverbType:"hall", reverbDecay:1.1,
    stereoWidth:0.42,
    distortionMix:0.0,
    eqLow:0.50, eqMid:0.52, eqHigh:0.50,
    volume:0.82,
  }),

  P("CELLO SECTION",{
    osc1Wave:"Saw",osc1Mix:0.9,osc1Detune:0,
    osc2Wave:"Saw",osc2Mix:0.65,osc2Detune:0.05,
    osc3Wave:"Triangle",osc3Mix:0.3,osc3Detune:0,subMix:0.2,
    attack:0.5,decay:0.2,sustain:0.9,release:1.1,
    filterCutoff:0.78,filterResonance:0.0,
    eqLow:0.58,eqMid:0.52,eqHigh:0.42,
    chorus:0.45,chorusRate:0.45,chorusDepth:0.28,
    delayMix:0.0,reverbMix:0.4,reverbType:"bigplate",reverbDecay:0.82,
    distortionMix:0.0,leslieMode:0,volume:0.85,
  }),

  P("CHAMBER STR",{
    osc1Wave:"Saw",osc1Mix:0.8,osc1Detune:0,
    osc2Wave:"Saw",osc2Mix:0.65,osc2Detune:0.07,
    osc3Wave:"Saw",osc3Mix:0.4,osc3Detune:0.04,subMix:0.05,
    attack:0.35,decay:0.15,sustain:0.88,release:0.8,
    filterCutoff:0.85,filterResonance:0.0,
    eqLow:0.48,eqMid:0.52,eqHigh:0.50,
    chorus:0.5,chorusRate:0.5,chorusDepth:0.32,
    delayMix:0.0,reverbMix:0.3,reverbType:"bigplate",reverbDecay:0.72,
    distortionMix:0.0,leslieMode:0,volume:0.85,
  }),

  P("PIZZICATO",{
    osc1Wave:"Triangle", osc1Mix:0.9, osc1Pan:-0.2,
    osc2Wave:"Sine", osc2Mix:0.5, osc2Detune:0.008, osc2Pan:0.2,
    osc3Wave:"Sine", osc3Mix:0.2, osc3Pan:0,
    osc1Attack:0.001, osc1Hold:0, osc1Decay:0.35, osc1Sustain:0.0, osc1Decay2:0, osc1Sustain2:0.0, osc1Release:0.15,
    osc2Attack:0.001, osc2Hold:0, osc2Decay:0.45, osc2Sustain:0.0, osc2Decay2:0, osc2Sustain2:0.0, osc2Release:0.2,
    osc3Attack:0.002, osc3Hold:0, osc3Decay:0.55, osc3Sustain:0.0, osc3Decay2:0, osc3Sustain2:0.0, osc3Release:0.25,
    attack:0.001, decay:0.35, sustain:0.0, release:0.15,
    filterCutoff:0.80, filterResonance:0.05,
    reverbMix:0.2, reverbType:"room", reverbDecay:0.6,
    eqLow:0.5, eqMid:0.52, eqHigh:0.5,
    volume:0.82,
  }),

  P("STRING MACHINE",{
    osc1Wave:"Saw",osc1Mix:0.85,osc1Detune:0,
    osc2Wave:"Saw",osc2Mix:0.75,osc2Detune:0.08,
    osc3Wave:"Square",osc3Mix:0.25,osc3Detune:0,subMix:0.0,
    attack:0.3,decay:0.2,sustain:0.88,release:0.7,
    filterCutoff:0.82,filterResonance:0.05,
    // Apertura lenta del filtro sull'attacco: l'arcata che entra sulla corda.
    filterEnvAmount:0.22,filterEnvAttack:0.25,filterEnvDecay:0.4,filterEnvSustain:0.6,
    eqLow:0.5,eqMid:0.52,eqHigh:0.48,
    chorus:0.65,chorusRate:0.55,chorusDepth:0.38,
    // Formant su vocale A: le string machine avevano un registro "human voice"
    // proprio per questo — resta sotto al chorus, che è l'identità del preset.
    formantMix:0.2,formantVowel:0,
    delayMix:0.0,reverbMix:0.3,reverbType:"plate",reverbDecay:0.65,
    // Saturazione morbida che va e viene su 15s: il calore del nastro/BBD
    // dell'originale, che non è mai costante.
    softSatAmount:0.35,softSatMixCycle:15,
    stereoWidth:0.4,
    distortionMix:0.0,leslieMode:0,volume:0.85,
  }),

  P("SYNTH STRINGS",{
    osc1Wave:"Saw", osc1Mix:0.8, osc1Pan:-0.3, osc1ChorusDepth:0.35, osc1ChorusRate:0.4,
    osc2Wave:"Saw", osc2Mix:0.7, osc2Detune:0.016, osc2Pan:0.3, osc2ChorusDepth:0.3, osc2ChorusRate:0.5,
    osc3Wave:"Square", osc3Mix:0.25, osc3Pan:0,
    osc1Attack:0.15, osc1Hold:0, osc1Decay:0.25, osc1Sustain:0.90, osc1Decay2:0, osc1Sustain2:0.90, osc1Release:0.4,
    osc2Attack:0.2, osc2Hold:0, osc2Decay:0.25, osc2Sustain:0.88, osc2Decay2:0, osc2Sustain2:0.88, osc2Release:0.5,
    osc3Attack:0.25, osc3Hold:0, osc3Decay:0.3, osc3Sustain:0.82, osc3Decay2:0, osc3Sustain2:0.82, osc3Release:0.6,
    attack:0.15, decay:0.25, sustain:0.90, release:0.4,
    filterCutoff:0.70, filterResonance:0.08,
    chorus:0.25, chorusRate:0.4, chorusDepth:0.18,
    reverbMix:0.28, reverbType:"hall", reverbDecay:1.0,
    stereoWidth:0.35,
    eqLow:0.5, eqMid:0.52, eqHigh:0.5,
    volume:0.80,
  }),

  P("DARK STRINGS",{
    osc1Wave:"Saw",osc1Mix:0.85,osc1Detune:0,
    osc2Wave:"Saw",osc2Mix:0.7,osc2Detune:0.06,
    osc3Wave:"Square",osc3Mix:0.3,osc3Detune:0,subMix:0.15,
    attack:0.6,decay:0.3,sustain:0.88,release:1.4,
    filterCutoff:0.65,filterResonance:0.08,
    eqLow:0.58,eqMid:0.5,eqHigh:0.42,
    chorus:0.5,chorusRate:0.4,chorusDepth:0.3,
    delayMix:0.1,delayTime:0.45,delayFeedback:0.35,
    reverbMix:0.45,reverbType:"bigplate",reverbDecay:0.85,
    distortionMix:0.0,leslieMode:0,volume:0.82,
  }),

  P("VIOLIN SOLO",{
    osc1Wave:"Saw", osc1Mix:0.75, osc1Pan:0, osc1Drive:0.0, osc1FilterFreq:0.0,
    osc2Wave:"Triangle", osc2Mix:0.5, osc2Detune:0.008, osc2Pan:0,
    osc3Wave:"SoftSine", osc3Mix:0.25, osc3Pan:0,
    osc1Attack:0.12, osc1Hold:0, osc1Decay:0.3, osc1Sustain:0.82, osc1Decay2:0, osc1Sustain2:0.82, osc1Release:0.25,
    osc2Attack:0.18, osc2Hold:0, osc2Decay:0.3, osc2Sustain:0.78, osc2Decay2:0, osc2Sustain2:0.78, osc2Release:0.3,
    osc3Attack:0.25, osc3Hold:0, osc3Decay:0.4, osc3Sustain:0.72, osc3Decay2:0, osc3Sustain2:0.72, osc3Release:0.35,
    attack:0.12, decay:0.3, sustain:0.82, release:0.25,
    filterCutoff:0.80, filterResonance:0.04,
    lfoRate:5.5, lfoDepth:0.06, lfoTarget:"Pitch",
    lfoDelay:1.0, lfoFadeTime:1.5,
    monophonic:true,
    osc1ChorusDepth:0.08, osc1ChorusRate:5.5,
    reverbMix:0.22, reverbType:"hall", reverbDecay:0.9,
    eqLow:0.45, eqMid:0.52, eqHigh:0.52,
    volume:0.80,
  }),

  P("SWEEP STRINGS",{
    osc1Wave:"Saw",osc1Mix:0.88,osc1Detune:0,
    osc2Wave:"Saw",osc2Mix:0.75,osc2Detune:0.07,
    osc3Wave:"Sine",osc3Mix:0.25,osc3Detune:0,subMix:0.1,
    attack:0.8,decay:0.4,sustain:0.88,release:1.5,
    filterCutoff:0.70,filterResonance:0.12,
    lfoTarget:"Filter",lfoRate:0.3,lfoDepth:0.25,
    eqLow:0.52,eqMid:0.5,eqHigh:0.48,
    chorus:0.55,chorusRate:0.45,chorusDepth:0.35,
    delayMix:0.1,delayTime:0.5,delayFeedback:0.4,
    reverbMix:0.5,reverbType:"bigplate",reverbDecay:0.88,
    distortionMix:0.0,leslieMode:0,volume:0.82,
  }),

  P("EPIC STRINGS",{
    osc1Wave:"Saw",osc1Mix:1.0,osc1Detune:0,
    osc2Wave:"Saw",osc2Mix:0.9,osc2Detune:0.07,
    osc3Wave:"Triangle",osc3Mix:0.5,osc3Detune:0.04,subMix:0.2,
    attack:0.9,decay:0.5,sustain:0.92,release:2.0,
    filterCutoff:0.78,filterResonance:0.05,
    eqLow:0.52,eqMid:0.5,eqHigh:0.5,
    chorus:0.65,chorusRate:0.5,chorusDepth:0.4,
    delayMix:0.15,delayTime:0.5,delayFeedback:0.4,
    reverbMix:0.6,reverbType:"bigplate",reverbDecay:0.92,
    distortionMix:0.0,leslieMode:0,volume:0.82,
  }),

  // ════════════════════════════════════════════════════════
  //  BRASS & WINDS  (8)
  // ════════════════════════════════════════════════════════

  P("SYNTH BRASS",{
    osc1Wave:"Saw", osc1Mix:0.9, osc1Pan:-0.25, osc1Drive:0.2,
    osc2Wave:"Saw", osc2Mix:0.8, osc2Detune:0.012, osc2Pan:0.25,
    osc3Wave:"Square", osc3Mix:0.3, osc3Pan:0,
    osc1Attack:0.05, osc1Hold:0, osc1Decay:0.15, osc1Sustain:0.88, osc1Decay2:0, osc1Sustain2:0.88, osc1Release:0.2,
    osc2Attack:0.06, osc2Hold:0, osc2Decay:0.15, osc2Sustain:0.85, osc2Decay2:0, osc2Sustain2:0.85, osc2Release:0.2,
    attack:0.05, decay:0.15, sustain:0.88, release:0.2,
    filterCutoff:0.75, filterResonance:0.12,
    filterEnvAmount:0.3, filterEnvAttack:0.04, filterEnvDecay:0.2, filterEnvSustain:0.7,
    lfoRate:5.8, lfoDepth:0.03, lfoTarget:"Pitch", lfoWave:"Sine",
    noiseMix:0.04, noiseColor:0.6,
    reverbMix:0.18, reverbType:"hall", reverbDecay:0.7,
    stereoWidth:0.3,
    eqLow:0.52, eqMid:0.52, eqHigh:0.50,
    volume:0.84,
  }),

  P("BRASS SECTION",{
    osc1Wave:"Brass", osc1Mix:0.9, osc1Pan:-0.3,
    osc2Wave:"Brass", osc2Mix:0.8, osc2Detune:0.01, osc2Pan:0.3,
    osc3Wave:"Saw", osc3Mix:0.25, osc3Pan:0,
    osc1Attack:0.06, osc1Hold:0, osc1Decay:0.15, osc1Sustain:0.88, osc1Decay2:0, osc1Sustain2:0.88, osc1Release:0.22,
    osc2Attack:0.07, osc2Hold:0, osc2Decay:0.15, osc2Sustain:0.85, osc2Decay2:0, osc2Sustain2:0.85, osc2Release:0.22,
    attack:0.06, decay:0.15, sustain:0.88, release:0.22,
    filterCutoff:0.78, filterResonance:0.08,
    filterEnvAmount:0.25, filterEnvAttack:0.05, filterEnvDecay:0.2, filterEnvSustain:0.7,
    reverbMix:0.2, reverbType:"hall", reverbDecay:0.8,
    stereoWidth:0.35,
    eqLow:0.52, eqMid:0.52, eqHigh:0.50,
    volume:0.84,
  }),

  P("TRUMPET",{
    osc1Wave:"Brass", osc1Mix:0.95, osc1Pan:0, osc1Drive:0.15,
    osc2Wave:"Saw", osc2Mix:0.3, osc2Detune:0.008, osc2Pan:0,
    osc1Attack:0.04, osc1Hold:0.02, osc1Decay:0.2, osc1Sustain:0.82, osc1Decay2:0.15, osc1Sustain2:0.79, osc1Release:0.2,
    osc2Attack:0.05, osc2Hold:0, osc2Decay:0.2, osc2Sustain:0.78, osc2Decay2:0, osc2Sustain2:0.78, osc2Release:0.2,
    attack:0.04, decay:0.2, sustain:0.82, release:0.2,
    filterCutoff:0.80, filterResonance:0.08,
    filterEnvAmount:0.35, filterEnvAttack:0.03, filterEnvDecay:0.25, filterEnvSustain:0.7,
    lfoRate:5.5, lfoDepth:0.04, lfoTarget:"Pitch",
    reverbMix:0.15, reverbType:"room", reverbDecay:0.6,
    eqLow:0.50, eqMid:0.55, eqHigh:0.52,
    volume:0.82,
  }),

  P("TROMBONE",{
    osc1Wave:"Brass", osc1Mix:0.9, osc1Pan:0, osc1Drive:0.1,
    osc2Wave:"Saw", osc2Mix:0.35, osc2Detune:0.006, osc2Pan:0,
    osc1Attack:0.06, osc1Hold:0.02, osc1Decay:0.25, osc1Sustain:0.85, osc1Decay2:0.2, osc1Sustain2:0.82, osc1Release:0.25,
    osc2Attack:0.07, osc2Hold:0, osc2Decay:0.25, osc2Sustain:0.80, osc2Decay2:0, osc2Sustain2:0.80, osc2Release:0.25,
    attack:0.06, decay:0.25, sustain:0.85, release:0.25,
    filterCutoff:0.72, filterResonance:0.06,
    filterEnvAmount:0.25, filterEnvAttack:0.05, filterEnvDecay:0.25, filterEnvSustain:0.7,
    reverbMix:0.18, reverbType:"room", reverbDecay:0.7,
    eqLow:0.55, eqMid:0.52, eqHigh:0.48,
    volume:0.82,
  }),

  P("FRENCH HORN",{
    osc1Wave:"Brass", osc1Mix:0.85, osc1Pan:-0.15,
    osc2Wave:"Triangle", osc2Mix:0.45, osc2Detune:0.008, osc2Pan:0.15,
    osc1Attack:0.08, osc1Hold:0.03, osc1Decay:0.3, osc1Sustain:0.80, osc1Decay2:0.2, osc1Sustain2:0.77, osc1Release:0.3,
    osc2Attack:0.10, osc2Hold:0, osc2Decay:0.3, osc2Sustain:0.75, osc2Decay2:0, osc2Sustain2:0.75, osc2Release:0.3,
    attack:0.08, decay:0.3, sustain:0.80, release:0.3,
    filterCutoff:0.68, filterResonance:0.05,
    filterEnvAmount:0.2, filterEnvAttack:0.06, filterEnvDecay:0.3, filterEnvSustain:0.7,
    reverbMix:0.22, reverbType:"hall", reverbDecay:0.9,
    eqLow:0.52, eqMid:0.52, eqHigh:0.48,
    volume:0.80,
  }),

  P("FLUTE",{
    osc1Wave:"Sine", osc1Mix:0.85, osc1Pan:0, osc1ChorusDepth:0.1, osc1ChorusRate:3.0,
    osc2Wave:"Triangle", osc2Mix:0.35, osc2Detune:0.006, osc2Pan:0,
    osc3Wave:"Sine", osc3Mix:0.15, osc3Pan:0,
    osc1Attack:0.06, osc1Hold:0, osc1Decay:0.2, osc1Sustain:0.85, osc1Decay2:0, osc1Sustain2:0.85, osc1Release:0.2,
    osc2Attack:0.08, osc2Hold:0, osc2Decay:0.2, osc2Sustain:0.80, osc2Decay2:0, osc2Sustain2:0.80, osc2Release:0.2,
    attack:0.06, decay:0.2, sustain:0.85, release:0.2,
    filterCutoff:0.82, filterResonance:0.03,
    filterEnvAmount:0.15, filterEnvAttack:0.05, filterEnvDecay:0.2, filterEnvSustain:0.7,
    lfoRate:5.0, lfoDepth:0.04, lfoTarget:"Pitch",
    monophonic:true,
    noiseMix:0.06, noiseColor:0.7,
    reverbMix:0.18, reverbType:"room", reverbDecay:0.6,
    eqLow:0.45, eqMid:0.50, eqHigh:0.55,
    volume:0.80,
  }),

  P("OBOE",{
    osc1Wave:"Saw", osc1Mix:0.8, osc1Pan:0, osc1Drive:0.12, osc1FilterFreq:0.7,
    osc2Wave:"Square", osc2Mix:0.45, osc2Detune:0.01, osc2Pan:0,
    osc3Wave:"Sine", osc3Mix:0.2, osc3Pan:0,
    osc1Attack:0.45, osc1Hold:0.1, osc1Decay:0.32, osc1Sustain:0.75, osc1Decay2:0.3, osc1Sustain2:0.92, osc1Release:2.3,
    osc2Attack:0.5, osc2Hold:0.1, osc2Decay:0.35, osc2Sustain:0.73, osc2Decay2:0.3, osc2Sustain2:0.90, osc2Release:2.5,
    osc3Attack:0.55, osc3Hold:0.1, osc3Decay:0.38, osc3Sustain:0.70, osc3Decay2:0.3, osc3Sustain2:0.88, osc3Release:2.7,
    attack:0.5, hold:0.1, decay:0.35, sustain:0.75, decay2:0.3, sustain2:0.92, release:2.5,
    filterCutoff:0.75, filterResonance:0.12,
    filterEnvAmount:0.25, filterEnvAttack:0.03, filterEnvDecay:0.2, filterEnvSustain:0.7,
    lfoRate:5.5, lfoDepth:0.022, lfoTarget:"Pitch", lfoDelay:2.8, lfoFadeTime:1.5,
    monophonic:true,
    stereoWidth:0.4, shimmerAmount:0.15,
    reverbMix:0.28, reverbType:"hall", reverbDecay:0.75,
    eqLow:0.48, eqMid:0.55, eqHigh:0.52,
    volume:0.80,
  }),

  P("DX7 BRASS",{
    osc1Wave:"Sine", osc1Mix:0.9, osc1Pan:-0.2,
    osc2Wave:"Sine", osc2Mix:0.7, osc2Detune:0.008, osc2Pan:0.2,
    osc3Wave:"Sine", osc3Mix:0.4, osc3Pan:0,
    osc1Attack:0.03, osc1Hold:0, osc1Decay:0.2, osc1Sustain:0.85, osc1Decay2:0, osc1Sustain2:0.85, osc1Release:0.2,
    osc2Attack:0.04, osc2Hold:0, osc2Decay:0.2, osc2Sustain:0.82, osc2Decay2:0, osc2Sustain2:0.82, osc2Release:0.2,
    attack:0.03, decay:0.2, sustain:0.85, release:0.2,
    fmAmount:4.68, fmRatio:1.5, fmEnvelope:40.65, fmFeedback:12.90,
    filterCutoff:0.80, filterResonance:0.05,
    filterEnvAmount:0.3, filterEnvAttack:0.02, filterEnvDecay:0.2, filterEnvSustain:0.7,
    reverbMix:0.18, reverbType:"hall", reverbDecay:0.7,
    stereoWidth:0.3,
    eqLow:0.50, eqMid:0.52, eqHigh:0.50,
    volume:0.82,
  }),

  // ════════════════════════════════════════════════════════
  //  FX & TEXTURES  (10)
  // ════════════════════════════════════════════════════════

  P("LASER",{
    osc1Wave:"Square",osc1Mix:1.0,osc1Detune:0,
    osc2Wave:"Square",osc2Mix:0.6,osc2Detune:0.2,
    osc3Wave:"Sine",osc3Mix:0.0,subMix:0.0,
    attack:0.001,decay:0.4,sustain:0.0,release:0.2,
    filterCutoff:0.9,filterResonance:0.45,
    eqLow:0.38,eqMid:0.5,eqHigh:0.72,
    chorus:0.0,delayMix:0.15,delayTime:0.2,delayFeedback:0.35,
    reverbMix:0.1,distortionMix:0.2,leslieMode:0,volume:0.82,
  }),

  P("SPACESHIP",{
    osc1Wave:"Saw",osc1Mix:0.7,osc1Detune:0,
    osc2Wave:"Square",osc2Mix:0.6,osc2Detune:0.15,
    osc3Wave:"Triangle",osc3Mix:0.4,osc3Detune:0.1,subMix:0.2,
    attack:0.3,decay:0.5,sustain:0.75,release:1.0,
    filterCutoff:0.60,filterResonance:0.3,
    lfoTarget:"Filter",lfoRate:0.8,lfoDepth:0.4,
    eqLow:0.5,eqMid:0.5,eqHigh:0.55,
    chorus:0.5,delayMix:0.3,delayTime:0.4,delayFeedback:0.5,
    reverbMix:0.4,reverbType:"bigplate",reverbDecay:0.85,
    distortionMix:0.1,leslieMode:0,volume:0.80,
  }),

  P("WORMHOLE",{
    osc1Wave:"Square",osc1Mix:0.6,osc1Detune:0,
    osc2Wave:"Saw",osc2Mix:0.5,osc2Detune:0.12,
    osc3Wave:"Triangle",osc3Mix:0.4,osc3Detune:0.08,subMix:0.3,
    attack:1.0,decay:0.8,sustain:0.8,release:2.0,
    filterCutoff:0.45,filterResonance:0.25,
    lfoTarget:"Filter",lfoRate:0.12,lfoDepth:0.45,
    eqLow:0.55,eqMid:0.48,eqHigh:0.5,
    chorus:0.6,delayMix:0.4,delayTime:0.6,delayFeedback:0.6,
    reverbMix:0.7,reverbType:"bigplate",reverbDecay:0.95,
    distortionMix:0.15,leslieMode:0,volume:0.75,
  }),

  P("GLASS HARM",{
    osc1Wave:"Sine",osc1Mix:0.8,osc1Detune:0,
    osc2Wave:"Triangle",osc2Mix:0.5,osc2Detune:0.05,
    osc3Wave:"Sine",osc3Mix:0.3,osc3Detune:0.1,subMix:0.0,
    attack:0.08,decay:0.5,sustain:0.4,release:0.9,
    filterCutoff:0.92,filterResonance:0.15,
    eqLow:0.38,eqMid:0.5,eqHigh:0.72,
    chorus:0.3,delayMix:0.2,delayTime:0.3,delayFeedback:0.35,
    reverbMix:0.5,reverbType:"plate",reverbDecay:0.75,
    distortionMix:0.0,leslieMode:0,volume:0.78,
  }),

  P("METAL HIT",{
    osc1Wave:"Square",osc1Mix:1.0,osc1Detune:0,
    osc2Wave:"Square",osc2Mix:0.7,osc2Detune:0.18,
    osc3Wave:"Square",osc3Mix:0.4,osc3Detune:0.25,subMix:0.0,
    attack:0.001,decay:0.35,sustain:0.0,release:0.3,
    filterCutoff:0.88,filterResonance:0.3,
    eqLow:0.42,eqMid:0.55,eqHigh:0.68,
    chorus:0.0,delayMix:0.1,delayTime:0.2,delayFeedback:0.2,
    reverbMix:0.2,reverbType:"plate",reverbDecay:0.5,
    distortionMix:0.25,distortionDrive:0.6,leslieMode:0,volume:0.82,
  }),

  P("NOISE SWEEP",{
    osc1Wave:"Square",osc1Mix:0.5,osc1Detune:0,
    osc2Wave:"Square",osc2Mix:0.4,osc2Detune:0.08,
    osc3Wave:"Triangle",osc3Mix:0.3,osc3Detune:0.05,subMix:0.0,
    attack:2.0,decay:1.0,sustain:0.5,release:2.0,
    filterCutoff:0.3,filterResonance:0.2,
    lfoTarget:"Filter",lfoRate:0.08,lfoDepth:0.6,
    eqLow:0.5,eqMid:0.5,eqHigh:0.55,
    chorus:0.4,delayMix:0.2,delayTime:0.5,delayFeedback:0.45,
    reverbMix:0.6,reverbType:"bigplate",reverbDecay:0.92,
    distortionMix:0.0,leslieMode:0,volume:0.75,
  }),

  P("GLITCH",{
    osc1Wave:"Square",osc1Mix:1.0,osc1Detune:0,
    osc2Wave:"Square",osc2Mix:0.8,osc2Detune:0.22,
    osc3Wave:"Saw",osc3Mix:0.5,osc3Detune:0.15,subMix:0.0,
    attack:0.001,decay:0.12,sustain:0.6,release:0.1,
    filterCutoff:0.85,filterResonance:0.4,
    lfoTarget:"Pitch",lfoRate:8.0,lfoDepth:0.25,
    eqLow:0.45,eqMid:0.55,eqHigh:0.62,
    chorus:0.0,flangerMix:0.5,flangerDepth:0.8,flangerRate:3.0,
    delayMix:0.2,delayTime:0.15,delayFeedback:0.45,
    reverbMix:0.1,distortionMix:0.35,distortionDrive:0.7,
    leslieMode:0,volume:0.78,
  }),

  P("SCI-FI PAD",{
    osc1Wave:"Triangle",osc1Mix:0.7,osc1Detune:0,
    osc2Wave:"Square",osc2Mix:0.55,osc2Detune:0.1,
    osc3Wave:"Sine",osc3Mix:0.35,osc3Detune:0.07,subMix:0.1,
    attack:0.5,decay:0.4,sustain:0.8,release:1.2,
    filterCutoff:0.65,filterResonance:0.2,
    lfoTarget:"Filter",lfoRate:0.5,lfoDepth:0.3,
    eqLow:0.45,eqMid:0.5,eqHigh:0.6,
    chorus:0.55,delayMix:0.25,delayTime:0.4,delayFeedback:0.45,
    reverbMix:0.5,reverbType:"bigplate",reverbDecay:0.88,
    distortionMix:0.0,leslieMode:0,volume:0.78,
  }),

  P("THUNDER",{
    osc1Wave:"Square",osc1Mix:0.7,osc1Detune:0,
    osc2Wave:"Saw",osc2Mix:0.6,osc2Detune:0.07,
    osc3Wave:"Triangle",osc3Mix:0.5,osc3Detune:0.04,subMix:0.8,
    attack:0.1,decay:1.5,sustain:0.4,release:2.0,
    filterCutoff:0.35,filterResonance:0.12,
    eqLow:0.78,eqMid:0.45,eqHigh:0.32,
    chorus:0.0,delayMix:0.3,delayTime:0.6,delayFeedback:0.5,
    reverbMix:0.65,reverbType:"bigplate",reverbDecay:0.95,
    distortionMix:0.2,distortionDrive:0.55,leslieMode:0,volume:0.78,
  }),

  P("WIND",{
    osc1Wave:"Sine", osc1Mix:0.4, osc1Pan:-0.3, osc1ChorusDepth:0.6, osc1ChorusRate:0.15,
    osc2Wave:"Triangle", osc2Mix:0.3, osc2Pan:0.3, osc2ChorusDepth:0.5, osc2ChorusRate:0.2,
    osc3Wave:"Sine", osc3Mix:0.2, osc3Pan:0,
    noiseMix:0.35, noiseColor:0.6,
    osc1Attack:1.5, osc1Hold:0, osc1Decay:0.5, osc1Sustain:0.7, osc1Decay2:0, osc1Sustain2:0.7, osc1Release:1.5,
    osc2Attack:2.0, osc2Hold:0, osc2Decay:0.5, osc2Sustain:0.65, osc2Decay2:0, osc2Sustain2:0.65, osc2Release:1.8,
    attack:1.5, decay:0.5, sustain:0.7, release:1.5,
    filterCutoff:0.50, filterResonance:0.08,
    lfoRate:0.2, lfoDepth:0.15, lfoTarget:"Pitch",
    reverbMix:0.45, reverbType:"hall", reverbDecay:1.4,
    stereoWidth:0.5,
    eqLow:0.45, eqMid:0.50, eqHigh:0.52,
    volume:0.72,
  }),

  // ════════════════════════════════════════════════════════
  //  VINTAGE SYNTHS  (10)
  // ════════════════════════════════════════════════════════

  P("JUNO 106",{
    osc1Wave:"Saw",osc1Mix:0.9,osc1Detune:0,
    osc2Wave:"Square",osc2Mix:0.4,osc2Detune:0,
    osc3Wave:"Sine",osc3Mix:0.0,subMix:0.1,
    attack:0.02,decay:0.15,sustain:0.85,release:0.35,
    filterCutoff:0.78,filterResonance:0.12,
    // Il Juno ha un envelope dedicato al VCF: qui è moderato, il preset resta
    // un poly caldo e non diventa un lead risonante.
    filterEnvAmount:0.28,filterEnvAttack:0.02,filterEnvDecay:0.3,filterEnvSustain:0.55,
    eqLow:0.52,eqMid:0.5,eqHigh:0.48,
    chorus:0.65,chorusRate:0.5,chorusDepth:0.38,
    // Phaser sotto al chorus (Juno + phaser è un accoppiamento d'epoca reale).
    // Mix basso per non intorbidire il chorus, che resta il tratto dominante.
    phaserMix:0.22,phaserRate:0.35,phaserDepth:0.45,phaserFeedback:0.2,phaserRateCycle:14,
    delayMix:0.0,reverbMix:0.15,reverbType:"plate",reverbDecay:0.5,
    stereoWidth:0.35,
    distortionMix:0.0,leslieMode:0,volume:0.85,
  }),

  P("PROPHET-5",{
    osc1Wave:"Saw",osc1Mix:1.0,osc1Detune:0,
    osc2Wave:"Saw",osc2Mix:0.7,osc2Detune:0.05,
    osc3Wave:"Sine",osc3Mix:0.0,subMix:0.05,
    attack:0.02,decay:0.2,sustain:0.78,release:0.4,
    filterCutoff:0.75,filterResonance:0.18,
    // Il filter envelope è ciò che rende riconoscibile un patch Prophet:
    // attacco morbido, discesa netta verso un sustain medio.
    filterEnvAmount:0.42,filterEnvAttack:0.015,filterEnvDecay:0.35,filterEnvSustain:0.4,
    eqLow:0.5,eqMid:0.55,eqHigh:0.5,
    chorus:0.0,delayMix:0.12,delayTime:0.333,delayFeedback:0.35,
    reverbMix:0.15,reverbType:"plate",reverbDecay:0.5,
    // Wavefolder al minimo utile: ricrea la sporcizia armonica dei filtri SSM
    // spinti, senza portare il suono nel territorio digitale.
    wavefoldMix:0.15,wavefoldAmount:0.28,wavefolderFoldCycle:11,
    stereoWidth:0.3,
    distortionMix:0.0,leslieMode:0,volume:0.85,
  }),

  P("D50 PAD",{
    osc1Wave:"Triangle",osc1Mix:0.8,osc1Detune:0,
    osc2Wave:"Saw",osc2Mix:0.6,osc2Detune:0.06,
    osc3Wave:"Sine",osc3Mix:0.35,osc3Detune:0,subMix:0.05,
    attack:0.3,decay:0.3,sustain:0.85,release:0.8,
    filterCutoff:0.80,filterResonance:0.06,
    eqLow:0.5,eqMid:0.52,eqHigh:0.5,
    chorus:0.4,chorusRate:0.5,chorusDepth:0.28,
    delayMix:0.1,delayTime:0.4,delayFeedback:0.35,
    reverbMix:0.35,reverbType:"bigplate",reverbDecay:0.72,
    distortionMix:0.0,leslieMode:0,volume:0.85,
  }),

  P("OB-6 LEAD",{
    osc1Wave:"Saw",osc1Mix:1.0,osc1Detune:0,
    osc2Wave:"Saw",osc2Mix:0.85,osc2Detune:0.07,
    osc3Wave:"Square",osc3Mix:0.35,osc3Detune:0,subMix:0.0,
    attack:0.015,decay:0.18,sustain:0.82,release:0.35,
    filterCutoff:0.80,filterResonance:0.2,
    filterEnvAmount:0.38,filterEnvAttack:0.012,filterEnvDecay:0.25,filterEnvSustain:0.45,
    eqLow:0.5,eqMid:0.58,eqHigh:0.52,
    chorus:0.3,chorusRate:0.5,chorusDepth:0.25,
    delayMix:0.12,delayTime:0.333,delayFeedback:0.35,
    reverbMix:0.12,reverbType:"plate",reverbDecay:0.45,
    // Comb alto e leggero: aggiunge lo squillo metallico del filtro SEM sopra
    // il corpo dei due saw, senza il peso che avrebbe in zona bassa.
    combMix:0.2,combFreq:340,combFeedback:0.5,combFreqCycle:10,
    stereoWidth:0.35,
    distortionMix:0.0,leslieMode:0,volume:0.85,
  }),

  P("SYSTEM-100",{
    osc1Wave:"Saw",osc1Mix:1.0,osc1Detune:0,
    osc2Wave:"Square",osc2Mix:0.6,osc2Detune:0.03,
    osc3Wave:"Sine",osc3Mix:0.0,subMix:0.15,
    attack:0.01,decay:0.22,sustain:0.68,release:0.3,
    filterCutoff:0.65,filterResonance:0.32,
    eqLow:0.52,eqMid:0.55,eqHigh:0.48,
    chorus:0.0,delayMix:0.1,delayTime:0.28,delayFeedback:0.3,
    reverbMix:0.1,reverbType:"plate",reverbDecay:0.4,
    distortionMix:0.1,leslieMode:0,volume:0.85,
  }),

  P("PPG WAVE",{
    osc1Wave:"Square",osc1Mix:0.9,osc1Detune:0,
    osc2Wave:"Triangle",osc2Mix:0.6,osc2Detune:0.07,
    osc3Wave:"Saw",osc3Mix:0.3,osc3Detune:0.04,subMix:0.0,
    attack:0.05,decay:0.25,sustain:0.75,release:0.5,
    filterCutoff:0.72,filterResonance:0.22,
    eqLow:0.48,eqMid:0.55,eqHigh:0.55,
    chorus:0.25,delayMix:0.12,delayTime:0.35,delayFeedback:0.35,
    reverbMix:0.2,reverbType:"plate",reverbDecay:0.55,
    distortionMix:0.05,leslieMode:0,volume:0.85,
  }),

  P("M1 PIANO",{
    osc1Wave:"Triangle", osc1Mix:0.85, osc1Pan:-0.10,
    osc2Wave:"SoftSine", osc2Mix:0.50, osc2Detune:0.004, osc2Pan:0.10,
    osc3Wave:"Sine", osc3Mix:0.22, osc3Pan:0,
    osc1Attack:0.001, osc1Hold:0.005, osc1Decay:4.0, osc1Sustain:0.0, osc1Decay2:2.5, osc1Sustain2:0.0, osc1Release:0.40,
    osc2Attack:0.001, osc2Hold:0.003, osc2Decay:3.0, osc2Sustain:0.0, osc2Decay2:1.5, osc2Sustain2:0.0, osc2Release:0.48,
    osc3Attack:0.002, osc3Hold:0.002, osc3Decay:2.0, osc3Sustain:0.0, osc3Decay2:0.8, osc3Sustain2:0.0, osc3Release:0.35,
    attack:0.001, decay:4.0, sustain:0.0, release:0.40,
    filterCutoff:0.85, filterResonance:0.0,
    chorus:0.12, chorusRate:0.3, chorusDepth:0.08,
    reverbMix:0.20, reverbType:"hall", reverbDecay:1.0,
    eqLow:0.52, eqMid:0.50, eqHigh:0.48,
    volume:0.82,
  }),

  P("FAIRLIGHT",{
    osc1Wave:"Saw",osc1Mix:0.8,osc1Detune:0,
    osc2Wave:"Square",osc2Mix:0.5,osc2Detune:0.08,
    osc3Wave:"Triangle",osc3Mix:0.4,osc3Detune:0.04,subMix:0.1,
    attack:0.04,decay:0.3,sustain:0.7,release:0.5,
    filterCutoff:0.78,filterResonance:0.1,
    eqLow:0.5,eqMid:0.55,eqHigh:0.52,
    chorus:0.3,delayMix:0.12,delayTime:0.35,delayFeedback:0.35,
    reverbMix:0.25,reverbType:"plate",reverbDecay:0.6,
    distortionMix:0.0,leslieMode:0,volume:0.85,
  }),

  P("GAIA LEAD",{
    osc1Wave:"Saw",osc1Mix:1.0,osc1Detune:0,
    osc2Wave:"Square",osc2Mix:0.5,osc2Detune:0,
    osc3Wave:"Sine",osc3Mix:0.15,osc3Detune:0,subMix:0.2,
    attack:0.01,decay:0.1,sustain:0.88,release:0.15,
    // Il cutoff parte da 1.0 (tutto aperto): abbassato a 0.86 per lasciare
    // spazio all'envelope, che ora dà l'accento percussivo che mancava.
    filterCutoff:0.86,filterResonance:0.15,
    filterEnvAmount:0.35,filterEnvAttack:0.006,filterEnvDecay:0.16,filterEnvSustain:0.4,
    eqLow:0.5,eqMid:0.55,eqHigh:0.5,
    chorus:0.25,delayMix:0.2,delayTime:0.375,delayFeedback:0.35,
    // Phaser con RATE ciclato su 8s: lo sweep accelera e rallenta invece di
    // girare a velocità fissa — il movimento che il preset non aveva affatto.
    phaserMix:0.3,phaserRate:0.8,phaserDepth:0.5,phaserFeedback:0.25,phaserRateCycle:8,
    // Un velo di riverbero: era a 0, il lead suonava completamente asciutto.
    reverbMix:0.12,reverbType:"room",reverbDecay:0.35,
    stereoWidth:0.3,
    distortionMix:0.0,leslieMode:0,volume:0.85,
  }),

  P("PLUCK",{
    osc1Wave:"Saw", osc1Mix:0.9, osc1Detune:0, osc1Pan:-0.1,
    osc2Wave:"Triangle", osc2Mix:0.4, osc2Detune:0.007, osc2Pan:0.1,
    osc3Wave:"Sine", osc3Mix:0, osc3Pan:0.2,
    subMix:0,
    osc1Attack:0.001, osc1Hold:0, osc1Decay:0.3, osc1Sustain:0, osc1Decay2:0, osc1Sustain2:0.0, osc1Release:0.12,
    osc2Attack:0.001, osc2Hold:0, osc2Decay:0.4, osc2Sustain:0, osc2Decay2:0, osc2Sustain2:0.0, osc2Release:0.15,
    osc3Attack:0.03, osc3Hold:0, osc3Decay:0.12, osc3Sustain:0.8, osc3Release:0.35,
    subAttack:0.03, subDecay:0.12, subSustain:0.8, subRelease:0.35,
    attack:0.001, decay:0.3, sustain:0, release:0.12,
    filterCutoff:0.641071, filterResonance:0, filterType:"lowpass",
    osc1FilterType:"bandpass",
    filterEnvAmount:0.6064516129032258, filterEnvAttack:1.6397096774193547, filterEnvDecay:0.15, filterEnvSustain:0.3,
    reverbMix:0.15, reverbType:"room", reverbDecay:0.5, reverbPreDelay:0.02,
    eqLow:0.50, eqMid:0.52, eqHigh:0.50,
    leslieDepth:0.7, leslieMode:0,
    volume:0.8,
    softSatAmount:0.1, granularFreeze:0.85,
    premium:true,
  }),

  // ════════════════════════════════════════════════════════
  //  EXTRA GAIA/JUNO/ORIGINALI  (ultimi per arrivare a 120)
  // ════════════════════════════════════════════════════════

  P("ELECTRIC PIANO",{
    osc1Wave:"Triangle", osc1Mix:0.85, osc1Pan:-0.12,
    osc2Wave:"Sine", osc2Mix:0.50, osc2Detune:0.004, osc2Pan:0.12,
    osc3Wave:"SoftSine", osc3Mix:0.20, osc3Pan:0,
    osc1Attack:0.002, osc1Hold:0.004, osc1Decay:2.8, osc1Sustain:0.0, osc1Decay2:1.4, osc1Sustain2:0.0, osc1Release:0.32,
    osc2Attack:0.002, osc2Hold:0.002, osc2Decay:2.0, osc2Sustain:0.0, osc2Decay2:0.8, osc2Sustain2:0.0, osc2Release:0.38,
    osc3Attack:0.003, osc3Hold:0.001, osc3Decay:1.4, osc3Sustain:0.0, osc3Decay2:0.4, osc3Sustain2:0.0, osc3Release:0.28,
    attack:0.002, decay:2.8, sustain:0.0, release:0.32,
    filterCutoff:0.82, filterResonance:0.02,
    chorus:0.18, chorusRate:0.35, chorusDepth:0.12,
    reverbMix:0.16, reverbType:"room", reverbDecay:0.7,
    eqLow:0.52, eqMid:0.50, eqHigh:0.48,
    volume:0.82,
  }),

  P("BASS GUITAR",{
    osc1Wave:"Saw", osc1Mix:0.9, osc1Pan:0, osc1Drive:0.12,
    osc2Wave:"Triangle", osc2Mix:0.4, osc2Detune:0.006, osc2Pan:0,
    osc3Wave:"Sine", osc3Mix:0.2, osc3Pan:0,
    subMix:0.22,
    osc1Attack:0.001, osc1Hold:0.015, osc1Decay:3.5, osc1Sustain:0.0, osc1Decay2:2.0, osc1Sustain2:0.0, osc1Release:0.15,
    osc2Attack:0.002, osc2Hold:0.008, osc2Decay:2.0, osc2Sustain:0.0, osc2Decay2:0.8, osc2Sustain2:0.0, osc2Release:0.12,
    osc3Attack:0.003, osc3Hold:0, osc3Decay:1.0, osc3Sustain:0.0, osc3Decay2:0, osc3Sustain2:0.0, osc3Release:0.10,
    subAttack:0.001, subDecay:3.5, subSustain:0.0, subRelease:0.15,
    attack:0.001, decay:3.5, sustain:0.0, release:0.15,
    filterCutoff:0.501202, filterResonance:0,
    filterEnvAmount:0.24, filterEnvAttack:2.00, filterEnvDecay:2.00, filterEnvSustain:0.3,
    reverbMix:0.15, reverbType:"room", reverbDecay:0.6,
    eqLow:0.60, eqMid:0.50, eqHigh:0.42,
    volume:0.84,
  }),

  P("LFO WOBBLE",{
    osc1Wave:"Saw",osc1Mix:1.0,osc1Detune:0,
    osc2Wave:"Square",osc2Mix:0.5,osc2Detune:0.04,
    osc3Wave:"Sine",osc3Mix:0.0,subMix:0.3,
    attack:0.01,decay:0.2,sustain:0.8,release:0.3,
    filterCutoff:0.60,filterResonance:0.4,
    // L'LFO sul filtro resta il cuore del preset; l'envelope aggiunge sotto un
    // colpo d'attacco che prima non c'era, così ogni nota ha un punto d'inizio.
    filterEnvAmount:0.3,filterEnvAttack:0.005,filterEnvDecay:0.2,filterEnvSustain:0.5,
    lfoTarget:"Filter",lfoRate:3.0,lfoDepth:0.55,
    eqLow:0.58,eqMid:0.5,eqHigh:0.42,
    chorus:0.0,delayMix:0.1,reverbMix:0.08,
    // Wavefolder: è il growl armonico che distingue un wobble moderno da un
    // semplice filtro che oscilla. Il MIX entra ed esce su 7s, quindi il ringhio
    // si intensifica e si ritira invece di restare piatto.
    wavefoldMix:0.32,wavefoldAmount:0.45,wavefolderMixCycle:7,
    // Basso wobble: mono, la coda non impasta la nota successiva.
    monophonic:true,
    distortionMix:0.12,leslieMode:0,volume:0.85,
  }),

  P("PAD + LEAD",{
    osc1Wave:"Saw",osc1Mix:1.0,osc1Detune:0,
    osc2Wave:"Saw",osc2Mix:0.6,osc2Detune:0.07,
    osc3Wave:"Square",osc3Mix:0.3,osc3Detune:0,subMix:0.0,
    attack:0.15,decay:0.2,sustain:0.88,release:0.6,
    filterCutoff:0.82,filterResonance:0.12,
    eqLow:0.5,eqMid:0.55,eqHigh:0.52,
    chorus:0.45,chorusRate:0.55,chorusDepth:0.3,
    delayMix:0.15,delayTime:0.375,delayFeedback:0.38,
    reverbMix:0.25,reverbType:"plate",reverbDecay:0.6,
    distortionMix:0.0,leslieMode:0,volume:0.85,
  }),

  P("RETRO SYNC",{
    osc1Wave:"Square",osc1Mix:1.0,osc1Detune:0,
    osc2Wave:"Saw",osc2Mix:0.7,osc2Detune:0.1,
    osc3Wave:"Triangle",osc3Mix:0.3,osc3Detune:0.05,subMix:0.0,
    attack:0.01,decay:0.15,sustain:0.82,release:0.25,
    filterCutoff:0.78,filterResonance:0.28,
    eqLow:0.48,eqMid:0.58,eqHigh:0.55,
    chorus:0.2,flangerMix:0.3,flangerDepth:0.6,flangerRate:0.35,
    delayMix:0.12,delayTime:0.3,delayFeedback:0.32,
    reverbMix:0.12,reverbType:"plate",reverbDecay:0.45,
    distortionMix:0.05,leslieMode:0,volume:0.85,
  }),

  // ── VIBRANIAM ORIGINALS ──
  P("VIBRANIAM-TEST", {
    osc1Wave:"Triangle", osc1Mix:0.85, osc1Detune:0, osc1Pan:-0.15,
    osc2Wave:"Triangle", osc2Mix:0.7, osc2Detune:0.05, osc2Pan:0.15,
    osc3Wave:"Sine", osc3Mix:0.3, osc3Detune:0, osc3Pan:0,
    subMix:0.15,
    osc1Attack:1, osc1Decay:0.12, osc1Sustain:0.8, osc1Release:1,
    osc2Attack:0.03, osc2Decay:0.12, osc2Sustain:0.8, osc2Release:0.35,
    osc3Attack:0.03, osc3Decay:0.12, osc3Sustain:0.8, osc3Release:0.35,
    attack:0.45, decay:0.35, sustain:0.88, release:1.1,
    lfoRate:0.5, lfoDepth:0, lfoTarget:"Pitch",
    filterCutoff:0.72, filterResonance:0,
    eqLow:0.55, eqMid:0.5, eqHigh:0.45,
    chorus:0.5, chorusRate:0.45, chorusDepth:0.3,
    delayMix:0.1, delayTime:0.45, delayFeedback:0.35,
    reverbMix:0.45, reverbType:"bigplate", reverbDecay:0.82,
    osc1Active:true, osc2Active:false, osc3Active:true, subActive:true,
    volume:0.85,
  }),

  P("VIBRANIAM-03", {
    osc1Wave:"Pulse", osc1Mix:0.85, osc1Detune:0, osc1Pan:-0.2,
    osc2Wave:"Triangle", osc2Mix:0.7, osc2Detune:0.05, osc2Pan:0.2,
    osc3Wave:"Triangle", osc3Mix:0.3, osc3Detune:0, osc3Pan:0,
    subMix:0.15,
    osc1Attack:1, osc1Decay:1, osc1Sustain:0.375, osc1Release:0.55,
    osc2Attack:0.03, osc2Decay:0.12, osc2Sustain:0.8, osc2Release:0.35,
    osc3Attack:0.03, osc3Decay:0.12, osc3Sustain:0.8, osc3Release:0.35,
    subAttack:1, subDecay:0.64, subSustain:0.575, subRelease:0,
    attack:0.45, decay:0.35, sustain:0.88, release:1.1,
    hold:0.75, decay2:1, sustain2:1,
    lfoRate:1.94, lfoDepth:0.23, lfoTarget:"Filter",
    filterCutoff:0.72, filterResonance:0,
    eqLow:0.55, eqMid:0.5, eqHigh:0.45,
    chorus:0.16, chorusRate:2.85, chorusDepth:0.20,
    delayMix:0.93, delayTime:0.45, delayFeedback:0.35,
    multiTapMix:1, multiTapBPM:240, multiTapTaps:4,
    flangerMix:0.74, flangerDepth:0.31, flangerRate:0.74,
    distortionMix:0.49, distortionDrive:0.21,
    reverbMix:1, reverbType:"bigplate", reverbDecay:1.0,
    fmAmount:64.5, fmRatio:5, fmEnvelope:100, fmFeedback:85,
    osc1Active:true, osc2Active:false, osc3Active:true, subActive:true,
    volume:0.72,
  }),

  P("VIBRANIAM-04", {
    osc1Wave:"Sine", osc1Mix:0.85, osc1Detune:0, osc1Pan:-0.2,
    osc2Wave:"Triangle", osc2Mix:0.7, osc2Detune:0.05, osc2Pan:0.2,
    osc3Wave:"Triangle", osc3Mix:0.3, osc3Detune:0, osc3Pan:0,
    subMix:0.15,
    osc1Attack:1, osc1Decay:1, osc1Sustain:0.375, osc1Release:0.55,
    osc2Attack:0.03, osc2Decay:0.12, osc2Sustain:0.8, osc2Release:0.35,
    osc3Attack:0.03, osc3Decay:0.12, osc3Sustain:0.8, osc3Release:0.35,
    subAttack:1, subDecay:0.64, subSustain:0.575, subRelease:0,
    attack:0.45, decay:0.35, sustain:0.88, release:1.1,
    hold:0.75, decay2:1, sustain2:1,
    lfoRate:0.14, lfoDepth:0.10, lfoTarget:"Filter",
    filterCutoff:0.47, filterResonance:0.89,
    eqLow:0.55, eqMid:0.5, eqHigh:0.45,
    chorus:0.82, chorusRate:6.81, chorusDepth:0.20,
    delayMix:0.56, delayTime:1.246, delayFeedback:0.71,
    multiTapMix:1, multiTapBPM:240, multiTapTaps:4,
    flangerMix:0.74, flangerDepth:0.31, flangerRate:0.74,
    distortionMix:0.16, distortionDrive:0.32,
    reverbMix:1, reverbType:"bigplate", reverbDecay:1.0,
    fmAmount:64.5, fmRatio:2, fmEnvelope:67.7, fmFeedback:85,
    osc1Active:true, osc2Active:false, osc3Active:true, subActive:true,
    volume:0.72,
  }),

  // ════════════════════════════════════════════════════════
  //  ABSYNTH FX COLLECTION  (25 preset con nuovi effetti)
  // ════════════════════════════════════════════════════════

  // ── PAD ETEREO con Shimmer + Granular ──
  P("VOID PAD",{
    osc1Wave:"Sine",osc1Mix:0.7,osc1Detune:0,
    osc2Wave:"Triangle",osc2Mix:0.5,osc2Detune:0.04,
    osc3Wave:"Sine",osc3Mix:0.3,osc3Detune:0.08,subMix:0.0,
    attack:1.2,decay:0.5,sustain:0.85,release:2.0,
    filterCutoff:0.65,filterResonance:0.05,
    reverbMix:0.5,reverbType:"bigplate",reverbDecay:0.9,reverbPreDelay:0.04,
    shimmerAmount:0.15,
    granularMix:0.4,granularFreeze:0.92,
    stereoWidth:0.7,
    chorus:0.2,chorusRate:0.3,chorusDepth:0.2,
    delayMix:0.0,distortionMix:0.0,leslieMode:0,volume:0.80,
  }),

  P("NEBULA",{
    osc1Wave:"Triangle",osc1Mix:0.8,osc1Detune:0,
    osc2Wave:"Sine",osc2Mix:0.6,osc2Detune:0.06,
    osc3Wave:"Triangle",osc3Mix:0.3,osc3Detune:0.12,subMix:0.0,
    attack:2.0,decay:1.0,sustain:0.7,release:3.0,
    filterCutoff:0.55,filterResonance:0.0,
    reverbMix:0.65,reverbType:"bigplate",reverbDecay:0.95,
    shimmerAmount:0.15,
    granularMix:0.6,granularFreeze:0.95,
    stereoWidth:0.9,
    autoPanMix:0.5,autoPanRate:0.15,autoPanDepth:0.6,
    delayMix:0.0,distortionMix:0.0,leslieMode:0,volume:0.75,
  }),

  P("FROZEN TIME",{
    osc1Wave:"Sine",osc1Mix:1.0,osc1Detune:0,
    osc2Wave:"Sine",osc2Mix:0.4,osc2Detune:0.03,
    osc3Wave:"Triangle",osc3Mix:0.2,osc3Detune:0,subMix:0.0,
    attack:3.0,decay:0.5,sustain:0.9,release:4.0,
    filterCutoff:0.50,filterResonance:0.0,
    reverbMix:0.7,reverbType:"bigplate",reverbDecay:0.98,
    shimmerAmount:0.15,
    granularMix:0.9,granularFreeze:0.97,
    stereoWidth:0.8,
    delayMix:0.0,distortionMix:0.0,leslieMode:0,volume:0.72,
  }),

  // ── BASSI con Wavefolder + Comb ──
  P("DEEP WOBBLE",{
    osc1Wave:"Saw",osc1Mix:1.0,osc1Detune:0,
    osc2Wave:"Square",osc2Mix:0.6,osc2Detune:0,
    osc3Wave:"Sine",osc3Mix:0.0,subMix:0.5,
    attack:0.005,decay:0.3,sustain:0.7,release:0.2,
    filterCutoff:0.45,filterResonance:0.3,
    lfoTarget:"Filter",lfoRate:2.5,lfoDepth:0.4,
    wavefoldMix:0.5,wavefoldAmount:0.6,
    combMix:0.2,combFreq:55,combFeedback:0.5,
    eqLow:0.65,eqMid:0.5,eqHigh:0.38,
    distortionMix:0.1,reverbMix:0.05,leslieMode:0,volume:0.88,
  }),

  P("METAL BASS",{
    osc1Wave:"Square",osc1Mix:1.0,osc1Detune:0,
    osc2Wave:"Saw",osc2Mix:0.7,osc2Detune:0.02,
    osc3Wave:"Sine",osc3Mix:0.0,subMix:0.4,
    attack:0.003,decay:0.2,sustain:0.6,release:0.15,
    filterCutoff:0.52,filterResonance:0.2,
    wavefoldMix:0.7,wavefoldAmount:0.8,
    distortionMix:0.2,distortionDrive:0.6,
    eqLow:0.68,eqMid:0.52,eqHigh:0.35,
    reverbMix:0.03,delayMix:0.0,leslieMode:0,volume:0.85,
  }),

  P("FRETLESS BASS",{
    osc1Wave:"Triangle", osc1Mix:0.85, osc1Pan:0,
    osc2Wave:"Sine", osc2Mix:0.55, osc2Detune:0.004, osc2Pan:0,
    osc3Wave:"Sine", osc3Mix:0.3, osc3Pan:0,
    subMix:0.2,
    osc1Attack:0.008, osc1Hold:0.01, osc1Decay:2.5, osc1Sustain:0.0, osc1Decay2:1.2, osc1Sustain2:0.0, osc1Release:0.2,
    osc2Attack:0.010, osc2Hold:0.008, osc2Decay:1.8, osc2Sustain:0.0, osc2Decay2:0.8, osc2Sustain2:0.0, osc2Release:0.18,
    osc3Attack:0.012, osc3Hold:0.005, osc3Decay:1.2, osc3Sustain:0.0, osc3Decay2:0.4, osc3Sustain2:0.0, osc3Release:0.15,
    subAttack:0.008, subDecay:2.5, subSustain:0.0, subRelease:0.2,
    attack:0.008, decay:2.5, sustain:0.0, release:0.2,
    filterCutoff:0.457288, filterResonance:0.034193548387096775, filterType:"lowpass",
    filterEnvAmount:0.15, filterEnvAttack:0.4596129032258065, filterEnvDecay:2, filterEnvSustain:0.3,
    portamento:0.02,
    chorus:0.12, chorusRate:0.3, chorusDepth:0.08,
    reverbMix:0.15, reverbType:"room", reverbDecay:0.6,
    eqLow:0.58, eqMid:0.50, eqHigh:0.42,
    volume:0.82,
  }),

  // ── CAMPANE / FX con Ring Modulator ──
  P("BELL TOWER",{
    osc1Wave:"Sine",osc1Mix:0.8,osc1Detune:0,
    osc2Wave:"Triangle",osc2Mix:0.4,osc2Detune:0,
    osc3Wave:"Sine",osc3Mix:0.0,subMix:0.0,
    attack:0.001,decay:1.5,sustain:0.0,release:1.0,
    filterCutoff:0.85,filterResonance:0.1,
    ringMix:0.6,ringFreq:280,
    reverbMix:0.5,reverbType:"bigplate",reverbDecay:0.85,
    shimmerAmount:0.15,
    delayMix:0.1,delayTime:0.5,delayFeedback:0.3,
    distortionMix:0.0,leslieMode:0,volume:0.82,
  }),

  P("ALIEN METAL",{
    osc1Wave:"Square",osc1Mix:0.8,osc1Detune:0,
    osc2Wave:"Saw",osc2Mix:0.5,osc2Detune:0.1,
    osc3Wave:"Triangle",osc3Mix:0.3,osc3Detune:0,subMix:0.0,
    attack:0.001,decay:0.8,sustain:0.2,release:0.5,
    filterCutoff:0.75,filterResonance:0.2,
    ringMix:0.8,ringFreq:137,
    wavefoldMix:0.3,wavefoldAmount:0.5,
    reverbMix:0.3,reverbType:"plate",reverbDecay:0.6,
    distortionMix:0.05,leslieMode:0,volume:0.80,
  }),

  P("DALEK VOICE",{
    osc1Wave:"Saw",osc1Mix:1.0,osc1Detune:0,
    osc2Wave:"Square",osc2Mix:0.3,osc2Detune:0,
    osc3Wave:"Sine",osc3Mix:0.0,subMix:0.0,
    attack:0.01,decay:0.1,sustain:0.9,release:0.1,
    filterCutoff:0.7,filterResonance:0.1,
    ringMix:0.9,ringFreq:50,
    bitMix:0.3,bitDepth:6,
    distortionMix:0.2,distortionDrive:0.4,
    reverbMix:0.1,delayMix:0.0,leslieMode:0,volume:0.82,
  }),

  // ── ARCHI / STRINGS più realistici con Formant + Shimmer ──
  P("LUSH STRINGS",{
    osc1Wave:"Saw",osc1Mix:0.9,osc1Detune:0,
    osc2Wave:"Saw",osc2Mix:0.75,osc2Detune:0.07,
    osc3Wave:"Triangle",osc3Mix:0.35,osc3Detune:0.12,subMix:0.0,
    osc1Attack:0.10,osc1Decay:0.20,osc1Sustain:0.90,osc1Release:0.55,
    attack:0.10,decay:0.20,sustain:0.90,release:0.55,
    filterCutoff:0.68,filterResonance:0.04,
    lfoTarget:"Pitch",lfoRate:5.8,lfoDepth:0.025,
    chorus:0.55,chorusRate:0.35,chorusDepth:0.35,
    reverbMix:0.48,reverbType:"bigplate",reverbDecay:0.78,reverbPreDelay:0.02,
    shimmerAmount:0.18,
    stereoWidth:0.65,
    formantMix:0.12,formantVowel:0,
    eqLow:0.50,eqMid:0.54,eqHigh:0.52,
    noiseMix:0.07,noiseColor:0.85,noiseQ:0.6,
    softSatAmount:0.28,
    distortionMix:0.0,leslieMode:0,volume:0.81,
  }),

  P("CELLO SECTION",{
    osc1Wave:"Saw",osc1Mix:1.0,osc1Detune:0,
    osc2Wave:"Saw",osc2Mix:0.55,osc2Detune:0.05,
    osc3Wave:"Sine",osc3Mix:0.25,osc3Detune:0,subMix:0.12,
    osc1Attack:0.12,osc1Decay:0.25,osc1Sustain:0.88,osc1Release:0.60,
    attack:0.12,decay:0.25,sustain:0.88,release:0.60,
    filterCutoff:0.60,filterResonance:0.06,
    lfoTarget:"Pitch",lfoRate:5.2,lfoDepth:0.028,
    chorus:0.28,chorusRate:0.3,chorusDepth:0.2,
    reverbMix:0.42,reverbType:"bigplate",reverbDecay:0.72,reverbPreDelay:0.025,
    formantMix:0.18,formantVowel:0,
    eqLow:0.60,eqMid:0.50,eqHigh:0.43,
    noiseMix:0.09,noiseColor:0.90,noiseQ:0.5,
    softSatAmount:0.32,
    distortionMix:0.0,leslieMode:0,volume:0.82,
  }),

  P("VIOLIN SOLO",{
    osc1Wave:"Saw", osc1Mix:0.75, osc1Pan:0, osc1Drive:0.0, osc1FilterFreq:0.0,
    osc2Wave:"Triangle", osc2Mix:0.5, osc2Detune:0.008, osc2Pan:0,
    osc3Wave:"SoftSine", osc3Mix:0.25, osc3Pan:0,
    osc1Attack:0.12, osc1Hold:0, osc1Decay:0.3, osc1Sustain:0.82, osc1Decay2:0, osc1Sustain2:0.82, osc1Release:0.25,
    osc2Attack:0.18, osc2Hold:0, osc2Decay:0.3, osc2Sustain:0.78, osc2Decay2:0, osc2Sustain2:0.78, osc2Release:0.3,
    osc3Attack:0.25, osc3Hold:0, osc3Decay:0.4, osc3Sustain:0.72, osc3Decay2:0, osc3Sustain2:0.72, osc3Release:0.35,
    attack:0.12, decay:0.3, sustain:0.82, release:0.25,
    filterCutoff:0.80, filterResonance:0.04,
    lfoRate:5.5, lfoDepth:0.06, lfoTarget:"Pitch",
    lfoDelay:1.0, lfoFadeTime:1.5,
    monophonic:true,
    osc1ChorusDepth:0.08, osc1ChorusRate:5.5,
    reverbMix:0.22, reverbType:"hall", reverbDecay:0.9,
    eqLow:0.45, eqMid:0.52, eqHigh:0.52,
    volume:0.80,
  }),

  // ── VOCE ETEREA con Formant + Shimmer ──
  P("ANGEL VOICE",{
    osc1Wave:"Vocal_Aah", osc1Mix:0.80, osc1Pan:-0.3, osc1ChorusDepth:0.5, osc1ChorusRate:0.3,
    osc2Wave:"Vocal_Ooh", osc2Mix:0.65, osc2Detune:0.018, osc2Pan:0.3, osc2ChorusDepth:0.45, osc2ChorusRate:0.35,
    osc3Wave:"SoftSine", osc3Mix:0.35, osc3Pan:0,
    osc1Attack:0.7, osc1Hold:0, osc1Decay:0.4, osc1Sustain:0.82, osc1Decay2:0, osc1Sustain2:0.82, osc1Release:1.0,
    osc2Attack:0.9, osc2Hold:0, osc2Decay:0.4, osc2Sustain:0.78, osc2Decay2:0, osc2Sustain2:0.78, osc2Release:1.2,
    osc3Attack:1.1, osc3Hold:0, osc3Decay:0.5, osc3Sustain:0.72, osc3Decay2:0, osc3Sustain2:0.72, osc3Release:1.4,
    attack:0.7, decay:0.4, sustain:0.82, release:1.0,
    filterCutoff:0.65, filterResonance:0.04,
    shimmerAmount:0.10,
    reverbMix:0.42, reverbType:"hall", reverbDecay:1.3,
    stereoWidth:0.45,
    eqLow:0.5, eqMid:0.5, eqHigh:0.45,
    volume:0.78,
  }),

  P("CHOIR",{
    osc1Wave:"Vocal_Aah", osc1Mix:0.85, osc1Pan:-0.35, osc1ChorusDepth:0.55, osc1ChorusRate:0.25,
    osc2Wave:"Vocal_Aah", osc2Mix:0.75, osc2Detune:0.02, osc2Pan:0.35, osc2ChorusDepth:0.5, osc2ChorusRate:0.3,
    osc3Wave:"Vocal_Ooh", osc3Mix:0.4, osc3Pan:0,
    osc1Attack:0.5, osc1Hold:0, osc1Decay:0.4, osc1Sustain:0.85, osc1Decay2:0, osc1Sustain2:0.85, osc1Release:0.9,
    osc2Attack:0.65, osc2Hold:0, osc2Decay:0.4, osc2Sustain:0.82, osc2Decay2:0, osc2Sustain2:0.82, osc2Release:1.1,
    osc3Attack:0.8, osc3Hold:0, osc3Decay:0.5, osc3Sustain:0.78, osc3Decay2:0, osc3Sustain2:0.78, osc3Release:1.3,
    attack:0.5, decay:0.4, sustain:0.85, release:0.9,
    filterCutoff:0.68, filterResonance:0.03,
    reverbMix:0.40, reverbType:"hall", reverbDecay:1.4,
    stereoWidth:0.45,
    eqLow:0.5, eqMid:0.5, eqHigh:0.46,
    volume:0.78,
  }),

  // ── LEAD con Wavefolder ──
  P("WARP LEAD",{
    osc1Wave:"Saw",osc1Mix:1.0,osc1Detune:0,
    osc2Wave:"Square",osc2Mix:0.5,osc2Detune:0.05,
    osc3Wave:"Sine",osc3Mix:0.0,subMix:0.0,
    attack:0.01,decay:0.15,sustain:0.85,release:0.2,
    filterCutoff:0.78,filterResonance:0.2,
    wavefoldMix:0.6,wavefoldAmount:0.7,
    reverbMix:0.15,reverbType:"plate",reverbDecay:0.45,
    delayMix:0.15,delayTime:0.333,delayFeedback:0.35,
    distortionMix:0.05,leslieMode:0,volume:0.83,
  }),

  P("CRYSTAL LEAD",{
    osc1Wave:"Triangle",osc1Mix:0.9,osc1Detune:0,
    osc2Wave:"Sine",osc2Mix:0.5,osc2Detune:0.08,
    osc3Wave:"Sine",osc3Mix:0.0,subMix:0.0,
    attack:0.005,decay:0.2,sustain:0.7,release:0.3,
    filterCutoff:0.88,filterResonance:0.15,
    combMix:0.3,combFreq:440,combFeedback:0.6,
    shimmerAmount:0.15,
    reverbMix:0.2,reverbType:"plate",reverbDecay:0.5,
    delayMix:0.12,delayTime:0.25,delayFeedback:0.3,
    distortionMix:0.0,leslieMode:0,volume:0.83,
  }),

  // ── TEXTURE / FX ──
  P("GAMEBOY",{
    osc1Wave:"Square",osc1Mix:1.0,osc1Detune:0,
    osc2Wave:"Square",osc2Mix:0.5,osc2Detune:0.12,
    osc3Wave:"Triangle",osc3Mix:0.3,osc3Detune:0,subMix:0.2,
    attack:0.005,decay:0.1,sustain:0.8,release:0.1,
    // Cutoff appena chiuso più envelope rapidissimo: è il "pew" dei canali
    // square del DMG, che senza filtro dinamico non si poteva ottenere.
    filterCutoff:0.9,filterResonance:0.2,
    filterEnvAmount:0.4,filterEnvAttack:0.003,filterEnvDecay:0.1,filterEnvSustain:0.35,
    bitMix:0.9,bitDepth:4,
    // Wavefolder sopra il bitcrusher: aggiunge armoniche come faceva lo sweep
    // di duty cycle dell'hardware. Il FOLD cicla veloce (4s) — è l'equivalente
    // moderno di quella modulazione.
    wavefoldMix:0.3,wavefoldAmount:0.4,wavefolderFoldCycle:4,
    // I canali del Game Boy sono monofonici: una nota per volta, senza code.
    monophonic:true,
    reverbMix:0.0,delayMix:0.12,delayTime:0.2,delayFeedback:0.25,
    distortionMix:0.0,leslieMode:0,volume:0.85,
  }),

  P("TAPE NOISE",{
    osc1Wave:"Saw",osc1Mix:0.6,osc1Detune:0,
    osc2Wave:"Square",osc2Mix:0.4,osc2Detune:0.08,
    osc3Wave:"Triangle",osc3Mix:0.3,osc3Detune:0.15,subMix:0.0,
    attack:0.05,decay:0.3,sustain:0.7,release:0.4,
    filterCutoff:0.55,filterResonance:0.05,
    bitMix:0.5,bitDepth:6,
    wavefoldMix:0.2,wavefoldAmount:0.3,
    reverbMix:0.2,reverbType:"plate",reverbDecay:0.5,
    chorus:0.2,distortionMix:0.08,leslieMode:0,volume:0.80,
  }),

  P("SPACE DRONE",{
    osc1Wave:"Saw",osc1Mix:0.6,osc1Detune:0,
    osc2Wave:"Triangle",osc2Mix:0.5,osc2Detune:0.09,
    osc3Wave:"Sine",osc3Mix:0.4,osc3Detune:0.18,subMix:0.0,
    attack:2.5,decay:1.0,sustain:0.9,release:3.0,
    filterCutoff:0.48,filterResonance:0.08,
    lfoTarget:"Filter",lfoRate:0.08,lfoDepth:0.25,
    granularMix:0.5,granularFreeze:0.90,
    reverbMix:0.6,reverbType:"bigplate",reverbDecay:0.95,
    stereoWidth:0.8,autoPanMix:0.4,autoPanRate:0.05,autoPanDepth:0.7,
    distortionMix:0.0,leslieMode:0,volume:0.75,
  }),

  P("PULSE CITY",{
    osc1Wave:"Square",osc1Mix:0.9,osc1Detune:0,
    osc2Wave:"Saw",osc2Mix:0.5,osc2Detune:0.05,
    osc3Wave:"Square",osc3Mix:0.3,osc3Detune:0.10,subMix:0.0,
    attack:0.005,decay:0.15,sustain:0.7,release:0.15,
    filterCutoff:0.72,filterResonance:0.3,
    autoPanMix:0.7,autoPanRate:4.0,autoPanDepth:0.9,
    delayMix:0.2,delayTime:0.25,delayFeedback:0.4,
    reverbMix:0.1,distortionMix:0.05,leslieMode:0,volume:0.83,
  }),

  // ── PIANO più realistico con Comb Filter ──
  P("GRAND PIANO COMB",{
    osc1Wave:"Triangle",osc1Mix:0.92,osc1Detune:0,
    osc2Wave:"Sine",osc2Mix:0.55,osc2Detune:0,
    osc3Wave:"Sine",osc3Mix:0.18,osc3Detune:0,subMix:0.08,
    osc1Attack:0.001,osc1Decay:1.0,osc1Sustain:0.10,osc1Release:0.75,
    attack:0.001,decay:1.0,sustain:0.10,release:0.75,
    filterCutoff:0.94,filterResonance:0.0,
    combMix:0.38,combFreq:262,combFeedback:0.52,
    reverbMix:0.14,reverbType:"plate",reverbDecay:0.38,reverbPreDelay:0.01,
    eqLow:0.46,eqMid:0.55,eqHigh:0.58,
    noiseMix:0.03,noiseColor:0.25,noiseQ:1.6,
    softSatAmount:0.18,
    distortionMix:0.0,leslieMode:0,volume:0.85,
  }),

  P("UPRIGHT PIANO",{
    osc1Wave:"Triangle", osc1Mix:0.88, osc1Pan:-0.10,
    osc2Wave:"Sine", osc2Mix:0.45, osc2Detune:0.004, osc2Pan:0.10,
    osc3Wave:"SoftSine", osc3Mix:0.20, osc3Detune:0.006, osc3Pan:0,
    osc1Attack:0.001, osc1Hold:0.006, osc1Decay:3.5, osc1Sustain:0.0, osc1Decay2:2.0, osc1Sustain2:0.0, osc1Release:0.35,
    osc2Attack:0.001, osc2Hold:0.004, osc2Decay:2.8, osc2Sustain:0.0, osc2Decay2:1.4, osc2Sustain2:0.0, osc2Release:0.4,
    osc3Attack:0.002, osc3Hold:0.002, osc3Decay:2.0, osc3Sustain:0.0, osc3Decay2:0.8, osc3Sustain2:0.0, osc3Release:0.5,
    attack:0.001, decay:3.5, sustain:0.0, release:0.35,
    filterCutoff:0.85, filterResonance:0.0,
    reverbMix:0.18, reverbType:"room", reverbDecay:0.9,
    eqLow:0.52, eqMid:0.50, eqHigh:0.48,
    distortionMix:0.0, leslieMode:0, volume:0.83,
  }),

  // ── LEAD ABSYNTH style ──
  P("ABSYNTH PAD",{
    osc1Wave:"Triangle",osc1Mix:0.7,osc1Detune:0,
    osc2Wave:"Sine",osc2Mix:0.5,osc2Detune:0.05,
    osc3Wave:"Triangle",osc3Mix:0.4,osc3Detune:0.10,subMix:0.0,
    attack:0.8,decay:0.5,sustain:0.80,release:1.5,
    filterCutoff:0.60,filterResonance:0.05,
    wavefoldMix:0.35,wavefoldAmount:0.45,
    shimmerAmount:0.15,
    granularMix:0.3,granularFreeze:0.88,
    reverbMix:0.55,reverbType:"bigplate",reverbDecay:0.90,
    stereoWidth:0.75,
    chorus:0.25,distortionMix:0.0,leslieMode:0,volume:0.78,
  }),

  P("MORPHING CLOUD",{
    osc1Wave:"Sine",osc1Mix:0.8,osc1Detune:0,
    osc2Wave:"Triangle",osc2Mix:0.6,osc2Detune:0.07,
    osc3Wave:"Sine",osc3Mix:0.3,osc3Detune:0.14,subMix:0.0,
    attack:1.5,decay:1.0,sustain:0.75,release:2.5,
    filterCutoff:0.55,filterResonance:0.03,
    lfoTarget:"Filter",lfoRate:0.12,lfoDepth:0.2,
    wavefoldMix:0.25,wavefoldAmount:0.4,
    granularMix:0.7,granularFreeze:0.93,
    shimmerAmount:0.15,
    autoPanMix:0.4,autoPanRate:0.08,autoPanDepth:0.5,
    reverbMix:0.65,reverbType:"bigplate",reverbDecay:0.96,
    stereoWidth:0.85,
    distortionMix:0.0,leslieMode:0,volume:0.74,
  }),

  P("DIGITAL RAIN",{
    osc1Wave:"Square",osc1Mix:0.7,osc1Detune:0,
    osc2Wave:"Saw",osc2Mix:0.4,osc2Detune:0.06,
    osc3Wave:"Triangle",osc3Mix:0.3,osc3Detune:0.12,subMix:0.0,
    attack:0.02,decay:0.4,sustain:0.6,release:0.5,
    filterCutoff:0.68,filterResonance:0.15,
    bitMix:0.35,bitDepth:7,
    ringMix:0.2,ringFreq:220,
    pitchMix:0.3,pitchShift:-12,
    reverbMix:0.35,reverbType:"plate",reverbDecay:0.65,
    delayMix:0.2,delayTime:0.333,delayFeedback:0.4,
    distortionMix:0.05,leslieMode:0,volume:0.80,
  }),

  // ── WAVETABLE PRESETS ──────────────────────────────────────────────────────
  // Sfruttano le nuove forme d'onda PeriodicWave + OscFX per-oscillatore

  // PIANO & KEYS
  P("HAMMOND B3",{
    osc1Wave:"Organ",    osc1Mix:0.9,  osc1Pan:-0.15,
    osc2Wave:"Organ",    osc2Mix:0.7,  osc2Detune:0.008, osc2Pan:0.15,
    osc3Wave:"SoftSine", osc3Mix:0.3,  osc3Pan:0.0,
    osc1Attack:0.008, osc1Decay:0.1,  osc1Sustain:0.95, osc1Release:0.08,
    osc2Attack:0.012, osc2Decay:0.1,  osc2Sustain:0.90, osc2Release:0.08,
    osc3Attack:0.02,  osc3Decay:0.2,  osc3Sustain:0.70, osc3Release:0.12,
    osc1ChorusDepth:0.3, osc1ChorusRate:0.8,
    osc2ChorusDepth:0.4, osc2ChorusRate:1.2,
    leslieMode:1,
    reverbMix:0.15, reverbType:"room", reverbDecay:0.4,
    filterCutoff:0.85, filterResonance:0.05,
    volume:0.88,
  }),

  P("CLAVINET FUNK",{
    osc1Wave:"Clavinet", osc1Mix:1.0,  osc1Pan:-0.1,
    osc2Wave:"PWM",      osc2Mix:0.35, osc2Detune:0.012, osc2Pan:0.1,
    osc3Wave:"Sine",     osc3Mix:0.15, osc3Pan:0.0,
    osc1Attack:0.001, osc1Decay:0.25, osc1Sustain:0.2,  osc1Release:0.08,
    osc2Attack:0.002, osc2Decay:0.35, osc2Sustain:0.15, osc2Release:0.1,
    osc3Attack:0.001, osc3Decay:0.15, osc3Sustain:0.1,  osc3Release:0.05,
    osc1Drive:0.45, osc2Drive:0.2,
    osc1FilterFreq:0.7, osc1FilterType:"bandpass",
    filterCutoff:0.75, filterResonance:0.15,
    reverbMix:0.08, reverbType:"room",
    volume:0.85,
  }),

  P("BELL PIANO",{
    osc1Wave:"Bell",     osc1Mix:0.80, osc1Pan:-0.2,
    osc2Wave:"SoftSine", osc2Mix:0.40, osc2Detune:0.005, osc2Pan:0.2,
    osc3Wave:"Sine",     osc3Mix:0.20, osc3Pan:0.0,
    osc1Attack:0.002, osc1Decay:0.8,  osc1Sustain:0.05, osc1Decay2:0, osc1Sustain2:0, osc1Release:0.6,
    osc2Attack:0.003, osc2Decay:1.0,  osc2Sustain:0.04, osc2Decay2:0, osc2Sustain2:0, osc2Release:0.8,
    osc3Attack:0.005, osc3Decay:1.4,  osc3Sustain:0.02, osc3Decay2:0, osc3Sustain2:0, osc3Release:1.0,
    shimmerAmount:0,
    reverbMix:0.20, reverbType:"hall", reverbDecay:1.0,
    stereoWidth:0.4,
    volume:0.75,
  }),

  // STRINGS & PAD
  P("VOCAL PAD AAH",{
    osc1Wave:"Vocal_Aah", osc1Mix:0.85, osc1Pan:-0.25,
    osc2Wave:"Vocal_Aah", osc2Mix:0.75, osc2Detune:0.015, osc2Pan:0.25,
    osc3Wave:"SoftSine",  osc3Mix:0.4,  osc3Pan:0.0,
    osc1Attack:0.8,  osc1Decay:0.3, osc1Sustain:0.85, osc1Release:1.2,
    osc2Attack:1.0,  osc2Decay:0.3, osc2Sustain:0.80, osc2Release:1.4,
    osc3Attack:1.5,  osc3Decay:0.5, osc3Sustain:0.70, osc3Release:1.8,
    osc1ChorusDepth:0.5, osc1ChorusRate:0.4,
    osc2ChorusDepth:0.6, osc2ChorusRate:0.35,
    shimmerAmount:0,
    reverbMix:0.45, reverbType:"hall", reverbDecay:2.0,
    stereoWidth:0.5,
    filterCutoff:0.70, filterResonance:0.05,
    volume:0.82,
  }),

  P("BRASS ENSEMBLE",{
    osc1Wave:"Brass", osc1Mix:0.9,  osc1Pan:-0.3,
    osc2Wave:"Brass", osc2Mix:0.85, osc2Detune:0.01, osc2Pan:0.3,
    osc3Wave:"Saw",   osc3Mix:0.3,  osc3Pan:0.0,
    osc1Attack:0.012, osc1Decay:0.15, osc1Sustain:0.88, osc1Release:0.25,
    osc2Attack:0.018, osc2Decay:0.15, osc2Sustain:0.85, osc2Release:0.28,
    osc3Attack:0.008, osc3Decay:0.2,  osc3Sustain:0.80, osc3Release:0.2,
    osc1Drive:0.2, osc2Drive:0.15,
    osc1FilterFreq:0.65,
    reverbMix:0.2, reverbType:"hall", reverbDecay:1.2,
    stereoWidth:0.35,
    filterCutoff:0.80, filterResonance:0.08,
    volume:0.87,
  }),

  P("GHOST VOICES",{
    osc1Wave:"Vocal_Ooh", osc1Mix:0.7,  osc1Pan:-0.35,
    osc2Wave:"Vocal_Aah", osc2Mix:0.6,  osc2Detune:0.02, osc2Pan:0.35,
    osc3Wave:"Bell",      osc3Mix:0.3,  osc3Pan:0.0,
    osc1Attack:1.5, osc1Decay:0.5, osc1Sustain:0.75, osc1Release:2.0,
    osc2Attack:2.0, osc2Decay:0.5, osc2Sustain:0.70, osc2Release:2.5,
    osc3Attack:0.5, osc3Decay:1.0, osc3Sustain:0.4,  osc3Release:3.0,
    osc1ChorusDepth:0.7, osc1ChorusRate:0.25,
    osc2ChorusDepth:0.8, osc2ChorusRate:0.2,
    shimmerAmount:0,
    reverbMix:0.55, reverbType:"hall", reverbDecay:2.0,
    stereoWidth:0.6,
    filterCutoff:0.60, filterResonance:0.05,
    volume:0.75,
  }),

  // FX & AMBIENT
  P("DIGITAL STORM",{
    osc1Wave:"DigitalSaw", osc1Mix:0.8,  osc1Pan:-0.4,
    osc2Wave:"PWM",        osc2Mix:0.7,  osc2Detune:0.025, osc2Pan:0.4,
    osc3Wave:"DigitalSaw", osc3Mix:0.5,  osc3Detune:-0.018, osc3Pan:0.0,
    osc1Attack:0.0,  osc1Decay:0.3, osc1Sustain:0.9,  osc1Release:0.4,
    osc2Attack:0.02, osc2Decay:0.2, osc2Sustain:0.85, osc2Release:0.35,
    osc3Attack:0.05, osc3Decay:0.4, osc3Sustain:0.80, osc3Release:0.5,
    osc1Drive:0.6, osc2Drive:0.4, osc3Drive:0.3,
    osc1FilterFreq:0.5, osc1FilterType:"highpass",
    bitMix:0.3, bitDepth:8,
    reverbMix:0.25, reverbType:"plate",
    stereoWidth:0.7,
    filterCutoff:0.65, filterResonance:0.2,
    volume:0.80,
  }),

  P("BELL TOWER WT",{
    osc1Wave:"Triangle", osc1Mix:0.70, osc1Pan:-0.20,
    osc2Wave:"Triangle", osc2Mix:0.50, osc2Detune:0.033, osc2Pan:0.20,
    osc3Wave:"SoftSine", osc3Mix:0.25, osc3Pan:0.0,
    osc1Attack:0.001, osc1Hold:0, osc1Decay:0.8, osc1Sustain:0.0, osc1Decay2:0, osc1Sustain2:0, osc1Release:0.5,
    osc2Attack:0.001, osc2Hold:0, osc2Decay:1.0, osc2Sustain:0.0, osc2Decay2:0, osc2Sustain2:0, osc2Release:0.6,
    osc3Attack:0.005, osc3Hold:0, osc3Decay:1.2, osc3Sustain:0.0, osc3Decay2:0, osc3Sustain2:0, osc3Release:0.8,
    attack:0.001, decay:0.8, sustain:0.0, release:0.5,
    shimmerAmount:0,
    reverbMix:0.25, reverbType:"hall", reverbDecay:1.2,
    stereoWidth:0.35,
    filterCutoff:0.90, filterResonance:0.0,
    volume:0.68,
  }),

  P("SOFT DREAMSCAPE",{
    osc1Wave:"SoftSine",  osc1Mix:0.75, osc1Pan:-0.2,
    osc2Wave:"Vocal_Ooh", osc2Mix:0.6,  osc2Detune:0.01, osc2Pan:0.2,
    osc3Wave:"Bell",      osc3Mix:0.35, osc3Pan:0.0,
    osc1Attack:2.0, osc1Decay:1.0, osc1Sustain:0.8,  osc1Release:3.0,
    osc2Attack:2.5, osc2Decay:1.0, osc2Sustain:0.75, osc2Release:3.5,
    osc3Attack:1.0, osc3Decay:2.0, osc3Sustain:0.5,  osc3Release:4.0,
    osc1ChorusDepth:0.6, osc1ChorusRate:0.3,
    osc2ChorusDepth:0.5, osc2ChorusRate:0.25,
    shimmerAmount:0,
    reverbMix:0.65, reverbType:"hall", reverbDecay:2.0,
    stereoWidth:0.55,
    filterCutoff:0.55, filterResonance:0.0,
    volume:0.72,
  }),

  // ════════════════════════════════════════════════════════
  //  VIBRANIAM STRATOS  (premium — 66 preset, 6 sotto-temi x 11)
  //  GRUPPO 1: SPACE/COSMIC — Frequency Shifter + Ring Mod protagonisti
  // ════════════════════════════════════════════════════════

  P("VOID STATION",{ // dominante: STATICO, densità minimale (2 osc, nessun movimento)
    osc1Wave:"SoftSine", osc1Mix:0.8, osc1Pan:-0.15,
    osc2Wave:"DigitalSaw", osc2Mix:0.4, osc2Detune:0.05, osc2Pan:0.15,
    osc3Mix:0.0,
    subMix:0.25,
    attack:3.0, decay:1.0, sustain:0.9, release:4.0,
    filterCutoff:0.5, filterResonance:0.1, filterType:"lowpass",
    freqShiftMix:0.15, freqShiftAmount:8,
    ringMix:0.1, ringFreq:180,
    reverbMix:0.5, reverbType:"bigplate", reverbDecay:0.9, reverbPreDelay:0.04,
    stereoWidth:0.4,
    volume:0.75,
  }),

  P("SOLAR WIND",{ // dominante: MOVIMENTO lento pulsante (Tremolo)
    osc1Wave:"Saw", osc1Mix:0.7, osc1Pan:-0.2,
    osc2Wave:"Triangle", osc2Mix:0.5, osc2Detune:0.03, osc2Pan:0.2,
    osc3Wave:"Sine", osc3Mix:0.2,
    subMix:0.15,
    attack:1.5, decay:0.8, sustain:0.85, release:2.0,
    filterCutoff:0.6, filterResonance:0.15, filterType:"lowpass",
    tremoloMix:0.4, tremoloRate:0.3, tremoloWave:0,
    freqShiftMix:0.08, freqShiftAmount:-5,
    reverbMix:0.45, reverbType:"plate", reverbDecay:0.7,
    stereoWidth:0.5,
    volume:0.78,
  }),

  P("EVENT HORIZON",{ // dominante: REGISTRO grave (sub forte) + dissonanza intensa
    osc1Wave:"Saw", osc1Mix:0.6, osc1Pan:-0.1,
    osc2Wave:"Square", osc2Mix:0.5, osc2Detune:-0.08, osc2Pan:0.1,
    osc3Mix:0.0,
    subMix:0.6,
    attack:2.0, decay:1.5, sustain:0.9, release:3.0,
    filterCutoff:0.3, filterResonance:0.2, filterType:"lowpass",
    freqShiftMix:0.35, freqShiftAmount:45, freqShiftFine:3,
    reverbMix:0.5, reverbType:"bigplate", reverbDecay:0.85,
    stereoWidth:0.3,
    volume:0.8,
  }),

  P("DARK MATTER",{ // dominante: FILTRO highpass (sottile/spettrale) + FM presente
    osc1Wave:"Saw", osc1Mix:0.6, osc1Pan:-0.2,
    osc2Wave:"Saw", osc2Mix:0.5, osc2Pan:0.2,
    fmAmount:18, fmRatio:2.0, fmEnvelope:30, fmFeedback:10,
    osc3Wave:"SoftSine", osc3Mix:0.25,
    subMix:0.1,
    attack:1.8, decay:1.0, sustain:0.8, release:2.5,
    filterCutoff:0.75, filterResonance:0.1, filterType:"highpass",
    freqShiftMix:0.12, freqShiftAmount:12,
    reverbMix:0.5, reverbType:"plate", reverbDecay:0.8,
    stereoWidth:0.45,
    volume:0.72,
  }),

  P("PULSAR FIELD",{ // dominante: MOVIMENTO rapido pulsante (Tremolo+Auto-Pan veloci)
    osc1Wave:"Square", osc1Mix:0.55, osc1Pan:-0.25,
    osc2Wave:"Saw", osc2Mix:0.5, osc2Detune:0.02, osc2Pan:0.25,
    osc3Wave:"Sine", osc3Mix:0.2,
    subMix:0.2,
    attack:0.5, decay:0.6, sustain:0.75, release:1.2,
    filterCutoff:0.65, filterResonance:0.2, filterType:"lowpass",
    tremoloMix:0.5, tremoloRate:3.5, tremoloWave:0,
    autoPanMix:0.3, autoPanRate:2.0, autoPanDepth:0.6,
    ringMix:0.15, ringFreq:220,
    reverbMix:0.35, reverbType:"plate", reverbDecay:0.6,
    stereoWidth:0.5,
    volume:0.78,
  }),

  P("ORBITAL DECAY",{ // dominante: ENVELOPE multi-stadio evolutivo (hold/decay2/sustain2), 3 osc stratificati
    osc1Wave:"Saw", osc1Mix:0.7, osc1Pan:-0.3,
    osc1Attack:0.5, osc1Hold:1.0, osc1Decay:1.5, osc1Sustain:0.6, osc1Decay2:0.6, osc1Sustain2:0.3, osc1Release:2.5,
    osc2Wave:"Triangle", osc2Mix:0.6, osc2Detune:0.04, osc2Pan:0.3,
    osc2Attack:0.8, osc2Hold:0.5, osc2Decay:2.0, osc2Sustain:0.5, osc2Decay2:0.7, osc2Sustain2:0.25, osc2Release:3.0,
    osc3Wave:"SoftSine", osc3Mix:0.4,
    osc3Attack:1.5, osc3Decay:1.0, osc3Sustain:0.7, osc3Decay2:0.5, osc3Sustain2:0.35, osc3Release:3.5,
    subMix:0.2,
    filterCutoff:0.6, filterResonance:0.1, filterType:"lowpass",
    freqShiftMix:0.1, freqShiftAmount:6,
    reverbMix:0.55, reverbType:"bigplate", reverbDecay:1.0,
    stereoWidth:0.5,
    volume:0.75,
  }),

  P("GRAVITY WELL",{ // dominante: PHASER lento e profondo + filtro Notch
    osc1Wave:"Saw", osc1Mix:0.65, osc1Pan:-0.2,
    osc2Wave:"Square", osc2Mix:0.5, osc2Detune:-0.03, osc2Pan:0.2,
    osc3Mix:0.0,
    subMix:0.35,
    attack:2.0, decay:1.2, sustain:0.85, release:2.8,
    filterCutoff:0.5, filterResonance:0.3, filterType:"notch",
    phaserMix:0.55, phaserRate:0.15, phaserDepth:0.8, phaserFeedback:0.5,
    ringMix:0.12, ringFreq:150,
    reverbMix:0.45, reverbType:"plate", reverbDecay:0.75,
    stereoWidth:0.4,
    volume:0.76,
  }),

  P("ION STORM",{ // dominante: LFO Sample&Hold su Pitch (bleep glitchy sci-fi)
    osc1Wave:"DigitalSaw", osc1Mix:0.6, osc1Pan:-0.2,
    osc2Wave:"Saw", osc2Mix:0.45, osc2Detune:0.06, osc2Pan:0.2,
    fmAmount:12, fmRatio:3.0, fmEnvelope:40, fmFeedback:15,
    osc3Wave:"PWM", osc3Mix:0.3,
    subMix:0.15,
    lfoRate:4, lfoDepth:0.35, lfoTarget:"Pitch", lfoWave:"S&H",
    attack:0.3, decay:0.6, sustain:0.7, release:1.0,
    filterCutoff:0.7, filterResonance:0.25, filterType:"lowpass",
    freqShiftMix:0.1, freqShiftAmount:-6,
    reverbMix:0.4, reverbType:"plate", reverbDecay:0.6,
    stereoWidth:0.45,
    volume:0.74,
  }),

  P("DEEP SPACE RELAY",{ // dominante: FILTRO bandpass (radio/telefono) + registro acuto
    osc1Wave:"Square", osc1Mix:0.5, osc1Pan:-0.15,
    osc2Wave:"Saw", osc2Mix:0.45, osc2Detune:0.02, osc2Pan:0.15,
    osc3Wave:"Sine", osc3Mix:0.35, osc3Detune:24,
    subMix:0.1,
    attack:1.0, decay:1.0, sustain:0.8, release:2.0,
    filterCutoff:0.55, filterResonance:0.3, filterType:"bandpass",
    ringMix:0.25, ringFreq:800,
    reverbMix:0.4, reverbType:"plate", reverbDecay:0.7,
    stereoWidth:0.4,
    volume:0.73,
  }),

  P("CRYOSLEEP",{ // dominante: ENVELOPE estremamente lenta (attack ~8-9s)
    osc1Wave:"SoftSine", osc1Mix:0.7, osc1Pan:-0.25,
    osc1Attack:8.0, osc1Decay:2.0, osc1Sustain:0.9, osc1Release:6.0,
    osc2Wave:"Vocal_Ooh", osc2Mix:0.5, osc2Detune:0.015, osc2Pan:0.25,
    osc2Attack:9.0, osc2Decay:2.0, osc2Sustain:0.85, osc2Release:7.0,
    osc3Mix:0.0,
    subMix:0.2, subAttack:8.5, subDecay:2.0, subSustain:0.9, subRelease:6.5,
    filterCutoff:0.45, filterResonance:0.05, filterType:"lowpass",
    freqShiftMix:0.06, freqShiftAmount:3,
    reverbMix:0.6, reverbType:"bigplate", reverbDecay:1.0, reverbPreDelay:0.06,
    stereoWidth:0.6,
    volume:0.7,
  }),

  P("ANDROMEDA CALL",{ // dominante: DENSITÀ massima (3 osc + sub + noise tutti attivi)
    osc1Wave:"Saw", osc1Mix:0.6, osc1Pan:-0.3,
    osc2Wave:"Vocal_Aah", osc2Mix:0.5, osc2Detune:0.02, osc2Pan:0.3,
    fmAmount:8, fmRatio:1.5,
    osc3Wave:"Bell", osc3Mix:0.3, osc3Detune:0.01,
    subMix:0.3,
    noiseMix:0.15, noiseColor:0.7, noiseQ:1.2,
    attack:1.2, decay:1.0, sustain:0.8, release:2.2,
    filterCutoff:0.65, filterResonance:0.15, filterType:"lowpass",
    freqShiftMix:0.1, freqShiftAmount:7,
    ringMix:0.1, ringFreq:300,
    reverbMix:0.55, reverbType:"bigplate", reverbDecay:0.9,
    stereoWidth:0.6,
    volume:0.76,
  }),

  // ════════════════════════════════════════════════════════
  //  GRUPPO 2: MEDITATION/ZEN — delicato, minimale, nessuna dissonanza
  // ════════════════════════════════════════════════════════

  P("LOTUS BREATH",{ // dominante: movimento a "respiro" (Tremolo lentissimo)
    osc1Wave:"SoftSine", osc1Mix:0.6, osc1Pan:-0.1,
    osc2Wave:"Sine", osc2Mix:0.3, osc2Detune:0.01, osc2Pan:0.1,
    attack:2.0, decay:1.0, sustain:0.8, release:2.5,
    filterCutoff:0.5, filterResonance:0.03, filterType:"lowpass",
    // Envelope lento sul filtro: la stessa curva del respiro, ma sul timbro.
    filterEnvAmount:0.22, filterEnvAttack:1.8, filterEnvDecay:2.4, filterEnvSustain:0.65,
    tremoloMix:0.25, tremoloRate:0.15, tremoloWave:0,   // il respiro: intatto
    reverbMix:0.4, reverbType:"plate", reverbDecay:0.6,
    // Granular sotto il tremolo: trattiene un velo del suono tra un respiro e
    // l'altro, così le pause non sono mai vuote.
    granularMix:0.2, granularFreeze:0.78,
    // 26s: deliberatamente NON un multiplo del tremolo (0.15Hz ≈ 6.7s), così le
    // due modulazioni derivano l'una rispetto all'altra e non si allineano mai.
    stereoWidth:0.38, widenerMixCycle:26,
    volume:0.55,
  }),

  P("STILL WATER",{ // dominante: STATICO, nessun movimento
    osc1Wave:"SoftSine", osc1Mix:0.7, osc1Pan:-0.1,
    osc2Wave:"Sine", osc2Mix:0.3, osc2Pan:0.1,
    attack:1.5, decay:1.0, sustain:0.9, release:2.0,
    filterCutoff:0.55, filterResonance:0.02, filterType:"lowpass",
    filterEnvAmount:0.15, filterEnvAttack:1.4, filterEnvDecay:2.0, filterEnvSustain:0.7,
    reverbMix:0.35, reverbType:"plate", reverbDecay:0.5,
    // Granular Freeze: la superficie ferma dell'acqua che trattiene il suono.
    // Mix contenuto — deve addensare, non creare una nube in movimento.
    granularMix:0.25, granularFreeze:0.85,
    // 30s, il ciclo più lento del set: il preset dichiara "nessun movimento",
    // quindi la larghezza deriva invece di oscillare.
    stereoWidth:0.34, widenerMixCycle:30,
    volume:0.5,
  }),

  P("TEMPLE MIST",{ // dominante: registro medio-grave, filtro chiuso (scuro ma delicato)
    osc1Wave:"Triangle", osc1Mix:0.5, osc1Pan:-0.15,
    osc2Wave:"SoftSine", osc2Mix:0.4, osc2Detune:0.008, osc2Pan:0.15,
    subMix:0.2,
    attack:2.0, decay:1.2, sustain:0.85, release:3.0,
    filterCutoff:0.35, filterResonance:0.05, filterType:"lowpass",
    reverbMix:0.45, reverbType:"bigplate", reverbDecay:0.8,
    stereoWidth:0.35,
    volume:0.5,
  }),

  P("INNER LIGHT",{ // dominante: registro acuto/aperto
    osc1Wave:"SoftSine", osc1Mix:0.6, osc1Pan:-0.1,
    osc2Wave:"Sine", osc2Mix:0.4, osc2Detune:24, osc2Pan:0.1,
    attack:1.8, decay:1.0, sustain:0.85, release:2.2,
    filterCutoff:0.8, filterResonance:0.03, filterType:"lowpass",
    // Il filtro si apre lentamente sull'attacco: la luce che cresce, che è
    // proprio l'immagine da cui il preset prende il nome.
    filterEnvAmount:0.25, filterEnvAttack:1.6, filterEnvDecay:2.2, filterEnvSustain:0.75,
    reverbMix:0.4, reverbType:"plate", reverbDecay:0.6,
    // Phaser lento sul registro acuto: dà iridescenza alle due sinusoidi a
    // un'ottava di distanza, senza aggiungere né peso né sporco.
    phaserMix:0.28, phaserRate:0.12, phaserDepth:0.6, phaserFeedback:0.15,
    // Qui cicla il MIX, non il rate: il phaser affiora e si ritira su 20s
    // invece di essere sempre presente.
    phaserMixCycle:20,
    stereoWidth:0.42,
    volume:0.52,
  }),

  P("BAMBOO WIND",{ // dominante: texture NOISE (respiro/vento delicato)
    osc1Wave:"SoftSine", osc1Mix:0.5, osc1Pan:-0.1,
    osc2Wave:"Sine", osc2Mix:0.25, osc2Pan:0.1,
    noiseMix:0.2, noiseColor:0.8, noiseQ:0.6,
    attack:2.0, decay:1.0, sustain:0.8, release:2.5,
    filterCutoff:0.6, filterResonance:0.03, filterType:"lowpass",
    reverbMix:0.4, reverbType:"plate", reverbDecay:0.6,
    stereoWidth:0.35,
    volume:0.5,
  }),

  P("SILENT MONK",{ // dominante: DENSITÀ minimale (un solo oscillatore)
    osc1Wave:"SoftSine", osc1Mix:0.65, osc1Pan:0.0,
    osc2Mix:0.0, osc3Mix:0.0,   // resta a UN oscillatore: è l'identità del preset
    attack:2.5, decay:1.2, sustain:0.9, release:3.0,
    filterCutoff:0.5, filterResonance:0.02, filterType:"lowpass",
    // Envelope di filtro lentissimo, allineato all'attacco di 2.5s: il timbro
    // si schiarisce mentre la nota cresce, senza mai diventare un movimento.
    filterEnvAmount:0.2, filterEnvAttack:2.2, filterEnvDecay:2.5, filterEnvSustain:0.6,
    reverbMix:0.35, reverbType:"plate", reverbDecay:0.55,
    // Granular Freeze tenuto basso: aggiunge una coda sospesa sotto la nota
    // singola — densità senza aggiungere oscillatori, che sarebbe tradire il preset.
    granularMix:0.22, granularFreeze:0.8,
    // 28s per un giro completo di larghezza: al limite del percepibile, che è
    // esattamente il punto per un preset costruito sull'immobilità.
    stereoWidth:0.3, widenerMixCycle:28,
    volume:0.48,
  }),

  P("MORNING DEW",{ // dominante: LFO Sample&Hold delicato su pitch, rate lentissimo ("gocce")
    osc1Wave:"SoftSine", osc1Mix:0.55, osc1Pan:-0.1,
    osc2Wave:"Sine", osc2Mix:0.3, osc2Detune:0.01, osc2Pan:0.1,
    lfoRate:0.3, lfoDepth:0.08, lfoTarget:"Pitch", lfoWave:"S&H",
    attack:1.5, decay:1.0, sustain:0.8, release:2.0,
    filterCutoff:0.55, filterResonance:0.03, filterType:"lowpass",
    reverbMix:0.4, reverbType:"plate", reverbDecay:0.6,
    stereoWidth:0.3,
    volume:0.5,
  }),

  P("FLOATING MIND",{ // dominante: Auto-Pan lentissimo (deriva stereo)
    osc1Wave:"SoftSine", osc1Mix:0.55, osc1Pan:-0.1,
    osc2Wave:"Vocal_Ooh", osc2Mix:0.35, osc2Detune:0.012, osc2Pan:0.1,
    autoPanMix:0.35, autoPanRate:0.08, autoPanDepth:0.5,
    attack:2.0, decay:1.0, sustain:0.85, release:2.5,
    filterCutoff:0.55, filterResonance:0.03, filterType:"lowpass",
    reverbMix:0.42, reverbType:"plate", reverbDecay:0.65,
    stereoWidth:0.4,
    volume:0.52,
  }),

  P("SACRED POOL",{ // dominante: Chorus ricco (increspatura acquosa)
    osc1Wave:"Triangle", osc1Mix:0.55, osc1Pan:-0.12,
    osc2Wave:"SoftSine", osc2Mix:0.35, osc2Detune:0.01, osc2Pan:0.12,
    chorus:0.35, chorusRate:0.3, chorusDepth:0.4,
    attack:1.8, decay:1.0, sustain:0.85, release:2.3,
    filterCutoff:0.55, filterResonance:0.03, filterType:"lowpass",
    reverbMix:0.4, reverbType:"plate", reverbDecay:0.6,
    stereoWidth:0.35,
    volume:0.52,
  }),

  P("EMPTY SKY",{ // dominante: ENVELOPE estesa (attack ~6-7s, senso di vuoto)
    osc1Wave:"SoftSine", osc1Mix:0.6, osc1Pan:-0.1,
    osc1Attack:6.0, osc1Decay:2.0, osc1Sustain:0.9, osc1Release:5.0,
    osc2Wave:"Sine", osc2Mix:0.3, osc2Detune:0.01, osc2Pan:0.1,
    osc2Attack:6.5, osc2Decay:2.0, osc2Sustain:0.85, osc2Release:5.5,
    filterCutoff:0.5, filterResonance:0.02, filterType:"lowpass",
    reverbMix:0.45, reverbType:"bigplate", reverbDecay:0.8, reverbPreDelay:0.05,
    stereoWidth:0.4,
    volume:0.48,
  }),

  P("SOFT MANTRA",{ // dominante: Formant vocale sottile (canto implicito)
    osc1Wave:"SoftSine", osc1Mix:0.5, osc1Pan:-0.1,
    osc2Wave:"Vocal_Aah", osc2Mix:0.4, osc2Detune:0.01, osc2Pan:0.1,
    formantMix:0.3, formantVowel:2,
    attack:2.0, decay:1.2, sustain:0.85, release:2.8,
    filterCutoff:0.55, filterResonance:0.03, filterType:"lowpass",
    reverbMix:0.42, reverbType:"plate", reverbDecay:0.65,
    stereoWidth:0.35,
    volume:0.5,
  }),

  // ════════════════════════════════════════════════════════
  //  GRUPPO 3: CINEMATIC/EPIC — 3 osc stratificati, envelope multi-stadio, Stereo Widener alto
  // ════════════════════════════════════════════════════════

  P("FIRST LIGHT",{ // dominante: SWELL crescente (filter envelope + sustain2 più alto del sustain)
    osc1Wave:"Saw", osc1Mix:0.7, osc1Pan:-0.3,
    osc1Attack:2.5, osc1Hold:1.0, osc1Decay:2.0, osc1Sustain:0.7, osc1Decay2:0.8, osc1Sustain2:0.9, osc1Release:3.0,
    osc2Wave:"Triangle", osc2Mix:0.6, osc2Detune:0.02, osc2Pan:0.3,
    osc3Wave:"SoftSine", osc3Mix:0.4,
    subMix:0.25,
    filterCutoff:0.65, filterResonance:0.15, filterType:"lowpass",
    filterEnvAmount:0.3, filterEnvAttack:2.0, filterEnvDecay:1.5, filterEnvSustain:0.6,
    reverbMix:0.5, reverbType:"bigplate", reverbDecay:1.0,
    stereoWidth:0.7,
    volume:0.8,
  }),

  P("TITAN RISE",{ // dominante: registro grave possente (sub forte, filtro chiuso)
    osc1Wave:"Saw", osc1Mix:0.75, osc1Pan:-0.25,
    osc1Attack:1.0, osc1Hold:0.5, osc1Decay:1.5, osc1Sustain:0.85, osc1Decay2:0.5, osc1Sustain2:0.7, osc1Release:2.5,
    osc2Wave:"Square", osc2Mix:0.6, osc2Detune:-0.04, osc2Pan:0.25,
    osc3Wave:"Sine", osc3Mix:0.3,
    subMix:0.55,
    filterCutoff:0.45, filterResonance:0.2, filterType:"lowpass",
    stereoWidth:0.65,
    reverbMix:0.4, reverbType:"bigplate", reverbDecay:0.8,
    volume:0.85,
  }),

  P("LAST FRONTIER",{ // dominante: STEREO estremo (massimo widener del gruppo)
    osc1Wave:"Saw", osc1Mix:0.65, osc1Pan:-0.4,
    osc1Attack:1.5, osc1Hold:0.8, osc1Decay:1.5, osc1Sustain:0.75, osc1Decay2:0.6, osc1Sustain2:0.5, osc1Release:3.0,
    osc2Wave:"Triangle", osc2Mix:0.55, osc2Detune:0.03, osc2Pan:0.4,
    osc3Wave:"SoftSine", osc3Mix:0.35,
    subMix:0.2,
    filterCutoff:0.7, filterResonance:0.1, filterType:"lowpass",
    stereoWidth:0.9,
    reverbMix:0.45, reverbType:"bigplate", reverbDecay:0.9,
    volume:0.78,
  }),

  P("AFTER THE STORM",{ // dominante: FILTER ENVELOPE ampio (schiarita dopo la tempesta)
    osc1Wave:"Saw", osc1Mix:0.7, osc1Pan:-0.3,
    osc1Attack:0.8, osc1Hold:0.3, osc1Decay:1.2, osc1Sustain:0.6, osc1Decay2:0.7, osc1Sustain2:0.8, osc1Release:2.5,
    osc2Wave:"Square", osc2Mix:0.5, osc2Detune:0.02, osc2Pan:0.3,
    osc3Wave:"Triangle", osc3Mix:0.35,
    subMix:0.3,
    filterCutoff:0.4, filterResonance:0.2, filterType:"lowpass",
    filterEnvAmount:0.7, filterEnvAttack:1.5, filterEnvDecay:2.0, filterEnvSustain:0.7,
    stereoWidth:0.68,
    reverbMix:0.45, reverbType:"bigplate", reverbDecay:0.85,
    volume:0.8,
  }),

  P("MONUMENT",{ // dominante: massa statica monumentale (Hold lunghissimo)
    osc1Wave:"Saw", osc1Mix:0.7, osc1Pan:-0.25,
    osc1Attack:2.0, osc1Hold:3.0, osc1Decay:1.0, osc1Sustain:0.9, osc1Decay2:0.3, osc1Sustain2:0.85, osc1Release:3.5,
    osc2Wave:"Square", osc2Mix:0.55, osc2Detune:-0.02, osc2Pan:0.25,
    osc3Wave:"SoftSine", osc3Mix:0.4,
    subMix:0.4,
    filterCutoff:0.5, filterResonance:0.15, filterType:"lowpass",
    stereoWidth:0.65,
    reverbMix:0.5, reverbType:"bigplate", reverbDecay:1.0,
    volume:0.82,
  }),

  P("SKYFALL VEIL",{ // dominante: Shimmer Reverb estremo
    osc1Wave:"SoftSine", osc1Mix:0.6, osc1Pan:-0.3,
    osc1Attack:1.8, osc1Hold:0.5, osc1Decay:1.5, osc1Sustain:0.7, osc1Decay2:0.6, osc1Sustain2:0.5, osc1Release:3.0,
    osc2Wave:"Vocal_Ooh", osc2Mix:0.5, osc2Detune:0.015, osc2Pan:0.3,
    osc3Wave:"Bell", osc3Mix:0.35,
    subMix:0.2,
    shimmerAmount:0.45,
    filterCutoff:0.65, filterResonance:0.1, filterType:"lowpass",
    stereoWidth:0.7,
    reverbMix:0.5, reverbType:"bigplate", reverbDecay:1.0,
    volume:0.76,
  }),

  P("HERO'S DAWN",{ // dominante: FM brassy eroico
    osc1Wave:"Saw", osc1Mix:0.7, osc1Pan:-0.3,
    osc1Attack:0.5, osc1Hold:0.3, osc1Decay:1.0, osc1Sustain:0.75, osc1Decay2:0.5, osc1Sustain2:0.6, osc1Release:2.0,
    osc2Wave:"Saw", osc2Mix:0.55, osc2Pan:0.3,
    fmAmount:35, fmRatio:2.0, fmEnvelope:50, fmFeedback:20,
    osc3Wave:"Triangle", osc3Mix:0.4,
    subMix:0.25,
    filterCutoff:0.75, filterResonance:0.15, filterType:"lowpass",
    stereoWidth:0.65,
    reverbMix:0.4, reverbType:"bigplate", reverbDecay:0.8,
    volume:0.82,
  }),

  P("ENDLESS PLAINS",{ // dominante: ENVELOPE vastissima (tempi estesi al massimo)
    osc1Wave:"Saw", osc1Mix:0.65, osc1Pan:-0.3,
    osc1Attack:4.0, osc1Hold:1.0, osc1Decay:2.5, osc1Sustain:0.8, osc1Decay2:1.5, osc1Sustain2:0.65, osc1Release:5.0,
    osc2Wave:"Triangle", osc2Mix:0.55, osc2Detune:0.025, osc2Pan:0.3,
    osc3Wave:"SoftSine", osc3Mix:0.4,
    subMix:0.25,
    filterCutoff:0.6, filterResonance:0.12, filterType:"lowpass",
    stereoWidth:0.72,
    reverbMix:0.5, reverbType:"bigplate", reverbDecay:1.0,
    volume:0.78,
  }),

  P("FINAL ASCENT",{ // dominante: Phaser che costruisce tensione (sustain2 crescente)
    osc1Wave:"Saw", osc1Mix:0.7, osc1Pan:-0.3,
    osc1Attack:1.5, osc1Hold:0.5, osc1Decay:1.5, osc1Sustain:0.6, osc1Decay2:0.8, osc1Sustain2:0.85, osc1Release:2.8,
    osc2Wave:"Square", osc2Mix:0.55, osc2Detune:0.02, osc2Pan:0.3,
    osc3Wave:"Triangle", osc3Mix:0.35,
    subMix:0.3,
    phaserMix:0.4, phaserRate:0.3, phaserDepth:0.7, phaserFeedback:0.4,
    filterCutoff:0.65, filterResonance:0.15, filterType:"lowpass",
    stereoWidth:0.68,
    reverbMix:0.45, reverbType:"bigplate", reverbDecay:0.85,
    volume:0.8,
  }),

  P("EMBER SKY",{ // dominante: calore Distortion/Soft Saturation
    osc1Wave:"Saw", osc1Mix:0.65, osc1Pan:-0.3,
    osc1Attack:1.5, osc1Hold:0.5, osc1Decay:1.5, osc1Sustain:0.75, osc1Decay2:0.6, osc1Sustain2:0.6, osc1Release:2.8,
    osc2Wave:"Triangle", osc2Mix:0.5, osc2Detune:0.02, osc2Pan:0.3,
    osc3Wave:"SoftSine", osc3Mix:0.35,
    subMix:0.25,
    softSatAmount:0.35, distortionMix:0.15, distortionDrive:0.3,
    filterCutoff:0.55, filterResonance:0.15, filterType:"lowpass",
    stereoWidth:0.65,
    reverbMix:0.45, reverbType:"bigplate", reverbDecay:0.85,
    volume:0.8,
  }),

  P("GLASS CATHEDRAL",{ // dominante: registro brillante + Bell + eco lunghissima
    osc1Wave:"Saw", osc1Mix:0.6, osc1Pan:-0.3,
    osc1Attack:1.5, osc1Hold:0.5, osc1Decay:1.8, osc1Sustain:0.7, osc1Decay2:0.7, osc1Sustain2:0.55, osc1Release:3.2,
    osc2Wave:"Bell", osc2Mix:0.5, osc2Detune:0.01, osc2Pan:0.3,
    osc3Wave:"Triangle", osc3Mix:0.4, osc3Detune:24,
    filterCutoff:0.85, filterResonance:0.1, filterType:"lowpass",
    stereoWidth:0.75,
    reverbMix:0.55, reverbType:"bigplate", reverbDecay:1.0, reverbPreDelay:0.05,
    volume:0.76,
  }),

  // ════════════════════════════════════════════════════════
  //  GRUPPO 4: VINTAGE ANALOG AMBIENT — waveform classiche, Soft Saturation, Chorus, niente digitale
  // ════════════════════════════════════════════════════════

  P("TANGERINE HAZE",{ // dominante: Chorus denso e sognante
    osc1Wave:"Saw", osc1Mix:0.7, osc1Pan:-0.25,
    osc2Wave:"Triangle", osc2Mix:0.6, osc2Detune:0.06, osc2Pan:0.25,
    osc3Wave:"Saw", osc3Mix:0.3, osc3Detune:-0.04,
    subMix:0.2,
    attack:1.2, decay:1.0, sustain:0.8, release:2.0,
    chorus:0.5, chorusRate:0.4, chorusDepth:0.5,
    softSatAmount:0.25,
    filterCutoff:0.65, filterResonance:0.15, filterType:"lowpass",
    reverbMix:0.35, reverbType:"plate", reverbDecay:0.6,
    stereoWidth:0.4,
    volume:0.78,
  }),

  P("ANALOG SUNSET",{ // dominante: filtro caldo e chiuso (mellow)
    osc1Wave:"Saw", osc1Mix:0.65, osc1Pan:-0.2,
    osc2Wave:"Triangle", osc2Mix:0.5, osc2Detune:0.03, osc2Pan:0.2,
    subMix:0.25,
    attack:1.5, decay:1.2, sustain:0.8, release:2.5,
    filterCutoff:0.4, filterResonance:0.1, filterType:"lowpass",
    softSatAmount:0.3,
    chorus:0.3, chorusRate:0.3, chorusDepth:0.3,
    reverbMix:0.35, reverbType:"plate", reverbDecay:0.6,
    stereoWidth:0.4,
    volume:0.75,
  }),

  P("WARM CIRCUIT",{ // dominante: Soft Saturation massima del gruppo
    osc1Wave:"Saw", osc1Mix:0.7, osc1Pan:-0.2,
    osc2Wave:"Saw", osc2Mix:0.55, osc2Detune:0.05, osc2Pan:0.2,
    subMix:0.2,
    attack:1.0, decay:1.0, sustain:0.8, release:2.0,
    softSatAmount:0.5,
    chorus:0.2, chorusRate:0.4, chorusDepth:0.3,
    filterCutoff:0.6, filterResonance:0.15, filterType:"lowpass",
    reverbMix:0.3, reverbType:"plate", reverbDecay:0.5,
    stereoWidth:0.35,
    volume:0.78,
  }),

  P("TAPE CLOUDS",{ // dominante: wow/flutter da nastro (Tremolo lento e morbido)
    osc1Wave:"Triangle", osc1Mix:0.65, osc1Pan:-0.25,
    osc2Wave:"Saw", osc2Mix:0.5, osc2Detune:0.04, osc2Pan:0.25,
    subMix:0.2,
    attack:1.5, decay:1.2, sustain:0.78, release:2.3,
    tremoloMix:0.2, tremoloRate:0.6, tremoloWave:0,
    chorus:0.4, chorusRate:0.35, chorusDepth:0.4,
    softSatAmount:0.25,
    filterCutoff:0.55, filterResonance:0.1, filterType:"lowpass",
    reverbMix:0.35, reverbType:"plate", reverbDecay:0.6,
    stereoWidth:0.4,
    volume:0.76,
  }),

  P("POLYMOON",{ // dominante: detune generoso (unisono spesso, il più ampio del gruppo)
    osc1Wave:"Saw", osc1Mix:0.6, osc1Pan:-0.3,
    osc2Wave:"Saw", osc2Mix:0.6, osc2Detune:0.09, osc2Pan:0.3,
    osc3Wave:"Triangle", osc3Mix:0.4, osc3Detune:-0.07,
    subMix:0.2,
    attack:1.0, decay:1.0, sustain:0.8, release:2.0,
    chorus:0.35, chorusRate:0.35, chorusDepth:0.4,
    softSatAmount:0.25,
    filterCutoff:0.65, filterResonance:0.15, filterType:"lowpass",
    reverbMix:0.35, reverbType:"plate", reverbDecay:0.6,
    stereoWidth:0.45,
    volume:0.78,
  }),

  P("RUST AND GOLD",{ // dominante: Distortion granulosa in coppia col calore analogico
    osc1Wave:"Saw", osc1Mix:0.65, osc1Pan:-0.2,
    osc2Wave:"Triangle", osc2Mix:0.5, osc2Detune:0.05, osc2Pan:0.2,
    subMix:0.2,
    attack:1.2, decay:1.0, sustain:0.8, release:2.2,
    distortionMix:0.2, distortionDrive:0.35,
    softSatAmount:0.35,
    chorus:0.25, chorusRate:0.3, chorusDepth:0.3,
    filterCutoff:0.55, filterResonance:0.15, filterType:"lowpass",
    reverbMix:0.3, reverbType:"plate", reverbDecay:0.55,
    stereoWidth:0.35,
    volume:0.78,
  }),

  P("'78 HORIZON",{ // dominante: drone statico, il meno "mosso" del gruppo
    osc1Wave:"Saw", osc1Mix:0.6, osc1Pan:-0.2,
    osc2Wave:"Triangle", osc2Mix:0.45, osc2Detune:0.04, osc2Pan:0.2,
    subMix:0.2,
    attack:1.5, decay:1.2, sustain:0.85, release:2.5,
    softSatAmount:0.3,
    chorus:0.25, chorusRate:0.3, chorusDepth:0.25,
    filterCutoff:0.6, filterResonance:0.1, filterType:"lowpass",
    reverbMix:0.35, reverbType:"plate", reverbDecay:0.6,
    stereoWidth:0.35,
    volume:0.75,
  }),

  P("LADDER GLOW",{ // dominante: risonanza filtro prominente (picco stile ladder filter)
    osc1Wave:"Saw", osc1Mix:0.65, osc1Pan:-0.25,
    osc2Wave:"Saw", osc2Mix:0.5, osc2Detune:0.04, osc2Pan:0.25,
    subMix:0.2,
    attack:1.0, decay:1.0, sustain:0.8, release:2.0,
    filterCutoff:0.55, filterResonance:0.4, filterType:"lowpass",
    softSatAmount:0.3,
    chorus:0.3, chorusRate:0.35, chorusDepth:0.3,
    reverbMix:0.3, reverbType:"plate", reverbDecay:0.55,
    stereoWidth:0.35,
    volume:0.76,
  }),

  P("DRIFTING VCO",{ // dominante: deriva d'intonazione lentissima (S&H su pitch, simula un VCO analogico impreciso)
    osc1Wave:"Saw", osc1Mix:0.65, osc1Pan:-0.2,
    osc2Wave:"Triangle", osc2Mix:0.5, osc2Detune:0.05, osc2Pan:0.2,
    subMix:0.2,
    lfoRate:0.08, lfoDepth:0.06, lfoTarget:"Pitch", lfoWave:"S&H",
    attack:1.3, decay:1.0, sustain:0.8, release:2.2,
    softSatAmount:0.25,
    chorus:0.3, chorusRate:0.3, chorusDepth:0.3,
    filterCutoff:0.6, filterResonance:0.15, filterType:"lowpass",
    reverbMix:0.35, reverbType:"plate", reverbDecay:0.6,
    stereoWidth:0.4,
    volume:0.76,
  }),

  P("VELVET BUS",{ // dominante: curva EQ calda da "bus" analogico (bassi pieni, alti smorzati)
    osc1Wave:"Saw", osc1Mix:0.65, osc1Pan:-0.2,
    osc2Wave:"Triangle", osc2Mix:0.5, osc2Detune:0.04, osc2Pan:0.2,
    subMix:0.25,
    attack:1.2, decay:1.0, sustain:0.8, release:2.2,
    eqLow:0.62, eqMid:0.5, eqHigh:0.42,
    softSatAmount:0.3,
    chorus:0.3, chorusRate:0.3, chorusDepth:0.3,
    filterCutoff:0.6, filterResonance:0.12, filterType:"lowpass",
    reverbMix:0.32, reverbType:"plate", reverbDecay:0.55,
    stereoWidth:0.4,
    volume:0.77,
  }),

  P("SLOW CAPACITOR",{ // dominante: attack estremo (carica lenta, "capacitor")
    osc1Wave:"Saw", osc1Mix:0.6, osc1Pan:-0.2,
    osc1Attack:6.0, osc1Decay:2.0, osc1Sustain:0.85, osc1Release:4.0,
    osc2Wave:"Triangle", osc2Mix:0.5, osc2Detune:0.04, osc2Pan:0.2,
    osc2Attack:6.5, osc2Decay:2.0, osc2Sustain:0.8, osc2Release:4.5,
    subMix:0.2,
    softSatAmount:0.3,
    chorus:0.3, chorusRate:0.25, chorusDepth:0.3,
    filterCutoff:0.55, filterResonance:0.1, filterType:"lowpass",
    reverbMix:0.35, reverbType:"plate", reverbDecay:0.65,
    stereoWidth:0.4,
    volume:0.74,
  }),

  // ════════════════════════════════════════════════════════
  //  GRUPPO 5: DARK AMBIENT/DRONE — grave dominante, Lowpass chiuso/Notch, sub forte, movimento lento e inquietante
  // ════════════════════════════════════════════════════════

  P("ABYSS GATE",{ // dominante: peso sub-bass estremo (il più grave del gruppo)
    osc1Wave:"Saw", osc1Mix:0.55, osc1Pan:-0.15,
    osc2Wave:"Square", osc2Mix:0.4, osc2Detune:-0.03, osc2Pan:0.15,
    subMix:0.7,
    attack:2.5, decay:1.5, sustain:0.9, release:3.5,
    filterCutoff:0.25, filterResonance:0.15, filterType:"lowpass",
    tremoloMix:0.3, tremoloRate:0.12, tremoloWave:0,
    reverbMix:0.5, reverbType:"bigplate", reverbDecay:0.9,
    stereoWidth:0.3,
    volume:0.8,
  }),

  P("HOLLOW EARTH",{ // dominante: filtro Notch (scavato/vuoto)
    osc1Wave:"Saw", osc1Mix:0.6, osc1Pan:-0.15,
    osc2Wave:"Square", osc2Mix:0.45, osc2Detune:-0.02, osc2Pan:0.15,
    subMix:0.45,
    attack:2.0, decay:1.3, sustain:0.85, release:3.0,
    filterCutoff:0.5, filterResonance:0.35, filterType:"notch",
    reverbMix:0.45, reverbType:"bigplate", reverbDecay:0.85,
    stereoWidth:0.3,
    volume:0.78,
  }),

  P("LAST TRANSMISSION",{ // dominante: Ring Mod + Frequency Shifter (interferenza radio inquietante)
    osc1Wave:"Saw", osc1Mix:0.55, osc1Pan:-0.15,
    osc2Wave:"Square", osc2Mix:0.4, osc2Detune:-0.02, osc2Pan:0.15,
    subMix:0.4,
    attack:1.8, decay:1.2, sustain:0.8, release:2.8,
    filterCutoff:0.35, filterResonance:0.2, filterType:"lowpass",
    ringMix:0.3, ringFreq:250,
    freqShiftMix:0.25, freqShiftAmount:30,
    reverbMix:0.45, reverbType:"bigplate", reverbDecay:0.8,
    stereoWidth:0.35,
    volume:0.76,
  }),

  P("CATACOMB",{ // dominante: Phaser lentissimo e profondo
    osc1Wave:"Saw", osc1Mix:0.55, osc1Pan:-0.15,
    osc2Wave:"Triangle", osc2Mix:0.4, osc2Detune:-0.025, osc2Pan:0.15,
    subMix:0.45,
    attack:2.2, decay:1.5, sustain:0.85, release:3.2,
    filterCutoff:0.3, filterResonance:0.2, filterType:"lowpass",
    phaserMix:0.5, phaserRate:0.1, phaserDepth:0.75, phaserFeedback:0.45,
    reverbMix:0.55, reverbType:"bigplate", reverbDecay:1.0,
    stereoWidth:0.3,
    volume:0.77,
  }),

  P("BLACK TIDE",{ // dominante: Tremolo profondo e lentissimo (pulsazione angosciante)
    osc1Wave:"Saw", osc1Mix:0.55, osc1Pan:-0.15,
    osc2Wave:"Square", osc2Mix:0.4, osc2Detune:-0.03, osc2Pan:0.15,
    subMix:0.5,
    attack:2.0, decay:1.4, sustain:0.85, release:3.0,
    filterCutoff:0.3, filterResonance:0.15, filterType:"lowpass",
    tremoloMix:0.55, tremoloRate:0.1, tremoloWave:0,
    reverbMix:0.5, reverbType:"bigplate", reverbDecay:0.9,
    stereoWidth:0.3,
    volume:0.78,
  }),

  P("SUNKEN CITY",{ // dominante: FM subarmonica (gemito/cigolio metallico)
    osc1Wave:"Saw", osc1Mix:0.55, osc1Pan:-0.15,
    osc2Wave:"Saw", osc2Mix:0.4, osc2Pan:0.15,
    fmAmount:15, fmRatio:0.5, fmEnvelope:20, fmFeedback:25,
    subMix:0.4,
    attack:2.0, decay:1.3, sustain:0.8, release:2.8,
    filterCutoff:0.3, filterResonance:0.2, filterType:"lowpass",
    reverbMix:0.45, reverbType:"bigplate", reverbDecay:0.85,
    stereoWidth:0.3,
    volume:0.76,
  }),

  P("OMEN DRIFT",{ // dominante: LFO Sample&Hold lento su pitch (scivolamenti d'intonazione inquietanti)
    osc1Wave:"Saw", osc1Mix:0.55, osc1Pan:-0.15,
    osc2Wave:"Square", osc2Mix:0.4, osc2Detune:-0.02, osc2Pan:0.15,
    subMix:0.4,
    lfoRate:0.15, lfoDepth:0.25, lfoTarget:"Pitch", lfoWave:"S&H",
    attack:1.8, decay:1.2, sustain:0.8, release:2.8,
    filterCutoff:0.35, filterResonance:0.2, filterType:"lowpass",
    reverbMix:0.45, reverbType:"bigplate", reverbDecay:0.85,
    stereoWidth:0.3,
    volume:0.76,
  }),

  P("PALE SIGNAL",{ // dominante: Ring Mod interferenza (segnale che batte/sfarfalla)
    osc1Wave:"Square", osc1Mix:0.5, osc1Pan:-0.15,
    osc2Wave:"Saw", osc2Mix:0.4, osc2Detune:-0.02, osc2Pan:0.15,
    subMix:0.35,
    attack:1.8, decay:1.2, sustain:0.8, release:2.8,
    filterCutoff:0.35, filterResonance:0.15, filterType:"lowpass",
    ringMix:0.3, ringFreq:450,
    tremoloMix:0.2, tremoloRate:0.4, tremoloWave:0,
    reverbMix:0.45, reverbType:"bigplate", reverbDecay:0.85,
    stereoWidth:0.3,
    volume:0.74,
  }),

  P("BURIED ENGINE",{ // dominante: Distortion meccanica (macina industriale)
    osc1Wave:"Saw", osc1Mix:0.6, osc1Pan:-0.15,
    osc2Wave:"Square", osc2Mix:0.45, osc2Detune:-0.03, osc2Pan:0.15,
    subMix:0.45,
    attack:1.5, decay:1.2, sustain:0.8, release:2.5,
    distortionMix:0.25, distortionDrive:0.4,
    filterCutoff:0.3, filterResonance:0.2, filterType:"lowpass",
    reverbMix:0.4, reverbType:"bigplate", reverbDecay:0.8,
    stereoWidth:0.3,
    volume:0.78,
  }),

  P("WIDOW'S VEIL",{ // dominante: densità massima (3 osc + noise, massa claustrofobica)
    osc1Wave:"Saw", osc1Mix:0.5, osc1Pan:-0.25,
    osc2Wave:"Square", osc2Mix:0.4, osc2Detune:-0.02, osc2Pan:0.25,
    osc3Wave:"Triangle", osc3Mix:0.35, osc3Detune:-0.04,
    subMix:0.4,
    noiseMix:0.15, noiseColor:0.3, noiseQ:1.0,
    attack:2.0, decay:1.4, sustain:0.8, release:3.0,
    filterCutoff:0.3, filterResonance:0.2, filterType:"lowpass",
    reverbMix:0.5, reverbType:"bigplate", reverbDecay:0.9,
    stereoWidth:0.35,
    volume:0.77,
  }),

  P("TERMINUS",{ // dominante: envelope estrema (attack/release ~7-8s, dissolvenza finale)
    osc1Wave:"Saw", osc1Mix:0.5, osc1Pan:-0.15,
    osc1Attack:7.0, osc1Decay:2.5, osc1Sustain:0.9, osc1Release:8.0,
    osc2Mix:0.0,
    subMix:0.6, subAttack:7.5, subDecay:2.5, subSustain:0.9, subRelease:8.5,
    filterCutoff:0.25, filterResonance:0.15, filterType:"lowpass",
    reverbMix:0.55, reverbType:"bigplate", reverbDecay:1.0,
    stereoWidth:0.25,
    volume:0.78,
  }),

  // ════════════════════════════════════════════════════════
  //  GRUPPO 6: CRYSTALLINE/ETHEREAL — acuto, Shimmer estremo, filtro Highpass, Bell/SoftSine, S&H delicato
  // ════════════════════════════════════════════════════════

  P("GLASS RAIN",{ // dominante: Sample&Hold denso su pitch (scintillio a "gocce")
    osc1Wave:"SoftSine", osc1Mix:0.6, osc1Pan:-0.2,
    osc2Wave:"Bell", osc2Mix:0.5, osc2Detune:0.02, osc2Pan:0.2,
    osc3Wave:"Sine", osc3Mix:0.3, osc3Detune:24,
    lfoRate:2.5, lfoDepth:0.15, lfoTarget:"Pitch", lfoWave:"S&H",
    attack:0.8, decay:1.0, sustain:0.7, release:1.8,
    filterCutoff:0.85, filterResonance:0.05, filterType:"highpass",
    shimmerAmount:0.4,
    reverbMix:0.5, reverbType:"bigplate", reverbDecay:0.9,
    stereoWidth:0.5,
    volume:0.7,
  }),

  P("PRISM FIELD",{ // dominante: Highpass estremo (il più filtrato/sottile del gruppo)
    osc1Wave:"SoftSine", osc1Mix:0.55, osc1Pan:-0.2,
    osc2Wave:"Triangle", osc2Mix:0.45, osc2Detune:0.02, osc2Pan:0.2,
    osc3Wave:"Sine", osc3Mix:0.3, osc3Detune:24,
    attack:1.5, decay:1.0, sustain:0.75, release:2.2,
    filterCutoff:0.9, filterResonance:0.08, filterType:"highpass",
    shimmerAmount:0.35,
    reverbMix:0.45, reverbType:"bigplate", reverbDecay:0.8,
    stereoWidth:0.5,
    volume:0.68,
  }),

  P("DIAMOND DUST",{ // dominante: Shimmer Reverb massimo del gruppo
    osc1Wave:"SoftSine", osc1Mix:0.6, osc1Pan:-0.2,
    osc2Wave:"Bell", osc2Mix:0.45, osc2Detune:0.02, osc2Pan:0.2,
    attack:1.2, decay:1.0, sustain:0.75, release:2.0,
    filterCutoff:0.8, filterResonance:0.05, filterType:"highpass",
    shimmerAmount:0.6,
    reverbMix:0.4, reverbType:"plate", reverbDecay:0.7,
    stereoWidth:0.5,
    volume:0.68,
  }),

  P("AURORA CRYSTALS",{ // dominante: Auto-Pan (deriva stereo tipo aurora)
    osc1Wave:"SoftSine", osc1Mix:0.55, osc1Pan:-0.2,
    osc2Wave:"Vocal_Aah", osc2Mix:0.4, osc2Detune:0.015, osc2Pan:0.2,
    osc3Wave:"Sine", osc3Mix:0.3, osc3Detune:24,
    autoPanMix:0.4, autoPanRate:0.5, autoPanDepth:0.7,
    attack:1.5, decay:1.0, sustain:0.75, release:2.2,
    filterCutoff:0.8, filterResonance:0.05, filterType:"highpass",
    shimmerAmount:0.35,
    reverbMix:0.45, reverbType:"bigplate", reverbDecay:0.85,
    stereoWidth:0.55,
    volume:0.68,
  }),

  P("FROZEN LIGHT",{ // dominante: statico/immobile, il meno "mosso" del gruppo
    osc1Wave:"SoftSine", osc1Mix:0.6, osc1Pan:-0.15,
    osc2Wave:"Sine", osc2Mix:0.4, osc2Detune:24, osc2Pan:0.15,
    attack:1.8, decay:1.0, sustain:0.85, release:2.5,
    filterCutoff:0.85, filterResonance:0.03, filterType:"highpass",
    shimmerAmount:0.3,
    reverbMix:0.4, reverbType:"plate", reverbDecay:0.65,
    stereoWidth:0.4,
    volume:0.65,
  }),

  P("SHIMMER VAULT",{ // dominante: riverbero lunghissimo (eco cavernosa)
    osc1Wave:"SoftSine", osc1Mix:0.55, osc1Pan:-0.2,
    osc2Wave:"Bell", osc2Mix:0.4, osc2Detune:0.015, osc2Pan:0.2,
    attack:1.5, decay:1.0, sustain:0.75, release:2.2,
    filterCutoff:0.8, filterResonance:0.05, filterType:"highpass",
    shimmerAmount:0.45,
    reverbMix:0.6, reverbType:"bigplate", reverbDecay:1.0, reverbPreDelay:0.06,
    stereoWidth:0.55,
    volume:0.68,
  }),

  P("ICE BLOOM",{ // dominante: envelope "sbocciante" (hold/decay2/sustain2 crescente)
    osc1Wave:"SoftSine", osc1Mix:0.6, osc1Pan:-0.2,
    osc1Attack:1.5, osc1Hold:0.5, osc1Decay:1.5, osc1Sustain:0.6, osc1Decay2:0.7, osc1Sustain2:0.85, osc1Release:2.5,
    osc2Wave:"Bell", osc2Mix:0.4, osc2Detune:0.02, osc2Pan:0.2,
    osc2Attack:2.0, osc2Hold:0.3, osc2Decay:1.8, osc2Sustain:0.55, osc2Decay2:0.8, osc2Sustain2:0.8, osc2Release:3.0,
    filterCutoff:0.8, filterResonance:0.05, filterType:"highpass",
    shimmerAmount:0.35,
    reverbMix:0.45, reverbType:"bigplate", reverbDecay:0.85,
    stereoWidth:0.5,
    volume:0.68,
  }),

  P("STARDUST CHIME",{ // dominante: FM con armoniche scintillanti + Bell prominente
    osc1Wave:"Bell", osc1Mix:0.6, osc1Pan:-0.2,
    osc2Wave:"SoftSine", osc2Mix:0.4, osc2Detune:0.01, osc2Pan:0.2,
    fmAmount:10, fmRatio:4.0, fmEnvelope:60, fmFeedback:5,
    attack:0.5, decay:1.2, sustain:0.6, release:2.0,
    filterCutoff:0.8, filterResonance:0.05, filterType:"highpass",
    shimmerAmount:0.4,
    reverbMix:0.45, reverbType:"bigplate", reverbDecay:0.85,
    stereoWidth:0.5,
    volume:0.68,
  }),

  P("CRYSTAL MONASTERY",{ // dominante: Formant Filter (coro sacro)
    osc1Wave:"SoftSine", osc1Mix:0.5, osc1Pan:-0.2,
    osc2Wave:"Bell", osc2Mix:0.4, osc2Detune:0.015, osc2Pan:0.2,
    osc3Wave:"Vocal_Aah", osc3Mix:0.3,
    formantMix:0.35, formantVowel:1,
    attack:1.5, decay:1.0, sustain:0.8, release:2.3,
    filterCutoff:0.75, filterResonance:0.05, filterType:"highpass",
    shimmerAmount:0.35,
    reverbMix:0.5, reverbType:"bigplate", reverbDecay:0.9,
    stereoWidth:0.5,
    volume:0.68,
  }),

  P("HALO SPRING",{ // dominante: Phaser (movimento ad "aureola", più rapido del Gruppo Dark)
    osc1Wave:"SoftSine", osc1Mix:0.55, osc1Pan:-0.2,
    osc2Wave:"Bell", osc2Mix:0.4, osc2Detune:0.02, osc2Pan:0.2,
    phaserMix:0.35, phaserRate:1.2, phaserDepth:0.5, phaserFeedback:0.25,
    attack:1.2, decay:1.0, sustain:0.75, release:2.0,
    filterCutoff:0.8, filterResonance:0.05, filterType:"highpass",
    shimmerAmount:0.35,
    reverbMix:0.42, reverbType:"plate", reverbDecay:0.75,
    stereoWidth:0.5,
    volume:0.68,
  }),

  P("WINTER PRISM",{ // dominante: Frequency Shifter delicato (rifrazione cristallina)
    osc1Wave:"SoftSine", osc1Mix:0.55, osc1Pan:-0.2,
    osc2Wave:"Sine", osc2Mix:0.4, osc2Detune:24, osc2Pan:0.2,
    freqShiftMix:0.15, freqShiftAmount:10, freqShiftFine:2,
    attack:1.5, decay:1.0, sustain:0.75, release:2.2,
    filterCutoff:0.8, filterResonance:0.05, filterType:"highpass",
    shimmerAmount:0.35,
    reverbMix:0.45, reverbType:"bigplate", reverbDecay:0.85,
    stereoWidth:0.5,
    volume:0.68,
  }),

  // ── NOVA DEMO (3 preset gratuiti usati dal progetto demo in /demo) ─────────
  // Tutti con inviluppi PER-OSCILLATORE espliciti: l'ADSR globale (attack/
  // release) non basta, perché DEFAULTS definisce già osc1Attack ecc. e quelli
  // hanno la precedenza (vedi progEnv in SynthEngine.js).
  P("NOVA DEEP DRIFT",{ // pad profondo e lento: 3 osc, attacco ~1s, coda ~2.5s, riverbero grande
    osc1Wave:"Saw", osc1Mix:0.55, osc1Detune:-0.10, osc1Pan:-0.3,
    osc1Attack:1.1, osc1Hold:0, osc1Decay:1.2, osc1Sustain:0.85, osc1Release:2.4,
    osc2Wave:"Saw", osc2Mix:0.55, osc2Detune:0.10, osc2Pan:0.3,
    osc2Attack:1.3, osc2Hold:0, osc2Decay:1.2, osc2Sustain:0.85, osc2Release:2.6,
    osc3Wave:"Triangle", osc3Mix:0.40, osc3Pan:0,
    osc3Attack:1.6, osc3Hold:0, osc3Decay:1.0, osc3Sustain:0.90, osc3Release:3.0,
    subMix:0.35, subAttack:1.1, subDecay:1.0, subSustain:0.90, subRelease:2.4,
    attack:1.1, decay:1.2, sustain:0.85, release:2.4,
    filterCutoff:0.58, filterResonance:0.12, filterType:"lowpass",
    eqLow:0.55, eqMid:0.48, eqHigh:0.5,
    chorus:0.55, chorusRate:0.25, chorusDepth:0.5,
    delayMix:0.12, delayTime:0.52, delayFeedback:0.4,
    reverbMix:0.6, reverbType:"bigplate", reverbDecay:0.93,
    stereoWidth:0.5,
    volume:0.72,
  }),

  P("NOVA GLIDE LEAD",{ // lead monofonico legato con portamento lungo e vibrato che sboccia
    osc1Wave:"Saw", osc1Mix:0.75, osc1Detune:-0.08, osc1Pan:-0.2,
    osc1Attack:0.12, osc1Hold:0, osc1Decay:0.6, osc1Sustain:0.85, osc1Release:1.1,
    osc2Wave:"Triangle", osc2Mix:0.55, osc2Detune:0.08, osc2Pan:0.2,
    osc2Attack:0.12, osc2Hold:0, osc2Decay:0.6, osc2Sustain:0.85, osc2Release:1.1,
    osc3Wave:"Sine", osc3Mix:0.30, osc3Pan:0,
    osc3Attack:0.15, osc3Hold:0, osc3Decay:0.6, osc3Sustain:0.9, osc3Release:1.2,
    subMix:0.12, subAttack:0.12, subDecay:0.6, subSustain:0.85, subRelease:1.0,
    attack:0.12, decay:0.6, sustain:0.85, release:1.1,
    monophonic:true, portamento:0.22,
    filterCutoff:0.7, filterResonance:0.15, filterType:"lowpass",
    filterEnvAmount:0.25, filterEnvAttack:0.25, filterEnvDecay:0.9, filterEnvSustain:0.55,
    lfoRate:5.0, lfoDepth:0.06, lfoTarget:"Pitch", lfoDelay:0.6, lfoFadeTime:0.8,
    chorus:0.3, chorusRate:0.4, chorusDepth:0.3,
    delayMix:0.3, delayTime:0.78, delayFeedback:0.45,
    reverbMix:0.45, reverbType:"bigplate", reverbDecay:0.85,
    stereoWidth:0.3,
    volume:0.8,
  }),

  P("NOVA TRIBAL ECHO",{ // percussione tonale "log drum" con eco sincronizzato (per le tracce tribali)
    osc1Wave:"Triangle", osc1Mix:0.9, osc1Pan:-0.1,
    osc1Attack:0.002, osc1Hold:0, osc1Decay:0.22, osc1Sustain:0.0, osc1Decay2:0, osc1Sustain2:0.0, osc1Release:0.12,
    osc2Wave:"Sine", osc2Mix:0.6, osc2Pan:0.1,
    osc2Attack:0.002, osc2Hold:0, osc2Decay:0.30, osc2Sustain:0.0, osc2Decay2:0, osc2Sustain2:0.0, osc2Release:0.14,
    osc3Wave:"Triangle", osc3Mix:0.2, osc3Pan:0,
    osc3Attack:0.001, osc3Hold:0, osc3Decay:0.08, osc3Sustain:0.0, osc3Decay2:0, osc3Sustain2:0.0, osc3Release:0.06,
    attack:0.002, decay:0.22, sustain:0.0, release:0.12,
    filterCutoff:0.55, filterResonance:0.2, filterType:"lowpass",
    delayMix:0.45, delayTime:0.52, delayFeedback:0.55,
    reverbMix:0.35, reverbType:"hall", reverbDecay:0.8,
    stereoWidth:0.4,
    volume:0.85,
  }),

];

// ─── PREMIUM flag: aggiunge p.premium=true ai preset premium ─────────────────
const _PREMIUM_NAMES = new Set([
  // LEAD
  "MOOG LEAD","JUPITER LEAD","PROPHET LEAD","CS80 LEAD","SCREAMING LEAD",
  "FUNKY LEAD","ARP ODYSSEY","KORG MS20","FLANGER LEAD","PORTAMENTO LEAD",
  "DIRTY LEAD","AIRY LEAD","OBX LEAD","TECHNO LEAD","UNISON LEAD",
  // PAD
  "JUNO PAD","JUPITER PAD","CS80 PAD","SPACE PAD","CHOIR PAD","DARK PAD",
  "CINEMATIC PAD","CRYSTAL PAD","EVOLVING PAD","VELVET PAD","GHOST PAD",
  "NEBULA PAD","DIGITAL PAD","ANALOG PAD",
  // BASS
  "GROWL BASS","WOBBLE BASS","RUBBER BASS","SLAP BASS","PLUCK BASS","REESE BASS",
  "METAL BASS","FRETLESS BASS",
  // KEYS
  "FARFISA","VOX ORGAN","JAZZ ORGAN","GOSPEL ORGAN","PERC ORGAN","PIPE ORGAN",
  "DRAWBAR FULL","COMBO ORGAN","HAMMOND ROCK",
  // STRINGS
  "CELLO SECTION","CHAMBER STR","STRING MACHINE","DARK STRINGS","VIOLIN SOLO",
  "SWEEP STRINGS","EPIC STRINGS","LUSH STRINGS",
  // FX
  "SPACESHIP","WORMHOLE","GLASS HARM","METAL HIT","NOISE SWEEP","GLITCH",
  "SCI-FI PAD","THUNDER","LASER",
  // VINTAGE
  "JUNO 106","PROPHET-5","OB-6 LEAD","SYSTEM-100","PPG WAVE","FAIRLIGHT",
  // COMPLEX / EVOLVING
  "LFO WOBBLE","PAD + LEAD","RETRO SYNC","VOID PAD","NEBULA","FROZEN TIME",
  "DEEP WOBBLE","WARP LEAD","CRYSTAL LEAD","GAMEBOY","TAPE NOISE","SPACE DRONE",
  "PULSE CITY","ALIEN METAL","DALEK VOICE",
  // ABSYNTH
  "ABSYNTH PAD","MORPHING CLOUD","DIGITAL RAIN",
  // BELLS
  "BELL TOWER",
  // PIANO
  "UPRIGHT PIANO",
  // VIBRANIAM STRATOS — GRUPPO 1: SPACE/COSMIC
  "VOID STATION","SOLAR WIND","EVENT HORIZON","DARK MATTER","PULSAR FIELD",
  "ORBITAL DECAY","GRAVITY WELL","ION STORM","DEEP SPACE RELAY","CRYOSLEEP",
  "ANDROMEDA CALL",
  // VIBRANIAM STRATOS — GRUPPO 2: MEDITATION/ZEN
  "LOTUS BREATH","STILL WATER","TEMPLE MIST","INNER LIGHT","BAMBOO WIND",
  "SILENT MONK","MORNING DEW","FLOATING MIND","SACRED POOL","EMPTY SKY",
  "SOFT MANTRA",
  // VIBRANIAM STRATOS — GRUPPO 3: CINEMATIC/EPIC
  "FIRST LIGHT","TITAN RISE","LAST FRONTIER","AFTER THE STORM","MONUMENT",
  "SKYFALL VEIL","HERO'S DAWN","ENDLESS PLAINS","FINAL ASCENT","EMBER SKY",
  "GLASS CATHEDRAL",
  // VIBRANIAM STRATOS — GRUPPO 4: VINTAGE ANALOG AMBIENT
  "TANGERINE HAZE","ANALOG SUNSET","WARM CIRCUIT","TAPE CLOUDS","POLYMOON",
  "RUST AND GOLD","'78 HORIZON","LADDER GLOW","DRIFTING VCO","VELVET BUS",
  "SLOW CAPACITOR",
  // VIBRANIAM STRATOS — GRUPPO 5: DARK AMBIENT/DRONE
  "ABYSS GATE","HOLLOW EARTH","LAST TRANSMISSION","CATACOMB","BLACK TIDE",
  "SUNKEN CITY","OMEN DRIFT","PALE SIGNAL","BURIED ENGINE","WIDOW'S VEIL",
  "TERMINUS",
  // VIBRANIAM STRATOS — GRUPPO 6: CRYSTALLINE/ETHEREAL
  "GLASS RAIN","PRISM FIELD","DIAMOND DUST","AURORA CRYSTALS","FROZEN LIGHT",
  "SHIMMER VAULT","ICE BLOOM","STARDUST CHIME","CRYSTAL MONASTERY","HALO SPRING",
  "WINTER PRISM",
]);
FACTORY.forEach(p => { if (_PREMIUM_NAMES.has(p.name)) p.premium = true; });
export const FACTORY_PREMIUM = FACTORY.filter(p => p.premium === true);

// ─── NOVA 2: 25 preset nuovi (deep space/binaurali, chitarre larsen, orchestra) ──
// Definiti in SynthPresetsNova2.js e accodati qui, dopo tutti gli altri:
// non spostano gli indici dei preset esistenti (FACTORY_CATS resta valido).
FACTORY.push(...NOVA2_PRESETS);

// ─── FIX inviluppi dei preset di fabbrica ────────────────────────────────────
// 125 preset di fabbrica scrivono solo l'ADSR globale (attack/decay/sustain/
// release), ma DEFAULTS definisce già osc1Attack…subRelease e SynthEngine usa
// quelli per primi (st.osc1Attack ?? st.attack): l'ADSR scritto nel preset
// veniva ignorato e TUTTI suonavano con 0.03 / 0.12 / 0.80 / 0.35 (pad senza
// attacco lento, campane senza decadimento, code tagliate). Qui l'ADSR globale
// del preset riempie le chiavi per-oscillatore che il preset NON definisce,
// come dice il commento in DEFAULTS ("usato come fallback se per-OSC non
// definito"). I preset che hanno già gli inviluppi per-OSC non cambiano; i
// progetti salvati non cambiano (contengono già lo stato completo).
const _ENV_FALLBACK = [["attack","Attack"],["decay","Decay"],["sustain","Sustain"],["release","Release"]];
export function applyGlobalEnvFallback(p) {
  if (!p) return p;
  for (const [g, suf] of _ENV_FALLBACK) {
    if (typeof p[g] !== "number") continue;
    for (const src of ["osc1","osc2","osc3","sub"]) {
      const k = src + suf;
      if (p[k] === undefined) p[k] = p[g];
    }
  }
  return p;
}
FACTORY.forEach(applyGlobalEnvFallback);

// ─── Named user presets (nome libero, rinomina, cancella) ──────────────────────
const NAMED_KEY = "nova_user_named_presets";
let _namedPresets = null;

function _getNamed() {
  if (_namedPresets) return _namedPresets;
  try { const r = localStorage.getItem(NAMED_KEY); _namedPresets = r ? JSON.parse(r) : []; }
  catch(e) { _namedPresets = []; }
  return _namedPresets;
}
function _persistNamed() {
  try { localStorage.setItem(NAMED_KEY, JSON.stringify(_namedPresets)); } catch(e) {}
}
export function getUserNamedPresets() { return [..._getNamed()]; }
export function canSavePreset() {
  const isPremium = isPremiumUnlocked();
  const max = isPremium ? 100 : 10;
  const current = _getNamed().length;
  const canSave = current < max;
  const reason = canSave ? "" : isPremium
    ? `Limite di ${max} preset raggiunto`
    : `Limite di ${max} preset raggiunto — passa a PREMIUM per salvarne fino a 100`;
  return { canSave, reason, isPremium, current, max };
}

export function saveUserNamedPreset(name, state) {
  const { canSave, reason, isPremium, current, max } = canSavePreset();
  if (!canSave) {
    const err = new Error(reason);
    err.limitReached = true; err.isPremium = isPremium; err.current = current; err.max = max;
    throw err;
  }
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const p = { id, name: (name || "").trim() || "MY PRESET", state: merge(DEFAULTS, state) };
  _getNamed().push(p);
  _persistNamed();
  return p;
}
export function renameUserNamedPreset(id, newName) {
  const arr = _getNamed();
  const p = arr.find(x => x.id === id);
  if (!p) return;
  p.name = (newName || "").trim() || p.name;
  _persistNamed();
}
export function deleteUserNamedPreset(id) {
  _namedPresets = _getNamed().filter(x => x.id !== id);
  _persistNamed();
}

// ─── User slots (numerici, retrocompat) ────────────────────────────────────────
const _userSlots = new Array(8).fill(null);

export function saveUserSlot(index, state) {
  _userSlots[index] = merge(DEFAULTS, state);
  try { localStorage.setItem(`nova_slot_${index}`, JSON.stringify(_userSlots[index])); } catch(e) {}
}
export function loadUserSlot(index) {
  if (_userSlots[index]) return _userSlots[index];
  try { const r = localStorage.getItem(`nova_slot_${index}`); if (r) { _userSlots[index]=JSON.parse(r); return _userSlots[index]; } } catch(e) {}
  return null;
}
export function hasUserSlot(index) { return loadUserSlot(index) !== null; }
export function getAllUserSlots() { return _userSlots.map((_,i) => loadUserSlot(i)); }

// Async: su Android passa da Filesystem.writeFile + Share.share (stesso
// percorso già in produzione per l'export WAV/MP3, v. Exporter.saveBlob),
// non dal trucco <a download> che nella WebView Capacitor non produce un
// download visibile. Nel browser resta il download diretto (via saveBlob).
export async function exportPreset(preset) {
  const data = {
    format: "NOVA_SYNTH_PRESET",
    version: "1.0",
    name: preset.name,
    state: preset.state,
    exportedAt: new Date().toISOString(),
    app: "NOVA SYNTH by VIBRANIAM"
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  // Estensione .json, non .novap: Filesystem.writeFile scrive solo byte
  // grezzi, il MIME lo deriva Android dall'estensione via MimeTypeMap di
  // sistema — che non conosce ".novap" (fallback a application/octet-stream,
  // il file appare grigio/non selezionabile nel file picker nativo). .json è
  // un'estensione registrata: risolve a application/json e il file è
  // selezionabile. importPreset() accetta comunque ".novap" per i file già
  // esportati prima di questo fix — il contenuto/formato non cambia.
  return Exporter.saveBlob(blob, `${preset.name.replace(/[^a-zA-Z0-9]/g, "_")}.json`);
}

export function importPreset(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = JSON.parse(e.target.result);
        if (data.format !== "NOVA_SYNTH_PRESET") {
          reject(new Error("File non valido — formato non riconosciuto"));
          return;
        }
        // Guardia minima: il resto dei campi passa così com'è dentro
        // merge(DEFAULTS, state), stessa fiducia già data ai preset di
        // fabbrica — ma state non-oggetto (null/array/primitivo) va
        // rifiutato qui, altrimenti lo spread silenzioso lo trasformerebbe
        // in un preset INIT senza dirlo all'utente.
        if (typeof data.state !== "object" || data.state === null || Array.isArray(data.state)) {
          reject(new Error("File corrotto o non valido"));
          return;
        }
        resolve({ name: data.name, state: data.state });
      } catch(err) {
        reject(new Error("File corrotto o non valido"));
      }
    };
    reader.onerror = () => reject(new Error("Errore lettura file"));
    reader.readAsText(file);
  });
}

export function merge(a, b) { return { ...a, ...(b||{}) }; }
export function knobToDb(v) { return ((v??0.5)-0.5)*24; }
export function waveType(name) { return WAVE_TYPES[name] ?? "sawtooth"; }

const SynthPresets = {
  WAVE_TYPES,FREQ,REF_FREQ,KEY_MAP,DEFAULTS,FACTORY,
  merge,knobToDb,waveType,saveUserSlot,loadUserSlot,hasUserSlot,getAllUserSlots,
  getUserNamedPresets,saveUserNamedPreset,renameUserNamedPreset,deleteUserNamedPreset,
  canSavePreset,exportPreset,importPreset,
};
export default SynthPresets;
