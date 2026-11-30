import React, { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { FLOAT_RADII, FLOAT_SPACING } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";
import { FloatMascot } from "@/components/FloatMascot";

export default function OnboardingScreen() {
  const router = useRouter();
  const { palette, t, completeOnboarding } = useApp();
  const [step, setStep] = useState(0); // 0..2 slides, 3 = permission primer

  const isPrimer = step === 3;
  const slide = t.onboarding.slides[Math.min(step, 2)];

  async function finish() {
    await completeOnboarding();
    router.replace("/login");
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]}>
      <View style={styles.topBar}>
        <Text style={[styles.stepText, { color: palette.mute }]}>
          {step + 1} / 4
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.onboarding.skip}
          testID="onboarding-skip"
          onPress={finish}
          style={styles.skipBtn}
        >
          <Text style={[styles.skipText, { color: palette.accent }]}>{t.onboarding.skip}</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        <FloatMascot state={isPrimer ? "happy" : "idle"} size="lg" />

        {!isPrimer ? (
          <View style={styles.cardWrap}>
            <Text style={[styles.title, { color: palette.ink }]} testID="onboarding-title">
              {slide.title}
            </Text>
            <Text style={[styles.desc, { color: palette.mute }]}>{slide.body}</Text>
          </View>
        ) : (
          <View style={styles.cardWrap} testID="permission-primer">
            <Text style={[styles.title, { color: palette.ink }]}>{t.onboarding.primerTitle}</Text>
            <Text style={[styles.desc, { color: palette.mute }]}>{t.onboarding.primerBody}</Text>

            <View style={[styles.primerBox, { backgroundColor: palette.card, borderColor: palette.cardLine }]}>
              <Text style={[styles.primerHeading, { color: palette.ink }]}>{t.onboarding.primerSmsTitle}</Text>
              <Text style={[styles.primerSub, { color: palette.cardMute }]}>{t.onboarding.primerSmsDesc}</Text>
            </View>
            <View style={[styles.primerBox, { backgroundColor: palette.card, borderColor: palette.cardLine }]}>
              <Text style={[styles.primerHeading, { color: palette.ink }]}>{t.onboarding.primerNotifTitle}</Text>
              <Text style={[styles.primerSub, { color: palette.cardMute }]}>{t.onboarding.primerNotifDesc}</Text>
            </View>
          </View>
        )}
      </ScrollView>

      <View style={styles.footer}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isPrimer ? t.onboarding.getStarted : t.onboarding.next}
          testID="onboarding-next"
          onPress={() => (isPrimer ? finish() : setStep((s) => s + 1))}
          style={[styles.primaryBtn, { backgroundColor: palette.accent }]}
        >
          <Text style={styles.primaryText}>
            {isPrimer ? t.onboarding.getStarted : t.onboarding.next}
          </Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topBar: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 20, paddingTop: 8 },
  stepText: { fontSize: 13, fontWeight: "600" },
  skipBtn: { minHeight: FLOAT_SPACING.minTouchTarget, justifyContent: "center", paddingHorizontal: 12 },
  skipText: { fontSize: 14, fontWeight: "600" },
  body: { flexGrow: 1, justifyContent: "center", alignItems: "center", padding: 24, gap: 20 },
  cardWrap: { width: "100%", gap: 12 },
  title: { fontSize: 26, fontWeight: "700", textAlign: "center" },
  desc: { fontSize: 15, lineHeight: 22, textAlign: "center" },
  primerBox: { borderRadius: FLOAT_RADII.md, borderWidth: 1, padding: 14, gap: 4 },
  primerHeading: { fontSize: 14, fontWeight: "700" },
  primerSub: { fontSize: 13, lineHeight: 18 },
  footer: { padding: 20 },
  primaryBtn: {
    minHeight: FLOAT_SPACING.minTouchTarget,
    borderRadius: FLOAT_RADII.md,
    justifyContent: "center",
    alignItems: "center",
  },
  primaryText: { color: "#ffffff", fontSize: 16, fontWeight: "700" },
});
