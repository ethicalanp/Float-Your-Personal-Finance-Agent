import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";
import { FloatMascot } from "@/components/FloatMascot";
import { Button, Card, Screen } from "@/components/ui";

export default function OnboardingScreen() {
  const router = useRouter();
  const { palette, t, completeOnboarding, language } = useApp();
  const [step, setStep] = useState(0); // 0..2 slides, 3 = permission primer

  const isPrimer = step === 3;
  const slide = t.onboarding.slides[Math.min(step, 2)];
  const fontDisplay = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamBold : FLOAT_TYPOGRAPHY.displayFamily;
  const fontBody = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamRegular : FLOAT_TYPOGRAPHY.bodyFamily;
  const fontSemiBold = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamSemiBold : FLOAT_TYPOGRAPHY.headingFamily;

  async function finish() {
    await completeOnboarding();
    router.replace("/login");
  }

  return (
    <Screen edges={["top", "bottom"]} contentStyle={styles.container}>
      <View style={styles.topBar}>
        <Text style={[styles.stepText, { color: palette.mute, fontFamily: fontSemiBold }]}>
          {step + 1} / 4
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.onboarding.skip}
          testID="onboarding-skip"
          onPress={finish}
          style={styles.skipBtn}
        >
          <Text style={[styles.skipText, { color: palette.accent, fontFamily: fontSemiBold }]}>{t.onboarding.skip}</Text>
        </Pressable>
      </View>

      <View style={styles.body}>
        <FloatMascot state={isPrimer ? "happy" : "idle"} size="lg" />

        {!isPrimer ? (
          <View style={styles.cardWrap}>
            <Text style={[styles.title, { color: palette.ink, fontFamily: fontDisplay }]} testID="onboarding-title">
              {slide.title}
            </Text>
            <Text style={[styles.desc, { color: palette.mute, fontFamily: fontBody }]}>{slide.body}</Text>
          </View>
        ) : (
          <View style={styles.cardWrap} testID="permission-primer">
            <Text style={[styles.title, { color: palette.ink, fontFamily: fontDisplay }]}>{t.onboarding.primerTitle}</Text>
            <Text style={[styles.desc, { color: palette.mute, fontFamily: fontBody }]}>{t.onboarding.primerBody}</Text>

            <Card>
              <Text style={[styles.primerHeading, { color: palette.ink, fontFamily: fontSemiBold }]}>
                {t.onboarding.primerSmsTitle}
              </Text>
              <Text style={[styles.primerSub, { color: palette.cardMute, fontFamily: fontBody }]}>
                {t.onboarding.primerSmsDesc}
              </Text>
            </Card>
            <Card>
              <Text style={[styles.primerHeading, { color: palette.ink, fontFamily: fontSemiBold }]}>
                {t.onboarding.primerNotifTitle}
              </Text>
              <Text style={[styles.primerSub, { color: palette.cardMute, fontFamily: fontBody }]}>
                {t.onboarding.primerNotifDesc}
              </Text>
            </Card>
          </View>
        )}
      </View>

      <View style={styles.footer}>
        <Button
          label={isPrimer ? t.onboarding.getStarted : t.onboarding.next}
          testID="onboarding-next"
          onPress={() => (isPrimer ? finish() : setStep((s) => s + 1))}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, justifyContent: "space-between" },
  topBar: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  stepText: { fontSize: 13, fontWeight: "600" },
  skipBtn: { minHeight: FLOAT_SPACING.minTouchTarget, justifyContent: "center", paddingHorizontal: FLOAT_SPACING.sm },
  skipText: { fontSize: 14, fontWeight: "600" },
  body: { flexGrow: 1, justifyContent: "center", alignItems: "center", paddingVertical: FLOAT_SPACING.lg, gap: FLOAT_SPACING.lg },
  cardWrap: { width: "100%", gap: FLOAT_SPACING.sm },
  title: { fontSize: 26, fontWeight: "700", textAlign: "center" },
  desc: { fontSize: 15, lineHeight: 22, textAlign: "center" },
  primerHeading: { fontSize: 14, fontWeight: "700" },
  primerSub: { fontSize: 13, lineHeight: 18 },
  footer: { paddingTop: FLOAT_SPACING.sm },
});
