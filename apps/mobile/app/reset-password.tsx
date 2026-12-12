import React, { useState } from "react";
import { StyleSheet, Text, TextInput } from "react-native";
import { useRouter } from "expo-router";
import { FLOAT_RADII, FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { mapApiError } from "@/lib/errors";
import { Button, Screen } from "@/components/ui";

export default function ResetPasswordScreen() {
  const router = useRouter();
  const { palette } = useApp();
  const [token, setToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  async function confirm() {
    try {
      const res = await getMobileApiClient().auth.confirmPasswordReset({
        token: token.trim(),
        new_password: newPassword,
      });
      setMsg(res.message || "Password updated. You can now sign in.");
    } catch (err) {
      setMsg(mapApiError(err).message);
    }
  }

  return (
    <Screen edges={["top", "bottom"]} keyboardAvoiding contentStyle={styles.container}>
      <Text style={[styles.title, { color: palette.ink }]}>Set new password</Text>
      <TextInput
        accessibilityLabel="Reset token"
        value={token}
        onChangeText={setToken}
        placeholder="Reset token"
        placeholderTextColor={palette.faint}
        style={[styles.input, { backgroundColor: palette.card, borderColor: palette.line, color: palette.ink }]}
      />
      <TextInput
        accessibilityLabel="New password"
        value={newPassword}
        onChangeText={setNewPassword}
        secureTextEntry
        placeholder="New password"
        placeholderTextColor={palette.faint}
        style={[styles.input, { backgroundColor: palette.card, borderColor: palette.line, color: palette.ink }]}
      />
      {msg && <Text style={[styles.msg, { color: palette.ink }]}>{msg}</Text>}
      <Button label="Confirm password reset" onPress={confirm} />
      <Button label="Back to sign in" variant="ghost" onPress={() => router.replace("/login")} />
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
