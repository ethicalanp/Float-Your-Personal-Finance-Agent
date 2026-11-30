import React, { useCallback, useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { FLOAT_RADII, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import type { BorrowAssessResponse } from "@float/api-client";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { mapApiError } from "@/lib/errors";
import { formatINR } from "@/lib/format";
import { Badge, Button, Card, EmptyState, Screen, ScreenHeader, SectionTitle, Skeleton } from "@/components/ui";

export default function BorrowScreen() {
  const router = useRouter();
  const { palette, hideAmounts } = useApp();
  const [loading, setLoading] = useState(true);
  const [assessing, setAssessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [data, setData] = useState<BorrowAssessResponse | null>(null);

  // EMI affordability & what-if inputs
  const [incomeInr, setIncomeInr] = useState("60000");
  const [existingEmiInr, setExistingEmiInr] = useState("5000");
  const [proposedEmiInr, setProposedEmiInr] = useState("10000");
  const [whatIfCutEmiInr, setWhatIfCutEmiInr] = useState("2000");

  const loadLatest = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const latest = await getMobileApiClient().borrow.getLatest();
      setData(latest);
    } catch {
      // No prior assessment yet; user can tap Assess
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      void loadLatest();
    }, 0);
    return () => clearTimeout(id);
  }, [loadLatest]);

  const handleAssess = async () => {
    if (assessing) return;
    setAssessing(true);
    setErrorMsg(null);
    try {
      setData(await getMobileApiClient().borrow.assess());
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    } finally {
      setAssessing(false);
    }
  };

  const emiStats = useMemo(() => {
    const inc = Math.max(1, Number(incomeInr) || 0);
    const existing = Math.max(0, Number(existingEmiInr) || 0);
    const proposed = Math.max(0, Number(proposedEmiInr) || 0);
    const cut = Math.max(0, Number(whatIfCutEmiInr) || 0);
    const total = existing + proposed;
    const dti = Math.round((total / inc) * 1000) / 10;
    const headroom = Math.max(0, inc * 0.35 - total);
    const band = dti <= 35 ? "Comfortable" : dti <= 50 ? "Stretched" : "Over Limit";
    const improvedTotal = Math.max(0, total - cut);
    const improvedDti = Math.round((improvedTotal / inc) * 1000) / 10;
    return { total, dti, headroom, band, improvedDti };
  }, [incomeInr, existingEmiInr, proposedEmiInr, whatIfCutEmiInr]);

  return (
    <Screen>
      <ScreenHeader
        title="Borrow Readiness"
        subtitle="Indicative readiness, EMI & what-if planner"
        onPressBell={() => router.push("/notifications")}
      />

      <Card style={{ backgroundColor: palette.soft }}>
        <Text style={[styles.caption, { color: palette.ink }]}>
          {data?.legal_disclaimer || "Indicative readiness indicator only — not a credit score, bureau pull, or loan offer."}
        </Text>
      </Card>

      {loading && <Skeleton height={120} />}
      {errorMsg && (
        <Card style={{ borderColor: palette.bad, backgroundColor: palette.soft }}>
          <Text accessibilityRole="alert" style={{ color: palette.bad }}>{errorMsg}</Text>
        </Card>
      )}

      <Card testID="borrow-readiness-card">
        <View style={styles.rowBetween}>
          <SectionTitle>Indicative Readiness</SectionTitle>
          {data && (
            <Badge
              label={data.readiness_band || "Indicative"}
              tone={data.readiness_band?.toLowerCase().includes("strong") ? "ok" : "warn"}
            />
          )}
        </View>
        {!data ? (
          <EmptyState title="No readiness check run yet" body="Run an indicative check based on your imported ledger and recurring EMIs." />
        ) : (
          <View style={{ gap: 6, marginBottom: 10 }}>
            <Text style={[styles.figure, { color: palette.ink }]}>
              {data.readiness_score !== null && data.readiness_score !== undefined
                ? `${Math.round(data.readiness_score)} / 100`
                : "Insufficient data"}
            </Text>
            {[...(data.positive_factors || []), ...(data.areas_for_improvement || [])].map((r, idx) => (
              <Text key={idx} style={[styles.caption, { color: palette.mute }]}>• {r}</Text>
            ))}
          </View>
        )}
        <Button label={assessing ? "Assessing..." : "Run Indicative Check"} onPress={handleAssess} loading={assessing} testID="borrow-assess-btn" />
      </Card>

      <Card>
        <SectionTitle>EMI Affordability & What-If Plan</SectionTitle>
        <TextInput value={incomeInr} onChangeText={setIncomeInr} keyboardType="numeric" placeholder="Monthly income INR" placeholderTextColor={palette.mute} style={[styles.input, { color: palette.ink, borderColor: palette.line }]} testID="borrow-income-input" />
        <View style={styles.rowGap}>
          <TextInput value={existingEmiInr} onChangeText={setExistingEmiInr} keyboardType="numeric" placeholder="Existing EMIs" placeholderTextColor={palette.mute} style={[styles.input, { flex: 1, color: palette.ink, borderColor: palette.line }]} />
          <TextInput value={proposedEmiInr} onChangeText={setProposedEmiInr} keyboardType="numeric" placeholder="Proposed EMI" placeholderTextColor={palette.mute} style={[styles.input, { flex: 1, color: palette.ink, borderColor: palette.line }]} />
        </View>
        <TextInput value={whatIfCutEmiInr} onChangeText={setWhatIfCutEmiInr} keyboardType="numeric" placeholder="What-if: reduce EMI by INR" placeholderTextColor={palette.mute} style={[styles.input, { color: palette.ink, borderColor: palette.line }]} />

        <View style={{ marginTop: 10, gap: 4 }}>
          <Badge label={`${emiStats.band} (DTI ${emiStats.dti}%)`} tone={emiStats.dti <= 35 ? "ok" : emiStats.dti <= 50 ? "warn" : "bad"} />
          <Text style={[styles.caption, { color: palette.ink }]}>
            Safe 35% headroom left: {formatINR(emiStats.headroom, { hideAmount: hideAmounts })}/mo
          </Text>
          <Text style={[styles.caption, { color: palette.ok }]}>
            What-if improvement: reducing EMI by {formatINR(Number(whatIfCutEmiInr) || 0, { hideAmount: hideAmounts })} lowers DTI to {emiStats.improvedDti}%.
          </Text>
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  rowGap: { flexDirection: "row", gap: 8 },
  figure: { fontSize: 26, fontWeight: "700", fontVariant: ["tabular-nums"], marginTop: 4 },
  caption: { fontSize: 12, lineHeight: 17, marginTop: 3, fontFamily: FLOAT_TYPOGRAPHY.bodyFamily },
  input: { borderWidth: 1, borderRadius: FLOAT_RADII.sm, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, marginTop: 8 },
});
