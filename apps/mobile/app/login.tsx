import React, { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { FLOAT_RADII, FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient, saveTokens } from "@/lib/api";
import { mapApiError } from "@/lib/errors";
import { Button, Card, Screen } from "@/components/ui";

export default function LoginScreen() {
  const router = useRouter();
  const { palette, t, capabilities, markAuthenticated, language } = useApp();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fontDisplay = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamBold : FLOAT_TYPOGRAPHY.displayFamily;
  const fontBody = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamRegular : FLOAT_TYPOGRAPHY.bodyFamily;
  const fontSemiBold = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamSemiBold : FLOAT_TYPOGRAPHY.headingFamily;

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
    <Screen edges={["top", "bottom"]} keyboardAvoiding contentStyle={styles.container}>
      <Text style={[styles.title, { color: palette.ink, fontFamily: fontDisplay }]}>Sign in to Float</Text>
      <Text style={[styles.subtitle, { color: palette.mute, fontFamily: fontBody }]}>
        Calm personal finance for India.
      </Text>

      {errorMsg && (
        <Card testID="login-error" style={{ borderColor: palette.bad, backgroundColor: palette.soft }}>
          <Text accessibilityRole="alert" style={[styles.errorText, { color: palette.bad, fontFamily: fontSemiBold }]}>
            {errorMsg}
          </Text>
        </Card>
      )}

      <View style={styles.field}>
        <Text style={[styles.label, { color: palette.mute, fontFamily: fontSemiBold }]}>{t.auth.email}</Text>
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
          style={[styles.input, { backgroundColor: palette.card, borderColor: palette.line, color: palette.ink, fontFamily: fontBody }]}
        />
      </View>

      <View style={styles.field}>
        <Text style={[styles.label, { color: palette.mute, fontFamily: fontSemiBold }]}>{t.auth.password}</Text>
        <TextInput
          accessibilityLabel={t.auth.password}
          testID="login-password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          placeholder="••••••••"
          placeholderTextColor={palette.faint}
          style={[styles.input, { backgroundColor: palette.card, borderColor: palette.line, color: palette.ink, fontFamily: fontBody }]}
        />
      </View>

      <Button label={t.auth.signIn} testID="login-submit" loading={loading} onPress={handleLogin} />

      {capabilities.google && (
        <Button
          label={t.auth.googleSignIn}
          variant="secondary"
          testID="login-google"
          onPress={() => setErrorMsg("Google Sign-In requires an Android/iOS dev build OAuth client ID.")}
        />
      )}

      {capabilities.phone && (
        <Button
          label={t.auth.phoneSignIn}
          variant="secondary"
          testID="login-phone"
          onPress={() => setErrorMsg("Phone OTP sign-in is enabled on the backend; enter your +91 number in dev build.")}
        />
      )}

      <View style={styles.linksRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.auth.forgotPassword}
          onPress={() => router.push("/forgot-password")}
          style={styles.linkBtn}
        >
          <Text style={[styles.linkText, { color: palette.ocean, fontFamily: fontSemiBold }]}>{t.auth.forgotPassword}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.auth.signUp}
          testID="go-signup"
          onPress={() => router.push("/signup")}
          style={styles.linkBtn}
        >
          <Text style={[styles.linkText, { color: palette.accent, fontFamily: fontSemiBold }]}>{t.auth.signUp}</Text>
        </Pressable>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, justifyContent: "center", gap: FLOAT_SPACING.md },
  title: { fontSize: 26, fontWeight: "700" },
  subtitle: { fontSize: 14, marginBottom: FLOAT_SPACING.xs },
  errorText: { fontSize: 13, fontWeight: "600" },
  field: { gap: FLOAT_SPACING.xs },
  label: { fontSize: 13, fontWeight: "600" },
  input: {
    minHeight: FLOAT_SPACING.minTouchTarget,
    borderWidth: 1,
    borderRadius: FLOAT_RADII.md,
    paddingHorizontal: FLOAT_SPACING.md,
    fontSize: 15,
  },
  linksRow: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: FLOAT_SPACING.sm },
  linkBtn: { minHeight: FLOAT_SPACING.minTouchTarget, justifyContent: "center" },
  linkText: { fontSize: 14, fontWeight: "600" },
});
