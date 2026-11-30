import React, { useEffect, useState } from "react";
import { StyleSheet, Switch, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { FLOAT_SPACING, FLOAT_TYPOGRAPHY, type ThemeMode } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import type { Language } from "@/lib/i18n";
import { Button, Card, Chip, Screen, SectionTitle } from "@/components/ui";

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

  const fontBody = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamRegular : FLOAT_TYPOGRAPHY.bodyFamily;
  const fontSemiBold = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamSemiBold : FLOAT_TYPOGRAPHY.headingFamily;

  useEffect(() => {
    try {
      const api = getMobileApiClient();
      api.auth.getSessions().then((s) => setSessionsCount(Array.isArray(s) ? s.length : 0)).catch(() => {});
      api.auth.getMethods().then((m) => setMethodsCount(m?.methods?.length ?? 0)).catch(() => {});
    } catch {
      // Ignore API client configuration errors in offline/preview builds
    }
  }, []);

  return (
    <Screen edges={["top", "bottom"]}>
      <View style={styles.topRow}>
        <Text style={[styles.title, { color: palette.ink, fontFamily: fontSemiBold }]}>{t.profile.title}</Text>
        <Button label="Done" variant="ghost" onPress={() => router.back()} />
      </View>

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
            <Chip
              key={mode}
              label={mode}
              active={themeMode === mode}
              onPress={() => setThemeMode(mode)}
            />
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
      </Card>

      <Card>
        <Text style={{ color: palette.ink, fontFamily: fontSemiBold }}>{t.profile.signInMethods}: {methodsCount}</Text>
        <Text style={{ color: palette.ink, fontFamily: fontSemiBold }}>{t.profile.sessions}: {sessionsCount}</Text>
        <Text style={{ color: palette.ocean, fontFamily: fontSemiBold }}>{t.profile.exportData}</Text>
        <Text style={{ color: palette.bad, fontFamily: fontSemiBold }}>{t.profile.deleteAccount}</Text>
        <Text style={{ color: palette.cardMute, fontSize: 12, fontFamily: fontBody }}>{t.profile.about}</Text>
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
    </Screen>
  );
}

const styles = StyleSheet.create({
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: FLOAT_SPACING.sm },
  title: { fontSize: 22, fontWeight: "700", flexShrink: 1 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: FLOAT_SPACING.sm },
  switchRow: { flexDirection: "row", alignItems: "center", gap: FLOAT_SPACING.sm, minHeight: FLOAT_SPACING.minTouchTarget },
});
