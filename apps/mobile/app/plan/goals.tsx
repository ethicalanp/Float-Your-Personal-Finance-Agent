import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import Svg, { Circle } from "react-native-svg";
import { FLOAT_RADII, FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import { ApiError, type EmergencyFundResponse, type GoalsOverviewResponse } from "@float/api-client";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { mapApiError } from "@/lib/errors";
import { formatINR } from "@/lib/format";
import { UpgradeSheet } from "@/components/UpgradeSheet";
import { Badge, Button, Card, EmptyState, Screen, ScreenHeader, SectionTitle, Sheet, Skeleton } from "@/components/ui";

function Ring({ pct, color, track }: { pct: number; color: string; track: string }) {
  const r = 24;
  const c = 2 * Math.PI * r;
  const dash = (Math.max(0, Math.min(100, pct)) / 100) * c;
  return (
    <Svg width={60} height={60} viewBox="0 0 60 60">
      <Circle cx={30} cy={30} r={r} stroke={track} strokeWidth={7} fill="none" />
      <Circle cx={30} cy={30} r={r} stroke={color} strokeWidth={7} strokeDasharray={`${dash} ${c}`} rotation={-90} origin="30,30" fill="none" />
    </Svg>
  );
}

export default function GoalsScreen() {
  const router = useRouter();
  const { palette, hideAmounts } = useApp();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [conflictMsg, setConflictMsg] = useState<string | null>(null);
  const [goalsData, setGoalsData] = useState<GoalsOverviewResponse | null>(null);
  const [efData, setEfData] = useState<EmergencyFundResponse | null>(null);

  const [targetMonths, setTargetMonths] = useState("6");
  const [efSavedInr, setEfSavedInr] = useState("0");

  const [goalSheetOpen, setGoalSheetOpen] = useState(false);
  const [goalName, setGoalName] = useState("");
  const [goalTargetInr, setGoalTargetInr] = useState("100000");
  const [goalSavedInr, setGoalSavedInr] = useState("0");
  const [goalDate, setGoalDate] = useState("2027-12-31");
  const [goalPriority, setGoalPriority] = useState("1");

  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [upgradeReason, setUpgradeReason] = useState<string | null>(null);

  const loadAll = useCallback(async (preserveEfDraft = false) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const api = getMobileApiClient();
      const [g, ef] = await Promise.all([api.plan.getGoals(), api.plan.getEmergencyFund()]);
      setGoalsData(g);
      setEfData(ef);
      if (!preserveEfDraft) {
        setTargetMonths(String(ef.target_months));
        setEfSavedInr(String(Math.round(ef.saved_paise / 100)));
      }
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      void loadAll(false);
    }, 0);
    return () => clearTimeout(id);
  }, [loadAll]);

  const saveEmergencyFund = async () => {
    if (saving) return;
    setSaving(true);
    setConflictMsg(null);
    setErrorMsg(null);
    try {
      await getMobileApiClient().plan.updateEmergencyFund({
        target_months: Math.max(0, Math.min(36, Number(targetMonths) || 6)),
        saved_paise: Math.max(0, Math.round((Number(efSavedInr) || 0) * 100)),
        expected_version: efData?.version,
      });
      await loadAll(false);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setConflictMsg("Emergency fund was updated elsewhere. Reload latest version while keeping your numbers.");
      } else {
        setErrorMsg(mapApiError(err).message);
      }
    } finally {
      setSaving(false);
    }
  };

  const createGoal = async () => {
    if (saving || !goalName.trim()) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      await getMobileApiClient().plan.createGoal({
        name: goalName.trim(),
        target_amount_paise: Math.max(100, Math.round((Number(goalTargetInr) || 1000) * 100)),
        saved_paise: Math.max(0, Math.round((Number(goalSavedInr) || 0) * 100)),
        target_date: goalDate || "2027-12-31",
        priority: Math.max(1, Math.min(5, Number(goalPriority) || 1)),
      });
      setGoalSheetOpen(false);
      setGoalName("");
      await loadAll(true);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403 && err.code === "plan_limit_reached") {
        setGoalSheetOpen(false);
        setUpgradeReason(err.message);
        setUpgradeOpen(true);
      } else {
        setErrorMsg(mapApiError(err).message);
      }
    } finally {
      setSaving(false);
    }
  };

  const efPct = efData ? Math.round(efData.progress_pct) : 0;

  return (
    <Screen>
      <ScreenHeader
        title="Goals & Emergency Fund"
        subtitle="Progress rings, priorities & 6-month runway"
        onPressBell={() => router.push("/notifications")}
      />

      {loading && <Skeleton height={140} />}
      {conflictMsg && (
        <Card style={{ borderColor: palette.warn, backgroundColor: palette.soft }}>
          <Text style={[styles.body, { color: palette.ink }]}>{conflictMsg}</Text>
          <View style={{ marginTop: 8 }}>
            <Button label="Reload Latest Version" variant="secondary" onPress={() => { setConflictMsg(null); void loadAll(true); }} />
          </View>
        </Card>
      )}
      {errorMsg && (
        <Card style={{ borderColor: palette.bad, backgroundColor: palette.soft }}>
          <Text accessibilityRole="alert" style={{ color: palette.bad }}>{errorMsg}</Text>
        </Card>
      )}

      <Card>
        <SectionTitle>Emergency Fund Runway</SectionTitle>
        <View style={styles.ringRow}>
          <Ring pct={efPct} color={palette.ok} track={palette.soft} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: palette.ink }]}>
              {efData ? `${Math.round(efData.progress_pct)}% of ${efData.target_months} months` : "Set runway"}
            </Text>
            <Text style={[styles.caption, { color: palette.mute }]}>
              Target: {formatINR((efData?.target_amount_paise ?? 0) / 100, { hideAmount: hideAmounts })} • Remaining:{" "}
              {formatINR((efData?.remaining_paise ?? 0) / 100, { hideAmount: hideAmounts })}
            </Text>
          </View>
        </View>
        <View style={styles.rowGap}>
          <TextInput
            value={targetMonths}
            onChangeText={setTargetMonths}
            keyboardType="numeric"
            placeholder="Target months (e.g. 6)"
            placeholderTextColor={palette.mute}
            style={[styles.input, { flex: 1, color: palette.ink, borderColor: palette.line }]}
          />
          <TextInput
            value={efSavedInr}
            onChangeText={setEfSavedInr}
            keyboardType="numeric"
            placeholder="Saved INR"
            placeholderTextColor={palette.mute}
            style={[styles.input, { flex: 1, color: palette.ink, borderColor: palette.line }]}
          />
        </View>
        <Button label={saving ? "Saving..." : "Update Emergency Fund"} onPress={saveEmergencyFund} loading={saving} />
      </Card>

      <View style={styles.ringRow}>
        <SectionTitle>Savings Goals</SectionTitle>
        <Button label="New Goal" onPress={() => setGoalSheetOpen(true)} testID="goals-add-btn" />
      </View>

      {!loading && (!goalsData || goalsData.goals.length === 0) ? (
        <Card>
          <EmptyState title="No goals yet" body="Add a savings goal with target date and priority." />
        </Card>
      ) : (
        goalsData?.goals.map((g) => (
          <Card key={g.id}>
            <View style={styles.ringRow}>
              <Ring pct={g.progress_pct} color={palette.accent} track={palette.soft} />
              <View style={{ flex: 1 }}>
                <View style={styles.ringRow}>
                  <Text style={[styles.title, { color: palette.ink }]}>{g.name}</Text>
                  <Badge label={`P${g.priority}`} tone="neutral" />
                </View>
                <Text style={[styles.caption, { color: palette.mute }]}>
                  {formatINR(g.saved_paise / 100, { hideAmount: hideAmounts })} /{" "}
                  {formatINR(g.target_amount_paise / 100, { hideAmount: hideAmounts })} ({Math.round(g.progress_pct)}%)
                </Text>
                <Text style={[styles.caption, { color: palette.accent }]}>
                  Suggested/mo: {formatINR(g.suggested_monthly_paise / 100, { hideAmount: hideAmounts })} • {g.target_date}
                </Text>
              </View>
            </View>
            <View style={{ marginTop: 8 }}>
              <Button
                label="Delete Goal"
                variant="secondary"
                onPress={async () => {
                  await getMobileApiClient().plan.deleteGoal(g.id);
                  await loadAll(true);
                }}
              />
            </View>
          </Card>
        ))
      )}

      <Sheet visible={goalSheetOpen} onClose={() => setGoalSheetOpen(false)} title="Create Goal">
        <View style={{ gap: FLOAT_SPACING.sm }}>
          <TextInput value={goalName} onChangeText={setGoalName} placeholder="Goal name" placeholderTextColor={palette.mute} style={[styles.input, { color: palette.ink, borderColor: palette.line }]} />
          <TextInput value={goalTargetInr} onChangeText={setGoalTargetInr} keyboardType="numeric" placeholder="Target INR" placeholderTextColor={palette.mute} style={[styles.input, { color: palette.ink, borderColor: palette.line }]} />
          <TextInput value={goalSavedInr} onChangeText={setGoalSavedInr} keyboardType="numeric" placeholder="Already saved INR" placeholderTextColor={palette.mute} style={[styles.input, { color: palette.ink, borderColor: palette.line }]} />
          <TextInput value={goalDate} onChangeText={setGoalDate} placeholder="Target date (YYYY-MM-DD)" placeholderTextColor={palette.mute} style={[styles.input, { color: palette.ink, borderColor: palette.line }]} />
          <TextInput value={goalPriority} onChangeText={setGoalPriority} keyboardType="numeric" placeholder="Priority (1 = highest)" placeholderTextColor={palette.mute} style={[styles.input, { color: palette.ink, borderColor: palette.line }]} />
          <Button label={saving ? "Saving..." : "Save Goal"} onPress={createGoal} loading={saving} />
        </View>
      </Sheet>

      <UpgradeSheet visible={upgradeOpen} onClose={() => setUpgradeOpen(false)} reason={upgradeReason} onUpgraded={() => void loadAll(true)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  ringRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  rowGap: { flexDirection: "row", gap: 8, marginVertical: 10 },
  title: { fontSize: 15, fontWeight: "700", fontFamily: FLOAT_TYPOGRAPHY.headingFamily },
  body: { fontSize: 14, lineHeight: 20, fontFamily: FLOAT_TYPOGRAPHY.bodyFamily },
  caption: { fontSize: 12, marginTop: 3, fontFamily: FLOAT_TYPOGRAPHY.bodyFamily },
  input: { borderWidth: 1, borderRadius: FLOAT_RADII.sm, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
});
