import React, { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { FLOAT_RADII, FLOAT_SPACING } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { mapApiError } from "@/lib/errors";

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const { palette } = useApp();
  const [email, setEmail] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  async function submit() {
    try {
      const res = await getMobileApiClient().auth.requestPasswordReset({ email: email.trim() });
      setStatusMsg(res.message || "If the account exists, a reset link has been sent.");
    } catch (err) {
      setStatusMsg(mapApiError(err).message);
    }
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]}>
      <View style={styles.container}>
        <Text style={[styles.title, { color: palette.ink }]}>Reset password</Text>
        <TextInput
          accessibilityLabel="Email"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          placeholder="you@example.com"
          placeholderTextColor={palette.faint}
          style={[styles.input, { backgroundColor: palette.card, borderColor: palette.line, color: palette.ink }]}
        />
        {statusMsg && <Text style={[styles.msg, { color: palette.ink }]}>{statusMsg}</Text>}
        <Pressable accessibilityRole="button" onPress={submit} style={[styles.btn, { backgroundColor: palette.accent }]}>
          <Text style={styles.btnText}>Send reset instructions</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => router.push("/reset-password")} style={styles.link}>
          <Text style={{ color: palette.agent, fontWeight: "600" }}>Have a reset token? Enter it</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.link}>
          <Text style={{ color: palette.mute, fontWeight: "600" }}>Back</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { flex: 1, justifyContent: "center", padding: 24, gap: 14 },
  title: { fontSize: 24, fontWeight: "700" },
  input: { minHeight: FLOAT_SPACING.minTouchTarget, borderWidth: 1, borderRadius: FLOAT_RADII.md, paddingHorizontal: 14 },
  msg: { fontSize: 13 },
  btn: { minHeight: FLOAT_SPACING.minTouchTarget, borderRadius: FLOAT_RADII.md, justifyContent: "center", alignItems: "center" },
  btnText: { color: "#ffffff", fontWeight: "700" },
  link: { minHeight: FLOAT_SPACING.minTouchTarget, justifyContent: "center", alignItems: "center" },
});
