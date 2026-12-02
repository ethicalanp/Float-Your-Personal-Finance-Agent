import React, { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { ChevronLeft, Plus, Trash2 } from "lucide-react-native";
import { FLOAT_RADII, FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import type { EmergencyFundResponse, GoalsOverviewResponse } from "@float/api-client";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { formatINR } from "@/lib/format";
import { mapApiError } from "@/lib/errors";
import { Badge, Button, Card, EmptyState, Screen, SectionTitle, Sheet, Skeleton } from "@/components/ui";

export default function GoalsAndEmergencyScreen() {
  const router = useRouter();
  const { palette, hideAmounts, t } = useApp();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [goalsData, setGoalsData] = useState<GoalsOverviewResponse | null>(null);
  const [efData, setEfData] = useState<EmergencyFundResponse | null>(null);

  const [targetMonths, setTargetMonths] = useState("6");
  const [efSavedInr, setEfSavedInr] = useState("");
  const [savingEf, setSavingEf] = useState(false);

  const [addOpen, setAddOpen] = useState(false);
  const [goalName, setGoalName] = useState("");
  const [goalTargetInr, setGoalTargetInr] = useState("");
  const [goalSavedInr, setGoalSavedInr] = useState("");
  const [goalDate, setGoalDate] = useState("2027-12-31");
  const [savingGoal, setSavingGoal] = useState(false);

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setErrorMsg(null);
    try {
      const api = getMobileApiClient();
      const [g, ef] = await Promise.all([
        api.plan.getGoals(),
        api.plan.getEmergencyFund(),
      ]);
      setGoalsData(g);
      setEfData(ef);
      if (ef) {
        setTargetMonths(String(ef.target_months));
        setEfSavedInr(String(Math.round(ef.saved_paise / 100)));
      }
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const id = setTimeout(() => void loadData(false), 0);
    return () => clearTimeout(id);
  }, [loadData]);

  const handleSaveEf = async () => {
    if (savingEf) return;
    const months = Number(targetMonths);
    const saved = Number(efSavedInr || "0");
    if (!Number.isFinite(months) || months < 0 || months > 36 || !Number.isFinite(saved) || saved < 0) {
      setErrorMsg("Enter valid emergency fund months (0–36) and saved INR.");
      return;
    }
    setSavingEf(true);
    try {
      const updated = await getMobileApiClient().plan.updateEmergencyFund({
        target_months: Math.round(months),
        saved_paise: Math.round(saved * 100),
        expected_version: efData?.version,
      });
      setEfData(updated);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    } finally {
      setSavingEf(false);
    }
  };

  const handleCreateGoal = async () => {
    if (savingGoal) return;
    const target = Number(goalTargetInr);
    const saved = Number(goalSavedInr || "0");
    if (!goalName.trim() || !Number.isFinite(target) || target <= 0 || !goalDate.trim()) {
      setErrorMsg("Enter goal name, target amount (> ₹0), and target date (YYYY-MM-DD).");
      return;
    }
    setSavingGoal(true);
    try {
      const updated = await getMobileApiClient().plan.createGoal({
        name: goalName.trim(),
        target_amount_paise: Math.round(target * 100),
        saved_paise: Math.round(Math.max(0, saved) * 100),
        target_date: goalDate.trim(),
      });
      setGoalsData(updated);
      setGoalName("");
      setGoalTargetInr("");
      setGoalSavedInr("");
      setAddOpen(false);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    } finally {
      setSavingGoal(false);
    }
  };

  const handleDeleteGoal = async (goalId: string) => {
    try {
      const updated = await getMobileApiClient().plan.deleteGoal(goalId);
      setGoalsData(updated);
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    }
  };

  return (
    <Screen refreshing={refreshing} onRefresh={() => void loadData(true)} keyboardAvoiding>
      <View style={styles.topRow}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" style={styles.backBtn}>
          <ChevronLeft size={20} color={palette.ink} />
          <Text style={[styles.title, { color: palette.ink }]}>{t.plan.goalsTitle}</Text>
        </Pressable>
        <Pressable
          onPress={() => setAddOpen(true)}
          accessibilityRole="button"
          accessibilityLabel="Add goal"
          testID="add-goal-btn"
          style={[styles.addBtn, { backgroundColor: palette.accent }]}
        >
          <Plus size={16} color="#FFFFFF" />
          <Text style={{ color: "#FFFFFF", fontSize: 12, fontWeight: "600" }}>Add Goal</Text>
        </Pressable>
      </View>

      {loading && (
        <View style={styles.stack} testID="goals-skeleton">
          <Skeleton height={110} />
          <Skeleton height={80} />
        </View>
      )}

      {errorMsg && (
        <Card style={{ borderColor: palette.bad, backgroundColor: palette.soft }}>
          <Text accessibilityRole="alert" style={{ color: palette.bad, fontSize: 13 }}>{errorMsg}</Text>
          <Button label="Retry" variant="ghost" onPress={() => void loadData(true)} />
        </Card>
      )}

      {!loading && efData && (
        <Card>
          <View style={styles.topRow}>
            <SectionTitle>Emergency Fund Runway</SectionTitle>
            <Badge label={`${Math.round(efData.progress_pct)}%`} tone={efData.progress_pct >= 100 ? "ok" : "ocean"} />
          </View>
          <Text style={{ color: palette.ink, fontSize: 13 }}>
            Target: {formatINR(efData.target_amount_paise / 100, { hideAmount: hideAmounts })} ({efData.target_months} months)
          </Text>
          <Text style={{ color: palette.cardMute, fontSize: 12 }}>
            Effective saved: {formatINR(efData.effective_saved_paise / 100, { hideAmount: hideAmounts })}
          </Text>
          <View style={styles.rowInputs}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.label, { color: palette.cardMute }]}>Target Months</Text>
              <TextInput
                value={targetMonths}
                onChangeText={setTargetMonths}
                keyboardType="numeric"
                accessibilityLabel="Emergency fund target months"
                style={[styles.input, { borderColor: palette.cardLine, color: palette.ink }]}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.label, { color: palette.cardMute }]}>Saved (INR)</Text>
              <TextInput
                value={efSavedInr}
                onChangeText={setEfSavedInr}
                keyboardType="numeric"
                accessibilityLabel="Emergency fund saved INR"
                style={[styles.input, { borderColor: palette.cardLine, color: palette.ink }]}
              />
            </View>
          </View>
          <Button label={savingEf ? "Saving..." : "Update Runway"} onPress={() => void handleSaveEf()} disabled={savingEf} />
        </Card>
      )}

      {!loading && (
        <Card testID="goals-list">
          <SectionTitle>Savings Goals</SectionTitle>
          {!goalsData || goalsData.goals.length === 0 ? (
            <EmptyState
              title="No goals created yet"
              body="Tap Add Goal above to track a milestone with automatic monthly pacing."
              mascotState="idle"
            />
          ) : (
            goalsData.goals.map((g) => (
              <View key={g.id} style={styles.goalRow}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: palette.ink, fontSize: 14, fontWeight: "600" }}>{g.name}</Text>
                  <Text style={{ color: palette.cardMute, fontSize: 12 }}>
                    {formatINR(g.saved_paise / 100, { hideAmount: hideAmounts })} /{" "}
                    {formatINR(g.target_amount_paise / 100, { hideAmount: hideAmounts })} ({Math.round(g.progress_pct)}%)
                  </Text>
                  <Text style={{ color: palette.cardMute, fontSize: 11 }}>
                    Due {g.target_date} · Suggested {formatINR(g.suggested_monthly_paise / 100, { hideAmount: hideAmounts })}/mo
                  </Text>
                </View>
                <Pressable
                  onPress={() => void handleDeleteGoal(g.id)}
                  accessibilityRole="button"
                  accessibilityLabel={`Delete goal ${g.name}`}
                  style={styles.iconTouch}
                >
                  <Trash2 size={16} color={palette.bad} />
                </Pressable>
              </View>
            ))
          )}
        </Card>
      )}

      <Sheet visible={addOpen} title="New Savings Goal" onClose={() => setAddOpen(false)}>
        <TextInput
          value={goalName}
          onChangeText={setGoalName}
          placeholder="Goal name (e.g. Laptop Fund)"
          placeholderTextColor={palette.cardMute}
          accessibilityLabel="Goal name"
          style={[styles.input, { borderColor: palette.cardLine, color: palette.ink }]}
        />
        <TextInput
          value={goalTargetInr}
          onChangeText={setGoalTargetInr}
          keyboardType="numeric"
          placeholder="Target amount (INR)"
          placeholderTextColor={palette.cardMute}
          accessibilityLabel="Goal target amount"
          style={[styles.input, { borderColor: palette.cardLine, color: palette.ink }]}
        />
        <TextInput
          value={goalSavedInr}
          onChangeText={setGoalSavedInr}
          keyboardType="numeric"
          placeholder="Already saved (INR, optional)"
          placeholderTextColor={palette.cardMute}
          accessibilityLabel="Goal saved amount"
          style={[styles.input, { borderColor: palette.cardLine, color: palette.ink }]}
        />
        <TextInput
          value={goalDate}
          onChangeText={setGoalDate}
          placeholder="Target date (YYYY-MM-DD)"
          placeholderTextColor={palette.cardMute}
          accessibilityLabel="Goal target date"
          style={[styles.input, { borderColor: palette.cardLine, color: palette.ink }]}
        />
        <Button label={savingGoal ? "Saving..." : "Save Goal"} onPress={() => void handleCreateGoal()} disabled={savingGoal} />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  backBtn: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: FLOAT_SPACING.minTouchTarget },
  title: { fontSize: 18, fontWeight: "700", fontFamily: FLOAT_TYPOGRAPHY.displayFamily },
  addBtn: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 14, minHeight: 48, borderRadius: FLOAT_RADII.pill },
  stack: { gap: FLOAT_SPACING.sm },
  rowInputs: { flexDirection: "row", gap: 8 },
  label: { fontSize: 12, marginTop: 4 },
  input: {
    borderWidth: 1,
    borderRadius: FLOAT_RADII.sm,
    paddingHorizontal: 10,
    minHeight: FLOAT_SPACING.minTouchTarget,
    fontSize: 14,
  },
  goalRow: { flexDirection: "row", alignItems: "center", paddingVertical: 6, gap: 8 },
  iconTouch: { minWidth: 48, minHeight: 48, alignItems: "center", justifyContent: "center" },
});
