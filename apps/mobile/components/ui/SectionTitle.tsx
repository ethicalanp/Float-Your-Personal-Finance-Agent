import React from "react";
import { StyleSheet, Text } from "react-native";
import { FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";

export function SectionTitle({ children }: { children: string }) {
  const { palette, language } = useApp();
  const fontFamily = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamSemiBold : FLOAT_TYPOGRAPHY.headingFamily;
  return (
    <Text style={[styles.title, { color: palette.mute, fontFamily }]}>
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  title: {
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
});
