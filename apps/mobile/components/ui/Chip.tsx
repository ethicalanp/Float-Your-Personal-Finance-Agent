import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { FLOAT_RADII, FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";

interface ChipProps {
  label: string;
  tone?: "neutral" | "ocean" | "accent";
  active?: boolean;
  onPress?: () => void;
  testID?: string;
}

export function Chip({ label, tone = "neutral", active = false, onPress, testID }: ChipProps) {
  const { palette, language } = useApp();
  const fontFamily = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamSemiBold : FLOAT_TYPOGRAPHY.bodySemiBoldFamily;

  const bg = active
    ? palette.accent
    : tone === "ocean"
    ? palette.oceanSoft
    : tone === "accent"
    ? palette.soft
    : palette.cardSoft;
  const fg = active ? palette.accentInk : tone === "ocean" ? palette.ocean : palette.ink;

  if (onPress) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
        testID={testID}
        onPress={onPress}
        style={[styles.interactive, { backgroundColor: bg, borderColor: active ? palette.accent : palette.cardLine }]}
      >
        <Text style={[styles.text, { color: fg, fontFamily }]}>{label}</Text>
      </Pressable>
    );
  }

  return (
    <View testID={testID} style={[styles.static, { backgroundColor: bg, borderColor: palette.cardLine }]}>
      <Text style={[styles.text, { color: fg, fontFamily }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  interactive: {
    minHeight: FLOAT_SPACING.minTouchTarget,
    paddingHorizontal: FLOAT_SPACING.lg,
    borderRadius: FLOAT_RADII.pill,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  static: {
    paddingHorizontal: FLOAT_SPACING.sm,
    paddingVertical: FLOAT_SPACING.xs,
    borderRadius: FLOAT_RADII.pill,
    borderWidth: 1,
    alignSelf: "flex-start",
  },
  text: {
    fontSize: 12,
    fontWeight: "600",
  },
});
