import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";
import { FloatMascot, type MascotState } from "@/components/FloatMascot";
import { Card } from "./Card";
import { Button } from "./Button";

interface EmptyStateProps {
  title: string;
  body: string;
  mascotState?: MascotState;
  actionLabel?: string;
  onAction?: () => void;
  testID?: string;
}

export function EmptyState({
  title,
  body,
  mascotState = "idle",
  actionLabel,
  onAction,
  testID,
}: EmptyStateProps) {
  const { palette, language } = useApp();
  const titleFont = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamBold : FLOAT_TYPOGRAPHY.headingFamily;
  const bodyFont = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamRegular : FLOAT_TYPOGRAPHY.bodyFamily;

  return (
    <Card testID={testID} style={styles.wrap}>
      <View style={styles.mascotWrap}>
        <FloatMascot state={mascotState} size="lg" />
      </View>
      <Text style={[styles.title, { color: palette.cardInk, fontFamily: titleFont }]}>{title}</Text>
      <Text style={[styles.body, { color: palette.cardMute, fontFamily: bodyFont }]}>{body}</Text>
      {actionLabel && onAction ? <Button label={actionLabel} onPress={onAction} /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: "center",
    paddingVertical: FLOAT_SPACING.xl,
    gap: FLOAT_SPACING.md,
  },
  mascotWrap: {
    marginBottom: FLOAT_SPACING.xs,
  },
  title: {
    fontSize: 16,
    fontWeight: "700",
    textAlign: "center",
  },
  body: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: "center",
  },
});
