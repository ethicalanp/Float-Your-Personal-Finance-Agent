import React, { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { Camera, ChevronLeft, Plus, Trash2 } from "lucide-react-native";
import { FLOAT_RADII, FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import type { NetWorthOverviewResponse, SubscriptionLeaksResponse } from "@float/api-client";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { formatINR } from "@/lib/format";
import { mapApiError } from "@/lib/errors";
import { Badge, Button, Card, Chip, EmptyState, Screen, SectionTitle, Sheet, Skeleton } from "@/components/ui";

export default function NetWorthAndSubscriptionsScreen() {
  const router = useRouter();
  const { palette, hideAmounts, t } = useApp();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [nw, setNw] = useState<NetWorthOverviewResponse | null>(null);
  const [leaks, setLeaks] = useState<SubscriptionLeaksResponse | null>(null);

  const [addOpen, setAddOpen] = useState(false);
  const [itemType, setItemType] = useState<"asset" | "liability">("asset");
  const [itemName, setItemName] = useState("");
  const [itemAmountInr, setItemAmountInr] = useState("");
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setErrorMsg(null);
    try {
      const api = getMobileApiClient();
      const [netWorthRes, leaksRes] = await Promise.all([
        api.plan.getNetWorth(),
        api.plan.getSubscriptionLeaks(),
      ]);
      setNw(netWorthRes);
      setLeaks(leaksRes);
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

  const handleAddItem = async () => {
    if (saving) return;
    const amt = Number(itemAmountInr);
    if (!itemName.trim() || !Number.isFinite(amt) || amt < 0) {
      setErrorMsg("Enter a valid item name and amount.");
      return;
    }
    setSaving(true);
    try {
      const updated = await getMobileApiClient().plan.createNetWorthItem({
        name: itemName.trim(),
        item_type: itemType,
        amount_paise: Math.round(amt * 100),
      });
      setNw(updated);
      setItemName("");
      setItemAmountInr("");
      setAddOpen(false);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteItem = async (id: string) => {
    try {
      const updated = await getMobileApiClient().plan.deleteNetWorthItem(id);
      setNw(updated);
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    }
  };

  const handleSnapshot = async () => {
    try {
      const updated = await getMobileApiClient().plan.createNetWorthSnapshot();
      setNw(updated);
      void Haptics.selectionAsync().catch(() => undefined);
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    }
  };

  const handleLeakDecision = async (leakKey: string, decision: "keep" | "cancel") => {
    try {
      const updated = await getMobileApiClient().plan.setSubscriptionLeakDecision(leakKey, decision);
      setLeaks(updated);
      void Haptics.selectionAsync().catch(() => undefined);
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    }
  };

  return (
    <Screen refreshing={refreshing} onRefresh={() => void loadData(true)}>
      <View style={styles.topRow}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" style={styles.backBtn}>
          <ChevronLeft size={20} color={palette.ink} />
          <Text style={[styles.title, { color: palette.ink }]}>{t.plan.netWorthTitle}</Text>
        </Pressable>
        <Pressable
          onPress={() => setAddOpen(true)}
          accessibilityRole="button"
          accessibilityLabel="Add asset or liability"
          testID="add-nw-btn"
          style={[styles.addBtn, { backgroundColor: palette.accent }]}
        >
          <Plus size={16} color="#FFFFFF" />
          <Text style={{ color: "#FFFFFF", fontSize: 12, fontWeight: "600" }}>Add</Text>
        </Pressable>
      </View>

      {loading && (
        <View style={styles.stack} testID="networth-skeleton">
          <Skeleton height={110} />
          <Skeleton height={90} />
        </View>
      )}

      {errorMsg && (
        <Card style={{ borderColor: palette.bad, backgroundColor: palette.soft }}>
          <Text accessibilityRole="alert" style={{ color: palette.bad, fontSize: 13 }}>{errorMsg}</Text>
          <Button label="Retry" variant="ghost" onPress={() => void loadData(true)} />
        </Card>
      )}

      {!loading && nw && (
        <Card>
          <View style={styles.topRow}>
            <SectionTitle>Net Worth Overview</SectionTitle>
            <Pressable onPress={() => void handleSnapshot()} accessibilityRole="button" style={styles.snapBtn}>
              <Camera size={14} color={palette.accent} />
              <Text style={{ color: palette.accent, fontSize: 12, fontWeight: "600" }}>Snapshot</Text>
            </Pressable>
          </View>
          <Text style={[styles.bigAmount, { color: nw.is_negative ? palette.bad : palette.ink }]}>
            {formatINR(nw.net_worth_paise / 100, { hideAmount: hideAmounts })}
          </Text>
          <Text style={{ color: palette.cardMute, fontSize: 12 }}>
            Assets: {formatINR(nw.total_assets_paise / 100, { hideAmount: hideAmounts })} · Liabilities:{" "}
            {formatINR(nw.total_liabilities_paise / 100, { hideAmount: hideAmounts })}
          </Text>
          {nw.items.length === 0 ? (
            <EmptyState
              title="No assets or liabilities added"
              body="Tap Add above to record savings, investments, or loans."
              mascotState="idle"
            />
          ) : (
            nw.items.map((item) => (
              <View key={item.id} style={styles.itemRow}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: palette.ink, fontSize: 14, fontWeight: "600" }}>{item.name}</Text>
                  <Text style={{ color: palette.cardMute, fontSize: 12 }}>
                    {item.item_type} · {formatINR(item.amount_paise / 100, { hideAmount: hideAmounts })}
                  </Text>
                </View>
                <Pressable
                  onPress={() => void handleDeleteItem(item.id)}
                  accessibilityRole="button"
                  accessibilityLabel={`Delete ${item.name}`}
                  style={styles.iconTouch}
                >
                  <Trash2 size={16} color={palette.bad} />
                </Pressable>
              </View>
            ))
          )}
        </Card>
      )}

      {!loading && leaks && (
        <Card testID="subscription-leaks-card">
          <View style={styles.topRow}>
            <SectionTitle>Subscription Leak Finder</SectionTitle>
            <Badge label={`${leaks.total_leaks} leaks`} tone={leaks.total_leaks > 0 ? "warn" : "ok"} />
          </View>
          {leaks.leaks.length === 0 ? (
            <EmptyState
              title="No subscription leaks detected"
              body="All recurring subscriptions look clean."
              mascotState="happy"
            />
          ) : (
            leaks.leaks.map((l) => (
              <View key={l.leak_key} style={styles.leakBox}>
                <Text style={{ color: palette.ink, fontSize: 14, fontWeight: "600" }}>
                  {l.merchant} ({formatINR(l.annual_cost_paise / 100, { hideAmount: hideAmounts })}/yr)
                </Text>
                <Text style={{ color: palette.cardMute, fontSize: 12 }}>{l.explanation}</Text>
                <View style={styles.chipRow}>
                  <Chip label="Keep" active={l.decision === "keep"} onPress={() => void handleLeakDecision(l.leak_key, "keep")} />
                  <Chip label="Cancel" active={l.decision === "cancel"} onPress={() => void handleLeakDecision(l.leak_key, "cancel")} />
                </View>
              </View>
            ))
          )}
        </Card>
      )}

      <Sheet visible={addOpen} title="Add Net Worth Item" onClose={() => setAddOpen(false)}>
        <View style={styles.chipRow}>
          <Chip label="Asset" active={itemType === "asset"} onPress={() => setItemType("asset")} />
          <Chip label="Liability" active={itemType === "liability"} onPress={() => setItemType("liability")} />
        </View>
        <TextInput
          value={itemName}
          onChangeText={setItemName}
          placeholder="Name (e.g. Mutual Funds, Car Loan)"
          placeholderTextColor={palette.cardMute}
          accessibilityLabel="Item name"
          style={[styles.input, { borderColor: palette.cardLine, color: palette.ink }]}
        />
        <TextInput
          value={itemAmountInr}
          onChangeText={setItemAmountInr}
          keyboardType="numeric"
          placeholder="Amount (INR)"
          placeholderTextColor={palette.cardMute}
          accessibilityLabel="Item amount"
          style={[styles.input, { borderColor: palette.cardLine, color: palette.ink }]}
        />
        <Button label={saving ? "Saving..." : "Save Item"} onPress={() => void handleAddItem()} disabled={saving} />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  backBtn: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: FLOAT_SPACING.minTouchTarget },
  title: { fontSize: 18, fontWeight: "700", fontFamily: FLOAT_TYPOGRAPHY.displayFamily },
  addBtn: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 14, minHeight: 48, borderRadius: FLOAT_RADII.pill },
  snapBtn: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 48, paddingHorizontal: 8 },
  stack: { gap: FLOAT_SPACING.sm },
  bigAmount: { fontSize: 24, fontWeight: "700", fontVariant: ["tabular-nums"] },
  itemRow: { flexDirection: "row", alignItems: "center", paddingVertical: 6 },
  iconTouch: { minWidth: 48, minHeight: 48, alignItems: "center", justifyContent: "center" },
  leakBox: { gap: 6, paddingVertical: 8 },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  input: {
    borderWidth: 1,
    borderRadius: FLOAT_RADII.sm,
    paddingHorizontal: 10,
    minHeight: FLOAT_SPACING.minTouchTarget,
    fontSize: 14,
  },
});
