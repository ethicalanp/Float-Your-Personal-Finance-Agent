import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";
import { Badge, Card, Chip, SectionTitle } from "@/components/ui";

export function deriveMoneyWeather(budgetPctUsed: number | null): {
  condition: string;
  summary: string;
  tone: "ok" | "warn" | "bad";
} {
  if (budgetPctUsed === null) {
    return { condition: "Clear horizon", summary: "Add your monthly budget to track cash flow.", tone: "ok" };
  }
  if (budgetPctUsed <= 80) {
    return { condition: "Calm waters", summary: "Spending is comfortably within your monthly plan.", tone: "ok" };
  }
  if (budgetPctUsed <= 100) {
    return { condition: "Light chop", summary: "Approaching your planned monthly limit.", tone: "warn" };
  }
  return { condition: "High tide", summary: "Spending has exceeded this month's budget target.", tone: "bad" };
}

interface MoneyWeatherCardProps {
  budgetPctUsed: number | null;
  bestNextAction: string;
  onPressPath: () => void;
}

export function MoneyWeatherCard({ budgetPctUsed, bestNextAction, onPressPath }: MoneyWeatherCardProps) {
  const { palette, t, language } = useApp();
  const weather = deriveMoneyWeather(budgetPctUsed);
  const fontBody = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamRegular : FLOAT_TYPOGRAPHY.bodyFamily;
  const fontSemiBold = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamSemiBold : FLOAT_TYPOGRAPHY.headingFamily;

  return (
    <View style={styles.stack}>
      <Card>
        <View style={styles.headerRow}>
          <SectionTitle>{t.home.moneyWeather}</SectionTitle>
          <Badge label={weather.condition} tone={weather.tone} />
        </View>
        <Text style={[styles.body, { color: palette.ink, fontFamily: fontBody }]}>{weather.summary}</Text>
      </Card>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t.home.floatPath}: ${bestNextAction}`}
        onPress={onPressPath}
      >
        <Card>
          <SectionTitle>{t.home.floatPath}</SectionTitle>
          <View style={styles.lanes}>
            {["Plan", "Protect", "Borrow"].map((lane) => (
              <Chip key={lane} label={lane} tone="neutral" />
            ))}
          </View>
          <Text style={[styles.nextLabel, { color: palette.accent, fontFamily: fontSemiBold }]}>
            {t.home.bestNextAction}
          </Text>
          <Text style={[styles.body, { color: palette.ink, fontFamily: fontBody }]}>{bestNextAction}</Text>
        </Card>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: FLOAT_SPACING.md },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: FLOAT_SPACING.xs,
  },
  body: { fontSize: 14, lineHeight: 20 },
  lanes: { flexDirection: "row", flexWrap: "wrap", gap: FLOAT_SPACING.xs, marginVertical: FLOAT_SPACING.xs },
  nextLabel: { fontSize: 12, fontWeight: "700", marginTop: 2 },
});
