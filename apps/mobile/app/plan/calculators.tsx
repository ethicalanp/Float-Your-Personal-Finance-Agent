import React, { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import Svg, { Rect } from "react-native-svg";
import { FLOAT_RADII, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import {
  ApiError,
  type InsuranceGapResponse,
  type SipProjectionResponse,
  type TaxComparisonResponse,
} from "@float/api-client";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { mapApiError } from "@/lib/errors";
import { formatINR } from "@/lib/format";
import { UpgradeSheet } from "@/components/UpgradeSheet";
import { Badge, Button, Card, Screen, ScreenHeader, SectionTitle } from "@/components/ui";

export default function CalculatorsScreen() {
  const router = useRouter();
  const { palette, hideAmounts } = useApp();
  const [tab, setTab] = useState<"sip" | "insurance" | "tax">("sip");
  const [busy, setBusy] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [upgradeReason, setUpgradeReason] = useState<string | null>(null);

  // SIP state
  const [sipMode, setSipMode] = useState<"forward" | "reverse">("forward");
  const [monthlyInr, setMonthlyInr] = useState("10000");
  const [targetCorpusInr, setTargetCorpusInr] = useState("2500000");
  const [years, setYears] = useState("10");
  const [rate, setRate] = useState("12");
  const [stepUp, setStepUp] = useState("5");
  const [sipRes, setSipRes] = useState<SipProjectionResponse | null>(null);

  // Insurance state
  const [annualIncomeInr, setAnnualIncomeInr] = useState("1200000");
  const [dependents, setDependents] = useState("2");
  const [termCoverInr, setTermCoverInr] = useState("2000000");
  const [healthCoverInr, setHealthCoverInr] = useState("500000");
  const [insRes, setInsRes] = useState<InsuranceGapResponse | null>(null);

  // Tax state
  const [grossInr, setGrossInr] = useState("1200000");
  const [ded80cInr, setDed80cInr] = useState("150000");
  const [ded80dInr, setDed80dInr] = useState("25000");
  const [taxRes, setTaxRes] = useState<TaxComparisonResponse | null>(null);

  const runSip = async () => {
    if (busy) return;
    setBusy(true);
    setErrMsg(null);
    try {
      const res = await getMobileApiClient().plan.calculateSip({
        mode: sipMode,
        monthly_sip_paise: sipMode === "forward" ? Math.round((Number(monthlyInr) || 0) * 100) : undefined,
        target_amount_paise: sipMode === "reverse" ? Math.round((Number(targetCorpusInr) || 0) * 100) : undefined,
        years: Math.max(1, Math.min(50, Number(years) || 10)),
        expected_return_pct: Number(rate) || 12,
        step_up_type: Number(stepUp) > 0 ? "percent" : "none",
        step_up_percent: Number(stepUp) || 0,
      });
      setSipRes(res);
    } catch (err) {
      setErrMsg(mapApiError(err).message);
    } finally {
      setBusy(false);
    }
  };

  const saveScenario = async () => {
    if (busy || !sipRes) return;
    setBusy(true);
    try {
      await getMobileApiClient().billing.saveSipScenario(`SIP ${years}y @ ${rate}%`, {
        years: Number(years),
        rate: Number(rate),
        step_up: Number(stepUp),
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 403 && err.code === "plan_limit_reached") {
        setUpgradeReason(err.message);
        setUpgradeOpen(true);
      } else {
        setErrMsg(mapApiError(err).message);
      }
    } finally {
      setBusy(false);
    }
  };

  const runInsurance = async () => {
    if (busy) return;
    setBusy(true);
    setErrMsg(null);
    try {
      setInsRes(
        await getMobileApiClient().plan.calculateInsuranceGap({
          annual_income_paise: Math.round((Number(annualIncomeInr) || 0) * 100),
          dependants: Math.max(0, Number(dependents) || 0),
          existing_life_cover_paise: Math.round((Number(termCoverInr) || 0) * 100),
          existing_health_cover_paise: Math.round((Number(healthCoverInr) || 0) * 100),
        }),
      );
    } catch (err) {
      setErrMsg(mapApiError(err).message);
    } finally {
      setBusy(false);
    }
  };

  const runTax = async () => {
    if (busy) return;
    setBusy(true);
    setErrMsg(null);
    try {
      setTaxRes(
        await getMobileApiClient().plan.compareTaxRegimes({
          gross_income_paise: Math.round((Number(grossInr) || 0) * 100),
          deduction_80c_paise: Math.round((Number(ded80cInr) || 0) * 100),
          deduction_80d_paise: Math.round((Number(ded80dInr) || 0) * 100),
        }),
      );
    } catch (err) {
      setErrMsg(mapApiError(err).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <ScreenHeader
        title="Financial Calculators"
        subtitle="Deterministic educational projections"
        onPressBell={() => router.push("/notifications")}
      />

      <View style={styles.tabRow}>
        {(
          [
            { k: "sip" as const, label: "SIP" },
            { k: "insurance" as const, label: "Insurance" },
            { k: "tax" as const, label: "Tax Regimes" },
          ]
        ).map((item) => (
          <Pressable
            key={item.k}
            onPress={() => setTab(item.k)}
            style={[
              styles.pill,
              {
                borderColor: tab === item.k ? palette.accent : palette.line,
                backgroundColor: tab === item.k ? palette.soft : palette.card,
              },
            ]}
          >
            <Text style={{ color: palette.ink, fontWeight: "700", fontSize: 13 }}>{item.label}</Text>
          </Pressable>
        ))}
      </View>

      {errMsg && (
        <Card style={{ borderColor: palette.bad, backgroundColor: palette.soft }}>
          <Text accessibilityRole="alert" style={{ color: palette.bad }}>{errMsg}</Text>
        </Card>
      )}

      {tab === "sip" && (
        <Card>
          <View style={styles.tabRow}>
            <Pressable onPress={() => setSipMode("forward")} style={[styles.pill, { borderColor: sipMode === "forward" ? palette.accent : palette.line }]}>
              <Text style={{ color: palette.ink, fontSize: 12 }}>Forward (Monthly → Corpus)</Text>
            </Pressable>
            <Pressable onPress={() => setSipMode("reverse")} style={[styles.pill, { borderColor: sipMode === "reverse" ? palette.accent : palette.line }]}>
              <Text style={{ color: palette.ink, fontSize: 12 }}>Reverse (Target → Monthly)</Text>
            </Pressable>
          </View>
          {sipMode === "forward" ? (
            <TextInput value={monthlyInr} onChangeText={setMonthlyInr} keyboardType="numeric" placeholder="Monthly SIP INR" placeholderTextColor={palette.mute} style={[styles.input, { color: palette.ink, borderColor: palette.line }]} testID="calc-sip-monthly" />
          ) : (
            <TextInput value={targetCorpusInr} onChangeText={setTargetCorpusInr} keyboardType="numeric" placeholder="Target corpus INR" placeholderTextColor={palette.mute} style={[styles.input, { color: palette.ink, borderColor: palette.line }]} />
          )}
          <View style={styles.rowGap}>
            <TextInput value={years} onChangeText={setYears} keyboardType="numeric" placeholder="Years" placeholderTextColor={palette.mute} style={[styles.input, { flex: 1, color: palette.ink, borderColor: palette.line }]} />
            <TextInput value={rate} onChangeText={setRate} keyboardType="numeric" placeholder="Return %" placeholderTextColor={palette.mute} style={[styles.input, { flex: 1, color: palette.ink, borderColor: palette.line }]} />
            <TextInput value={stepUp} onChangeText={setStepUp} keyboardType="numeric" placeholder="Step-up %" placeholderTextColor={palette.mute} style={[styles.input, { flex: 1, color: palette.ink, borderColor: palette.line }]} />
          </View>
          <Button label={busy ? "Calculating..." : "Calculate SIP"} onPress={runSip} loading={busy} testID="calc-sip-run-btn" />

          {sipRes && (
            <View style={{ marginTop: 12, gap: 6 }}>
              {sipRes.unrealistic_contribution_warning && (
                <Badge label={sipRes.unrealistic_warning_reason || "High contribution warning"} tone="warn" />
              )}
              <Text style={[styles.title, { color: palette.ink }]}>
                Projected Corpus: {formatINR(sipRes.projected_nominal_paise / 100, { compact: true, hideAmount: hideAmounts })}
              </Text>
              <Text style={[styles.caption, { color: palette.mute }]}>
                Required/mo: {formatINR((sipRes.required_starting_sip_paise ?? sipRes.monthly_sip_paise) / 100, { hideAmount: hideAmounts })} • Invested:{" "}
                {formatINR(sipRes.total_invested_paise / 100, { hideAmount: hideAmounts })}
              </Text>
              {sipRes.yearly_schedule.length > 0 && (
                <Svg width={260} height={70} viewBox="0 0 260 70">
                  {sipRes.yearly_schedule.slice(0, 12).map((row, idx, arr) => {
                    const maxVal = arr[arr.length - 1]?.nominal_value_paise || 1;
                    const h = Math.max(4, (row.nominal_value_paise / maxVal) * 58);
                    return <Rect key={row.year} x={idx * 21 + 4} y={65 - h} width={14} height={h} rx={3} fill={palette.accent} />;
                  })}
                </Svg>
              )}
              <Button label="Save SIP Scenario" variant="secondary" onPress={saveScenario} testID="calc-sip-save-btn" />
            </View>
          )}
        </Card>
      )}

      {tab === "insurance" && (
        <Card>
          <SectionTitle>Insurance Gap</SectionTitle>
          <TextInput value={annualIncomeInr} onChangeText={setAnnualIncomeInr} keyboardType="numeric" placeholder="Annual income INR" placeholderTextColor={palette.mute} style={[styles.input, { color: palette.ink, borderColor: palette.line }]} />
          <TextInput value={dependents} onChangeText={setDependents} keyboardType="numeric" placeholder="Dependents count" placeholderTextColor={palette.mute} style={[styles.input, { color: palette.ink, borderColor: palette.line }]} />
          <TextInput value={termCoverInr} onChangeText={setTermCoverInr} keyboardType="numeric" placeholder="Existing term cover INR" placeholderTextColor={palette.mute} style={[styles.input, { color: palette.ink, borderColor: palette.line }]} />
          <TextInput value={healthCoverInr} onChangeText={setHealthCoverInr} keyboardType="numeric" placeholder="Existing health cover INR" placeholderTextColor={palette.mute} style={[styles.input, { color: palette.ink, borderColor: palette.line }]} />
          <Button label={busy ? "Calculating..." : "Check Coverage Gap"} onPress={runInsurance} loading={busy} />
          {insRes && (
            <View style={{ marginTop: 10 }}>
              <Text style={[styles.title, { color: palette.ink }]}>
                Term Gap: {formatINR(insRes.life_cover_gap_paise / 100, { compact: true, hideAmount: hideAmounts })}
              </Text>
              <Text style={[styles.caption, { color: palette.mute }]}>
                Health Gap: {formatINR(insRes.health_cover_gap_paise / 100, { compact: true, hideAmount: hideAmounts })}
              </Text>
            </View>
          )}
        </Card>
      )}

      {tab === "tax" && (
        <Card>
          <SectionTitle>Old vs New Tax Regime</SectionTitle>
          <TextInput value={grossInr} onChangeText={setGrossInr} keyboardType="numeric" placeholder="Annual gross income INR" placeholderTextColor={palette.mute} style={[styles.input, { color: palette.ink, borderColor: palette.line }]} />
          <TextInput value={ded80cInr} onChangeText={setDed80cInr} keyboardType="numeric" placeholder="80C deductions INR" placeholderTextColor={palette.mute} style={[styles.input, { color: palette.ink, borderColor: palette.line }]} />
          <TextInput value={ded80dInr} onChangeText={setDed80dInr} keyboardType="numeric" placeholder="80D deductions INR" placeholderTextColor={palette.mute} style={[styles.input, { color: palette.ink, borderColor: palette.line }]} />
          <Button label={busy ? "Comparing..." : "Compare Regimes"} onPress={runTax} loading={busy} />
          {taxRes && (
            <View style={{ marginTop: 10, gap: 4 }}>
              <Text style={[styles.title, { color: palette.ink }]}>
                Lower Tax: {taxRes.lower_tax_regime.toUpperCase()} (diff {formatINR(taxRes.estimated_difference_paise / 100, { hideAmount: hideAmounts })})
              </Text>
              <Text style={[styles.caption, { color: palette.mute }]}>
                Old: {formatINR(taxRes.old_regime.total_tax_paise / 100, { hideAmount: hideAmounts })} • New:{" "}
                {formatINR(taxRes.new_regime.total_tax_paise / 100, { hideAmount: hideAmounts })}
              </Text>
              <Text style={[styles.caption, { color: palette.mute }]}>
                FY {taxRes.financial_year} • Source: {taxRes.source_url}
              </Text>
            </View>
          )}
        </Card>
      )}

      <UpgradeSheet visible={upgradeOpen} onClose={() => setUpgradeOpen(false)} reason={upgradeReason} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  tabRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 8 },
  rowGap: { flexDirection: "row", gap: 8, marginVertical: 8 },
  pill: { borderWidth: 1, borderRadius: FLOAT_RADII.pill, paddingHorizontal: 14, paddingVertical: 8 },
  input: { borderWidth: 1, borderRadius: FLOAT_RADII.sm, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, marginBottom: 8 },
  title: { fontSize: 15, fontWeight: "700", fontFamily: FLOAT_TYPOGRAPHY.headingFamily },
  caption: { fontSize: 12, marginTop: 2, fontFamily: FLOAT_TYPOGRAPHY.bodyFamily },
});
