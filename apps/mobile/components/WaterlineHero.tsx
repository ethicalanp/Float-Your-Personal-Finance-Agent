import React, { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Pressable, StyleSheet, Text, View } from "react-native";
import { FLOAT_RADII, FLOAT_SPACING } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";
import { formatINR } from "@/lib/format";

interface WaterlineHeroProps {
  score: number | null;
  netWorthInr: number | null;
  hasData: boolean;
  onPressDetails: () => void;
  onPressFirstStep: () => void;
}

export function WaterlineHero({
  score,
  netWorthInr,
  hasData,
  onPressDetails,
  onPressFirstStep,
}: WaterlineHeroProps) {
  const { palette, hideAmounts, toggleHideAmounts, t } = useApp();
  const [reduceMotion, setReduceMotion] = useState(false);
  const [waveAnim] = useState(() => new Animated.Value(0));

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion).catch(() => {});
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduceMotion);
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (reduceMotion) {
      waveAnim.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(waveAnim, {
          toValue: 1,
          duration: 3200,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(waveAnim, {
          toValue: 0,
          duration: 3200,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [reduceMotion, waveAnim]);

  const fillPct = score !== null ? Math.min(88, Math.max(22, score)) : 30;
  const translateY = reduceMotion
    ? 0
    : waveAnim.interpolate({ inputRange: [0, 1], outputRange: [0, -6] });

  return (
    <View
      testID="waterline-hero"
      style={[styles.card, { backgroundColor: palette.card, borderColor: palette.cardLine }]}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          styles.waterLayer,
          {
            height: `${fillPct}%`,
            backgroundColor: palette.waterSurface,
            transform: [{ translateY }],
          },
        ]}
      />
      <View style={styles.topRow}>
        <Text style={[styles.kicker, { color: palette.cardMute }]}>{t.home.waterlineTitle}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={hideAmounts ? t.home.privacyShow : t.home.privacyHide}
          testID="privacy-veil-toggle"
          onPress={toggleHideAmounts}
          style={[styles.veilBtn, { backgroundColor: palette.cardSoft }]}
        >
          <Text style={[styles.veilText, { color: palette.ink }]}>
            {hideAmounts ? t.home.privacyShow : t.home.privacyHide}
          </Text>
        </Pressable>
      </View>

      {!hasData ? (
        <View style={styles.emptyWrap}>
          <Text style={[styles.emptyTitle, { color: palette.ink }]}>{t.home.emptyWaterline}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.home.firstStepCta}
            onPress={onPressFirstStep}
            style={[styles.ctaBtn, { backgroundColor: palette.accent }]}
          >
            <Text style={styles.ctaText}>{t.home.firstStepCta}</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <View style={styles.metricsRow}>
            <View style={styles.metricCol}>
              <Text style={[styles.label, { color: palette.cardMute }]}>{t.home.healthScore}</Text>
              <Text style={[styles.bigNumber, { color: palette.ink }]} testID="hero-health-score">
                {score !== null ? `${score}/100` : "—"}
              </Text>
            </View>
            <View style={styles.metricCol}>
              <Text style={[styles.label, { color: palette.cardMute }]}>{t.home.netWorth}</Text>
              <Text style={[styles.bigNumber, { color: palette.ink }]} testID="hero-net-worth">
                {formatINR(netWorthInr, { compact: true, hideAmount: hideAmounts })}
              </Text>
            </View>
          </View>

          <View style={styles.buoyRow}>
            {[25, 50, 75, 100].map((m) => {
              const reached = score !== null && score >= m;
              return (
                <View key={m} style={styles.buoyItem}>
                  <View
                    style={[
                      styles.buoyDot,
                      {
                        backgroundColor: reached ? palette.accent : palette.cardSoft,
                        borderColor: reached ? palette.accent : palette.line,
                      },
                    ]}
                  />
                  <Text style={[styles.buoyLabel, { color: palette.cardMute }]}>{m}</Text>
                </View>
              );
            })}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="View waterline details"
              onPress={onPressDetails}
              style={styles.detailLink}
            >
              <Text style={[styles.detailText, { color: palette.agent }]}>Details</Text>
            </Pressable>
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: FLOAT_RADII.lg,
    borderWidth: 1,
    padding: FLOAT_SPACING.lg,
    overflow: "hidden",
    position: "relative",
  },
  waterLayer: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  kicker: { fontSize: 12, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.6 },
  veilBtn: {
    minHeight: FLOAT_SPACING.minTouchTarget,
    paddingHorizontal: 12,
    justifyContent: "center",
    borderRadius: FLOAT_RADII.pill,
  },
  veilText: { fontSize: 12, fontWeight: "600" },
  metricsRow: { flexDirection: "row", gap: 16, marginBottom: 16 },
  metricCol: { flex: 1 },
  label: { fontSize: 12, marginBottom: 4 },
  bigNumber: { fontSize: 26, fontWeight: "700", fontVariant: ["tabular-nums"] },
  buoyRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  buoyItem: { flexDirection: "row", alignItems: "center", gap: 4 },
  buoyDot: { width: 10, height: 10, borderRadius: 5, borderWidth: 1 },
  buoyLabel: { fontSize: 11, fontVariant: ["tabular-nums"] },
  detailLink: { marginLeft: "auto", minHeight: FLOAT_SPACING.minTouchTarget, justifyContent: "center" },
  detailText: { fontSize: 13, fontWeight: "600" },
  emptyWrap: { gap: 12, paddingVertical: 8 },
  emptyTitle: { fontSize: 15, fontWeight: "500" },
  ctaBtn: {
    minHeight: FLOAT_SPACING.minTouchTarget,
    paddingHorizontal: 18,
    borderRadius: FLOAT_RADII.md,
    justifyContent: "center",
    alignSelf: "flex-start",
  },
  ctaText: { color: "#ffffff", fontWeight: "600", fontSize: 14 },
});
