import React, { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { FLOAT_RADII, FLOAT_SPACING } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient, saveTokens } from "@/lib/api";
import { mapApiError } from "@/lib/errors";
import { OfflineBanner } from "@/components/OfflineBanner";

export default function LoginScreen() {
  const router = useRouter();
  const { palette, t, capabilities, markAuthenticated } = useApp();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleLogin() {
    if (!email.trim() || !password) {
      setErrorMsg("Please enter your email and password.");
      return;
    }
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await getMobileApiClient().auth.login({ email: email.trim(), password });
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
      <OfflineBanner />
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Text style={[styles.title, { color: palette.ink }]}>Sign in to Float</Text>
        <Text style={[styles.subtitle, { color: palette.mute }]}>
          Calm personal finance for India.
        </Text>

        {errorMsg && (
          <View
            accessibilityRole="alert"
            testID="login-error"
            style={[styles.errorBox, { borderColor: palette.bad, backgroundColor: palette.soft }]}
          >
            <Text style={[styles.errorText, { color: palette.bad }]}>{errorMsg}</Text>
          </View>
        )}

        <View style={styles.field}>
          <Text style={[styles.label, { color: palette.mute }]}>{t.auth.email}</Text>
          <TextInput
            accessibilityLabel={t.auth.email}
            testID="login-email"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            placeholder="you@example.com"
            placeholderTextColor={palette.faint}
            style={[styles.input, { backgroundColor: palette.card, borderColor: palette.line, color: palette.ink }]}
          />
        </View>

        <View style={styles.field}>
          <Text style={[styles.label, { color: palette.mute }]}>{t.auth.password}</Text>
          <TextInput
            accessibilityLabel={t.auth.password}
            testID="login-password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            placeholder="••••••••"
            placeholderTextColor={palette.faint}
            style={[styles.input, { backgroundColor: palette.card, borderColor: palette.line, color: palette.ink }]}
          />
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.auth.signIn}
          testID="login-submit"
          disabled={loading}
          onPress={handleLogin}
          style={[styles.primaryBtn, { backgroundColor: palette.accent }]}
        >
          {loading ? <ActivityIndicator color="#ffffff" /> : <Text style={styles.primaryText}>{t.auth.signIn}</Text>}
        </Pressable>

        {capabilities.google && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.auth.googleSignIn}
            testID="login-google"
            onPress={() => setErrorMsg("Google Sign-In requires an Android/iOS dev build OAuth client ID.")}
            style={[styles.secondaryBtn, { borderColor: palette.line, backgroundColor: palette.card }]}
          >
            <Text style={[styles.secondaryText, { color: palette.ink }]}>{t.auth.googleSignIn}</Text>
          </Pressable>
        )}

        {capabilities.phone && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.auth.phoneSignIn}
            testID="login-phone"
            onPress={() => setErrorMsg("Phone OTP sign-in is enabled on the backend; enter your +91 number in dev build.")}
            style={[styles.secondaryBtn, { borderColor: palette.line, backgroundColor: palette.card }]}
          >
            <Text style={[styles.secondaryText, { color: palette.ink }]}>{t.auth.phoneSignIn}</Text>
          </Pressable>
        )}

        <View style={styles.linksRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.auth.forgotPassword}
            onPress={() => router.push("/forgot-password")}
            style={styles.linkBtn}
          >
            <Text style={[styles.linkText, { color: palette.agent }]}>{t.auth.forgotPassword}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.auth.signUp}
            testID="go-signup"
            onPress={() => router.push("/signup")}
            style={styles.linkBtn}
          >
            <Text style={[styles.linkText, { color: palette.accent }]}>{t.auth.signUp}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { padding: 24, gap: 14, flexGrow: 1, justifyContent: "center" },
  title: { fontSize: 26, fontWeight: "700" },
  subtitle: { fontSize: 14, marginBottom: 8 },
  errorBox: { borderWidth: 1, borderRadius: FLOAT_RADII.sm, padding: 12 },
  errorText: { fontSize: 13, fontWeight: "600" },
  field: { gap: 6 },
  label: { fontSize: 13, fontWeight: "600" },
  input: {
    minHeight: FLOAT_SPACING.minTouchTarget,
    borderWidth: 1,
    borderRadius: FLOAT_RADII.md,
    paddingHorizontal: 14,
    fontSize: 15,
  },
  primaryBtn: {
    minHeight: FLOAT_SPACING.minTouchTarget,
    borderRadius: FLOAT_RADII.md,
    justifyContent: "center",
    alignItems: "center",
    marginTop: 6,
  },
  primaryText: { color: "#ffffff", fontSize: 16, fontWeight: "700" },
  secondaryBtn: {
    minHeight: FLOAT_SPACING.minTouchTarget,
    borderRadius: FLOAT_RADII.md,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  secondaryText: { fontSize: 15, fontWeight: "600" },
  linksRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 8 },
  linkBtn: { minHeight: FLOAT_SPACING.minTouchTarget, justifyContent: "center" },
  linkText: { fontSize: 14, fontWeight: "600" },
});
