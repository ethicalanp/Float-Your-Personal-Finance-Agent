import React, { useCallback, useEffect, useState } from "react";
import { Pressable, Share, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { FLOAT_RADII, FLOAT_SPACING, FLOAT_TYPOGRAPHY, type ThemeMode } from "@float/ui-tokens";
import type { EntitlementsResponse, SubscriptionResponse } from "@float/api-client";
import { useApp } from "@/context/AppContext";
import { getAccessToken, getApiBaseUrl, getMobileApiClient } from "@/lib/api";
import { formatINR, formatISTDate } from "@/lib/format";
import { mapApiError } from "@/lib/errors";
import type { Language } from "@/lib/i18n";
import { getSmsSyncMeta, saveSmsSyncMeta, type SmsSyncMeta } from "@/lib/sms-sync";
import { isSmsTrackingSupported } from "@/modules/float-sms/src";
import { Badge, Button, Card, Chip, Screen, SectionTitle, Sheet, Skeleton } from "@/components/ui";

interface SessionItem {
  id: string;
  device_label?: string | null;
  ip_address?: string | null;
  created_at?: string;
}

export default function ProfileSettingsScreen() {
  const router = useRouter();
  const {
    palette,
    t,
    language,
    setLanguage,
    themeMode,
    setThemeMode,
    hideAmounts,
    toggleHideAmounts,
    screenCaptureProtected,
    setScreenCaptureProtected,
    hapticsEnabled,
    setHapticsEnabled,
    logout,
  } = useApp();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [methodsCount, setMethodsCount] = useState(0);
  const [aiConsent, setAiConsent] = useState(false);
  const [entitlements, setEntitlements] = useState<EntitlementsResponse | null>(null);
  const [subscription, setSubscription] = useState<SubscriptionResponse | null>(null);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [upgrading, setUpgrading] = useState(false);
  const [sessionsOpen, setSessionsOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [methodsOpen, setMethodsOpen] = useState(false);
  const [reauthOpen, setReauthOpen] = useState(false);
  const [pendingSensitiveAction, setPendingSensitiveAction] = useState<(() => Promise<void>) | null>(null);
  const [linkPhoneNumber, setLinkPhoneNumber] = useState("");
  const [linkPhoneOtp, setLinkPhoneOtp] = useState("");
  const [linkOtpSent, setLinkOtpSent] = useState(false);
  const [reauthPassword, setReauthPassword] = useState("");
  const [smsMeta, setSmsMeta] = useState<SmsSyncMeta | null>(null);
  const [smsStatusMsg, setSmsStatusMsg] = useState<string | null>(null);
  const smsSupported = isSmsTrackingSupported();

  const fontBody = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamRegular : FLOAT_TYPOGRAPHY.bodyFamily;
  const fontSemiBold = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamSemiBold : FLOAT_TYPOGRAPHY.headingFamily;

  const loadProfile = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setErrorMsg(null);
    try {
      const api = getMobileApiClient();
      const [sessRes, methRes, profileRes, entRes, subRes] = await Promise.allSettled([
        api.auth.getSessions(),
        api.auth.getMethods(),
        api.auth.getProfile(),
        api.billing.getEntitlements(),
        api.billing.getSubscription(),
      ]);
      const sess = sessRes.status === "fulfilled" ? sessRes.value : ([] as SessionItem[]);
      const meth = methRes.status === "fulfilled" ? methRes.value : { has_password: false, methods: [] };
      const profile = profileRes.status === "fulfilled" ? profileRes.value : null;
      const ent = entRes.status === "fulfilled" ? entRes.value : null;
      const sub = subRes.status === "fulfilled" ? subRes.value : null;

      if (profileRes.status === "rejected" && entRes.status === "rejected") {
        setErrorMsg(mapApiError(entRes.reason ?? profileRes.reason).message);
      }

      setSessions(Array.isArray(sess) ? sess : []);
      setMethodsCount(meth?.methods?.length ?? 0);
      setAiConsent(Boolean(profile?.ai_data_processing_consent));
      setEntitlements(ent);
      setSubscription(sub);
      if (smsSupported) {
        setSmsMeta(await getSmsSyncMeta());
      }
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [smsSupported]);

  useEffect(() => {
    const id = setTimeout(() => void loadProfile(false), 0);
    return () => clearTimeout(id);
  }, [loadProfile]);

  const handleExportData = async () => {
    setErrorMsg(null);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error("Not authenticated");
      const res = await fetch(`${getApiBaseUrl()}/api/v1/me/export`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Export failed");
      const data = await res.json();
      await Share.share({
        title: "Float DPDP Data Export",
        message: JSON.stringify(data, null, 2).slice(0, 50000),
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      setStatusMsg("Data export ready.");
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    }
  };

  const handleDeleteAccount = async () => {
    if (!reauthPassword.trim()) {
      setErrorMsg("Enter your password to confirm deletion.");
      return;
    }
    try {
      const api = getMobileApiClient();
      await api.auth.reauth({ method: "password", password: reauthPassword });
      const token = await getAccessToken();
      if (!token) throw new Error("Not authenticated");
      const res = await fetch(`${getApiBaseUrl()}/api/v1/me`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Account deletion request failed");
      setDeleteOpen(false);
      setReauthPassword("");
      setStatusMsg("Account deletion scheduled (DPDP grace period).");
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    try {
      await getMobileApiClient().auth.revokeSession(sessionId);
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      void Haptics.selectionAsync().catch(() => undefined);
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    }
  };

  const handleUpgradeCheckout = async () => {
    if (upgrading) return;
    setUpgrading(true);
    setErrorMsg(null);
    try {
      const api = getMobileApiClient();
      const checkout = await api.billing.createCheckout("premium_annual");
      if (checkout.provider === "fake") {
        await api.billing.completeFakeCheckout(checkout.subscription_id);
        setStatusMsg("Upgraded to Float Premium.");
      } else {
        setStatusMsg(`Checkout initiated (${formatINR(checkout.amount_paise / 100)}). Complete payment in Razorpay.`);
      }
      setUpgradeOpen(false);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      await loadProfile(true);
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    } finally {
      setUpgrading(false);
    }
  };

  const isPremium = entitlements?.plan === "premium_annual";

  return (
    <Screen edges={["top", "bottom"]} refreshing={refreshing} onRefresh={() => void loadProfile(true)}>
      <View style={styles.topRow}>
        <Text style={[styles.title, { color: palette.ink, fontFamily: fontSemiBold }]}>{t.profile.title}</Text>
        <Button label={t.profile.done} variant="ghost" onPress={() => router.back()} />
      </View>

      {loading && !entitlements && !errorMsg && (
        <View style={{ gap: 8 }} testID="profile-skeleton">
          <Skeleton height={84} />
          <Skeleton height={84} />
        </View>
      )}

      {errorMsg && (
        <Card style={{ borderColor: palette.bad, backgroundColor: palette.soft }}>
          <Text accessibilityRole="alert" style={{ color: palette.bad, fontFamily: fontBody }}>{errorMsg}</Text>
          <Button label="Retry" variant="ghost" onPress={() => void loadProfile(true)} />
        </Card>
      )}

      {statusMsg && (
        <Card style={{ borderColor: palette.ok }}>
          <Text style={{ color: palette.ok, fontFamily: fontSemiBold, fontSize: 13 }}>{statusMsg}</Text>
        </Card>
      )}

      {entitlements && (
        <Card testID="entitlements-card">
          <View style={styles.topRow}>
            <SectionTitle>{t.profile.subscriptionTitle}</SectionTitle>
            <Badge label={isPremium ? "Premium" : "Free"} tone={isPremium ? "ok" : "ocean"} />
          </View>
          <Text style={{ color: palette.cardMute, fontSize: 12, fontFamily: fontBody }}>
            Uploads: {entitlements.usage.uploads_per_month} / {entitlements.limits.uploads_per_month} · Float.ai today:{" "}
            {entitlements.usage.chat_per_day} / {entitlements.limits.chat_per_day}
          </Text>
          <Text style={{ color: palette.cardMute, fontSize: 12, fontFamily: fontBody }}>
            Goals: {entitlements.usage.goals} / {entitlements.limits.goals} · Recurring:{" "}
            {entitlements.usage.recurring} / {entitlements.limits.recurring}
          </Text>
          {!isPremium ? (
            <Button label="Upgrade to Float Premium" onPress={() => setUpgradeOpen(true)} testID="open-upgrade-btn" />
          ) : (
            subscription && !subscription.cancel_at_period_end && (
              <Button
                label="Cancel Renewal"
                variant="secondary"
                onPress={async () => {
                  await getMobileApiClient().billing.cancelSubscription();
                  await loadProfile(true);
                }}
              />
            )
          )}
        </Card>
      )}

      <Card>
        <SectionTitle>{t.profile.language}</SectionTitle>
        <View style={styles.row}>
          {(["en", "ml", "manglish"] as Language[]).map((lang) => (
            <Chip
              key={lang}
              label={lang === "en" ? "English" : lang === "ml" ? "മലയാളം (Draft)" : "Manglish (Draft)"}
              active={language === lang}
              onPress={() => setLanguage(lang)}
            />
          ))}
        </View>
      </Card>

      <Card>
        <SectionTitle>{t.profile.theme}</SectionTitle>
        <View style={styles.row}>
          {(["system", "light", "dark"] as ThemeMode[]).map((mode) => (
            <Chip key={mode} label={mode} active={themeMode === mode} onPress={() => setThemeMode(mode)} />
          ))}
        </View>
      </Card>

      <Card>
        <View style={styles.switchRow}>
          <Text style={{ color: palette.ink, flex: 1, fontFamily: fontBody }}>{t.profile.hideAmounts}</Text>
          <Switch accessibilityLabel={t.profile.hideAmounts} value={hideAmounts} onValueChange={toggleHideAmounts} />
        </View>
        <View style={styles.switchRow}>
          <Text style={{ color: palette.ink, flex: 1, fontFamily: fontBody }}>{t.profile.screenCapture}</Text>
          <Switch
            accessibilityLabel={t.profile.screenCapture}
            value={screenCaptureProtected}
            onValueChange={setScreenCaptureProtected}
          />
        </View>
        <View style={styles.switchRow}>
          <Text style={{ color: palette.ink, flex: 1, fontFamily: fontBody }}>Haptic feedback</Text>
          <Switch
            accessibilityLabel="Haptic feedback"
            value={hapticsEnabled}
            onValueChange={setHapticsEnabled}
            testID="profile-haptics-switch"
          />
        </View>
        <View style={styles.switchRow}>
          <Text style={{ color: palette.ink, flex: 1, fontFamily: fontBody }}>AI Data Processing Consent</Text>
          <Switch
            accessibilityLabel="AI Data Processing Consent"
            value={aiConsent}
            onValueChange={async (val) => {
              setAiConsent(val);
              await getMobileApiClient().auth.updateConsent({ ai_data_processing_consent: val }).catch(() => undefined);
            }}
          />
        </View>
      </Card>

      <Card>
        <SectionTitle>Account, Sessions &amp; DPDP Data</SectionTitle>
        <Text style={{ color: palette.ink, fontFamily: fontSemiBold }}>{t.profile.signInMethods}: {methodsCount}</Text>
        <View style={{ gap: 8, marginTop: 6 }}>
          <Button
            label={`${t.profile.sessions} (${sessions.length})`}
            variant="secondary"
            onPress={() => setSessionsOpen(true)}
            testID="manage-sessions-btn"
          />
          <Button
            label="Manage Sign-In Methods"
            variant="secondary"
            onPress={() => setMethodsOpen(true)}
            testID="manage-methods-btn"
          />
          <Button
            label={t.verifyEmail.title}
            variant="secondary"
            onPress={() => router.push("/verify-email")}
            testID="open-verify-email-btn"
          />
          <Button label={t.profile.exportData} variant="secondary" onPress={() => void handleExportData()} testID="export-data-btn" />
          <Button
            label="Purge Float.ai History"
            variant="secondary"
            testID="purge-assistant-btn"
            onPress={() => {
              const runPurge = async () => {
                await getMobileApiClient().assistant.purgeConversations();
                setStatusMsg("Float.ai conversation history purged.");
              };
              void runPurge().catch((err) => {
                const mapped = mapApiError(err);
                if (mapped.isReauthRequired) {
                  setPendingSensitiveAction(() => runPurge);
                  setReauthOpen(true);
                } else {
                  setErrorMsg(mapped.message);
                }
              });
            }}
          />
          <Button label={t.profile.deleteAccount} variant="ghost" onPress={() => setDeleteOpen(true)} testID="delete-account-btn" />
        </View>
        <Text style={{ color: palette.cardMute, fontSize: 12, fontFamily: fontBody, marginTop: 6 }}>{t.profile.about}</Text>
      </Card>

      {smsSupported && smsMeta && (
        <Card>
          <SectionTitle>Auto-tracking (SMS)</SectionTitle>
          <Text style={{ color: palette.ink, fontFamily: fontBody, fontSize: 13 }}>
            Status: {smsMeta.paused ? "Paused" : "Active"} • Last sync:{" "}
            {smsMeta.lastScannedMs ? formatISTDate(smsMeta.lastScannedMs) : "Never"}
          </Text>
          <Text style={{ color: palette.mute, fontFamily: fontBody, fontSize: 12, marginTop: 4 }}>
            Counts only — Financial read: {smsMeta.counts.financialRead} • Parsed: {smsMeta.counts.parsed} • Unparsed:{" "}
            {smsMeta.counts.unparsed}
          </Text>
          {smsMeta.counts.unparsedBySender && Object.keys(smsMeta.counts.unparsedBySender).length > 0 && (
            <Text style={{ color: palette.mute, fontFamily: fontBody, fontSize: 11, marginTop: 2 }}>
              Unparsed by sender:{" "}
              {Object.entries(smsMeta.counts.unparsedBySender)
                .map(([sender, count]) => `${sender}: ${count}`)
                .join(" • ")}
            </Text>
          )}
          <View style={styles.switchRow}>
            <Text style={{ color: palette.ink, flex: 1, fontFamily: fontBody }}>Pause SMS auto-tracking</Text>
            <Switch
              accessibilityLabel="Pause SMS auto-tracking"
              value={smsMeta.paused}
              onValueChange={async (paused) => setSmsMeta(await saveSmsSyncMeta({ paused }))}
            />
          </View>
          <View style={styles.switchRow}>
            <Text style={{ color: palette.ink, flex: 1, fontFamily: fontBody }}>
              New transaction notification (no amounts shown)
            </Text>
            <Switch
              accessibilityLabel="New transaction notification"
              value={smsMeta.notificationsEnabled}
              onValueChange={async (notificationsEnabled) => setSmsMeta(await saveSmsSyncMeta({ notificationsEnabled }))}
            />
          </View>
          <View style={[styles.row, { marginTop: 6 }]}>
            {([30, 90, 180] as const).map((days) => (
              <Chip
                key={days}
                label={`${days}d`}
                active={smsMeta.windowDays === days}
                onPress={async () => setSmsMeta(await saveSmsSyncMeta({ windowDays: days }))}
              />
            ))}
          </View>
          <View style={{ gap: 8, marginTop: 10 }}>
            <Button label="Scan / Review SMS" variant="secondary" onPress={() => router.push("/sms-scan")} testID="profile-sms-scan-btn" />
            <Button label="SMS Consent & Permissions" variant="secondary" onPress={() => router.push("/sms-consent")} />
            <Button
              label="Delete my SMS data"
              variant="secondary"
              onPress={async () => {
                const res = await getMobileApiClient().plan.purgeSmsTransactions();
                setSmsStatusMsg(`Deleted ${res.deleted_transactions} SMS transaction(s).`);
              }}
              testID="profile-sms-purge-btn"
            />
            <Button
              label="Withdraw SMS Consent"
              variant="secondary"
              onPress={async () => {
                await getMobileApiClient().plan.withdrawSmsConsent();
                setSmsStatusMsg("SMS tracking consent withdrawn.");
              }}
            />
            {smsStatusMsg && <Text style={{ color: palette.ok, fontSize: 12 }}>{smsStatusMsg}</Text>}
          </View>
        </Card>
      )}

      <Button
        label={t.profile.logout}
        variant="secondary"
        testID="logout-btn"
        onPress={async () => {
          await logout();
          router.replace("/login");
        }}
      />

      <Sheet visible={upgradeOpen} title="Float Premium" onClose={() => setUpgradeOpen(false)}>
        <Text style={{ color: palette.ink, fontSize: 13, fontFamily: fontBody }}>
          Unlock higher monthly statement uploads, expanded Float.ai daily turns, unlimited goals, and PDF report packs. Fraud safety &amp; 1930 remain free forever.
        </Text>
        <Button label={upgrading ? "Starting checkout..." : "Upgrade Annual Plan"} onPress={() => void handleUpgradeCheckout()} disabled={upgrading} testID="confirm-upgrade-btn" />
      </Sheet>

      <Sheet visible={sessionsOpen} title={t.profile.sessions} onClose={() => setSessionsOpen(false)}>
        {sessions.map((s) => (
          <View key={s.id} style={styles.sessionRow}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: palette.ink, fontSize: 13, fontFamily: fontSemiBold }}>{s.device_label || "Device session"}</Text>
              <Text style={{ color: palette.cardMute, fontSize: 11 }}>{s.ip_address || "Active"}</Text>
            </View>
            <Pressable
              onPress={() => void handleRevokeSession(s.id)}
              accessibilityRole="button"
              style={styles.revokeBtn}
            >
              <Text style={{ color: palette.bad, fontSize: 12, fontFamily: fontSemiBold }}>Revoke</Text>
            </Pressable>
          </View>
        ))}
        <Button
          label="Log out all other devices"
          variant="secondary"
          onPress={async () => {
            await getMobileApiClient().auth.logoutAll();
            setSessionsOpen(false);
            await loadProfile(true);
          }}
        />
      </Sheet>

      <Sheet visible={deleteOpen} title={t.profile.deleteAccount} onClose={() => setDeleteOpen(false)}>
        <Text style={{ color: palette.cardMute, fontSize: 12, fontFamily: fontBody }}>
          Enter your password to schedule DPDP account deletion. You can cancel during the grace period.
        </Text>
        <TextInput
          value={reauthPassword}
          onChangeText={setReauthPassword}
          secureTextEntry
          placeholder="Current password"
          placeholderTextColor={palette.cardMute}
          accessibilityLabel="Confirm password for deletion"
          style={[styles.input, { borderColor: palette.cardLine, color: palette.ink }]}
        />
        <Button label="Confirm Delete Account" onPress={() => void handleDeleteAccount()} testID="confirm-delete-btn" />
      </Sheet>

      <Sheet visible={methodsOpen} title={t.profile.signInMethods} onClose={() => setMethodsOpen(false)}>
        <Text style={{ color: palette.cardMute, fontSize: 12, fontFamily: fontBody }}>
          Link a phone number to sign in with OTP or recover your account.
        </Text>
        <TextInput
          value={linkPhoneNumber}
          onChangeText={setLinkPhoneNumber}
          keyboardType="phone-pad"
          placeholder="+919876543210"
          placeholderTextColor={palette.cardMute}
          accessibilityLabel={t.phoneAuth.phoneLabel}
          testID="link-phone-input"
          style={[styles.input, { borderColor: palette.cardLine, color: palette.ink }]}
        />
        <Button
          label={t.phoneAuth.sendOtp}
          testID="link-phone-send"
          onPress={async () => {
            try {
              await getMobileApiClient().auth.linkPhone({ phone_number: linkPhoneNumber.trim() });
              setLinkOtpSent(true);
              setStatusMsg(t.phoneAuth.otpSent);
            } catch (err) {
              const mapped = mapApiError(err);
              if (mapped.isReauthRequired) {
                setPendingSensitiveAction(() => async () => {
                  await getMobileApiClient().auth.linkPhone({ phone_number: linkPhoneNumber.trim() });
                  setLinkOtpSent(true);
                  setStatusMsg(t.phoneAuth.otpSent);
                });
                setMethodsOpen(false);
                setReauthOpen(true);
              } else {
                setErrorMsg(mapped.message);
              }
            }
          }}
        />
        {linkOtpSent && (
          <>
            <TextInput
              value={linkPhoneOtp}
              onChangeText={setLinkPhoneOtp}
              keyboardType="number-pad"
              placeholder="123456"
              placeholderTextColor={palette.cardMute}
              accessibilityLabel={t.phoneAuth.otpLabel}
              testID="link-phone-otp-input"
              style={[styles.input, { borderColor: palette.cardLine, color: palette.ink }]}
            />
            <Button
              label={t.phoneAuth.verifyCta}
              testID="link-phone-verify"
              onPress={async () => {
                try {
                  await getMobileApiClient().auth.verifyLinkPhoneOtp({
                    phone_number: linkPhoneNumber.trim(),
                    otp: linkPhoneOtp.trim(),
                  });
                  setMethodsOpen(false);
                  setStatusMsg("Phone number linked.");
                  await loadProfile(true);
                } catch (err) {
                  setErrorMsg(mapApiError(err).message);
                }
              }}
            />
          </>
        )}
      </Sheet>

      <Sheet visible={reauthOpen} title="Confirm your identity" onClose={() => setReauthOpen(false)}>
        <Text style={{ color: palette.cardMute, fontSize: 12, fontFamily: fontBody }}>
          Enter your password to complete this sensitive action.
        </Text>
        <TextInput
          value={reauthPassword}
          onChangeText={setReauthPassword}
          secureTextEntry
          placeholder="Current password"
          placeholderTextColor={palette.cardMute}
          accessibilityLabel="Step-up password"
          testID="reauth-password-input"
          style={[styles.input, { borderColor: palette.cardLine, color: palette.ink }]}
        />
        <Button
          label="Confirm & Continue"
          testID="reauth-submit-btn"
          onPress={async () => {
            try {
              await getMobileApiClient().auth.reauth({ method: "password", password: reauthPassword });
              setReauthOpen(false);
              if (pendingSensitiveAction) {
                const fn = pendingSensitiveAction;
                setPendingSensitiveAction(null);
                await fn();
              }
            } catch (err) {
              setErrorMsg(mapApiError(err).message);
            }
          }}
        />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: FLOAT_SPACING.sm },
  title: { fontSize: 22, fontWeight: "700", flexShrink: 1 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: FLOAT_SPACING.sm },
  switchRow: { flexDirection: "row", alignItems: "center", gap: FLOAT_SPACING.sm, minHeight: FLOAT_SPACING.minTouchTarget },
  sessionRow: { flexDirection: "row", alignItems: "center", paddingVertical: 6 },
  revokeBtn: { minWidth: 48, minHeight: 48, justifyContent: "center", alignItems: "center" },
  input: {
    borderWidth: 1,
    borderRadius: FLOAT_RADII.sm,
    paddingHorizontal: 10,
    minHeight: FLOAT_SPACING.minTouchTarget,
    fontSize: 14,
  },
});
