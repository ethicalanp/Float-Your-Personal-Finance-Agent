import React, { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import Svg, { Polyline } from "react-native-svg";
import { FLOAT_RADII, FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import type { NetWorthOverviewResponse } from "@float/api-client";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { mapApiError } from "@/lib/errors";
import { formatINR } from "@/lib/format";
import { Badge, Button, Card, EmptyState, Screen, ScreenHeader, SectionTitle, Sheet, Skeleton } from "@/components/ui";

export default function NetWorthScreen() {
  const router = useRouter();
  const { palette, hideAmounts } = useApp();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [data, setData] = useState<NetWorthOverviewResponse | null>(null);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [kind, setKind] = useState<"asset" | "liability">("asset");
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Cash & Bank");
  const [amountInr, setAmountInr] = useState("100000");

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      setData(await getMobileApiClient().plan.getNetWorth());
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(id);
  }, [load]);

  const addItem = async () => {
    if (saving || !name.trim()) return;
    setSaving(true);
    try {
      setData(
        await getMobileApiClient().plan.createNetWorthItem({
          item_type: kind,
          name: name.trim(),
          category,
          amount_paise: Math.max(0, Math.round((Number(amountInr) || 0) * 100)),
        }),
      );
      setSheetOpen(false);
      setName("");
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  const snapPoints = (() => {
    const snaps = data?.snapshots || [];
    if (snaps.length < 2) return null;
    const vals = snaps.map((s) => s.net_worth_paise);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const span = max - min || 1;
    return snaps
      .map((s, idx) => {
        const x = (idx / (snaps.length - 1)) * 260 + 10;
        const y = 70 - ((s.net_worth_paise - min) / span) * 55;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
  })();

  return (
    <Screen>
      <ScreenHeader
        title="Net Worth"
        subtitle="Assets, liabilities & historical snapshots"
        onPressBell={() => router.push("/notifications")}
      />
      {loading && <Skeleton height={130} />}
      {errorMsg && (
        <Card style={{ borderColor: palette.bad, backgroundColor: palette.soft }}>
          <Text accessibilityRole="alert" style={{ color: palette.bad }}>{errorMsg}</Text>
        </Card>
      )}

      {data && (
        <Card>
          <Text style={[styles.caption, { color: palette.cardMute }]}>Total Net Worth</Text>
          <Text style={[styles.figure, { color: palette.cardInk }]}>
            {formatINR(data.net_worth_paise / 100, { compact: true, hideAmount: hideAmounts })}
          </Text>
          <Text style={[styles.caption, { color: palette.cardMute }]}>
            Assets {formatINR(data.total_assets_paise / 100, { hideAmount: hideAmounts })} • Liabilities{" "}
            {formatINR(data.total_liabilities_paise / 100, { hideAmount: hideAmounts })}
          </Text>
          {snapPoints && (
            <Svg width={280} height={80} viewBox="0 0 280 80" style={{ marginTop: 10 }}>
              <Polyline points={snapPoints} fill="none" stroke={palette.accent} strokeWidth={3} />
            </Svg>
          )}
          <View style={styles.btns}>
            <Button label="Add Item" onPress={() => setSheetOpen(true)} />
            <Button
              label="Take Snapshot"
              variant="secondary"
              onPress={async () => {
                setData(await getMobileApiClient().plan.createNetWorthSnapshot());
              }}
            />
          </View>
        </Card>
      )}

      <SectionTitle>Items</SectionTitle>
      {!loading && (!data || data.items.length === 0) ? (
        <Card>
          <EmptyState title="No assets or liabilities added" body="Add savings, investments, or loans to track net worth." />
        </Card>
      ) : (
        data?.items.map((item) => (
          <Card key={item.id}>
            <View style={styles.rowBetween}>
              <Text style={[styles.title, { color: palette.ink }]}>{item.name}</Text>
              <View style={{ flexDirection: "row", gap: 6 }}>
                {item.is_stale && <Badge label="Stale — update" tone="warn" />}
                <Badge label={item.item_type} tone={item.item_type === "asset" ? "ok" : "bad"} />
              </View>
            </View>
            <Text style={[styles.caption, { color: palette.mute }]}>
              {formatINR(item.amount_paise / 100, { hideAmount: hideAmounts })} • {item.category}
            </Text>
            <View style={{ marginTop: 8 }}>
              <Button
                label="Remove"
                variant="secondary"
                onPress={async () => {
                  setData(await getMobileApiClient().plan.deleteNetWorthItem(item.id));
                }}
              />
            </View>
          </Card>
        ))
      )}

      <Sheet visible={sheetOpen} onClose={() => setSheetOpen(false)} title="Add Net Worth Item">
        <View style={{ gap: FLOAT_SPACING.sm }}>
          <View style={styles.btns}>
            {(["asset", "liability"] as const).map((k) => (
              <Pressable
                key={k}
                onPress={() => setKind(k)}
                style={[styles.pill, { borderColor: kind === k ? palette.accent : palette.line }]}
              >
                <Text style={{ color: palette.ink, fontWeight: "600" }}>{k}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput value={name} onChangeText={setName} placeholder="Item name" placeholderTextColor={palette.mute} style={[styles.input, { color: palette.ink, borderColor: palette.line }]} />
          <TextInput value={category} onChangeText={setCategory} placeholder="Category" placeholderTextColor={palette.mute} style={[styles.input, { color: palette.ink, borderColor: palette.line }]} />
          <TextInput value={amountInr} onChangeText={setAmountInr} keyboardType="numeric" placeholder="Amount in INR" placeholderTextColor={palette.mute} style={[styles.input, { color: palette.ink, borderColor: palette.line }]} />
          <Button label={saving ? "Saving..." : "Save Item"} onPress={addItem} loading={saving} />
        </View>
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  btns: { flexDirection: "row", gap: 8, marginTop: 10 },
  title: { fontSize: 15, fontWeight: "700", fontFamily: FLOAT_TYPOGRAPHY.headingFamily },
  figure: { fontSize: 24, fontWeight: "700", fontVariant: ["tabular-nums"], marginTop: 4 },
  caption: { fontSize: 12, marginTop: 4, fontFamily: FLOAT_TYPOGRAPHY.bodyFamily },
  input: { borderWidth: 1, borderRadius: FLOAT_RADII.sm, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  pill: { borderWidth: 1, borderRadius: FLOAT_RADII.pill, paddingHorizontal: 14, paddingVertical: 8 },
});
