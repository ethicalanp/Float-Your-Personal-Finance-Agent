import React, { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import Svg, { Defs, LinearGradient as SvgLinearGradient, Path, Rect, Stop } from "react-native-svg";
import { Eye, EyeOff } from "lucide-react-native";
import { FLOAT_RADII, FLOAT_SHADOWS, FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";
import { formatINR } from "@/lib/format";
import { AnimatedNumber } from "@/lib/motion";
import { FloatMascot } from "@/components/FloatMascot";
import { Button } from "@/components/ui";

const MILESTONE_BUOYS = [
  { key: "25", label: "25", pct: 25 },
  { key: "50", label: "50", pct: 50 },
  { key: "75", label: "75", pct: 75 },
];

const NET_WORTH_MILESTONES_INR = [100_000, 500_000, 1_000_000, 2_500_000, 5_000_000, 10_000_000];

export function deriveWaterlineLevel(
  score: number | null,
  netWorthInr: number | null,
  hasData: boolean,
): { levelPct: number; milestoneLabel: string | null } {
  if (!hasData) {
    return { levelPct: 18, milestoneLabel: null };
  }
  if (score !== null && score !== undefined) {
    return { levelPct: Math.max(18, Math.min(88, score)), milestoneLabel: null };
  }
  const nw = Math.max(0, netWorthInr ?? 0);
  const next = NET_WORTH_MILESTONES_INR.find((m) => nw < m) ?? NET_WORTH_MILESTONES_INR[NET_WORTH_MILESTONES_INR.length - 1];
  const prevIdx = NET_WORTH_MILESTONES_INR.indexOf(next) - 1;
  const prev = prevIdx >= 0 ? NET_WORTH_MILESTONES_INR[prevIdx] : 0;
  const ratio = next > prev ? (nw - prev) / (next - prev) : 1;
  const levelPct = Math.max(20, Math.min(86, Math.round(20 + ratio * 66)));
  return { levelPct, milestoneLabel: `Next milestone: ${formatINR(next, { compact: true })}` };
}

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
  const { palette, t, hideAmounts, toggleHideAmounts, language, reduceMotion, isAppActive } = useApp();
  const wave1X = useSharedValue(0);
  const wave2X = useSharedValue(0);
  const mascotBob = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion || !isAppActive) {
      cancelAnimation(wave1X);
      cancelAnimation(wave2X);
      cancelAnimation(mascotBob);
      wave1X.value = 0;
      wave2X.value = 0;
      mascotBob.value = 0;
      return;
    }
    wave1X.value = withRepeat(withTiming(-64, { duration: 4800, easing: Easing.linear }), -1, true);
    wave2X.value = withRepeat(withTiming(48, { duration: 6400, easing: Easing.linear }), -1, true);
    mascotBob.value = withRepeat(
      withTiming(-4, { duration: 1800, easing: Easing.inOut(Easing.ease) }),
      -1,
      true,
    );
    return () => {
      cancelAnimation(wave1X);
      cancelAnimation(wave2X);
      cancelAnimation(mascotBob);
    };
  }, [reduceMotion, isAppActive, wave1X, wave2X, mascotBob]);

  const wave1Style = useAnimatedStyle(() => ({
    transform: [{ translateX: wave1X.value }],
  }));
  const wave2Style = useAnimatedStyle(() => ({
    transform: [{ translateX: wave2X.value }],
  }));
  const mascotStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: mascotBob.value }],
  }));

  const { levelPct, milestoneLabel } = deriveWaterlineLevel(score, netWorthInr, hasData);
  const titleFont = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamBold : FLOAT_TYPOGRAPHY.displayFamily;
  const bodyFont = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamRegular : FLOAT_TYPOGRAPHY.bodyFamily;

  return (
    <View
      testID="waterline-hero"
      style={[
        styles.card,
        FLOAT_SHADOWS.md,
        { backgroundColor: palette.card, borderColor: palette.cardLine },
      ]}
    >
      {/* Sea gradient backdrop */}
      <View pointerEvents="none" style={styles.seaBackdrop}>
        <Svg width="100%" height="100%" preserveAspectRatio="none">
          <Defs>
            <SvgLinearGradient id="seaGrad" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor={palette.card} stopOpacity="1" />
              <Stop offset="55%" stopColor={palette.oceanSoft} stopOpacity="0.65" />
              <Stop offset="100%" stopColor={palette.oceanSoft} stopOpacity="1" />
            </SvgLinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#seaGrad)" />
        </Svg>
      </View>

      {/* Water level + two Reanimated SVG wave layers */}
      <View pointerEvents="none" style={[styles.waterWrap, { height: `${levelPct}%` }]}>
        <Animated.View style={[styles.waveLayer, wave1Style]}>
          <Svg width="440" height="24" viewBox="0 0 440 24" preserveAspectRatio="none">
            <Path
              d="M0 12 Q 27.5 2 55 12 T 110 12 T 165 12 T 220 12 T 275 12 T 330 12 T 385 12 T 440 12 V 24 H 0 Z"
              fill={palette.ocean}
              fillOpacity={0.22}
            />
          </Svg>
        </Animated.View>
        <Animated.View style={[styles.waveLayerBack, wave2Style]}>
          <Svg width="440" height="24" viewBox="0 0 440 24" preserveAspectRatio="none">
            <Path
              d="M0 14 Q 27.5 22 55 14 T 110 14 T 165 14 T 220 14 T 275 14 T 330 14 T 385 14 T 440 14 V 24 H 0 Z"
              fill={palette.ocean}
              fillOpacity={0.32}
            />
          </Svg>
        </Animated.View>
        <View style={[styles.waterFill, { backgroundColor: palette.oceanSoft }]} />

        {/* Milestone buoys + bobbing buoy mascot at the current water surface */}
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
          <Animated.View testID="waterline-mascot-buoy" style={[styles.mascotBuoy, mascotStyle]}>
            <FloatMascot state={hasData ? "happy" : "idle"} size="sm" />
          </Animated.View>
        </View>
      </View>

      {/* Top bar with kicker + privacy veil toggle */}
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
        <View style={styles.emptyWrap} testID="waterline-empty">
          <Text style={[styles.emptyTitle, { color: palette.ink, fontFamily: titleFont }]}>
            {t.home.emptyWaterline}
          </Text>
          <Button label="Upload a statement to set your waterline" onPress={onPressFirstStep} />
        </View>
      ) : (
        <Pressable accessibilityRole="button" onPress={onPressDetails} style={styles.metricsWrap}>
          <View style={styles.metricBlock}>
            <Text style={[styles.metricLabel, { color: palette.cardMute, fontFamily: bodyFont }]}>
              {t.home.netWorth}
            </Text>
            {netWorthInr !== null ? (
              <AnimatedNumber
                value={netWorthInr}
                formatter={(n) => formatINR(n, { hideAmount: hideAmounts, compact: true })}
                style={[styles.nwVal, { color: palette.ocean, fontFamily: titleFont }]}
                testID="hero-net-worth"
              />
            ) : (
              <Text testID="hero-net-worth" style={[styles.nwVal, { color: palette.ocean, fontFamily: titleFont }]}>
                —
              </Text>
            )}
          </View>
          <View style={styles.metricBlock}>
            <Text style={[styles.metricLabel, { color: palette.cardMute, fontFamily: bodyFont }]}>
              {t.home.healthScore}
            </Text>
            {score !== null ? (
              <AnimatedNumber
                value={score}
                formatter={(n) => `${Math.round(n)} / 100`}
                style={[styles.scoreVal, { color: palette.ink, fontFamily: titleFont }]}
                testID="hero-health-score"
              />
            ) : (
              <Text testID="hero-health-score" style={[styles.scoreVal, { color: palette.ink, fontFamily: titleFont }]}>
                —
              </Text>
            )}
            {milestoneLabel && (
              <Text style={[styles.milestoneText, { color: palette.cardMute, fontFamily: bodyFont }]}>
                {milestoneLabel}
              </Text>
            )}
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
    overflow: "hidden",
    minHeight: 204,
    justifyContent: "space-between",
    position: "relative",
  },
  seaBackdrop: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  waterWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    overflow: "hidden",
  },
  waveLayer: {
    position: "absolute",
    top: 0,
    left: -20,
    right: -60,
    height: 24,
  },
  waveLayerBack: {
    position: "absolute",
    top: 2,
    left: -60,
    right: -20,
    height: 24,
  },
  waterFill: {
    position: "absolute",
    top: 20,
    left: 0,
    right: 0,
    bottom: 0,
  },
  buoyRow: {
    position: "absolute",
    top: 6,
    left: FLOAT_SPACING.lg,
    right: FLOAT_SPACING.lg,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  buoyDot: {
    minWidth: 26,
    height: 20,
    borderRadius: FLOAT_RADII.pill,
    borderWidth: 1.5,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 6,
  },
  buoyLabel: { fontSize: 10, fontWeight: "700", fontVariant: ["tabular-nums"] },
  mascotBuoy: {
    justifyContent: "center",
    alignItems: "center",
  },
  topRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: FLOAT_SPACING.sm,
  },
  kicker: { fontSize: 12, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.6 },
  veilBtn: {
    minHeight: FLOAT_SPACING.minTouchTarget,
    paddingHorizontal: FLOAT_SPACING.md,
    borderRadius: FLOAT_RADII.pill,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: FLOAT_SPACING.xs,
  },
  veilText: { fontSize: 12, fontWeight: "600" },
  emptyWrap: { gap: FLOAT_SPACING.md, marginTop: FLOAT_SPACING.md, paddingBottom: 40 },
  emptyTitle: { fontSize: 18, fontWeight: "700", lineHeight: 24 },
  metricsWrap: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    flexWrap: "wrap",
    gap: FLOAT_SPACING.md,
    marginTop: FLOAT_SPACING.md,
    paddingBottom: FLOAT_SPACING.lg,
  },
  metricBlock: { gap: 4, flexShrink: 1 },
  metricLabel: { fontSize: 12, fontWeight: "600" },
  scoreVal: { fontSize: 24, fontWeight: "700", fontVariant: ["tabular-nums"] },
  nwVal: { fontSize: 30, fontWeight: "700", fontVariant: ["tabular-nums"] },
  milestoneText: { fontSize: 11, fontWeight: "600", fontVariant: ["tabular-nums"] },
});
