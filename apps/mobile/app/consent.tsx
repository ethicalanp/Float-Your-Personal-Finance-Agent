import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { FLOAT_RADII, FLOAT_SPACING } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { mapApiError } from "@/lib/errors";

export default function ConsentScreen() {
  const router = useRouter();
  const { palette } = useApp();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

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
      router.replace("/(tabs)/chat");
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]}>
      <View style={styles.container}>
        <Text style={[styles.title, { color: palette.ink }]}>AI Data Processing Consent</Text>
        <Text style={[styles.body, { color: palette.mute }]}>
          Under the DPDP Act 2023, Float asks your permission before analyzing questions with Float.ai. PII is masked before any external model call.
        </Text>
        {errorMsg && <Text style={{ color: palette.bad, fontSize: 13 }}>{errorMsg}</Text>}
        <Pressable
          accessibilityRole="button"
          disabled={saving}
          onPress={grant}
          style={[styles.btn, { backgroundColor: palette.accent }]}
        >
          <Text style={styles.btnText}>Accept & Enable Assistant</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.link}>
          <Text style={{ color: palette.mute, fontWeight: "600" }}>Not now</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { flex: 1, justifyContent: "center", padding: 24, gap: 14 },
  title: { fontSize: 22, fontWeight: "700" },
  body: { fontSize: 14, lineHeight: 21 },
  btn: { minHeight: FLOAT_SPACING.minTouchTarget, borderRadius: FLOAT_RADII.md, justifyContent: "center", alignItems: "center" },
  btnText: { color: "#ffffff", fontWeight: "700" },
  link: { minHeight: FLOAT_SPACING.minTouchTarget, justifyContent: "center", alignItems: "center" },
});
