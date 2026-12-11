import React, { memo, useCallback, useEffect, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { ChevronLeft, Pause, Play, Plus, RefreshCw, Trash2 } from "lucide-react-native";
import { FLOAT_RADII, FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import type {
  BillRemindersResponse,
  RecurringCommitmentItem,
  RecurringSuggestionItem,
} from "@float/api-client";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { formatINR } from "@/lib/format";
import { mapApiError } from "@/lib/errors";
import { runOptimistic } from "@/lib/cache";
import { hapticSelect, hapticSuccess } from "@/lib/haptics";
import { Badge, Button, Card, EmptyState, Screen, SectionTitle, Sheet, Skeleton } from "@/components/ui";

const CommitmentRow = memo(function CommitmentRow({
  c,
  palette,
  hideAmounts,
  onTogglePause,
  onDelete,
}: {
  c: RecurringCommitmentItem;
  palette: ReturnType<typeof useApp>["palette"];
  hideAmounts: boolean;
  onTogglePause: () => void;
  onDelete: () => void;
}) {
  return (
    <View style={styles.itemRow}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: palette.ink, fontSize: 14, fontWeight: "600" }}>{c.name}</Text>
        <Text style={{ color: palette.cardMute, fontSize: 12 }}>
          {formatINR(c.expected_amount, { hideAmount: hideAmounts })} · {c.frequency} · Day {c.due_rule_day}
        </Text>
      </View>
      <Badge label={c.is_active ? "Active" : "Paused"} tone={c.is_active ? "ok" : "neutral"} />
      <Pressable
        onPress={onTogglePause}
        accessibilityRole="button"
        accessibilityLabel={c.is_active ? `Pause ${c.name}` : `Resume ${c.name}`}
        style={styles.iconTouch}
      >
        {c.is_active ? <Pause size={16} color={palette.ink} /> : <Play size={16} color={palette.ok} />}
      </Pressable>
      <Pressable
        onPress={onDelete}
        accessibilityRole="button"
        accessibilityLabel={`Delete ${c.name}`}
        style={styles.iconTouch}
      >
        <Trash2 size={16} color={palette.bad} />
      </Pressable>
    </View>
  );
});

