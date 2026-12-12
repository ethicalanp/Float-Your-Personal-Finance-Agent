import React, { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { ChevronLeft } from "lucide-react-native";
import Svg, { Rect, Text as SvgText } from "react-native-svg";
import { FLOAT_RADII, FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import type { InsuranceGapResponse, SipProjectionResponse, TaxComparisonResponse } from "@float/api-client";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { formatINR } from "@/lib/format";
import { AnimatedNumber } from "@/lib/motion";
import { mapApiError } from "@/lib/errors";
import { Button, Card, Chip, Screen, SectionTitle } from "@/components/ui";

type CalcTab = "sip" | "insurance" | "tax";

export default function CalculatorsScreen() {
  const router = useRouter();
  const { palette, hideAmounts, t } = useApp();
  const [tab, setTab] = useState<CalcTab>("sip");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [running, setRunning] = useState(false);

  // SIP state
  const [sipMode, setSipMode] = useState<"forward" | "reverse">("forward");
  const [monthlySip, setMonthlySip] = useState("10000");
  const [targetCorpus, setTargetCorpus] = useState("2500000");
  const [years, setYears] = useState("10");
  const [returnPct, setReturnPct] = useState("12");
  const [stepUpPct, setStepUpPct] = useState("10");
  const [sipRes, setSipRes] = useState<SipProjectionResponse | null>(null);
  const [selectedYearIdx, setSelectedYearIdx] = useState<number | null>(null);

  // Insurance state
  const [annualIncome, setAnnualIncome] = useState("1200000");
  const [dependants, setDependants] = useState("2");
  const [lifeCover, setLifeCover] = useState("2500000");
  const [healthCover, setHealthCover] = useState("500000");
  const [insRes, setInsRes] = useState<InsuranceGapResponse | null>(null);

  // Tax state
  const [taxGross, setTaxGross] = useState("1500000");
  const [ded80c, setDed80c] = useState("150000");
  const [ded80d, setDed80d] = useState("25000");
  const [taxRes, setTaxRes] = useState<TaxComparisonResponse | null>(null);

  const runSip = async () => {
    setRunning(true);
    setErrorMsg(null);
    try {
      const res = await getMobileApiClient().plan.calculateSip({
        mode: sipMode,
        monthly_sip_paise: sipMode === "forward" ? Math.round(Number(monthlySip || 0) * 100) : undefined,
        target_amount_paise: sipMode === "reverse" ? Math.round(Number(targetCorpus || 0) * 100) : undefined,
        years: Number(years || 10),
        expected_return_pct: Number(returnPct || 12),
        step_up_type: Number(stepUpPct || 0) > 0 ? "percent" : "none",
        step_up_percent: Number(stepUpPct || 0),
      });
      setSipRes(res);
      setSelectedYearIdx(res.yearly_schedule?.length ? res.yearly_schedule.length - 1 : null);
      void Haptics.selectionAsync().catch(() => undefined);
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    } finally {
      setRunning(false);
    }
  };

  const runInsurance = async () => {
    setRunning(true);
    setErrorMsg(null);
    try {
      const res = await getMobileApiClient().plan.calculateInsuranceGap({
        annual_income_paise: Math.round(Number(annualIncome || 0) * 100),
        dependants: Number(dependants || 0),
        existing_life_cover_paise: Math.round(Number(lifeCover || 0) * 100),
        existing_health_cover_paise: Math.round(Number(healthCover || 0) * 100),
      });
      setInsRes(res);
      void Haptics.selectionAsync().catch(() => undefined);
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    } finally {
      setRunning(false);
    }
  };

  const runTax = async () => {
    setRunning(true);
    setErrorMsg(null);
    try {
      const res = await getMobileApiClient().plan.compareTaxRegimes({
        gross_income_paise: Math.round(Number(taxGross || 0) * 100),
        is_salaried: true,
        deduction_80c_paise: Math.round(Number(ded80c || 0) * 100),
        deduction_80d_paise: Math.round(Number(ded80d || 0) * 100),
      });
      setTaxRes(res);
      void Haptics.selectionAsync().catch(() => undefined);
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    } finally {
      setRunning(false);
    }
  };

  const schedule = sipRes?.yearly_schedule ?? [];
  const maxVal = Math.max(...schedule.map((r) => r.nominal_value_paise), 1);

  return (
    <Screen keyboardAvoiding>
      <View style={styles.topRow}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" style={styles.backBtn}>
          <ChevronLeft size={20} color={palette.ink} />
          <Text style={[styles.title, { color: palette.ink }]}>{t.plan.calculatorsTitle}</Text>
        </Pressable>
      </View>

      <View style={styles.chipRow}>
        <Chip label="SIP" active={tab === "sip"} onPress={() => setTab("sip")} />
        <Chip label="Insurance Gap" active={tab === "insurance"} onPress={() => setTab("insurance")} />
        <Chip label="Tax Regime" active={tab === "tax"} onPress={() => setTab("tax")} />
      </View>

      {errorMsg && (
        <Card style={{ borderColor: palette.bad, backgroundColor: palette.soft }}>
          <Text accessibilityRole="alert" style={{ color: palette.bad, fontSize: 13 }}>{errorMsg}</Text>
        </Card>
      )}

      {tab === "sip" && (
        <Card>
          <SectionTitle>SIP Calculator (Step-Up &amp; Reverse)</SectionTitle>
          <View style={styles.chipRow}>
            <Chip label="Forward SIP" active={sipMode === "forward"} onPress={() => setSipMode("forward")} />
            <Chip label="Reverse Goal" active={sipMode === "reverse"} onPress={() => setSipMode("reverse")} />
          </View>
          {sipMode === "forward" ? (
            <TextInput
              value={monthlySip}
              onChangeText={setMonthlySip}
              keyboardType="numeric"
              placeholder="Monthly SIP (INR)"
              placeholderTextColor={palette.cardMute}
              accessibilityLabel="Monthly SIP amount"
              style={[styles.input, { borderColor: palette.cardLine, color: palette.ink }]}
            />
          ) : (
            <TextInput
              value={targetCorpus}
              onChangeText={setTargetCorpus}
              keyboardType="numeric"
              placeholder="Target Corpus (INR)"
              placeholderTextColor={palette.cardMute}
              accessibilityLabel="Target corpus amount"
              style={[styles.input, { borderColor: palette.cardLine, color: palette.ink }]}
            />
          )}
          <View style={styles.rowInputs}>
            <TextInput
              value={years}
              onChangeText={setYears}
              keyboardType="numeric"
              placeholder="Years"
              placeholderTextColor={palette.cardMute}
              accessibilityLabel="SIP years"
              style={[styles.input, { flex: 1, borderColor: palette.cardLine, color: palette.ink }]}
            />
            <TextInput
              value={returnPct}
              onChangeText={setReturnPct}
              keyboardType="numeric"
              placeholder="Return %"
              placeholderTextColor={palette.cardMute}
              accessibilityLabel="Expected return percent"
              style={[styles.input, { flex: 1, borderColor: palette.cardLine, color: palette.ink }]}
            />
            <TextInput
              value={stepUpPct}
              onChangeText={setStepUpPct}
              keyboardType="numeric"
              placeholder="Step-up %"
              placeholderTextColor={palette.cardMute}
              accessibilityLabel="Annual step-up percent"
              style={[styles.input, { flex: 1, borderColor: palette.cardLine, color: palette.ink }]}
            />
          </View>
          <Button label={running ? "Calculating..." : "Calculate SIP"} onPress={() => void runSip()} disabled={running} testID="run-sip-btn" />

          {sipRes && (
            <View style={styles.resultBox} testID="sip-result">
              {sipRes.mode === "reverse" && sipRes.required_starting_sip_paise ? (
                <Text style={{ color: palette.ink, fontSize: 15, fontWeight: "700" }}>
                  Required starting SIP: {formatINR(sipRes.required_starting_sip_paise / 100, { hideAmount: hideAmounts })}/mo
                </Text>
              ) : (
                <AnimatedNumber
                  value={sipRes.projected_nominal_paise / 100}
                  formatter={(n) => `Projected Corpus: ${formatINR(n, { hideAmount: hideAmounts })}`}
                  style={{ color: palette.ink, fontSize: 15, fontWeight: "700" }}
                />
              )}
              <Text style={{ color: palette.cardMute, fontSize: 12 }}>
                Invested: {formatINR(sipRes.total_invested_paise / 100, { hideAmount: hideAmounts })} · Returns:{" "}
                {formatINR(sipRes.estimated_returns_paise / 100, { hideAmount: hideAmounts })}
              </Text>

              {schedule.length > 0 && (
                <View style={{ marginTop: 8 }}>
                  <Svg width={280} height={120}>
                    {schedule.map((row, idx) => {
                      const barW = Math.max(8, Math.floor(260 / schedule.length) - 4);
                      const x = 10 + idx * (barW + 4);
                      const hTotal = Math.max(8, Math.round((row.nominal_value_paise / maxVal) * 86));
                      const hInv = Math.max(4, Math.round((row.invested_paise / maxVal) * 86));
                      return (
                        <React.Fragment key={row.year}>
                          <Rect
                            x={x}
                            y={96 - hTotal}
                            width={barW}
                            height={hTotal}
                            rx={3}
                            fill={selectedYearIdx === idx ? palette.accent : palette.ocean}
                            onPress={() => setSelectedYearIdx(idx)}
                          />
                          <Rect
                            x={x}
                            y={96 - hInv}
                            width={barW}
                            height={hInv}
                            rx={2}
                            fill={palette.ink}
                            opacity={0.35}
                            onPress={() => setSelectedYearIdx(idx)}
                          />
                          <SvgText x={x + barW / 2} y={112} fontSize="9" fill={palette.cardMute} textAnchor="middle">
                            {row.year}y
                          </SvgText>
                        </React.Fragment>
                      );
                    })}
                  </Svg>
                  {selectedYearIdx !== null && schedule[selectedYearIdx] && (
                    <Text style={{ color: palette.ink, fontSize: 12 }}>
                      Year {schedule[selectedYearIdx].year}: Invested{" "}
                      {formatINR(schedule[selectedYearIdx].invested_paise / 100, { hideAmount: hideAmounts })} → Value{" "}
                      {formatINR(schedule[selectedYearIdx].nominal_value_paise / 100, { hideAmount: hideAmounts })}
                    </Text>
                  )}
                </View>
              )}
              <Text style={{ color: palette.cardMute, fontSize: 11 }}>{sipRes.disclaimer}</Text>
            </View>
          )}
        </Card>
      )}

      {tab === "insurance" && (
        <Card>
          <SectionTitle>Insurance Gap Check</SectionTitle>
          <TextInput
            value={annualIncome}
            onChangeText={setAnnualIncome}
            keyboardType="numeric"
            placeholder="Annual Income (INR)"
            placeholderTextColor={palette.cardMute}
            accessibilityLabel="Annual income"
            style={[styles.input, { borderColor: palette.cardLine, color: palette.ink }]}
          />
          <TextInput
            value={dependants}
            onChangeText={setDependants}
            keyboardType="numeric"
            placeholder="Dependants"
            placeholderTextColor={palette.cardMute}
            accessibilityLabel="Number of dependants"
            style={[styles.input, { borderColor: palette.cardLine, color: palette.ink }]}
          />
          <TextInput
            value={lifeCover}
            onChangeText={setLifeCover}
            keyboardType="numeric"
            placeholder="Existing Life Cover (INR)"
            placeholderTextColor={palette.cardMute}
            accessibilityLabel="Existing life cover"
            style={[styles.input, { borderColor: palette.cardLine, color: palette.ink }]}
          />
          <TextInput
            value={healthCover}
            onChangeText={setHealthCover}
            keyboardType="numeric"
            placeholder="Existing Health Cover (INR)"
            placeholderTextColor={palette.cardMute}
            accessibilityLabel="Existing health cover"
            style={[styles.input, { borderColor: palette.cardLine, color: palette.ink }]}
          />
          <Button label={running ? "Checking..." : "Check Insurance Gap"} onPress={() => void runInsurance()} disabled={running} testID="run-insurance-btn" />
          {insRes && (
            <View style={styles.resultBox} testID="insurance-result">
              <Text style={{ color: palette.ink, fontSize: 13 }}>
                Life gap: {formatINR(insRes.life_cover_gap_paise / 100, { hideAmount: hideAmounts })} ({insRes.life_status})
              </Text>
              <Text style={{ color: palette.ink, fontSize: 13 }}>
                Health gap: {formatINR(insRes.health_cover_gap_paise / 100, { hideAmount: hideAmounts })} ({insRes.health_status})
              </Text>
              <Text style={{ color: palette.cardMute, fontSize: 11 }}>{insRes.disclaimer}</Text>
            </View>
          )}
        </Card>
      )}

      {tab === "tax" && (
        <Card>
          <SectionTitle>Tax Regime Education (Old vs New)</SectionTitle>
          <TextInput
            value={taxGross}
            onChangeText={setTaxGross}
            keyboardType="numeric"
            placeholder="Annual Gross Income (INR)"
            placeholderTextColor={palette.cardMute}
            accessibilityLabel="Annual gross income"
            style={[styles.input, { borderColor: palette.cardLine, color: palette.ink }]}
          />
          <View style={styles.rowInputs}>
            <TextInput
              value={ded80c}
              onChangeText={setDed80c}
              keyboardType="numeric"
              placeholder="80C (INR)"
              placeholderTextColor={palette.cardMute}
              accessibilityLabel="Section 80C deductions"
              style={[styles.input, { flex: 1, borderColor: palette.cardLine, color: palette.ink }]}
            />
            <TextInput
              value={ded80d}
              onChangeText={setDed80d}
              keyboardType="numeric"
              placeholder="80D (INR)"
              placeholderTextColor={palette.cardMute}
              accessibilityLabel="Section 80D deductions"
              style={[styles.input, { flex: 1, borderColor: palette.cardLine, color: palette.ink }]}
            />
          </View>
          <Button label={running ? "Comparing..." : "Compare Regimes"} onPress={() => void runTax()} disabled={running} testID="run-tax-btn" />
          {taxRes && (
            <View style={styles.resultBox} testID="tax-result">
              <Text style={{ color: palette.warn, fontSize: 12 }}>{taxRes.educational_notice}</Text>
              <Text style={{ color: palette.ink, fontSize: 13 }}>
                New Regime: {formatINR(taxRes.new_regime.total_tax_paise / 100, { hideAmount: hideAmounts })}
              </Text>
              <Text style={{ color: palette.ink, fontSize: 13 }}>
                Old Regime: {formatINR(taxRes.old_regime.total_tax_paise / 100, { hideAmount: hideAmounts })}
              </Text>
              <Text style={{ color: palette.cardMute, fontSize: 11 }}>{taxRes.financial_year}</Text>
            </View>
          )}
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  backBtn: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: FLOAT_SPACING.minTouchTarget },
  title: { fontSize: 18, fontWeight: "700", fontFamily: FLOAT_TYPOGRAPHY.displayFamily },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  rowInputs: { flexDirection: "row", gap: 8 },
  input: {
    borderWidth: 1,
    borderRadius: FLOAT_RADII.sm,
    paddingHorizontal: 10,
    minHeight: FLOAT_SPACING.minTouchTarget,
    fontSize: 14,
  },
  resultBox: { gap: 6, marginTop: 8, paddingTop: 8 },
});
