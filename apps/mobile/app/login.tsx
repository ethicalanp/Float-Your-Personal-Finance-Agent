import React, { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { FLOAT_RADII, FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient, saveTokens } from "@/lib/api";
import { mapApiError } from "@/lib/errors";
import { Button, Card, Screen, Sheet } from "@/components/ui";

export default function LoginScreen() {
  const router = useRouter();
  const { palette, t, capabilities, markAuthenticated, language } = useApp();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [phoneSheetOpen, setPhoneSheetOpen] = useState(false);
  const [phoneNumber, setPhoneNumber] = useState("");
  const [phoneOtp, setPhoneOtp] = useState("");
  const [otpRequested, setOtpRequested] = useState(false);
  const [phoneStatus, setPhoneStatus] = useState<string | null>(null);
  const [googleSheetOpen, setGoogleSheetOpen] = useState(false);
  const [googleIdToken, setGoogleIdToken] = useState("");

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
          onPress={() => {
            setErrorMsg(null);
            setGoogleSheetOpen(true);
          }}
        />
      )}

      {capabilities.phone && (
        <Button
          label={t.auth.phoneSignIn}
          variant="secondary"
          testID="login-phone"
          onPress={() => {
            setErrorMsg(null);
            setPhoneSheetOpen(true);
          }}
        />
      )}

      <Sheet visible={phoneSheetOpen} title={t.phoneAuth.title} onClose={() => setPhoneSheetOpen(false)}>
        <Text style={[styles.label, { color: palette.mute, fontFamily: fontSemiBold }]}>{t.phoneAuth.phoneLabel}</Text>
        <TextInput
          accessibilityLabel={t.phoneAuth.phoneLabel}
          testID="phone-number-input"
          value={phoneNumber}
          onChangeText={setPhoneNumber}
          keyboardType="phone-pad"
          placeholder="+919876543210"
          placeholderTextColor={palette.faint}
          style={[styles.input, { backgroundColor: palette.bg, borderColor: palette.line, color: palette.ink, fontFamily: fontBody }]}
        />
        <Button
          label={t.phoneAuth.sendOtp}
          testID="phone-send-otp"
          loading={loading}
          onPress={async () => {
            setLoading(true);
            setErrorMsg(null);
            try {
              await getMobileApiClient().auth.requestPhoneOtp({ phone_number: phoneNumber.trim() });
              setOtpRequested(true);
              setPhoneStatus(t.phoneAuth.otpSent);
            } catch (err) {
              setErrorMsg(mapApiError(err).message);
            } finally {
              setLoading(false);
            }
          }}
        />
        {phoneStatus && <Text style={{ color: palette.ok, fontSize: 12, fontFamily: fontBody }}>{phoneStatus}</Text>}
        {otpRequested && (
          <>
            <Text style={[styles.label, { color: palette.mute, fontFamily: fontSemiBold }]}>{t.phoneAuth.otpLabel}</Text>
            <TextInput
              accessibilityLabel={t.phoneAuth.otpLabel}
              testID="phone-otp-input"
              value={phoneOtp}
              onChangeText={setPhoneOtp}
              keyboardType="number-pad"
              placeholder="123456"
              placeholderTextColor={palette.faint}
              style={[styles.input, { backgroundColor: palette.bg, borderColor: palette.line, color: palette.ink, fontFamily: fontBody }]}
            />
            <Button
              label={t.phoneAuth.verifyCta}
              testID="phone-verify-otp"
              loading={loading}
              onPress={async () => {
                setLoading(true);
                setErrorMsg(null);
                try {
                  const res = await getMobileApiClient().auth.verifyPhoneOtp({
                    phone_number: phoneNumber.trim(),
                    otp: phoneOtp.trim(),
                  });
                  await saveTokens(res.access_token, res.refresh_token);
                  setPhoneSheetOpen(false);
                  markAuthenticated();
                  router.replace("/(tabs)/home");
                } catch (err) {
                  setErrorMsg(mapApiError(err).message);
                } finally {
                  setLoading(false);
                }
              }}
            />
          </>
        )}
      </Sheet>

      <Sheet visible={googleSheetOpen} title={t.auth.googleSignIn} onClose={() => setGoogleSheetOpen(false)}>
        <Text style={{ color: palette.mute, fontSize: 12, fontFamily: fontBody }}>
          Sign in with your Google ID token from the Android OAuth client.
        </Text>
        <TextInput
          accessibilityLabel="Google ID Token"
          testID="google-id-token-input"
          value={googleIdToken}
          onChangeText={setGoogleIdToken}
          autoCapitalize="none"
          placeholder="Google ID token"
          placeholderTextColor={palette.faint}
          style={[styles.input, { backgroundColor: palette.bg, borderColor: palette.line, color: palette.ink, fontFamily: fontBody }]}
        />
        <Button
          label={t.auth.googleSignIn}
          testID="google-submit-token"
          loading={loading}
          onPress={async () => {
            if (!googleIdToken.trim()) return;
            setLoading(true);
            setErrorMsg(null);
            try {
              const res = await getMobileApiClient().auth.google({ id_token: googleIdToken.trim() });
              await saveTokens(res.access_token, res.refresh_token);
              setGoogleSheetOpen(false);
              markAuthenticated();
              router.replace("/(tabs)/home");
            } catch (err) {
              setErrorMsg(mapApiError(err).message);
            } finally {
              setLoading(false);
            }
          }}
        />
      </Sheet>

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
