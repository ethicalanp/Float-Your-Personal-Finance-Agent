import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { FLOAT_RADII, FLOAT_SPACING } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { formatINR } from "@/lib/format";
import { mapApiError } from "@/lib/errors";

export default function PlanTabScreen() {
  const { palette, hideAmounts } = useApp();
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [incomePaise, setIncomePaise] = useState<number | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await getMobileApiClient().plan.getBudget();
        setIncomePaise(res?.plan?.monthly_income_paise ?? null);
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
        <Text style={[styles.title, { color: palette.ink }]}>Plan Hub</Text>
        <Text style={[styles.sub, { color: palette.mute }]}>
          Budget, recurring bills, goals, emergency fund, subscriptions, net worth & SIP calculators.
        </Text>

        {loading && <ActivityIndicator color={palette.accent} testID="plan-skeleton" />}
        {errorMsg && (
          <View accessibilityRole="alert" style={[styles.box, { borderColor: palette.bad, backgroundColor: palette.soft }]}>
            <Text style={{ color: palette.bad }}>{errorMsg}</Text>
          </View>
        )}
        {!loading && !errorMsg && incomePaise === null && (
          <View style={[styles.box, { borderColor: palette.cardLine, backgroundColor: palette.card }]} testID="plan-empty">
            <Text style={{ color: palette.ink, fontWeight: "600" }}>No budget plan saved yet.</Text>
            <Text style={{ color: palette.cardMute, fontSize: 13 }}>Full interactive Plan modules arrive in Milestone 2.</Text>
          </View>
        )}
        {!loading && incomePaise !== null && (
          <View style={[styles.box, { borderColor: palette.cardLine, backgroundColor: palette.card }]}>
            <Text style={{ color: palette.cardMute, fontSize: 12 }}>Monthly planned income</Text>
            <Text style={{ color: palette.ink, fontSize: 22, fontWeight: "700", fontVariant: ["tabular-nums"] }}>
              {formatINR(incomePaise / 100, { hideAmount: hideAmounts })}
            </Text>
          </View>
        )}

        <View style={styles.stubs}>
          {["Budget", "Recurring & Bills", "Goals & Emergency", "Subscriptions & Net Worth", "SIP Calculators"].map((item) => (
            <Pressable
              key={item}
              accessibilityRole="button"
              style={[styles.stubBtn, { backgroundColor: palette.card, borderColor: palette.cardLine }]}
            >
              <Text style={{ color: palette.ink, fontWeight: "600" }}>{item} (Milestone 2)</Text>
            </Pressable>
          ))}
        </View>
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
  stubs: { gap: 8 },
  stubBtn: { minHeight: FLOAT_SPACING.minTouchTarget, borderRadius: FLOAT_RADII.md, borderWidth: 1, paddingHorizontal: 16, justifyContent: "center" },
});
