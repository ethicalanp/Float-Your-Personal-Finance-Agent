import React, { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { FLOAT_RADII, FLOAT_SPACING } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient, saveTokens } from "@/lib/api";
import { mapApiError } from "@/lib/errors";

export default function SignupScreen() {
  const router = useRouter();
  const { palette, t, markAuthenticated } = useApp();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isAdult, setIsAdult] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSignup() {
    if (!fullName.trim() || !email.trim() || password.length < 8) {
      setErrorMsg("Enter your name, valid email, and a password of at least 8 characters.");
      return;
    }
    if (!isAdult) {
      setErrorMsg("You must confirm that you are 18 years of age or older.");
      return;
    }
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await getMobileApiClient().auth.register({
        full_name: fullName.trim(),
        email: email.trim(),
        password,
        terms_accepted: true,
        privacy_accepted: true,
        ai_data_processing_consent: true,
        consent_version: "2026.1",
      });
      await saveTokens(res.access_token, res.refresh_token);
      markAuthenticated();
      router.replace("/(tabs)/home");
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Text style={[styles.title, { color: palette.ink }]}>Create your Float account</Text>

        {errorMsg && (
          <View accessibilityRole="alert" testID="signup-error" style={[styles.errorBox, { borderColor: palette.bad, backgroundColor: palette.soft }]}>
            <Text style={[styles.errorText, { color: palette.bad }]}>{errorMsg}</Text>
          </View>
        )}

        <TextInput
          accessibilityLabel={t.auth.fullName}
          testID="signup-name"
          value={fullName}
          onChangeText={setFullName}
          placeholder="Full name"
          placeholderTextColor={palette.faint}
          style={[styles.input, { backgroundColor: palette.card, borderColor: palette.line, color: palette.ink }]}
        />
        <TextInput
          accessibilityLabel={t.auth.email}
          testID="signup-email"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          placeholder="you@example.com"
          placeholderTextColor={palette.faint}
          style={[styles.input, { backgroundColor: palette.card, borderColor: palette.line, color: palette.ink }]}
        />
        <TextInput
          accessibilityLabel={t.auth.password}
          testID="signup-password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          placeholder="Password (min 8 characters)"
          placeholderTextColor={palette.faint}
          style={[styles.input, { backgroundColor: palette.card, borderColor: palette.line, color: palette.ink }]}
        />

        <View style={styles.switchRow}>
          <Switch
            accessibilityLabel={t.auth.ageConfirm}
            testID="signup-age-switch"
            value={isAdult}
            onValueChange={setIsAdult}
          />
          <Text style={[styles.switchText, { color: palette.ink }]}>{t.auth.ageConfirm}</Text>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.auth.signUp}
          testID="signup-submit"
          disabled={loading}
          onPress={handleSignup}
          style={[styles.primaryBtn, { backgroundColor: palette.accent }]}
        >
          {loading ? <ActivityIndicator color="#ffffff" /> : <Text style={styles.primaryText}>{t.auth.signUp}</Text>}
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to sign in"
          onPress={() => router.back()}
          style={styles.linkBtn}
        >
          <Text style={[styles.linkText, { color: palette.agent }]}>Already have an account? Sign in</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { padding: 24, gap: 14, flexGrow: 1, justifyContent: "center" },
  title: { fontSize: 24, fontWeight: "700", marginBottom: 4 },
  errorBox: { borderWidth: 1, borderRadius: FLOAT_RADII.sm, padding: 12 },
  errorText: { fontSize: 13, fontWeight: "600" },
  input: {
    minHeight: FLOAT_SPACING.minTouchTarget,
    borderWidth: 1,
    borderRadius: FLOAT_RADII.md,
    paddingHorizontal: 14,
    fontSize: 15,
  },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: FLOAT_SPACING.minTouchTarget },
  switchText: { flex: 1, fontSize: 13 },
  primaryBtn: {
    minHeight: FLOAT_SPACING.minTouchTarget,
    borderRadius: FLOAT_RADII.md,
    justifyContent: "center",
    alignItems: "center",
  },
  primaryText: { color: "#ffffff", fontSize: 16, fontWeight: "700" },
  linkBtn: { minHeight: FLOAT_SPACING.minTouchTarget, justifyContent: "center", alignItems: "center" },
  linkText: { fontSize: 14, fontWeight: "600" },
});
