import React, { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { ChevronLeft, Trash2 } from "lucide-react-native";
import { FLOAT_RADII, FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import type {
  BudgetPlanItem,
  BudgetPlanOverviewResponse,
  CategoryTaxonomyItem,
  MerchantCategoryRule,
} from "@float/api-client";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { formatINR } from "@/lib/format";
import { mapApiError } from "@/lib/errors";
import { Badge, Button, Card, Chip, EmptyState, Screen, SectionTitle, Skeleton } from "@/components/ui";

function currentIstMonth(): string {
  const now = new Date();
  const ist = new Date(now.getTime() + 330 * 60 * 1000);
  return ist.toISOString().slice(0, 7);
}

export default function BudgetScreen() {
  const router = useRouter();
  const { palette, hideAmounts, t } = useApp();
  const [month, setMonth] = useState(currentIstMonth);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);

  const [overview, setOverview] = useState<BudgetPlanOverviewResponse | null>(null);
  const [history, setHistory] = useState<BudgetPlanItem[]>([]);
  const [categories, setCategories] = useState<CategoryTaxonomyItem[]>([]);
  const [rules, setRules] = useState<MerchantCategoryRule[]>([]);

  const [incomeInr, setIncomeInr] = useState("");
  const [needsPct, setNeedsPct] = useState("50");
  const [wantsPct, setWantsPct] = useState("30");
  const [savingsPct, setSavingsPct] = useState("20");
  const [newCatName, setNewCatName] = useState("");
  const [newCatBucket, setNewCatBucket] = useState<"needs" | "wants" | "savings">("needs");

  const loadData = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setErrorMsg(null);
      try {
        const api = getMobileApiClient();
        const [ov, hist, cats, rls] = await Promise.all([
          api.plan.getBudget(month),
          api.plan.getBudgetHistory(month).catch(() => [] as BudgetPlanItem[]),
          api.plan.listCategories().catch(() => null),
          api.plan.listMerchantRules().catch(() => [] as MerchantCategoryRule[]),
        ]);
        setOverview(ov);
        setHistory(Array.isArray(hist) ? hist : []);
        if (cats?.categories) setCategories(cats.categories);
        setRules(Array.isArray(rls) ? rls : []);
        if (ov?.plan) {
          setIncomeInr(String(Math.round(ov.plan.monthly_income_paise / 100)));
          setNeedsPct(String(ov.plan.needs_pct));
          setWantsPct(String(ov.plan.wants_pct));
          setSavingsPct(String(ov.plan.savings_pct));
        }
      } catch (err) {
        setErrorMsg(mapApiError(err).message);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [month]
  );

  useEffect(() => {
    const id = setTimeout(() => void loadData(false), 0);
    return () => clearTimeout(id);
  }, [loadData]);

  const applyPreset = (n: number, w: number, s: number) => {
    void Haptics.selectionAsync().catch(() => undefined);
    setNeedsPct(String(n));
    setWantsPct(String(w));
    setSavingsPct(String(s));
  };

  const handleSaveBudget = async () => {
    if (saving) return;
    const inc = Number(incomeInr);
    const n = Number(needsPct);
    const w = Number(wantsPct);
    const s = Number(savingsPct);
    if (!Number.isFinite(inc) || inc <= 0) {
      setErrorMsg("Enter a valid monthly income greater than ₹0.");
      return;
    }
    if (Math.abs(n + w + s - 100) > 0.01) {
      setErrorMsg("Needs, Wants, and Savings percentages must sum to 100%.");
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    setSaveMsg(null);
    try {
      await getMobileApiClient().plan.upsertBudget({
        month,
        monthly_income_paise: Math.round(inc * 100),
        needs_pct: n,
        wants_pct: w,
        savings_pct: s,
        expected_version: overview?.plan?.version ?? null,
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      setSaveMsg("Budget saved.");
      await loadData(true);
    } catch (err) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined);
      setErrorMsg(mapApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  const handleAddCategory = async () => {
    const clean = newCatName.trim();
    if (!clean) return;
    try {
      await getMobileApiClient().plan.createCategory({ name: clean, bucket: newCatBucket });
      setNewCatName("");
      await loadData(true);
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    }
  };

  const handleDeleteRule = async (id: string) => {
    try {
      await getMobileApiClient().plan.deleteMerchantRule(id);
      setRules((prev) => prev.filter((r) => r.id !== id));
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    }
  };

  const actuals = overview?.actuals;

  return (
    <Screen refreshing={refreshing} onRefresh={() => void loadData(true)} keyboardAvoiding>
      <View style={styles.topRow}>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Back to Plan"
          style={styles.backBtn}
        >
          <ChevronLeft size={20} color={palette.ink} />
          <Text style={[styles.title, { color: palette.ink }]}>{t.plan.budgetTitle}</Text>
        </Pressable>
        <Badge label={month} tone="ocean" />
      </View>

      {loading && (
        <View style={styles.stack} testID="budget-skeleton">
          <Skeleton height={120} />
          <Skeleton height={90} />
        </View>
      )}

      {errorMsg && (
        <Card style={{ borderColor: palette.bad, backgroundColor: palette.soft }}>
          <Text accessibilityRole="alert" style={{ color: palette.bad, fontSize: 13 }}>
            {errorMsg}
          </Text>
          <Button label="Retry" variant="ghost" onPress={() => void loadData(true)} />
        </Card>
      )}

      {saveMsg && (
        <Card style={{ borderColor: palette.ok, backgroundColor: palette.cardSoft }}>
          <Text style={{ color: palette.ok, fontSize: 13, fontWeight: "600" }}>{saveMsg}</Text>
        </Card>
      )}

      {!loading && (
        <>
          <Card>
            <SectionTitle>50 / 30 / 20 Allocation</SectionTitle>
            <View style={styles.chipRow}>
              <Chip label="50/30/20" active={needsPct === "50" && wantsPct === "30"} onPress={() => applyPreset(50, 30, 20)} />
              <Chip label="60/20/20" active={needsPct === "60" && wantsPct === "20"} onPress={() => applyPreset(60, 20, 20)} />
              <Chip label="50/20/30" active={needsPct === "50" && wantsPct === "20"} onPress={() => applyPreset(50, 20, 30)} />
            </View>

            <Text style={[styles.label, { color: palette.cardMute }]}>Month (YYYY-MM)</Text>
            <TextInput
              value={month}
              onChangeText={setMonth}
              placeholder="2026-12"
              placeholderTextColor={palette.cardMute}
              accessibilityLabel="Budget month"
              style={[styles.input, { borderColor: palette.cardLine, color: palette.ink }]}
            />

            <Text style={[styles.label, { color: palette.cardMute }]}>Monthly Income (INR)</Text>
            <TextInput
              value={incomeInr}
              onChangeText={setIncomeInr}
              keyboardType="numeric"
              placeholder="100000"
              placeholderTextColor={palette.cardMute}
              accessibilityLabel="Monthly income in INR"
              testID="budget-income-input"
              style={[styles.input, { borderColor: palette.cardLine, color: palette.ink }]}
            />

            <View style={styles.pctRow}>
              <View style={styles.pctCol}>
                <Text style={[styles.label, { color: palette.cardMute }]}>Needs %</Text>
                <TextInput
                  value={needsPct}
                  onChangeText={setNeedsPct}
                  keyboardType="numeric"
                  accessibilityLabel="Needs percentage"
                  style={[styles.input, { borderColor: palette.cardLine, color: palette.ink }]}
                />
              </View>
              <View style={styles.pctCol}>
                <Text style={[styles.label, { color: palette.cardMute }]}>Wants %</Text>
                <TextInput
                  value={wantsPct}
                  onChangeText={setWantsPct}
                  keyboardType="numeric"
                  accessibilityLabel="Wants percentage"
                  style={[styles.input, { borderColor: palette.cardLine, color: palette.ink }]}
                />
              </View>
              <View style={styles.pctCol}>
                <Text style={[styles.label, { color: palette.cardMute }]}>Savings %</Text>
                <TextInput
                  value={savingsPct}
                  onChangeText={setSavingsPct}
                  keyboardType="numeric"
                  accessibilityLabel="Savings percentage"
                  style={[styles.input, { borderColor: palette.cardLine, color: palette.ink }]}
                />
              </View>
            </View>

            <Button
              label={saving ? "Saving..." : t.plan.saveBudget}
              onPress={() => void handleSaveBudget()}
              disabled={saving}
              testID="save-budget-btn"
            />
          </Card>

          <Card>
            <SectionTitle>Bucket Actuals vs Planned</SectionTitle>
            {!actuals?.has_transactions ? (
              <EmptyState
                title="No transactions this month"
                body="Add cash entries or upload a statement to compare actuals against your buckets."
                mascotState="idle"
              />
            ) : (
              <View style={styles.stack}>
                <Text style={{ color: palette.ink, fontSize: 13 }}>
                  Needs: {formatINR(actuals.actual_needs_paise / 100, { hideAmount: hideAmounts })}
                </Text>
                <Text style={{ color: palette.ink, fontSize: 13 }}>
                  Wants: {formatINR(actuals.actual_wants_paise / 100, { hideAmount: hideAmounts })}
                </Text>
                <Text style={{ color: palette.ink, fontSize: 13 }}>
                  Savings: {formatINR(actuals.actual_savings_paise / 100, { hideAmount: hideAmounts })}
                </Text>
                {(actuals.warnings ?? []).map((w, i) => (
                  <Text key={i} style={{ color: palette.warn, fontSize: 12 }}>
                    • {w}
                  </Text>
                ))}
              </View>
            )}
          </Card>

          <Card>
            <SectionTitle>Categories &amp; Merchant Rules</SectionTitle>
            <View style={styles.chipRow}>
              {(["needs", "wants", "savings"] as const).map((b) => (
                <Chip key={b} label={b} active={newCatBucket === b} onPress={() => setNewCatBucket(b)} />
              ))}
            </View>
            <View style={styles.inlineRow}>
              <TextInput
                value={newCatName}
                onChangeText={setNewCatName}
                placeholder="New category name"
                placeholderTextColor={palette.cardMute}
                accessibilityLabel="New category name"
                style={[styles.input, { flex: 1, borderColor: palette.cardLine, color: palette.ink }]}
              />
              <Button label="Add" onPress={() => void handleAddCategory()} />
            </View>
            <Text style={{ color: palette.cardMute, fontSize: 12 }}>
              Active categories: {categories.filter((c) => !c.is_archived).length} · Merchant rules: {rules.length}
            </Text>
            {rules.map((r) => (
              <View key={r.id} style={styles.ruleRow}>
                <Text style={{ color: palette.ink, fontSize: 12, flex: 1 }}>
                  {r.merchant_display} → {r.category}
                </Text>
                <Pressable
                  onPress={() => void handleDeleteRule(r.id)}
                  accessibilityRole="button"
                  accessibilityLabel={`Delete rule ${r.merchant_display}`}
                  style={styles.iconTouch}
                >
                  <Trash2 size={16} color={palette.bad} />
                </Pressable>
              </View>
            ))}
          </Card>

          {history.length > 0 && (
            <Card>
              <SectionTitle>Version History</SectionTitle>
              {history.slice(0, 5).map((h) => (
                <Text key={h.id} style={{ color: palette.cardMute, fontSize: 12 }}>
                  v{h.version}: {formatINR(h.total_income_paise / 100, { hideAmount: hideAmounts })} ({h.needs_pct}/{h.wants_pct}/{h.savings_pct})
                </Text>
              ))}
            </Card>
          )}
        </>
      )}

      <Text style={{ color: palette.cardMute, fontSize: 11 }}>{t.plan.disclaimer}</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  backBtn: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: FLOAT_SPACING.minTouchTarget },
  title: { fontSize: 18, fontWeight: "700", fontFamily: FLOAT_TYPOGRAPHY.displayFamily },
  stack: { gap: FLOAT_SPACING.sm },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  label: { fontSize: 12, fontFamily: FLOAT_TYPOGRAPHY.bodyFamily, marginTop: 4 },
  input: {
    borderWidth: 1,
    borderRadius: FLOAT_RADII.sm,
    paddingHorizontal: 10,
    minHeight: FLOAT_SPACING.minTouchTarget,
    fontSize: 14,
  },
  pctRow: { flexDirection: "row", gap: 8 },
  pctCol: { flex: 1 },
  inlineRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  ruleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 48 },
  iconTouch: { minWidth: 48, minHeight: 48, alignItems: "center", justifyContent: "center" },
});
