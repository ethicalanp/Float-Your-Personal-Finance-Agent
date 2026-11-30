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
  ocean: string;
  oceanSoft: string;
  accent: string;
  accentInk: string;
  agent: string;
  ok: string;
  warn: string;
  bad: string;
  waterSurface: string;
  waterDeep: string;
}

export const LIGHT_PALETTE: FloatPalette = {
  bg: "#f7f5f0",
  ink: "#10181a",
  mute: "#475456",
  faint: "#5e6a6c",
  line: "rgba(16, 24, 26, 0.12)",
  soft: "#ebe7df",
  card: "#ffffff",
  cardInk: "#10181a",
  cardMute: "#4a5658",
  cardLine: "rgba(16, 24, 26, 0.10)",
  cardSoft: "#f1eee8",
  ocean: "#0b6b6b",
  oceanSoft: "#dff2f1",
  accent: "#b93815",
  accentInk: "#ffffff",
  agent: "#1d5bbf",
  ok: "#157337",
  warn: "#9a4706",
  bad: "#b31b1b",
  waterSurface: "rgba(11, 107, 107, 0.14)",
  waterDeep: "rgba(11, 107, 107, 0.28)",
};

export const DARK_PALETTE: FloatPalette = {
  bg: "#081418",
  ink: "#f2f0ea",
  mute: "#a9b7b9",
  faint: "#8b9b9e",
  line: "rgba(242, 240, 234, 0.14)",
  soft: "#12252c",
  card: "#0e1d23",
  cardInk: "#f2f0ea",
  cardMute: "#a9b7b9",
  cardLine: "rgba(242, 240, 234, 0.10)",
  cardSoft: "#162b33",
  ocean: "#38d2c6",
  oceanSoft: "#123438",
  accent: "#ff7d57",
  accentInk: "#1b0904",
  agent: "#7ab0ff",
  ok: "#4ade80",
  warn: "#fbbf24",
  bad: "#f87171",
  waterSurface: "rgba(56, 210, 198, 0.16)",
  waterDeep: "rgba(56, 210, 198, 0.30)",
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

export const FLOAT_SHADOWS = {
  sm: {
    shadowColor: "#081418",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
  },
  md: {
    shadowColor: "#081418",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 4,
  },
} as const;

export const FLOAT_TYPOGRAPHY = {
  displayFamily: "PlusJakartaSans_700Bold",
  headingFamily: "PlusJakartaSans_600SemiBold",
  bodyFamily: "PlusJakartaSans_400Regular",
  bodyMediumFamily: "PlusJakartaSans_500Medium",
  bodySemiBoldFamily: "PlusJakartaSans_600SemiBold",
  malayalamRegular: "NotoSansMalayalam_400Regular",
  malayalamSemiBold: "NotoSansMalayalam_600SemiBold",
  malayalamBold: "NotoSansMalayalam_700Bold",
  monoFamily: "monospace",
} as const;
