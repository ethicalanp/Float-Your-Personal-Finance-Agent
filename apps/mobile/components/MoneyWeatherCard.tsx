import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { FLOAT_RADII, FLOAT_SPACING } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";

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
  const { palette, t } = useApp();
  const weather = deriveMoneyWeather(budgetPctUsed);
  const badgeColor = weather.tone === "ok" ? palette.ok : weather.tone === "warn" ? palette.warn : palette.bad;

  return (
    <View style={styles.stack}>
      <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.cardLine }]}>
        <View style={styles.headerRow}>
          <Text style={[styles.title, { color: palette.cardMute }]}>{t.home.moneyWeather}</Text>
          <Text style={[styles.badge, { color: badgeColor }]}>{weather.condition}</Text>
        </View>
        <Text style={[styles.body, { color: palette.ink }]}>{weather.summary}</Text>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t.home.floatPath}: ${bestNextAction}`}
        onPress={onPressPath}
        style={[styles.card, { backgroundColor: palette.card, borderColor: palette.cardLine }]}
      >
        <Text style={[styles.title, { color: palette.cardMute }]}>{t.home.floatPath}</Text>
        <View style={styles.lanes}>
          {["Plan", "Protect", "Borrow"].map((lane) => (
            <View key={lane} style={[styles.laneChip, { backgroundColor: palette.cardSoft }]}>
              <Text style={[styles.laneText, { color: palette.ink }]}>{lane}</Text>
            </View>
          ))}
        </View>
        <Text style={[styles.nextLabel, { color: palette.accent }]}>{t.home.bestNextAction}</Text>
        <Text style={[styles.body, { color: palette.ink }]}>{bestNextAction}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: FLOAT_SPACING.md },
  card: {
    borderRadius: FLOAT_RADII.md,
    borderWidth: 1,
    padding: FLOAT_SPACING.lg,
    gap: 6,
  },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { fontSize: 12, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.5 },
  badge: { fontSize: 13, fontWeight: "700" },
  body: { fontSize: 14, lineHeight: 20 },
  lanes: { flexDirection: "row", gap: 8, marginVertical: 4 },
  laneChip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: FLOAT_RADII.pill },
  laneText: { fontSize: 12, fontWeight: "600" },
  nextLabel: { fontSize: 12, fontWeight: "700", marginTop: 2 },
});
