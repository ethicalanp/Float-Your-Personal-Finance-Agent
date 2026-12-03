import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Rect } from "react-native-svg";
import { FLOAT_RADII, FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import type { CategorySpending, MonthlyBreakdown } from "@float/api-client";
import { useApp } from "@/context/AppContext";
import { formatINR } from "@/lib/format";
import { hapticTick } from "@/lib/haptics";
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
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const [rowWidth, setRowWidth] = useState(280);

  const recent = series.slice(-4);
  if (recent.length === 0) return null;
  const maxVal = Math.max(1, ...recent.flatMap((m) => [m.inflow, m.outflow]));
  const activeItem = activeIdx !== null ? recent[activeIdx] : null;

  const updateScrub = (locationX: number) => {
    const idx = Math.max(0, Math.min(recent.length - 1, Math.floor((locationX / Math.max(1, rowWidth)) * recent.length)));
    if (idx !== activeIdx) {
      setActiveIdx(idx);
      hapticTick();
    }
  };

  return (
    <Card testID="mobile-cashflow-chart">
      <View style={styles.catHeader}>
        <SectionTitle>Cash Flow (Inflow vs Outflow)</SectionTitle>
        {activeItem && (
          <View style={[styles.scrubPill, { backgroundColor: palette.cardSoft }]} testID="cashflow-scrub-pill">
            <Text style={{ color: palette.ink, fontSize: 11, fontFamily: fontSemi }}>
              {activeItem.month}: +{formatINR(activeItem.inflow, { compact: true, hideAmount: hideAmounts })} / -
              {formatINR(activeItem.outflow, { compact: true, hideAmount: hideAmounts })}
            </Text>
          </View>
        )}
      </View>
      <View
        style={styles.barsRow}
        onLayout={(e) => setRowWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onResponderGrant={(e) => updateScrub(e.nativeEvent.locationX)}
        onResponderMove={(e) => updateScrub(e.nativeEvent.locationX)}
      >
        {recent.map((m, idx) => {
          const inH = m.inflow > 0 ? Math.max(4, Math.round((m.inflow / maxVal) * 64)) : 0;
          const outH = m.outflow > 0 ? Math.max(4, Math.round((m.outflow / maxVal) * 64)) : 0;
          const netVal = m.net_savings ?? m.net ?? m.inflow - m.outflow;
          const selected = activeIdx === idx;
          return (
            <Pressable
              key={m.month}
              style={[styles.barCol, selected && { opacity: 1 }, activeIdx !== null && !selected && { opacity: 0.55 }]}
              onPress={() => {
                setActiveIdx(idx);
                hapticTick();
              }}
              accessibilityLabel={`${m.month} net ${formatINR(netVal, { compact: true, hideAmount: hideAmounts })}`}
            >
              <Svg width={40} height={70}>
                {inH === 0 && outH === 0 ? (
                  <Rect testID={`cashflow-zero-${m.month}`} x={4} y={67} width={32} height={1} fill={palette.cardLine} />
                ) : null}
                {inH > 0 ? (
                  <Rect testID={`cashflow-inflow-${m.month}`} x={4} y={68 - inH} width={14} height={inH} rx={3} fill={palette.ok} />
                ) : null}
                {outH > 0 ? (
                  <Rect testID={`cashflow-outflow-${m.month}`} x={22} y={68 - outH} width={14} height={outH} rx={3} fill={palette.bad} />
                ) : null}
              </Svg>
              <Text style={{ color: palette.cardMute, fontSize: 11, fontFamily: fontSemi }}>{m.month.slice(5)}</Text>
              <Text
                style={{ color: palette.ink, fontSize: 10, fontFamily: fontBody }}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.7}
              >
                {formatINR(netVal, { compact: true, hideAmount: hideAmounts })}
              </Text>
            </Pressable>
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
  const [selectedCat, setSelectedCat] = useState<string | null>(null);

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
          const isSelected = selectedCat === cat.category;
          return (
            <Pressable
              key={cat.category}
              style={styles.catRow}
              onPress={() => {
                setSelectedCat(isSelected ? null : cat.category);
                hapticTick();
              }}
              accessibilityRole="button"
            >
              <View style={styles.catHeader}>
                <Text style={{ color: isSelected ? palette.accent : palette.ink, fontSize: 12, fontFamily: fontSemi }}>
                  {cat.category}
                </Text>
                <Text style={{ color: palette.cardMute, fontSize: 12, fontFamily: fontBody }}>
                  {formatINR(cat.total_amount, { hideAmount: hideAmounts })} ({sharePct}%)
                </Text>
              </View>
              <Svg width="100%" height={8} viewBox="0 0 100 8" preserveAspectRatio="none">
                <Rect x={0} y={0} width={100} height={8} rx={4} fill={palette.cardLine} />
                <Rect x={0} y={0} width={widthPct} height={8} rx={4} fill={isSelected ? palette.ocean : palette.accent} />
              </Svg>
            </Pressable>
          );
        })}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  barsRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", paddingTop: FLOAT_SPACING.xs },
  barCol: { alignItems: "center", gap: 4, flex: 1, minHeight: 48 },
  scrubPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: FLOAT_RADII.pill },
  catList: { gap: FLOAT_SPACING.sm },
  catRow: { gap: 4, minHeight: 36, justifyContent: "center" },
  catHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
});
