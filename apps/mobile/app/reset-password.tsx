import React, { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { FLOAT_RADII, FLOAT_SPACING } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { mapApiError } from "@/lib/errors";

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
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]}>
      <View style={styles.container}>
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
        {msg && <Text style={{ color: palette.ink, fontSize: 13 }}>{msg}</Text>}
        <Pressable accessibilityRole="button" onPress={confirm} style={[styles.btn, { backgroundColor: palette.accent }]}>
          <Text style={styles.btnText}>Confirm password reset</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => router.replace("/login")} style={styles.link}>
          <Text style={{ color: palette.agent, fontWeight: "600" }}>Back to sign in</Text>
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
  btn: { minHeight: FLOAT_SPACING.minTouchTarget, borderRadius: FLOAT_RADII.md, justifyContent: "center", alignItems: "center" },
  btnText: { color: "#ffffff", fontWeight: "700" },
  link: { minHeight: FLOAT_SPACING.minTouchTarget, justifyContent: "center", alignItems: "center" },
});
