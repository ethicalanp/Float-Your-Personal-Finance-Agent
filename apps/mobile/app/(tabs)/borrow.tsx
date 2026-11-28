import React, { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { FLOAT_RADII, FLOAT_SPACING } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { mapApiError } from "@/lib/errors";

export default function BorrowTabScreen() {
  const { palette } = useApp();
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [band, setBand] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await getMobileApiClient().borrow.assess().catch(() => null);
        setBand(res?.readiness_band ?? null);
      } catch (err) {
        setErrorMsg(mapApiError(err).message);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={[styles.title, { color: palette.ink }]}>Borrow Readiness</Text>
        <Text style={[styles.sub, { color: palette.mute }]}>
          Indicative credit readiness only — not a credit score or loan offer.
        </Text>
        {loading && <ActivityIndicator color={palette.accent} testID="borrow-skeleton" />}
        {errorMsg && (
          <View accessibilityRole="alert" style={[styles.box, { borderColor: palette.bad, backgroundColor: palette.soft }]}>
            <Text style={{ color: palette.bad }}>{errorMsg}</Text>
          </View>
        )}
        {!loading && !errorMsg && (
          <View style={[styles.box, { borderColor: palette.cardLine, backgroundColor: palette.card }]} testID="borrow-empty">
            <Text style={{ color: palette.ink, fontWeight: "700" }}>
              {band ? `Latest indicative band: ${band}` : "No indicative assessment yet"}
            </Text>
            <Text style={{ color: palette.cardMute, fontSize: 13 }}>
              Full EMI & readiness simulation arrives in Milestone 2.
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { padding: FLOAT_SPACING.lg, gap: 14 },
  title: { fontSize: 24, fontWeight: "700" },
  sub: { fontSize: 13 },
  box: { borderRadius: FLOAT_RADII.md, borderWidth: 1, padding: 16, gap: 6 },
});
