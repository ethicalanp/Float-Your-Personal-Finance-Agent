import React, { useCallback, useEffect, useState } from "react";
import { AppState, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import {
  hasSmsPermission,
  isSmsTrackingSupported,
} from "@/modules/float-sms/src";
import {
  openAndroidAppSettingsForSms,
  requestSmsConsentAndPermissions,
} from "@/lib/sms-permissions";
import { useApp } from "@/context/AppContext";
import { mapApiError } from "@/lib/errors";
import { hapticError, hapticSelect } from "@/lib/haptics";
import { Button, Card, Screen, ScreenHeader, SectionTitle } from "@/components/ui";

export default function SmsConsentScreen() {
  const router = useRouter();
  const { palette, isAuthenticated } = useApp();
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const supported = isSmsTrackingSupported();

  const recheckPermission = useCallback(async () => {
    if (!supported) return;
    const ok = await hasSmsPermission();
    if (ok) {
      setBlocked(false);
    }
  }, [supported]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void recheckPermission();
      }
    });
    return () => sub.remove();
  }, [recheckPermission]);

  const handleAllow = async () => {
    if (busy) return;
    setBusy(true);
    setErrMsg(null);
    try {
      const nextState = await requestSmsConsentAndPermissions(isAuthenticated, "v1");
      if (nextState.status === "granted" || (await hasSmsPermission())) {
        hapticSelect();
        router.replace("/sms-scan");
      } else {
        setBlocked(true);
      }
    } catch (err) {
      hapticError();
      setErrorSafe(err);
    } finally {
      setBusy(false);
    }
  };

  const setErrorSafe = (err: unknown) => {
    setErrMsg(mapApiError(err).message);
  };

  if (!supported) {
    return (
      <Screen>
        <ScreenHeader title="Auto-tracking" subtitle="Manual statement upload" />
        <Card>
          <Text style={[styles.body, { color: palette.ink }]}>
            SMS auto-tracking is available only on supported Android devices. Use CSV statement upload instead.
          </Text>
          <View style={{ marginTop: 12 }}>
            <Button label="Go to Statement Upload" onPress={() => router.replace("/plan/upload")} />
          </View>
        </Card>
      </Screen>
    );
  }

  return (
    <Screen keyboardAvoiding>
      <ScreenHeader title="Automatic SMS Tracking" subtitle="On-device privacy-first filtering" />

      <Card>
        <SectionTitle>What Float reads</SectionTitle>
        <Text style={[styles.body, { color: palette.ink }]}>
          • Only bank, card, and UPI transaction alerts from verified sender headers.
        </Text>
        <Text style={[styles.body, { color: palette.ink }]}>
          • Parsed locally on your phone into structured amounts, date, and merchant.
        </Text>
      </Card>

      <Card>
        <SectionTitle>What Float NEVER reads or uploads</SectionTitle>
        <Text style={[styles.body, { color: palette.ink }]}>
          • OTPs, PINs, CVVs, personal chats, and promotional SMS are dropped natively before leaving Android.
        </Text>
        <Text style={[styles.body, { color: palette.ink }]}>
          • Raw SMS text is never logged or uploaded. You can pause, exclude senders, or delete all SMS data anytime in Settings.
        </Text>
      </Card>

      <Card>
        <SectionTitle>How to stop or delete</SectionTitle>
        <Text style={[styles.body, { color: palette.ink }]}>
          • Turn off Auto-tracking anytime in Profile → Settings to stop scanning and disable real-time capture immediately.
        </Text>
        <Text style={[styles.body, { color: palette.ink }]}>
          • Tap &ldquo;Delete my SMS data&rdquo; or &ldquo;Withdraw SMS Consent&rdquo; in Settings to purge all SMS transactions and revoke consent.
        </Text>
      </Card>

      {errMsg && (
        <Card style={{ borderColor: palette.bad, backgroundColor: palette.soft }}>
          <Text accessibilityRole="alert" style={{ color: palette.bad }}>{errMsg}</Text>
        </Card>
      )}

      {blocked && (
        <Card style={{ borderColor: palette.warn, backgroundColor: palette.soft }} testID="sms-restricted-guide">
          <SectionTitle>Permission Blocked or Restricted</SectionTitle>
          <Text style={[styles.body, { color: palette.ink }]}>
            For sideloaded APKs on Android 13+: open App info → ⋮ → Allow restricted settings, then enable SMS permission.
          </Text>
          <View style={{ marginTop: 8 }}>
            <Button label="Open app settings" variant="secondary" onPress={() => void openAndroidAppSettingsForSms()} testID="sms-open-settings-btn" />
          </View>
        </Card>
      )}

      <View style={styles.actions}>
        <Button label={busy ? "Requesting..." : "Allow SMS Tracking"} onPress={handleAllow} loading={busy} testID="sms-allow-btn" />
        <Button label="Skip — Use Manual Upload" variant="secondary" onPress={() => router.replace("/plan/upload")} testID="sms-skip-btn" />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { fontSize: 13, lineHeight: 20, marginTop: 4, fontFamily: FLOAT_TYPOGRAPHY.bodyFamily },
  actions: { gap: FLOAT_SPACING.sm, marginTop: 8 },
});
