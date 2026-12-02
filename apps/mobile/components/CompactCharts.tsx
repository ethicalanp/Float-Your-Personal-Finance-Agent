import React from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Rect } from "react-native-svg";
import { FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import type { CategorySpending, MonthlyBreakdown } from "@float/api-client";
import { useApp } from "@/context/AppContext";
import { formatINR } from "@/lib/format";
import { Card, SectionTitle } from "@/components/ui";

export function CashFlowBarsChart({
  series,
  hideAmounts,
}: {
  series: MonthlyBreakdown[];
  hideAmounts: boolean;
}) {
  const { palette, language } = useApp();
  const fontBody = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamRegular : FLOAT_TYPOGRAPHY.bodyFamily;
  const fontSemi = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamSemiBold : FLOAT_TYPOGRAPHY.headingFamily;

  const recent = series.slice(-4);
  if (recent.length === 0) return null;
  const maxVal = Math.max(1, ...recent.flatMap((m) => [m.inflow, m.outflow]));

  return (
    <Card testID="mobile-cashflow-chart">
      <SectionTitle>Cash Flow (Inflow vs Outflow)</SectionTitle>
      <View style={styles.barsRow}>
        {recent.map((m) => {
          const inH = Math.max(4, Math.round((m.inflow / maxVal) * 64));
          const outH = Math.max(4, Math.round((m.outflow / maxVal) * 64));
          return (
            <View key={m.month} style={styles.barCol}>
              <Svg width={40} height={70} accessibilityLabel={`${m.month} inflow and outflow bars`}>
                <Rect x={4} y={68 - inH} width={14} height={inH} rx={3} fill={palette.ok} />
                <Rect x={22} y={68 - outH} width={14} height={outH} rx={3} fill={palette.bad} />
              </Svg>
              <Text style={{ color: palette.cardMute, fontSize: 11, fontFamily: fontSemi }}>{m.month.slice(5)}</Text>
              <Text style={{ color: palette.ink, fontSize: 10, fontFamily: fontBody }} numberOfLines={1}>
                {formatINR(m.net, { compact: true, hideAmount: hideAmounts })}
              </Text>
            </View>
          );
        })}
      </View>
    </Card>
  );
}

export function CategoryBreakdownBars({
  categories,
  hideAmounts,
  title = "Top Categories",
}: {
  categories: CategorySpending[];
  hideAmounts: boolean;
  title?: string;
}) {
  const { palette, language } = useApp();
  const fontBody = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamRegular : FLOAT_TYPOGRAPHY.bodyFamily;
  const fontSemi = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamSemiBold : FLOAT_TYPOGRAPHY.headingFamily;

  const top = categories.slice(0, 5);
  if (top.length === 0) return null;
  const maxAmt = Math.max(1, ...top.map((c) => c.total_amount));
  const sumAmt = Math.max(1, top.reduce((s, c) => s + c.total_amount, 0));

  return (
    <Card testID="mobile-category-chart">
      <SectionTitle>{title}</SectionTitle>
      <View style={styles.catList}>
        {top.map((cat) => {
          const widthPct = Math.max(6, Math.round((cat.total_amount / maxAmt) * 100));
          const sharePct = Math.round((cat.total_amount / sumAmt) * 100);
          return (
            <View key={cat.category} style={styles.catRow}>
              <View style={styles.catHeader}>
                <Text style={{ color: palette.ink, fontSize: 12, fontFamily: fontSemi }}>{cat.category}</Text>
                <Text style={{ color: palette.cardMute, fontSize: 12, fontFamily: fontBody }}>
                  {formatINR(cat.total_amount, { hideAmount: hideAmounts })} ({sharePct}%)
                </Text>
              </View>
              <Svg width="100%" height={8} viewBox="0 0 100 8" preserveAspectRatio="none">
                <Rect x={0} y={0} width={100} height={8} rx={4} fill={palette.cardLine} />
                <Rect x={0} y={0} width={widthPct} height={8} rx={4} fill={palette.accent} />
              </Svg>
            </View>
          );
        })}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  barsRow: { flexDirection: "row", justifyContent: "space-around", alignItems: "flex-end", paddingTop: 6 },
  barCol: { alignItems: "center", gap: 4, flex: 1 },
  catList: { gap: FLOAT_SPACING.sm },
  catRow: { gap: 4 },
  catHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
});
