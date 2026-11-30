import React, { useCallback, useEffect, useState } from "react";
import { Share, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { FLOAT_RADII, FLOAT_SPACING, FLOAT_TYPOGRAPHY, type ThemeMode } from "@float/ui-tokens";
import type { EntitlementsResponse } from "@float/api-client";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { mapApiError } from "@/lib/errors";
import type { Language } from "@/lib/i18n";
import { UpgradeSheet } from "@/components/UpgradeSheet";
import { Badge, Button, Card, Chip, Screen, SectionTitle, Sheet } from "@/components/ui";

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
    logout,
  } = useApp();

  const [sessions, setSessions] = useState<any[]>([]);
  const [methods, setMethods] = useState<any[]>([]);
  const [ent, setEnt] = useState<EntitlementsResponse | null>(null);
  const [upgradeOpen, setUpgradeOpen] = useState(false);

  const [reauthOpen, setReauthOpen] = useState(false);
  const [reauthPassword, setReauthPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePhrase, setDeletePhrase] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fontBody = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamRegular : FLOAT_TYPOGRAPHY.bodyFamily;
  const fontSemiBold = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamSemiBold : FLOAT_TYPOGRAPHY.headingFamily;

  const loadProfileData = useCallback(async () => {
    try {
      const api = getMobileApiClient();
      const [s, m, e] = await Promise.all([
        api.auth.getSessions().catch(() => []),
        api.auth.getMethods().catch(() => ({ methods: [] })),
        api.billing.getEntitlements().catch(() => null),
      ]);
      setSessions(Array.isArray(s) ? s : []);
      setMethods(Array.isArray(m?.methods) ? m.methods : []);
      setEnt(e);
    } catch {
      // ignore offline preview errors
    }
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      void loadProfileData();
    }, 0);
    return () => clearTimeout(id);
  }, [loadProfileData]);

  const handleExport = async () => {
    setErrorMsg(null);
    try {
      const payload = await getMobileApiClient().auth.exportData();
      await Share.share({ message: JSON.stringify(payload, null, 2) }).catch(() => undefined);
      setStatusMsg("Personal data export generated.");
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    }
  };

  const handleStepUpAndPassword = async () => {
    setErrorMsg(null);
    try {
      const api = getMobileApiClient();
      await api.auth.reauth({ method: "password", password: reauthPassword });
      if (newPassword.trim()) {
        await api.auth.setPassword({ password: newPassword.trim() });
      }
      setReauthOpen(false);
      setReauthPassword("");
      setNewPassword("");
      setStatusMsg("Security verification succeeded.");
      await loadProfileData();
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    }
  };

  const handleDeleteAccount = async () => {
    if (deletePhrase.trim() !== "DELETE MY ACCOUNT") {
      setErrorMsg('Type "DELETE MY ACCOUNT" exactly to confirm.');
      return;
    }
    setErrorMsg(null);
    try {
      await getMobileApiClient().auth.deleteAccount("DELETE MY ACCOUNT");
      setDeleteOpen(false);
      await logout();
      router.replace("/login");
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    }
  };

  return (
    <Screen edges={["top", "bottom"]}>
      <View style={styles.topRow}>
        <Text style={[styles.title, { color: palette.ink, fontFamily: fontSemiBold }]}>{t.profile.title}</Text>
        <Button label="Done" variant="ghost" onPress={() => router.back()} />
      </View>

      {statusMsg && (
        <Card style={{ borderColor: palette.ok, backgroundColor: palette.soft }}>
          <Text style={{ color: palette.ok, fontFamily: fontSemiBold }}>{statusMsg}</Text>
        </Card>
      )}
      {errorMsg && (
        <Card style={{ borderColor: palette.bad, backgroundColor: palette.soft }}>
          <Text accessibilityRole="alert" style={{ color: palette.bad, fontFamily: fontBody }}>{errorMsg}</Text>
        </Card>
      )}

      <Card>
        <View style={styles.topRow}>
          <SectionTitle>Subscription</SectionTitle>
          <Badge label={ent?.plan === "premium_annual" ? "Premium" : "Free"} tone={ent?.plan === "premium_annual" ? "ok" : "neutral"} />
        </View>
        {ent && (
          <Text style={{ color: palette.mute, fontSize: 12, marginBottom: 8 }}>
            Uploads {ent.usage.uploads_per_month}/{ent.limits.uploads_per_month} • Chat {ent.usage.chat_per_day}/{ent.limits.chat_per_day}
          </Text>
        )}
        <Button label="Manage Plan & Limits" variant="secondary" onPress={() => setUpgradeOpen(true)} testID="profile-upgrade-btn" />
      </Card>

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
          <Switch accessibilityLabel={t.profile.screenCapture} value={screenCaptureProtected} onValueChange={setScreenCaptureProtected} />
        </View>
      </Card>

      <Card>
        <SectionTitle>Security, Sessions & Privacy</SectionTitle>
        <Text style={{ color: palette.ink, fontFamily: fontSemiBold, marginBottom: 6 }}>
          {t.profile.signInMethods}: {methods.length} • {t.profile.sessions}: {sessions.length}
        </Text>
        <View style={{ gap: 8 }}>
          <Button label="Step-Up Re-auth & Password" variant="secondary" onPress={() => setReauthOpen(true)} />
          {sessions.slice(0, 2).map((s) => (
            <Button
              key={s.id}
              label={`Revoke session (${s.device_label || "Device"})`}
              variant="secondary"
              onPress={async () => {
                await getMobileApiClient().auth.revokeSession(s.id);
                await loadProfileData();
              }}
            />
          ))}
          <Button label={t.profile.exportData} variant="secondary" onPress={handleExport} testID="profile-export-btn" />
          <Button label={t.profile.deleteAccount} variant="secondary" onPress={() => setDeleteOpen(true)} testID="profile-delete-btn" />
        </View>
      </Card>

      <Button
        label={t.profile.logout}
        variant="secondary"
        testID="logout-btn"
        onPress={async () => {
          await logout();
          router.replace("/login");
        }}
      />

      <UpgradeSheet visible={upgradeOpen} onClose={() => setUpgradeOpen(false)} onUpgraded={() => void loadProfileData()} />

      <Sheet visible={reauthOpen} onClose={() => setReauthOpen(false)} title="Step-Up Verification">
        <View style={{ gap: 10 }}>
          <TextInput value={reauthPassword} onChangeText={setReauthPassword} secureTextEntry placeholder="Current password" placeholderTextColor={palette.mute} style={[styles.input, { color: palette.ink, borderColor: palette.line }]} />
          <TextInput value={newPassword} onChangeText={setNewPassword} secureTextEntry placeholder="New password (optional)" placeholderTextColor={palette.mute} style={[styles.input, { color: palette.ink, borderColor: palette.line }]} />
          <Button label="Verify & Save" onPress={handleStepUpAndPassword} />
        </View>
      </Sheet>

      <Sheet visible={deleteOpen} onClose={() => setDeleteOpen(false)} title="Delete Account">
        <View style={{ gap: 10 }}>
          <Text style={{ color: palette.bad, fontSize: 13 }}>
            Type DELETE MY ACCOUNT to schedule permanent deletion (14-day grace period).
          </Text>
          <TextInput
            value={deletePhrase}
            onChangeText={setDeletePhrase}
            placeholder="DELETE MY ACCOUNT"
            placeholderTextColor={palette.mute}
            style={[styles.input, { color: palette.ink, borderColor: palette.line }]}
            testID="profile-delete-confirm-input"
          />
          <Button label="Confirm Delete Account" onPress={handleDeleteAccount} testID="profile-delete-confirm-btn" />
        </View>
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: FLOAT_SPACING.sm },
  title: { fontSize: 22, fontWeight: "700", flexShrink: 1 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: FLOAT_SPACING.sm },
  switchRow: { flexDirection: "row", alignItems: "center", gap: FLOAT_SPACING.sm, minHeight: FLOAT_SPACING.minTouchTarget },
  input: { borderWidth: 1, borderRadius: FLOAT_RADII.sm, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
});
