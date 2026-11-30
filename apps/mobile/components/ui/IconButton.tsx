import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { FLOAT_SPACING } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";

interface IconButtonProps {
  icon: React.ReactNode;
  accessibilityLabel: string;
  onPress: () => void;
  badgeCount?: number;
  testID?: string;
}

export function IconButton({
  icon,
  accessibilityLabel,
  onPress,
  badgeCount = 0,
  testID,
}: IconButtonProps) {
  const { palette } = useApp();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      onPress={onPress}
      style={[styles.btn, { backgroundColor: palette.card, borderColor: palette.cardLine }]}
    >
      {icon}
      {badgeCount > 0 ? (
        <View style={[styles.badge, { backgroundColor: palette.accent }]}>
          <Text style={[styles.badgeText, { color: palette.accentInk }]}>
            {badgeCount > 9 ? "9+" : String(badgeCount)}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    minWidth: FLOAT_SPACING.minTouchTarget,
    minHeight: FLOAT_SPACING.minTouchTarget,
    borderRadius: 24,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: FLOAT_SPACING.sm,
  },
  badge: {
    position: "absolute",
    top: 4,
    right: 4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
    justifyContent: "center",
    alignItems: "center",
  },
  badgeText: {
    fontSize: 10,
    fontWeight: "700",
  },
});