export default function RecurringScreen() {
  const router = useRouter();
  const { palette, hideAmounts, t } = useApp();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [commitments, setCommitments] = useState<RecurringCommitmentItem[]>([]);
  const [reminders, setReminders] = useState<BillRemindersResponse>({ due_soon: [], overdue: [] });
  const [suggestions, setSuggestions] = useState<RecurringSuggestionItem[]>([]);
  const [matchMsg, setMatchMsg] = useState<string | null>(null);

  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDay, setDueDay] = useState("5");
  const [category, setCategory] = useState("Utilities");
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setErrorMsg(null);
    try {
      const api = getMobileApiClient();
      const [c, r, s] = await Promise.all([
        api.recurring.listCommitments(true),
        api.recurring.getReminders().catch(() => ({ due_soon: [], overdue: [] })),
        api.recurring.getSuggestions().catch(() => [] as RecurringSuggestionItem[]),
      ]);
      setCommitments(Array.isArray(c) ? c : []);
      setReminders(r ?? { due_soon: [], overdue: [] });
      setSuggestions(Array.isArray(s) ? s : []);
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

  const handleCreate = async () => {
    if (saving) return;
    const amt = Number(amount);
    const day = Number(dueDay);
    if (!name.trim() || !Number.isFinite(amt) || amt <= 0) {
      setErrorMsg("Enter a valid bill name and amount.");
      return;
    }
    setSaving(true);
    try {
      await getMobileApiClient().recurring.createCommitment({
        name: name.trim(),
        category,
        expected_amount: amt,
        frequency: "monthly",
        due_rule_day: Number.isFinite(day) ? Math.min(31, Math.max(1, day)) : 5,
      });
      hapticSuccess();
      setName("");
      setAmount("");
      setAddOpen(false);
      await loadData(true);
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePause = async (c: RecurringCommitmentItem) => {
    try {
      await runOptimistic({
        snapshot: commitments,
        apply: () => {
          setCommitments((prev) =>
            prev.map((item) => (item.id === c.id ? { ...item, is_active: !item.is_active } : item)),
          );
          hapticSelect();
        },
        rollback: (prev) => setCommitments(prev),
        commit: () =>
          getMobileApiClient().recurring.updateCommitment(c.id, {
            is_active: !c.is_active,
            expected_version: c.version,
          }),
      });
      await loadData(true);
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await getMobileApiClient().recurring.deleteCommitment(id);
      setCommitments((prev) => prev.filter((c) => c.id !== id));
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    }
  };

  const handleConfirmSuggestion = async (s: RecurringSuggestionItem) => {
    try {
      await getMobileApiClient().recurring.createCommitment({
        name: s.merchant,
        category: "Subscription",
        expected_amount: s.expected_amount,
        frequency: "monthly",
        due_rule_day: s.due_rule_day,
        merchant: s.merchant,
        origin: "suggested_confirmed",
      });
      await loadData(true);
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    }
  };

  const handleRunMatch = async () => {
    try {
      const res = await getMobileApiClient().recurring.runMatch();
      setMatchMsg(`Matched ${res.matched_count} transaction(s).`);
      await loadData(true);
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    }
  };

  return (
    <Screen refreshing={refreshing} onRefresh={() => void loadData(true)}>
      <View style={styles.topRow}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" style={styles.backBtn}>
          <ChevronLeft size={20} color={palette.ink} />
          <Text style={[styles.title, { color: palette.ink }]}>{t.plan.recurringTitle}</Text>
        </Pressable>
        <Pressable
          onPress={() => setAddOpen(true)}
          accessibilityRole="button"
          accessibilityLabel="Add recurring bill"
          testID="add-recurring-btn"
          style={[styles.addBtn, { backgroundColor: palette.accent }]}
        >
          <Plus size={16} color="#FFFFFF" />
          <Text style={{ color: "#FFFFFF", fontSize: 12, fontWeight: "600" }}>Add</Text>
        </Pressable>
      </View>

      {loading && (
        <View style={styles.stack} testID="recurring-skeleton">
          <Skeleton height={90} />
          <Skeleton height={80} />
        </View>
      )}

      {errorMsg && (
        <Card style={{ borderColor: palette.bad, backgroundColor: palette.soft }}>
          <Text accessibilityRole="alert" style={{ color: palette.bad, fontSize: 13 }}>{errorMsg}</Text>
          <Button label="Retry" variant="ghost" onPress={() => void loadData(true)} />
        </Card>
      )}

      {matchMsg && (
        <Card style={{ borderColor: palette.ok }}>
          <Text style={{ color: palette.ok, fontSize: 12 }}>{matchMsg}</Text>
        </Card>
      )}

      {!loading && (
        <>
          <Card>
            <View style={styles.topRow}>
              <SectionTitle>Reminders</SectionTitle>
              <Pressable onPress={() => void handleRunMatch()} accessibilityRole="button" style={styles.matchBtn}>
                <RefreshCw size={14} color={palette.accent} />
                <Text style={{ color: palette.accent, fontSize: 12, fontWeight: "600" }}>Run Match</Text>
              </Pressable>
            </View>
            <Text style={{ color: palette.ink, fontSize: 13 }}>
              Due soon: {reminders.due_soon.length} · Overdue: {reminders.overdue.length}
            </Text>
          </Card>

          {suggestions.length > 0 && (
            <Card>
              <SectionTitle>Detected Suggestions</SectionTitle>
              {suggestions.map((s, idx) => (
                <View key={`${s.merchant}-${idx}`} style={styles.itemRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: palette.ink, fontSize: 13, fontWeight: "600" }}>{s.merchant}</Text>
                    <Text style={{ color: palette.cardMute, fontSize: 12 }}>
                      {formatINR(s.expected_amount, { hideAmount: hideAmounts })} · Day {s.due_rule_day}
                    </Text>
                  </View>
                  <Button label="Confirm" onPress={() => void handleConfirmSuggestion(s)} />
                </View>
              ))}
            </Card>
          )}

          <Card testID="recurring-list">
            <SectionTitle>Your Commitments</SectionTitle>
            {commitments.length === 0 ? (
              <EmptyState
                title="No recurring bills yet"
                body="Tap Add above to track rent, EMIs, SIPs, or utility bills."
                mascotState="idle"
              />
            ) : (
              <FlatList
                data={commitments}
                scrollEnabled={false}
                keyExtractor={(c) => c.id}
                initialNumToRender={10}
                maxToRenderPerBatch={10}
                windowSize={5}
                renderItem={({ item: c }) => (
                  <CommitmentRow
                    c={c}
                    palette={palette}
                    hideAmounts={hideAmounts}
                    onTogglePause={() => void handleTogglePause(c)}
                    onDelete={() => void handleDelete(c.id)}
                  />
                )}
              />
            )}
          </Card>
        </>
      )}

      <Sheet visible={addOpen} title="Add Recurring Bill" onClose={() => setAddOpen(false)}>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Bill name (e.g. House Rent)"
          placeholderTextColor={palette.cardMute}
          accessibilityLabel="Bill name"
          style={[styles.input, { borderColor: palette.cardLine, color: palette.ink }]}
        />
        <TextInput
          value={amount}
          onChangeText={setAmount}
          keyboardType="numeric"
          placeholder="Expected amount (INR)"
          placeholderTextColor={palette.cardMute}
          accessibilityLabel="Expected amount"
          style={[styles.input, { borderColor: palette.cardLine, color: palette.ink }]}
        />
        <TextInput
          value={dueDay}
          onChangeText={setDueDay}
          keyboardType="numeric"
          placeholder="Due day (1-31)"
          placeholderTextColor={palette.cardMute}
          accessibilityLabel="Due day"
          style={[styles.input, { borderColor: palette.cardLine, color: palette.ink }]}
        />
        <TextInput
          value={category}
          onChangeText={setCategory}
          placeholder="Category (Rent, EMI, Utilities)"
          placeholderTextColor={palette.cardMute}
          accessibilityLabel="Category"
          style={[styles.input, { borderColor: palette.cardLine, color: palette.ink }]}
        />
        <Button label={saving ? "Saving..." : "Save Commitment"} onPress={() => void handleCreate()} disabled={saving} />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  backBtn: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: FLOAT_SPACING.minTouchTarget },
  title: { fontSize: 18, fontWeight: "700", fontFamily: FLOAT_TYPOGRAPHY.displayFamily },
  addBtn: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 14, minHeight: 48, borderRadius: FLOAT_RADII.pill },
  matchBtn: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 48, paddingHorizontal: 8 },
  stack: { gap: FLOAT_SPACING.sm },
  itemRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6 },
  iconTouch: { minWidth: 48, minHeight: 48, alignItems: "center", justifyContent: "center" },
  input: {
    borderWidth: 1,
    borderRadius: FLOAT_RADII.sm,
    paddingHorizontal: 10,
    minHeight: FLOAT_SPACING.minTouchTarget,
    fontSize: 14,
  },
});
