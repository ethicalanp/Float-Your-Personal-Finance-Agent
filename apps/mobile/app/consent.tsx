import React, { useState } from "react";
import { StyleSheet, Text } from "react-native";
import { useRouter } from "expo-router";
import { FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { mapApiError } from "@/lib/errors";
import { hapticError, hapticSuccess } from "@/lib/haptics";
import { Button, Card, Screen } from "@/components/ui";

export default function ConsentScreen() {
  const router = useRouter();
  const { palette, t, language } = useApp();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const fontDisplay = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamBold : FLOAT_TYPOGRAPHY.displayFamily;
  const fontBody = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamRegular : FLOAT_TYPOGRAPHY.bodyFamily;

  async function grant() {
    setSaving(true);
    setErrorMsg(null);
    try {
      await getMobileApiClient().auth.updateConsent({
        terms_accepted: true,
        privacy_accepted: true,
        ai_data_processing_consent: true,
        consent_version: "2026.1",
      });
      hapticSuccess();
      router.replace("/(tabs)/chat");
    } catch (err) {
      hapticError();
      setErrorMsg(mapApiError(err).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen edges={["top", "bottom"]} keyboardAvoiding contentStyle={styles.container}>
      <Card>
        <Text style={[styles.title, { color: palette.ink, fontFamily: fontDisplay }]}>{t.consent.title}</Text>
        <Text style={[styles.body, { color: palette.mute, fontFamily: fontBody }]}>{t.consent.body}</Text>
      </Card>
      {errorMsg && <Text accessibilityRole="alert" style={[styles.error, { color: palette.bad }]}>{errorMsg}</Text>}
      <Button label={t.consent.acceptCta} loading={saving} onPress={grant} />
      <Button label={t.consent.declineCta} variant="ghost" onPress={() => router.back()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, paddingVertical: FLOAT_SPACING.lg, gap: FLOAT_SPACING.md },
  title: { fontSize: 22, fontWeight: "700", fontFamily: FLOAT_TYPOGRAPHY.displayFamily },
  body: { fontSize: 14, lineHeight: 21, fontFamily: FLOAT_TYPOGRAPHY.bodyFamily },
  error: { fontSize: 13, fontFamily: FLOAT_TYPOGRAPHY.bodyFamily },
});
