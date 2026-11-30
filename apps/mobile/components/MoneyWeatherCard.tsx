import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Check, Cloud, CloudLightning, Compass, Lock, Sun } from "lucide-react-native";
import { FLOAT_RADII, FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";
import { Badge, Button, Card, SectionTitle } from "@/components/ui";

export type WeatherState = "empty" | "calm" | "choppy" | "stormy";

export function deriveMoneyWeather(budgetPctUsed: number | null): {
  state: WeatherState;
  condition: string;
  summary: string;
  tone: "ok" | "warn" | "bad" | "ocean";
} {
  if (budgetPctUsed === null) {
    return {
      state: "empty",
      condition: "Clear horizon",
      summary: "Set a monthly budget to see your money weather.",
      tone: "ocean",
    };
  }
  if (budgetPctUsed <= 80) {
    return {
      state: "calm",
      condition: "Calm",
      summary: "Spending is comfortably within your monthly plan.",
      tone: "ok",
    };
  }
  if (budgetPctUsed <= 100) {
    return {
      state: "choppy",
      condition: "Choppy",
      summary: "Approaching your planned monthly limit.",
      tone: "warn",
    };
  }
  return {
    state: "stormy",
    condition: "Stormy",
    summary: "Spending has exceeded this month's budget target.",
    tone: "bad",
  };
}

export type PathNodeStatus = "done" | "current" | "locked";

export interface FloatPathNode {
  key: "protect" | "plan" | "borrow";
  label: string;
  detail: string;
  status: PathNodeStatus;
}

export function deriveFloatPathNodes(opts: {
  hasBudget: boolean;
  hasScore: boolean;
  borrowReady: boolean;
}): FloatPathNode[] {
  const protectStatus: PathNodeStatus = opts.hasBudget || opts.hasScore ? "done" : "current";
  const planStatus: PathNodeStatus =
    protectStatus === "done" ? (opts.hasBudget && opts.hasScore ? "done" : "current") : "locked";
  const borrowStatus: PathNodeStatus =
    planStatus === "done" ? (opts.borrowReady ? "done" : "current") : "locked";

  return [
    {
      key: "protect",
      label: "Protect",
      detail: "Scam guardrails & 1930 readiness",
      status: protectStatus,
    },
    {
      key: "plan",
      label: "Plan",
      detail: "Monthly budget & recurring bills",
      status: planStatus,
    },
    {
      key: "borrow",
      label: "Borrow-ready",
      detail: "Indicative credit readiness",
      status: borrowStatus,
    },
  ];
}

interface MoneyWeatherCardProps {
  budgetPctUsed: number | null;
  hasScore?: boolean;
  borrowReady?: boolean;
  bestNextAction: string;
  onPressPath: () => void;
}

export function MoneyWeatherCard({
  budgetPctUsed,
  hasScore = false,
  borrowReady = false,
  bestNextAction,
  onPressPath,
}: MoneyWeatherCardProps) {
  const { palette, t, language } = useApp();
  const weather = deriveMoneyWeather(budgetPctUsed);
  const nodes = deriveFloatPathNodes({
    hasBudget: budgetPctUsed !== null,
    hasScore,
    borrowReady,
  });

  const fontBody = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamRegular : FLOAT_TYPOGRAPHY.bodyFamily;
  const fontSemiBold = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamSemiBold : FLOAT_TYPOGRAPHY.headingFamily;

  const weatherColor =
    weather.state === "stormy"
      ? palette.bad
      : weather.state === "choppy"
      ? palette.warn
      : weather.state === "calm"
      ? palette.ok
      : palette.ocean;

  const WeatherIcon =
    weather.state === "stormy" ? CloudLightning : weather.state === "choppy" ? Cloud : Sun;

  return (
    <View style={styles.stack}>
      <Card testID={`money-weather-${weather.state}`}>
        <View style={styles.headerRow}>
          <SectionTitle>{t.home.moneyWeather}</SectionTitle>
          <Badge label={weather.condition} tone={weather.tone} />
        </View>
        <View style={styles.weatherRow}>
          <View style={[styles.weatherIconBox, { backgroundColor: palette.cardSoft }]}>
            <WeatherIcon size={20} color={weatherColor} strokeWidth={2} />
          </View>
          <Text style={[styles.weatherSummary, { color: palette.ink, fontFamily: fontBody }]} numberOfLines={2}>
            {weather.summary}
          </Text>
        </View>
      </Card>

      <Card testID="float-path-card">
        <SectionTitle>{t.home.floatPath}</SectionTitle>
        <View style={styles.stepper}>
          {nodes.map((node, index) => {
            const isDone = node.status === "done";
            const isCurrent = node.status === "current";
            const nodeBg = isDone
              ? palette.ok
              : isCurrent
              ? palette.accent
              : palette.cardSoft;
            const nodeColor = isDone || isCurrent ? palette.accentInk : palette.cardMute;
            const NodeIcon = isDone ? Check : isCurrent ? Compass : Lock;
            return (
              <View key={node.key} style={styles.stepRow} testID={`float-path-${node.key}-${node.status}`}>
                <View style={styles.railCol}>
                  <View style={[styles.nodeCircle, { backgroundColor: nodeBg }]}>
                    <NodeIcon size={14} color={nodeColor} strokeWidth={2.4} />
                  </View>
                  {index < nodes.length - 1 && (
                    <View
                      style={[
                        styles.connector,
                        { backgroundColor: isDone ? palette.ok : palette.cardLine },
                      ]}
                    />
                  )}
                </View>
                <View style={styles.stepCopy}>
                  <Text
                    style={[
                      styles.stepTitle,
                      {
                        color: node.status === "locked" ? palette.cardMute : palette.ink,
                        fontFamily: fontSemiBold,
                      },
                    ]}
                  >
                    {node.label}
                  </Text>
                  <Text style={[styles.stepDetail, { color: palette.cardMute, fontFamily: fontBody }]}>
                    {node.detail}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
        <Button label={bestNextAction} onPress={onPressPath} testID="float-path-cta" />
      </Card>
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
  weatherRow: { flexDirection: "row", alignItems: "center", gap: FLOAT_SPACING.md },
  weatherIconBox: {
    width: 40,
    height: 40,
    borderRadius: FLOAT_RADII.md,
    justifyContent: "center",
    alignItems: "center",
  },
  weatherSummary: { flex: 1, fontSize: 14, lineHeight: 20 },
  stepper: { gap: 2, marginVertical: FLOAT_SPACING.xs },
  stepRow: { flexDirection: "row", gap: FLOAT_SPACING.md, minHeight: 44 },
  railCol: { alignItems: "center", width: 28 },
  nodeCircle: {
    width: 28,
    height: 28,
    borderRadius: FLOAT_RADII.pill,
    justifyContent: "center",
    alignItems: "center",
  },
  connector: { width: 2, flex: 1, minHeight: 14, marginVertical: 2 },
  stepCopy: { flex: 1, paddingBottom: FLOAT_SPACING.sm, gap: 2 },
  stepTitle: { fontSize: 14, fontWeight: "700" },
  stepDetail: { fontSize: 12, lineHeight: 16 },
});
