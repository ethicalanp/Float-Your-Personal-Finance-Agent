import React from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { FLOAT_RADII, FLOAT_SHADOWS, FLOAT_SPACING } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";

interface CardProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function Card({ children, style, testID }: CardProps) {
  const { palette } = useApp();
  return (
    <View
      testID={testID}
      style={[
        styles.card,
        FLOAT_SHADOWS.sm,
        { backgroundColor: palette.card, borderColor: palette.cardLine },
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: FLOAT_RADII.md,
    borderWidth: 1,
    padding: FLOAT_SPACING.lg,
    gap: FLOAT_SPACING.sm,
  },
});
