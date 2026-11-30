import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import Svg, { Circle } from "react-native-svg";
import { FLOAT_RADII, FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import { ApiError, type BudgetPlanOverviewResponse } from "@float/api-client";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { allocateBudgetPaiseClient } from "@/lib/budget-math";
import { mapApiError } from "@/lib/errors";
import { formatINR } from "@/lib/format";
import { Badge, Button, Card, Screen, ScreenHeader, SectionTitle, Skeleton } from "@/components/ui";

const PRESETS = [
  { label: "50 / 30 / 20", needs: 50, wants: 30, savings: 20 },
  { label: "60 / 20 / 20", needs: 60, wants: 20, savings: 20 },
  { label: "50 / 20 / 30", needs: 50, wants: 20, savings: 30 },
];

export default function BudgetScreen() {
  const router = useRouter();
  const { palette, hideAmounts } = useApp();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [conflictMsg, setConflictMsg] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);

  const [incomeInr, setIncomeInr] = useState("60000");
  const [extraInr, setExtraInr] = useState("0");
  const [incomeMode, setIncomeMode] = useState<"fixed" | "irregular_avg" | "irregular_conservative">("fixed");
  const [needsPct, setNeedsPct] = useState(50);
  const [wantsPct, setWantsPct] = useState(30);
  const [savingsPct, setSavingsPct] = useState(20);
  const [expectedVersion, setExpectedVersion] = useState<number | undefined>(undefined);
  const [overview, setOverview] = useState<BudgetPlanOverviewResponse | null>(null);

  const loadBudget = useCallback(async (preserveDraft = false) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await getMobileApiClient().plan.getBudget();
      setOverview(res);
      if (res.plan) {
        setExpectedVersion(res.plan.version);
        if (!preserveDraft) {
          setIncomeInr(String(Math.round(res.plan.monthly_income_paise / 100)));
          setExtraInr(String(Math.round(res.plan.extra_income_paise / 100)));
          setIncomeMode(res.plan.income_mode);
          setNeedsPct(Math.round(res.plan.needs_pct));
          setWantsPct(Math.round(res.plan.wants_pct));
          setSavingsPct(Math.round(res.plan.savings_pct));
        }
      }
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      void loadBudget(false);
    }, 0);
    return () => clearTimeout(id);
  }, [loadBudget]);

  const totalIncomePaise = useMemo(() => {
    const main = Math.max(0, Math.round(Number(incomeInr || "0") * 100));
    const extra = Math.max(0, Math.round(Number(extraInr || "0") * 100));
    return main + extra;
  }, [incomeInr, extraInr]);

  const remainingPct = 100 - (needsPct + wantsPct + savingsPct);
  const alloc = useMemo(
    () => allocateBudgetPaiseClient(totalIncomePaise, needsPct, wantsPct, savingsPct),
    [totalIncomePaise, needsPct, wantsPct, savingsPct],
  );

  const stepBucket = (bucket: "needs" | "wants" | "savings", delta: number) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    const clamp = (v: number) => Math.max(0, Math.min(100, v));
    if (bucket === "needs") setNeedsPct((v) => clamp(v + delta));
    if (bucket === "wants") setWantsPct((v) => clamp(v + delta));
    if (bucket === "savings") setSavingsPct((v) => clamp(v + delta));
  };

  const applyPreset = (p: (typeof PRESETS)[number]) => {
    void Haptics.selectionAsync().catch(() => undefined);
    setNeedsPct(p.needs);
    setWantsPct(p.wants);
    setSavingsPct(p.savings);
  };

  const handleSave = async () => {
    if (saving) return;
    if (totalIncomePaise <= 0) {
      setErrorMsg("Enter a positive monthly income in INR.");
      return;
    }
    if (remainingPct !== 0) {
      setErrorMsg(`Split percentages must sum to 100% (remaining: ${remainingPct}%).`);
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    setConflictMsg(null);
    setSavedBanner(null);
    try {
      const saved = await getMobileApiClient().plan.upsertBudget({
        monthly_income_paise: Math.round(Number(incomeInr || "0") * 100),
        extra_income_paise: Math.round(Number(extraInr || "0") * 100),
        income_mode: incomeMode,
        needs_pct: needsPct,
        wants_pct: wantsPct,
        savings_pct: savingsPct,
        expected_version: expectedVersion,
      });
      setExpectedVersion(saved.version);
      setSavedBanner(`Saved budget v${saved.version}`);
      await loadBudget(true);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setConflictMsg(
          "Your budget was updated elsewhere. Reload latest version while keeping your unsaved split, then save again.",
        );
      } else {
        setErrorMsg(mapApiError(err).message);
      }
    } finally {
      setSaving(false);
    }
  };

  const radius = 42;
  const circ = 2 * Math.PI * radius;
  const needsDash = (Math.max(0, needsPct) / 100) * circ;
  const wantsDash = (Math.max(0, wantsPct) / 100) * circ;
  const savingsDash = (Math.max(0, savingsPct) / 100) * circ;

  return (
    <Screen>
      <ScreenHeader
        title="Monthly Budget"
        subtitle="INR income & 50/30/20 allocation"
        onPressBell={() => router.push("/notifications")}
      />

      {loading && <Skeleton height={160} />}

      {conflictMsg && (
        <Card style={{ borderColor: palette.warn, backgroundColor: palette.soft }} testID="budget-conflict-banner">
          <Text style={[styles.body, { color: palette.ink }]}>{conflictMsg}</Text>
          <View style={{ marginTop: FLOAT_SPACING.xs }}>
            <Button
              label="Reload Latest Version (Keep My Split)"
              variant="secondary"
              onPress={() => {
                setConflictMsg(null);
                void loadBudget(true);
              }}
              testID="budget-reload-version-btn"
            />
          </View>
        </Card>
      )}

      {errorMsg && (
        <Card style={{ borderColor: palette.bad, backgroundColor: palette.soft }}>
          <Text accessibilityRole="alert" style={[styles.body, { color: palette.bad }]}>
            {errorMsg}
          </Text>
        </Card>
      )}

      {savedBanner && (
        <Card style={{ borderColor: palette.ok, backgroundColor: palette.soft }}>
          <Text style={[styles.body, { color: palette.ok, fontWeight: "600" }]}>{savedBanner}</Text>
        </Card>
      )}

      <Card>
        <SectionTitle>Monthly Take-Home Income (INR)</SectionTitle>
        <TextInput
          value={incomeInr}
          onChangeText={setIncomeInr}
          keyboardType="numeric"
          accessibilityLabel="Monthly income in INR"
          testID="budget-income-input"
          style={[styles.input, { color: palette.ink, borderColor: palette.line, backgroundColor: palette.card }]}
        />
        <Text style={[styles.caption, { color: palette.mute }]}>
          Total planned:{" "}
          {formatINR(totalIncomePaise / 100, { compact: true, hideAmount: hideAmounts })} (
          {formatINR(totalIncomePaise / 100, { hideAmount: hideAmounts })})
        </Text>

        <View style={styles.rowWrap}>
          {(["fixed", "irregular_avg", "irregular_conservative"] as const).map((mode) => (
            <Pressable
              key={mode}
              accessibilityRole="button"
              onPress={() => setIncomeMode(mode)}
              style={[
                styles.pill,
                {
                  borderColor: incomeMode === mode ? palette.accent : palette.line,
                  backgroundColor: incomeMode === mode ? palette.soft : palette.card,
                },
              ]}
            >
              <Text style={{ color: palette.ink, fontSize: 12, fontWeight: "600" }}>
                {mode === "fixed" ? "Fixed" : mode === "irregular_avg" ? "Irregular Avg" : "Conservative"}
              </Text>
            </Pressable>
          ))}
        </View>
      </Card>

      <Card>
        <View style={styles.headerRow}>
          <SectionTitle>50 / 30 / 20 Split</SectionTitle>
          <Badge
            label={remainingPct === 0 ? "100% allocated" : `Unallocated: ${remainingPct}%`}
            tone={remainingPct === 0 ? "ok" : "warn"}
          />
        </View>

        <View style={styles.rowWrap}>
          {PRESETS.map((p) => (
            <Pressable
              key={p.label}
              accessibilityRole="button"
              onPress={() => applyPreset(p)}
              style={[styles.pill, { borderColor: palette.line, backgroundColor: palette.soft }]}
            >
              <Text style={{ color: palette.ink, fontSize: 12, fontWeight: "600" }}>{p.label}</Text>
            </Pressable>
          ))}
        </View>

        {(
          [
            { key: "needs" as const, label: "Needs", pct: needsPct, setPct: setNeedsPct, paise: alloc.needsPaise, color: palette.accent },
            { key: "wants" as const, label: "Wants", pct: wantsPct, setPct: setWantsPct, paise: alloc.wantsPaise, color: palette.warn },
            { key: "savings" as const, label: "Savings", pct: savingsPct, setPct: setSavingsPct, paise: alloc.savingsPaise, color: palette.ok },
          ]
        ).map((b) => (
          <View key={b.key} style={styles.bucketRow}>
            <View style={styles.headerRow}>
              <Text style={[styles.body, { color: palette.ink, fontWeight: "600" }]}>
                {b.label}: {formatINR(b.paise / 100, { hideAmount: hideAmounts })}
              </Text>
              <View style={styles.stepGroup}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Decrease ${b.label} percentage`}
                  onPress={() => stepBucket(b.key, -5)}
                  style={[styles.stepBtn, { borderColor: palette.line }]}
                >
                  <Text style={{ color: palette.ink, fontWeight: "700" }}>-5%</Text>
                </Pressable>
                <TextInput
                  value={String(b.pct)}
                  onChangeText={(txt) => b.setPct(Math.max(0, Math.min(100, Number(txt.replace(/\D/g, "") || "0"))))}
                  keyboardType="numeric"
                  accessibilityLabel={`${b.label} percentage`}
                  testID={`budget-${b.key}-input`}
                  style={[styles.pctInput, { color: palette.ink, borderColor: palette.line }]}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Increase ${b.label} percentage`}
                  onPress={() => stepBucket(b.key, 5)}
                  style={[styles.stepBtn, { borderColor: palette.line }]}
                >
                  <Text style={{ color: palette.ink, fontWeight: "700" }}>+5%</Text>
                </Pressable>
              </View>
            </View>
            <View style={[styles.track, { backgroundColor: palette.soft }]}>
              <View style={[styles.fill, { width: `${Math.min(100, b.pct)}%`, backgroundColor: b.color }]} />
            </View>
          </View>
        ))}

        <Button
          label={saving ? "Saving..." : "Save Budget"}
          onPress={handleSave}
          loading={saving}
          testID="budget-save-btn"
        />
      </Card>

      <Card>
        <SectionTitle>Plan vs Actual</SectionTitle>
        <View style={styles.donutWrap}>
          <Svg width={110} height={110} viewBox="0 0 110 110">
            <Circle cx={55} cy={55} r={radius} stroke={palette.soft} strokeWidth={14} fill="none" />
            <Circle
              cx={55}
              cy={55}
              r={radius}
              stroke={palette.accent}
              strokeWidth={14}
              strokeDasharray={`${needsDash} ${circ}`}
              rotation={-90}
              origin="55, 55"
              fill="none"
            />
            <Circle
              cx={55}
              cy={55}
              r={radius}
              stroke={palette.warn}
              strokeWidth={14}
              strokeDasharray={`${wantsDash} ${circ}`}
              rotation={-90 + (needsPct / 100) * 360}
              origin="55, 55"
              fill="none"
            />
            <Circle
              cx={55}
              cy={55}
              r={radius}
              stroke={palette.ok}
              strokeWidth={14}
              strokeDasharray={`${savingsDash} ${circ}`}
              rotation={-90 + ((needsPct + wantsPct) / 100) * 360}
              origin="55, 55"
              fill="none"
            />
          </Svg>
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={[styles.caption, { color: palette.ink }]}>
              Needs actual: {formatINR((overview?.actuals?.actual_needs_paise ?? 0) / 100, { hideAmount: hideAmounts })}
            </Text>
            <Text style={[styles.caption, { color: palette.ink }]}>
              Wants actual: {formatINR((overview?.actuals?.actual_wants_paise ?? 0) / 100, { hideAmount: hideAmounts })}
            </Text>
            <Text style={[styles.caption, { color: palette.ink }]}>
              Savings actual: {formatINR((overview?.actuals?.actual_savings_paise ?? 0) / 100, { hideAmount: hideAmounts })}
            </Text>
          </View>
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  rowWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8, marginBottom: 8 },
  pill: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: FLOAT_RADII.pill, borderWidth: 1, minHeight: 36, justifyContent: "center" },
  input: { borderWidth: 1, borderRadius: FLOAT_RADII.sm, paddingHorizontal: 12, paddingVertical: 10, fontSize: 18, fontVariant: ["tabular-nums"], marginTop: 8 },
  pctInput: { borderWidth: 1, borderRadius: FLOAT_RADII.sm, width: 52, textAlign: "center", paddingVertical: 6, fontSize: 14, fontVariant: ["tabular-nums"] },
  stepGroup: { flexDirection: "row", alignItems: "center", gap: 6 },
  stepBtn: { borderWidth: 1, borderRadius: FLOAT_RADII.sm, paddingHorizontal: 8, paddingVertical: 6, minHeight: 36, justifyContent: "center" },
  bucketRow: { gap: 6, marginVertical: 6 },
  track: { height: 10, borderRadius: 6, overflow: "hidden" },
  fill: { height: 10, borderRadius: 6 },
  donutWrap: { flexDirection: "row", alignItems: "center", gap: FLOAT_SPACING.md, marginTop: 8 },
  body: { fontSize: 14, lineHeight: 20, fontFamily: FLOAT_TYPOGRAPHY.bodyFamily },
  caption: { fontSize: 12, lineHeight: 17, marginTop: 4, fontFamily: FLOAT_TYPOGRAPHY.bodyFamily },
});
