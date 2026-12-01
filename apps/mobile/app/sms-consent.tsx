import React, { useCallback, useEffect, useState } from "react";
import { AppState, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import {
  hasSmsPermission,
  isSmsTrackingSupported,
  openAppSmsSettings,
  requestSmsPermission,
} from "@/modules/float-sms/src";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { mapApiError } from "@/lib/errors";
import { Button, Card, Screen, ScreenHeader, SectionTitle } from "@/components/ui";

export default function SmsConsentScreen() {
  const router = useRouter();
  const { palette } = useApp();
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
      await getMobileApiClient().plan.grantSmsConsent("v1");
      const status = await requestSmsPermission();
      if (status === "granted" || (await hasSmsPermission())) {
        router.replace("/sms-scan");
      } else {
        setBlocked(true);
      }
    } catch (err) {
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
    <Screen>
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

      {errMsg && (
        <Card style={{ borderColor: palette.bad, backgroundColor: palette.soft }}>
          <Text accessibilityRole="alert" style={{ color: palette.bad }}>{errMsg}</Text>
        </Card>
      )}

      {blocked && (
        <Card style={{ borderColor: palette.warn, backgroundColor: palette.soft }} testID="sms-restricted-guide">
          <SectionTitle>Permission Blocked or Restricted</SectionTitle>
          <Text style={[styles.body, { color: palette.ink }]}>
            If Android Restricted Settings blocked SMS for a sideloaded APK: open App Info → ⋮ menu → Allow restricted settings, then enable SMS permission.
          </Text>
          <View style={{ marginTop: 8 }}>
            <Button label="Open Settings" variant="secondary" onPress={() => void openAppSmsSettings()} testID="sms-open-settings-btn" />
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
