import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { FLOAT_RADII, FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";

interface BadgeProps {
  label: string;
  tone?: "neutral" | "ocean" | "ok" | "warn" | "bad";
  testID?: string;
}

export function Badge({ label, tone = "neutral", testID }: BadgeProps) {
  const { palette, language } = useApp();
  const fontFamily = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamSemiBold : FLOAT_TYPOGRAPHY.bodySemiBoldFamily;

  const fg =
    tone === "ocean"
      ? palette.ocean
      : tone === "ok"
      ? palette.ok
      : tone === "warn"
      ? palette.warn
      : tone === "bad"
      ? palette.bad
      : palette.cardMute;

  return (
    <View testID={testID} style={[styles.badge, { backgroundColor: palette.cardSoft, borderColor: palette.cardLine }]}>
      <Text style={[styles.text, { color: fg, fontFamily }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: "flex-start",
    paddingHorizontal: FLOAT_SPACING.sm,
    paddingVertical: FLOAT_SPACING.xs,
    borderRadius: FLOAT_RADII.pill,
    borderWidth: 1,
  },
  text: {
    fontSize: 11,
    fontWeight: "600",
  },
});
