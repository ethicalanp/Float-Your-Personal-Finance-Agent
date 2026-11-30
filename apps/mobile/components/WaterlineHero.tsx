import React, { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Pressable, StyleSheet, Text, View } from "react-native";
import { Eye, EyeOff } from "lucide-react-native";
import { FLOAT_RADII, FLOAT_SHADOWS, FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";
import { formatINR } from "@/lib/format";
import { Button } from "./ui/Button";

interface WaterlineHeroProps {
  score: number | null;
  netWorthInr: number | null;
  hasData: boolean;
  onPressDetails: () => void;
  onPressFirstStep: () => void;
}

const MILESTONE_BUOYS = [
  { key: "25", pct: 25, label: "25" },
  { key: "50", pct: 50, label: "50" },
  { key: "75", pct: 75, label: "75" },
];

export function WaterlineHero({
  score,
  netWorthInr,
  hasData,
  onPressDetails,
  onPressFirstStep,
}: WaterlineHeroProps) {
  const { palette, hideAmounts, toggleHideAmounts, t, language } = useApp();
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

  const bodyFont = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamSemiBold : FLOAT_TYPOGRAPHY.headingFamily;
  const titleFont = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamBold : FLOAT_TYPOGRAPHY.displayFamily;

  return (
    <View
      testID="waterline-hero"
      style={[
        styles.card,
        FLOAT_SHADOWS.sm,
        { backgroundColor: palette.card, borderColor: palette.cardLine },
      ]}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          styles.waterLayer,
          {
            height: `${fillPct}%`,
            backgroundColor: palette.waterSurface,
            borderTopColor: palette.waterDeep,
            transform: [{ translateY }],
          },
        ]}
      >
        <View style={styles.buoyRow}>
          {MILESTONE_BUOYS.map((b) => {
            const reached = score !== null && score >= b.pct;
            return (
              <View
                key={b.key}
                testID={`milestone-buoy-${b.key}`}
                style={[
                  styles.buoyDot,
                  {
                    backgroundColor: reached ? palette.accent : palette.card,
                    borderColor: reached ? palette.accent : palette.ocean,
                  },
                ]}
              >
                <Text style={[styles.buoyLabel, { color: reached ? palette.accentInk : palette.ocean }]}>
                  {b.label}
                </Text>
              </View>
            );
          })}
        </View>
      </Animated.View>

      <View style={styles.topRow}>
        <Text style={[styles.kicker, { color: palette.cardMute, fontFamily: bodyFont }]}>
          {t.home.waterlineTitle}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={hideAmounts ? t.home.privacyShow : t.home.privacyHide}
          testID="privacy-veil-toggle"
          onPress={toggleHideAmounts}
          style={[styles.veilBtn, { backgroundColor: palette.cardSoft, borderColor: palette.cardLine }]}
        >
          {hideAmounts ? <Eye size={14} color={palette.ink} /> : <EyeOff size={14} color={palette.ink} />}
          <Text style={[styles.veilText, { color: palette.ink, fontFamily: bodyFont }]}>
            {hideAmounts ? t.home.privacyShow : t.home.privacyHide}
          </Text>
        </Pressable>
      </View>

      {!hasData ? (
        <View style={styles.emptyWrap}>
          <Text style={[styles.emptyTitle, { color: palette.ink, fontFamily: titleFont }]}>
            {t.home.emptyWaterline}
          </Text>
          <Button label={t.home.firstStepCta} onPress={onPressFirstStep} />
        </View>
      ) : (
        <Pressable accessibilityRole="button" onPress={onPressDetails} style={styles.metricsWrap}>
          <View style={styles.metricBlock}>
            <Text style={[styles.metricLabel, { color: palette.cardMute, fontFamily: bodyFont }]}>
              {t.home.healthScore}
            </Text>
            <Text style={[styles.scoreVal, { color: palette.ink, fontFamily: titleFont }]}>
              {score !== null ? `${score} / 100` : "—"}
            </Text>
          </View>
          <View style={styles.metricBlock}>
            <Text style={[styles.metricLabel, { color: palette.cardMute, fontFamily: bodyFont }]}>
              {t.home.netWorth}
            </Text>
            <Text testID="hero-net-worth" style={[styles.nwVal, { color: palette.ocean, fontFamily: titleFont }]}>
              {netWorthInr !== null ? formatINR(netWorthInr, { hideAmount: hideAmounts, compact: true }) : "—"}
            </Text>
          </View>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: FLOAT_RADII.lg,
    borderWidth: 1,
    padding: FLOAT_SPACING.lg,
    minHeight: 192,
    overflow: "hidden",
    justifyContent: "space-between",
  },
  waterLayer: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: FLOAT_RADII.md,
    borderTopRightRadius: FLOAT_RADII.md,
    borderTopWidth: 1.5,
  },
  buoyRow: {
    flexDirection: "row",
    justifyContent: "space-around",
    paddingHorizontal: FLOAT_SPACING.lg,
    marginTop: -12,
  },
  buoyDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    justifyContent: "center",
    alignItems: "center",
  },
  buoyLabel: {
    fontSize: 9,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  topRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: FLOAT_SPACING.sm,
  },
  kicker: {
    flex: 1,
    flexShrink: 1,
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  veilBtn: {
    minHeight: FLOAT_SPACING.minTouchTarget,
    paddingHorizontal: FLOAT_SPACING.md,
    borderRadius: FLOAT_RADII.pill,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexShrink: 0,
  },
  veilText: { fontSize: 12, fontWeight: "600" },
  emptyWrap: {
    marginTop: FLOAT_SPACING.lg,
    gap: FLOAT_SPACING.md,
  },
  emptyTitle: { fontSize: 16, fontWeight: "700", lineHeight: 22 },
  metricsWrap: {
    marginTop: FLOAT_SPACING.lg,
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: FLOAT_SPACING.md,
    minHeight: FLOAT_SPACING.minTouchTarget,
  },
  metricBlock: {
    gap: 2,
    minWidth: 120,
  },
  metricLabel: { fontSize: 12 },
  scoreVal: { fontSize: 28, fontWeight: "800", fontVariant: ["tabular-nums"] },
  nwVal: { fontSize: 22, fontWeight: "700", fontVariant: ["tabular-nums"] },
});
