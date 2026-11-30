import React, { useState } from "react";
import { StyleSheet, Text, TextInput } from "react-native";
import { useRouter } from "expo-router";
import { FLOAT_RADII, FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { mapApiError } from "@/lib/errors";
import { Button, Screen } from "@/components/ui";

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
    <Screen edges={["top", "bottom"]} keyboardAvoiding contentStyle={styles.container}>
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
      <Button label="Send reset instructions" onPress={submit} />
      <Button label="Have a reset token? Enter it" variant="ghost" onPress={() => router.push("/reset-password")} />
      <Button label="Back" variant="ghost" onPress={() => router.back()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, justifyContent: "center", gap: FLOAT_SPACING.md },
  title: { fontSize: 24, fontWeight: "700", fontFamily: FLOAT_TYPOGRAPHY.displayFamily },
  input: {
    minHeight: FLOAT_SPACING.minTouchTarget,
    borderWidth: 1,
    borderRadius: FLOAT_RADII.md,
    paddingHorizontal: FLOAT_SPACING.md,
    fontFamily: FLOAT_TYPOGRAPHY.bodyFamily,
  },
  msg: { fontSize: 13, fontFamily: FLOAT_TYPOGRAPHY.bodyFamily },
});
