import { createContext, useContext } from "react";

export const LIGHT = {
  bg:      "#F5F0E8",
  panel:   "#F5F0E8",
  sec:     "#EDE8DF",
  secHov:  "#E5E0D6",
  line:    "rgba(26,26,26,0.15)",
  lineHi:  "rgba(26,26,26,0.25)",
  text:    "#1A1A1A",
  dim:     "#5A5550",
  dimHi:   "#2A2520",
  accent:  "#E8621A",
  accentD: "#CC4D0F",
  teal:    "#006E5C",
  tealD:   "#005445",
  red:     "#CC1100",
  yellow:  "#886600",
  wk:      "#F8F5EE",
  bk:      "#2A2620",
};

export const DARK = {
  bg:      "#1C1A18",
  panel:   "#252220",
  sec:     "#252220",
  secHov:  "#2E2B28",
  line:    "#3C3936",
  lineHi:  "#4A4744",
  text:    "#F0EBE3",
  dim:     "#918D89",
  dimHi:   "#C0BBB6",
  accent:  "#FF6B00",
  accentD: "#CC4400",
  teal:    "#00A882",
  tealD:   "#007860",
  red:     "#FF4444",
  yellow:  "#CCAA00",
  wk:      "#C0BBB6",
  bk:      "#1A1818",
};

export const ThemeCtx = createContext(LIGHT);
export const useTheme  = () => useContext(ThemeCtx);
