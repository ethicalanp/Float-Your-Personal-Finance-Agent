import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { FLOAT_RADII, FLOAT_SPACING, type ThemeMode } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import type { Language } from "@/lib/i18n";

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
  const [sessionsCount, setSessionsCount] = useState(0);
  const [methodsCount, setMethodsCount] = useState(0);

  useEffect(() => {
    const api = getMobileApiClient();
    api.auth.getSessions().then((s) => setSessionsCount(Array.isArray(s) ? s.length : 0)).catch(() => {});
    api.auth.getMethods().then((m) => setMethodsCount(m?.methods?.length ?? 0)).catch(() => {});
  }, []);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.topRow}>
          <Text style={[styles.title, { color: palette.ink }]}>{t.profile.title}</Text>
          <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.backBtn}>
            <Text style={{ color: palette.accent, fontWeight: "600" }}>Done</Text>
          </Pressable>
        </View>

        <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.cardLine }]}>
          <Text style={[styles.label, { color: palette.cardMute }]}>{t.profile.language}</Text>
          <View style={styles.row}>
            {(["en", "ml", "manglish"] as Language[]).map((lang) => (
              <Pressable
                key={lang}
                accessibilityRole="button"
                onPress={() => setLanguage(lang)}
                style={[styles.chip, { backgroundColor: language === lang ? palette.accent : palette.cardSoft }]}
              >
                <Text style={{ color: language === lang ? "#ffffff" : palette.ink, fontWeight: "600" }}>
                  {lang === "en" ? "English" : lang === "ml" ? "മലയാളം (Draft)" : "Manglish (Draft)"}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.cardLine }]}>
          <Text style={[styles.label, { color: palette.cardMute }]}>{t.profile.theme}</Text>
          <View style={styles.row}>
            {(["system", "light", "dark"] as ThemeMode[]).map((mode) => (
              <Pressable
                key={mode}
                accessibilityRole="button"
                onPress={() => setThemeMode(mode)}
                style={[styles.chip, { backgroundColor: themeMode === mode ? palette.accent : palette.cardSoft }]}
              >
                <Text style={{ color: themeMode === mode ? "#ffffff" : palette.ink, fontWeight: "600" }}>{mode}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.cardLine }]}>
          <View style={styles.switchRow}>
            <Text style={{ color: palette.ink, flex: 1 }}>{t.profile.hideAmounts}</Text>
            <Switch accessibilityLabel={t.profile.hideAmounts} value={hideAmounts} onValueChange={toggleHideAmounts} />
          </View>
          <View style={styles.switchRow}>
            <Text style={{ color: palette.ink, flex: 1 }}>{t.profile.screenCapture}</Text>
            <Switch
              accessibilityLabel={t.profile.screenCapture}
              value={screenCaptureProtected}
              onValueChange={setScreenCaptureProtected}
            />
          </View>
        </View>

        <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.cardLine }]}>
          <Text style={{ color: palette.ink, fontWeight: "600" }}>{t.profile.signInMethods}: {methodsCount}</Text>
          <Text style={{ color: palette.ink, fontWeight: "600" }}>{t.profile.sessions}: {sessionsCount}</Text>
          <Text style={{ color: palette.agent, fontWeight: "600" }}>{t.profile.exportData}</Text>
          <Text style={{ color: palette.bad, fontWeight: "600" }}>{t.profile.deleteAccount}</Text>
          <Text style={{ color: palette.cardMute, fontSize: 12 }}>{t.profile.about}</Text>
        </View>

        <Pressable
          accessibilityRole="button"
          testID="logout-btn"
          onPress={async () => {
            await logout();
            router.replace("/login");
          }}
          style={[styles.logoutBtn, { borderColor: palette.bad }]}
        >
          <Text style={{ color: palette.bad, fontWeight: "700" }}>{t.profile.logout}</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { padding: FLOAT_SPACING.lg, gap: 14 },
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { fontSize: 22, fontWeight: "700" },
  backBtn: { minHeight: FLOAT_SPACING.minTouchTarget, justifyContent: "center" },
  card: { borderRadius: FLOAT_RADII.md, borderWidth: 1, padding: 14, gap: 10 },
  label: { fontSize: 12, fontWeight: "700", textTransform: "uppercase" },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: FLOAT_SPACING.minTouchTarget, paddingHorizontal: 14, borderRadius: FLOAT_RADII.pill, justifyContent: "center" },
  switchRow: { flexDirection: "row", alignItems: "center", minHeight: FLOAT_SPACING.minTouchTarget },
  logoutBtn: { minHeight: FLOAT_SPACING.minTouchTarget, borderRadius: FLOAT_RADII.md, borderWidth: 1, justifyContent: "center", alignItems: "center" },
});
