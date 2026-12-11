import React, { useEffect, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { FLOAT_RADII, FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { mapApiError } from "@/lib/errors";
import { hapticError, hapticSuccess } from "@/lib/haptics";
import { Button, Card, Screen, ScreenHeader } from "@/components/ui";

export default function VerifyEmailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ token?: string }>();
  const { palette, t, language } = useApp();
  const [token, setToken] = useState(params.token ?? "");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fontBody = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamRegular : FLOAT_TYPOGRAPHY.bodyFamily;
  const fontSemiBold = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamSemiBold : FLOAT_TYPOGRAPHY.headingFamily;

  async function handleConfirm(tok: string) {
    if (!tok.trim()) {
      setErrorMsg(t.verifyEmail.missingToken);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await getMobileApiClient().auth.confirmEmailVerification({ token: tok.trim() });
      await hapticSuccess();
      setStatusMsg(t.verifyEmail.verified);
    } catch (err) {
      await hapticError();
      setErrorMsg(mapApiError(err).message);
    } finally {
      setLoading(false);
    }
  }

  async function handleResend() {
    setSending(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await getMobileApiClient().auth.requestEmailVerification();
      await hapticSuccess();
      setStatusMsg(t.verifyEmail.sent);
    } catch (err) {
      await hapticError();
      setErrorMsg(mapApiError(err).message);
    } finally {
      setSending(false);
    }
  }

  useEffect(() => {
    if (!params.token) return;
    const tok = params.token;
    const id = setTimeout(() => {
      void handleConfirm(tok);
    }, 0);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.token]);

  return (
    <Screen edges={["top", "bottom"]} keyboardAvoiding contentStyle={styles.container}>
      <ScreenHeader title={t.verifyEmail.title} subtitle={t.verifyEmail.subtitle} />

      {errorMsg && (
        <Card testID="verify-email-error" style={{ borderColor: palette.bad, backgroundColor: palette.soft }}>
          <Text accessibilityRole="alert" style={[styles.msgText, { color: palette.bad, fontFamily: fontSemiBold }]}>
            {errorMsg}
          </Text>
        </Card>
      )}

      {statusMsg && (
        <Card testID="verify-email-success" style={{ borderColor: palette.ok, backgroundColor: palette.soft }}>
          <Text style={[styles.msgText, { color: palette.ok, fontFamily: fontSemiBold }]}>{statusMsg}</Text>
        </Card>
      )}

      <Card>
        <View style={styles.field}>
          <Text style={[styles.label, { color: palette.mute, fontFamily: fontSemiBold }]}>{t.verifyEmail.tokenLabel}</Text>
          <TextInput
            accessibilityLabel={t.verifyEmail.tokenLabel}
            testID="verify-email-token"
            value={token}
            onChangeText={setToken}
            autoCapitalize="none"
            placeholder="Paste verification token"
            placeholderTextColor={palette.faint}
            style={[styles.input, { backgroundColor: palette.bg, borderColor: palette.line, color: palette.ink, fontFamily: fontBody }]}
          />
          <Button
            label={t.verifyEmail.confirmCta}
            testID="verify-email-confirm"
            loading={loading}
            onPress={() => void handleConfirm(token)}
          />
          <Button
            label={t.verifyEmail.resendCta}
            variant="secondary"
            testID="verify-email-resend"
            loading={sending}
            onPress={() => void handleResend()}
          />
          <Button label={t.common.back} variant="ghost" onPress={() => router.back()} />
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, gap: FLOAT_SPACING.md },
  field: { gap: FLOAT_SPACING.sm },
  label: { fontSize: 13 },
  input: {
    borderWidth: 1,
    borderRadius: FLOAT_RADII.sm,
    paddingHorizontal: FLOAT_SPACING.md,
    paddingVertical: 12,
    minHeight: FLOAT_SPACING.minTouchTarget,
    fontSize: 15,
  },
  msgText: { fontSize: 13 },
});
