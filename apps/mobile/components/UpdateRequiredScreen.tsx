import React from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";
import { Button, Card, Screen } from "@/components/ui";

export function UpdateRequiredScreen() {
  const { palette, t, updateRequired, language } = useApp();
  if (!updateRequired) return null;

  const fontDisplay = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamBold : FLOAT_TYPOGRAPHY.displayFamily;
  const fontBody = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamRegular : FLOAT_TYPOGRAPHY.bodyFamily;

  return (
    <Screen edges={["top", "bottom"]} contentStyle={styles.container}>
      <Card testID="update-required-card">
        <View style={styles.content}>
          <Text style={[styles.title, { color: palette.ink, fontFamily: fontDisplay }]}>
            {t.updateGate.title}
          </Text>
          <Text style={[styles.body, { color: palette.mute, fontFamily: fontBody }]}>
            {t.updateGate.body}
          </Text>
          {updateRequired.minSupportedVersion && (
            <Text style={[styles.meta, { color: palette.faint, fontFamily: fontBody }]}>
              {t.updateGate.minVersionLabel}: {updateRequired.minSupportedVersion}
            </Text>
          )}
          <Button
            label={t.updateGate.cta}
            testID="update-required-cta"
            onPress={() => {
              void Linking.openURL(updateRequired.updateUrl);
            }}
          />
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, justifyContent: "center", padding: FLOAT_SPACING.lg },
  content: { gap: FLOAT_SPACING.md },
  title: { fontSize: 22, fontWeight: "700" },
  body: { fontSize: 14, lineHeight: 21 },
  meta: { fontSize: 12 },
});
