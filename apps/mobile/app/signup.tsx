import React, { useState } from "react";
import { StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { FLOAT_RADII, FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient, saveTokens } from "@/lib/api";
import { mapApiError } from "@/lib/errors";
import { Button, Card, Screen } from "@/components/ui";

export default function SignupScreen() {
  const router = useRouter();
  const { palette, t, markAuthenticated, language } = useApp();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isAdult, setIsAdult] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fontDisplay = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamBold : FLOAT_TYPOGRAPHY.displayFamily;
  const fontBody = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamRegular : FLOAT_TYPOGRAPHY.bodyFamily;
  const fontSemiBold = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamSemiBold : FLOAT_TYPOGRAPHY.headingFamily;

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
    <Screen edges={["top", "bottom"]} keyboardAvoiding contentStyle={styles.container}>
      <Text style={[styles.title, { color: palette.ink, fontFamily: fontDisplay }]}>Create your Float account</Text>

      {errorMsg && (
        <Card testID="signup-error" style={{ borderColor: palette.bad, backgroundColor: palette.soft }}>
          <Text accessibilityRole="alert" style={[styles.errorText, { color: palette.bad, fontFamily: fontSemiBold }]}>
            {errorMsg}
          </Text>
        </Card>
      )}

      <TextInput
        accessibilityLabel={t.auth.fullName}
        testID="signup-name"
        value={fullName}
        onChangeText={setFullName}
        placeholder="Full name"
        placeholderTextColor={palette.faint}
        style={[styles.input, { backgroundColor: palette.card, borderColor: palette.line, color: palette.ink, fontFamily: fontBody }]}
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
        style={[styles.input, { backgroundColor: palette.card, borderColor: palette.line, color: palette.ink, fontFamily: fontBody }]}
      />
      <TextInput
        accessibilityLabel={t.auth.password}
        testID="signup-password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        placeholder="Password (min 8 characters)"
        placeholderTextColor={palette.faint}
        style={[styles.input, { backgroundColor: palette.card, borderColor: palette.line, color: palette.ink, fontFamily: fontBody }]}
      />

      <View style={styles.switchRow}>
        <Switch
          accessibilityLabel={t.auth.ageConfirm}
          testID="signup-age-switch"
          value={isAdult}
          onValueChange={setIsAdult}
        />
        <Text style={[styles.switchText, { color: palette.ink, fontFamily: fontBody }]}>{t.auth.ageConfirm}</Text>
      </View>

      <Button label={t.auth.signUp} testID="signup-submit" loading={loading} onPress={handleSignup} />

      <Button
        label="Already have an account? Sign in"
        variant="ghost"
        accessibilityLabel="Back to sign in"
        onPress={() => router.back()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, justifyContent: "center", gap: FLOAT_SPACING.md },
  title: { fontSize: 24, fontWeight: "700", marginBottom: FLOAT_SPACING.xs },
  errorText: { fontSize: 13, fontWeight: "600" },
  input: {
    minHeight: FLOAT_SPACING.minTouchTarget,
    borderWidth: 1,
    borderRadius: FLOAT_RADII.md,
    paddingHorizontal: FLOAT_SPACING.md,
    fontSize: 15,
  },
  switchRow: { flexDirection: "row", alignItems: "center", gap: FLOAT_SPACING.sm, minHeight: FLOAT_SPACING.minTouchTarget },
  switchText: { flex: 1, fontSize: 13 },
});
