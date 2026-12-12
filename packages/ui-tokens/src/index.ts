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
  bg: "#000000",
  ink: "#F5F7FA",
  mute: "#94A3B8",
  faint: "#64748B",
  line: "rgba(255, 255, 255, 0.12)",
  soft: "#12161B",
  card: "#0B0E12",
  cardInk: "#F5F7FA",
  cardMute: "#94A3B8",
  cardLine: "rgba(255, 255, 255, 0.09)",
  cardSoft: "#141920",
  ocean: "#2DD4BF",
  oceanSoft: "rgba(45, 212, 191, 0.14)",
  accent: "#FF7A50",
  accentInk: "#000000",
  agent: "#60A5FA",
  ok: "#22C55E",
  warn: "#FBBF24",
  bad: "#F87171",
  waterSurface: "rgba(45, 212, 191, 0.16)",
  waterDeep: "rgba(45, 212, 191, 0.28)",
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
