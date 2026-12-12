import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useApp } from "@/context/AppContext";
import { FLOAT_RADII, FLOAT_SPACING } from "@float/ui-tokens";

export function OfflineBanner() {
  const { isOffline, palette, t } = useApp();
  if (!isOffline) return null;

  return (
    <View
      testID="offline-banner"
      accessibilityRole="alert"
      style={[styles.banner, { backgroundColor: palette.soft, borderColor: palette.warn }]}
    >
      <Text style={[styles.text, { color: palette.warn }]}>{t.auth.offlineBanner}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    marginHorizontal: FLOAT_SPACING.lg,
    marginTop: FLOAT_SPACING.sm,
    padding: FLOAT_SPACING.md,
    borderRadius: FLOAT_RADII.sm,
    borderWidth: 1,
  },
  text: { fontSize: 13, fontWeight: "600" },
});
