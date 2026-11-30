export type ThemeMode = "light" | "dark" | "system";

export interface FloatPalette {
  bg: string;
  ink: string;
  mute: string;
  faint: string;
  line: string;
  soft: string;
  card: string;
  cardInk: string;
  cardMute: string;
  cardLine: string;
  cardSoft: string;
  accent: string;
  agent: string;
  ok: string;
  warn: string;
  bad: string;
  waterSurface: string;
  waterDeep: string;
}

export const LIGHT_PALETTE: FloatPalette = {
  bg: "#f7f7f5",
  ink: "#111211",
  mute: "#5c5f5b",
  faint: "#878a86",
  line: "rgba(17, 18, 17, 0.10)",
  soft: "#ebebe8",
  card: "#ffffff",
  cardInk: "#151615",
  cardMute: "#686b67",
  cardLine: "rgba(0, 0, 0, 0.08)",
  cardSoft: "#f1f1ef",
  accent: "#e4572e",
  agent: "#2a6ee0",
  ok: "#15803d",
  warn: "#b45309",
  bad: "#b91c1c",
  waterSurface: "rgba(42, 110, 224, 0.16)",
  waterDeep: "rgba(42, 110, 224, 0.28)",
};

export const DARK_PALETTE: FloatPalette = {
  bg: "#0c0d0d",
  ink: "#efeeea",
  mute: "#a5a7a2",
  faint: "#7d807b",
  line: "rgba(255, 255, 255, 0.12)",
  soft: "#1d1f1e",
  card: "#151716",
  cardInk: "#f0efeb",
  cardMute: "#a3a5a0",
  cardLine: "rgba(255, 255, 255, 0.08)",
  cardSoft: "#202221",
  accent: "#e4572e",
  agent: "#5b95f9",
  ok: "#4ade80",
  warn: "#fbbf24",
  bad: "#f87171",
  waterSurface: "rgba(91, 149, 249, 0.18)",
  waterDeep: "rgba(91, 149, 249, 0.30)",
};

export const FLOAT_SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  minTouchTarget: 48,
} as const;

export const FLOAT_RADII = {
  sm: 8,
  md: 14,
  lg: 20,
  pill: 999,
} as const;

export const FLOAT_TYPOGRAPHY = {
  displayFamily: "Georgia",
  bodyFamily: "System",
  malayalamFamily: "NotoSansMalayalam",
  monoFamily: "monospace",
} as const;
