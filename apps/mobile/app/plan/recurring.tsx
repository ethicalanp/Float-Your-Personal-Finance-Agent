import React, { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { FLOAT_RADII, FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import {
  ApiError,
  type BillRemindersResponse,
  type RecurringCommitmentItem,
  type RecurringSuggestionItem,
} from "@float/api-client";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { mapApiError } from "@/lib/errors";
import { formatINR } from "@/lib/format";
import { UpgradeSheet } from "@/components/UpgradeSheet";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Screen,
  ScreenHeader,
  SectionTitle,
  Sheet,
  Skeleton,
} from "@/components/ui";

const FREQS = ["weekly", "monthly", "quarterly", "yearly"] as const;

export default function RecurringScreen() {
  const router = useRouter();
  const { palette, hideAmounts } = useApp();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [items, setItems] = useState<RecurringCommitmentItem[]>([]);
  const [reminders, setReminders] = useState<BillRemindersResponse | null>(null);
  const [suggestions, setSuggestions] = useState<RecurringSuggestionItem[]>([]);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("utilities");
  const [frequency, setFrequency] = useState<(typeof FREQS)[number]>("monthly");
  const [dueDay, setDueDay] = useState("5");
  const [amountInr, setAmountInr] = useState("1500");
  const [minInr, setMinInr] = useState("");
  const [maxInr, setMaxInr] = useState("");
  const [keywords, setKeywords] = useState("");

  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [upgradeReason, setUpgradeReason] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const api = getMobileApiClient();
      const [list, rem, sug] = await Promise.all([
        api.recurring.listCommitments(true),
        api.recurring.getReminders().catch(() => null),
        api.recurring.getSuggestions().catch(() => []),
      ]);
      setItems(list);
      setReminders(rem);
      setSuggestions(sug);
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      void loadAll();
    }, 0);
    return () => clearTimeout(id);
  }, [loadAll]);

  const openAdd = () => {
    setEditId(null);
    setName("");
    setCategory("utilities");
    setFrequency("monthly");
    setDueDay("5");
    setAmountInr("1500");
    setMinInr("");
    setMaxInr("");
    setKeywords("");
    setSheetOpen(true);
  };

  const openEdit = (item: RecurringCommitmentItem) => {
    setEditId(item.id);
    setName(item.name);
    setCategory(item.category);
    setFrequency((item.frequency as (typeof FREQS)[number]) || "monthly");
    setDueDay(String(item.due_rule_day));
    setAmountInr(String(item.expected_amount));
    setMinInr(item.min_amount ? String(item.min_amount) : "");
    setMaxInr(item.max_amount ? String(item.max_amount) : "");
    setKeywords((item.merchant_keywords || []).join(", "));
    setSheetOpen(true);
  };

  const handleSave = async () => {
    if (saving || !name.trim()) return;
    setSaving(true);
    setErrorMsg(null);
    const kwList = keywords
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const isRange = Boolean(minInr && maxInr);
    try {
      const api = getMobileApiClient();
      if (editId) {
        await api.recurring.updateCommitment(editId, {
          name: name.trim(),
          category,
          frequency,
          due_rule_day: Math.max(1, Math.min(31, Number(dueDay) || 1)),
          amount_type: isRange ? "variable_band" : "fixed",
          expected_amount: Number(amountInr) || 1,
          min_amount: isRange ? Number(minInr) : null,
          max_amount: isRange ? Number(maxInr) : null,
          merchant_keywords: kwList,
        });
      } else {
        await api.recurring.createCommitment({
          name: name.trim(),
          category,
          frequency,
          due_rule_day: Math.max(1, Math.min(31, Number(dueDay) || 1)),
          amount_type: isRange ? "variable_band" : "fixed",
          expected_amount: Number(amountInr) || 1,
          min_amount: isRange ? Number(minInr) : null,
          max_amount: isRange ? Number(maxInr) : null,
          merchant_keywords: kwList,
        });
      }
      setSheetOpen(false);
      await loadAll();
    } catch (err) {
      if (err instanceof ApiError && err.status === 403 && err.code === "plan_limit_reached") {
        setSheetOpen(false);
        setUpgradeReason(err.message);
        setUpgradeOpen(true);
      } else {
        setErrorMsg(mapApiError(err).message);
      }
    } finally {
      setSaving(false);
    }
  };

  const togglePause = async (item: RecurringCommitmentItem) => {
    if (saving) return;
    setSaving(true);
    try {
      await getMobileApiClient().recurring.updateCommitment(item.id, { is_active: !item.is_active });
      await loadAll();
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  const confirmCandidate = async (cand: RecurringSuggestionItem) => {
    if (saving) return;
    setSaving(true);
    try {
      await getMobileApiClient().recurring.createCommitment({
        name: cand.suggested_name,
        category: cand.category,
        frequency: cand.frequency,
        due_rule_day: cand.due_rule_day,
        expected_amount: cand.expected_amount,
        merchant: cand.merchant,
      });
      await loadAll();
    } catch (err) {
      if (err instanceof ApiError && err.status === 403 && err.code === "plan_limit_reached") {
        setUpgradeReason(err.message);
        setUpgradeOpen(true);
      } else {
        setErrorMsg(mapApiError(err).message);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen>
      <ScreenHeader
        title="Recurring & Bills"
        subtitle="Commitments, due reminders & candidates"
        onPressBell={() => router.push("/notifications")}
      />

      <View style={styles.actionsRow}>
        <Button label="Add Bill / EMI" onPress={openAdd} testID="recurring-add-btn" />
        <Button
          label="Match Transactions"
          variant="secondary"
          onPress={async () => {
            await getMobileApiClient().recurring.runMatch().catch((e) => setErrorMsg(mapApiError(e).message));
            await loadAll();
          }}
        />
      </View>

      {loading && <Skeleton height={120} />}
      {errorMsg && (
        <Card style={{ borderColor: palette.bad, backgroundColor: palette.soft }}>
          <Text accessibilityRole="alert" style={{ color: palette.bad }}>{errorMsg}</Text>
        </Card>
      )}

      <SectionTitle>Due Soon (Next 7 Days)</SectionTitle>
      {!reminders || reminders.due_soon.length === 0 ? (
        <Card>
          <Text style={[styles.caption, { color: palette.mute }]}>No bills due in the next 7 days.</Text>
        </Card>
      ) : (
        reminders.due_soon.map((d, i) => (
          <Card key={`${d.commitment_id}-${i}`}>
            <View style={styles.rowBetween}>
              <Text style={[styles.title, { color: palette.ink }]}>{d.name}</Text>
              <Badge label={d.status === "overdue" ? "Overdue" : "Due soon"} tone={d.status === "overdue" ? "bad" : "warn"} />
            </View>
            <Text style={[styles.caption, { color: palette.mute }]}>
              {formatINR(d.expected_amount, { hideAmount: hideAmounts })} • Due {d.due_date}
            </Text>
          </Card>
        ))
      )}

      <SectionTitle>Commitments</SectionTitle>
      {!loading && items.length === 0 ? (
        <Card>
          <EmptyState title="No recurring commitments" body="Add rent, EMIs, SIPs, or utility bills to track due dates." />
        </Card>
      ) : (
        items.map((item) => (
          <Card key={item.id}>
            <View style={styles.rowBetween}>
              <Text style={[styles.title, { color: palette.ink }]}>{item.name}</Text>
              <Badge
                label={item.is_active ? "Expected" : "Paused"}
                tone={item.is_active ? "ok" : "neutral"}
              />
            </View>
            <Text style={[styles.caption, { color: palette.mute }]}>
              {formatINR(item.expected_amount, { hideAmount: hideAmounts })} • {item.frequency} (day {item.due_rule_day})
            </Text>
            <View style={styles.inlineBtns}>
              <Button label="Edit" variant="secondary" onPress={() => openEdit(item)} />
              <Button
                label={item.is_active ? "Pause" : "Resume"}
                variant="secondary"
                onPress={() => void togglePause(item)}
              />
            </View>
          </Card>
        ))
      )}

      {suggestions.length > 0 && (
        <>
          <SectionTitle>Candidates Inbox</SectionTitle>
          {suggestions.map((s) => (
            <Card key={s.suggested_name}>
              <Text style={[styles.title, { color: palette.ink }]}>{s.suggested_name}</Text>
              <Text style={[styles.caption, { color: palette.mute }]}>
                {formatINR(s.expected_amount, { hideAmount: hideAmounts })} • {s.detected_occurrences_count} matches
              </Text>
              <View style={{ marginTop: 8 }}>
                <Button label="Confirm & Track" onPress={() => void confirmCandidate(s)} />
              </View>
            </Card>
          ))}
        </>
      )}

      <Sheet visible={sheetOpen} onClose={() => setSheetOpen(false)} title={editId ? "Edit Commitment" : "Add Commitment"}>
        <View style={styles.sheetStack}>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Name (e.g. Home Rent)"
            placeholderTextColor={palette.mute}
            style={[styles.input, { color: palette.ink, borderColor: palette.line }]}
            testID="recurring-name-input"
          />
          <TextInput
            value={amountInr}
            onChangeText={setAmountInr}
            keyboardType="numeric"
            placeholder="Expected amount (INR)"
            placeholderTextColor={palette.mute}
            style={[styles.input, { color: palette.ink, borderColor: palette.line }]}
            testID="recurring-amount-input"
          />
          <View style={styles.rowWrap}>
            {FREQS.map((f) => (
              <Pressable
                key={f}
                onPress={() => setFrequency(f)}
                style={[styles.pill, { borderColor: frequency === f ? palette.accent : palette.line }]}
              >
                <Text style={{ color: palette.ink, fontSize: 12 }}>{f}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            value={dueDay}
            onChangeText={setDueDay}
            keyboardType="numeric"
            placeholder="Due day (1-31)"
            placeholderTextColor={palette.mute}
            style={[styles.input, { color: palette.ink, borderColor: palette.line }]}
          />
          <View style={styles.rowBetween}>
            <TextInput
              value={minInr}
              onChangeText={setMinInr}
              keyboardType="numeric"
              placeholder="Min INR (opt)"
              placeholderTextColor={palette.mute}
              style={[styles.input, { flex: 1, color: palette.ink, borderColor: palette.line }]}
            />
            <TextInput
              value={maxInr}
              onChangeText={setMaxInr}
              keyboardType="numeric"
              placeholder="Max INR (opt)"
              placeholderTextColor={palette.mute}
              style={[styles.input, { flex: 1, color: palette.ink, borderColor: palette.line }]}
            />
          </View>
          <TextInput
            value={keywords}
            onChangeText={setKeywords}
            placeholder="Merchant keywords (comma-separated)"
            placeholderTextColor={palette.mute}
            style={[styles.input, { color: palette.ink, borderColor: palette.line }]}
          />
          <Button label={saving ? "Saving..." : "Save Commitment"} onPress={handleSave} loading={saving} testID="recurring-save-btn" />
        </View>
      </Sheet>

      <UpgradeSheet
        visible={upgradeOpen}
        onClose={() => setUpgradeOpen(false)}
        reason={upgradeReason}
        onUpgraded={() => void loadAll()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  actionsRow: { flexDirection: "row", gap: FLOAT_SPACING.sm },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  rowWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  inlineBtns: { flexDirection: "row", gap: 8, marginTop: 8 },
  title: { fontSize: 15, fontWeight: "700", fontFamily: FLOAT_TYPOGRAPHY.headingFamily },
  caption: { fontSize: 13, marginTop: 4, fontFamily: FLOAT_TYPOGRAPHY.bodyFamily },
  sheetStack: { gap: FLOAT_SPACING.sm },
  input: { borderWidth: 1, borderRadius: FLOAT_RADII.sm, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  pill: { borderWidth: 1, borderRadius: FLOAT_RADII.pill, paddingHorizontal: 12, paddingVertical: 6 },
});
