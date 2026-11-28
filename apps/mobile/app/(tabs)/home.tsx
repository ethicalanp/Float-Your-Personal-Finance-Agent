import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { FLOAT_RADII, FLOAT_SPACING } from "@float/ui-tokens";
import type { BillRemindersResponse, HealthScoreResponse, NetWorthOverviewResponse } from "@float/api-client";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { formatINR, formatISTDate, getGreetingKey } from "@/lib/format";
import { mapApiError } from "@/lib/errors";
import { OfflineBanner } from "@/components/OfflineBanner";
import { WaterlineHero } from "@/components/WaterlineHero";
import { MoneyWeatherCard } from "@/components/MoneyWeatherCard";
import { BottomSheetModal } from "@/components/BottomSheetModal";

export default function HomeScreen() {
  const router = useRouter();
  const { palette, t, hideAmounts } = useApp();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [health, setHealth] = useState<HealthScoreResponse | null>(null);
  const [netWorth, setNetWorth] = useState<NetWorthOverviewResponse | null>(null);
  const [dueSoon, setDueSoon] = useState<BillRemindersResponse | null>(null);
  const [budgetPct, setBudgetPct] = useState<number | null>(null);
  const [sheetOpen, setSheetOpen] = useState<"waterline" | "notifications" | null>(null);

  const loadHome = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setErrorMsg(null);
    try {
      const api = getMobileApiClient();
      const [hs, nw, ds, budget] = await Promise.all([
        api.plan.getHealthScore().catch(() => null),
        api.plan.getNetWorth().catch(() => null),
        api.recurring.getReminders().catch(() => null),
        api.plan.getBudget().catch(() => null),
      ]);
      setHealth(hs);
      setNetWorth(nw);
      setDueSoon(ds);
      if (budget?.plan && budget.plan.monthly_income_paise > 0) {
        const spent = (budget.actuals?.actual_needs_paise ?? 0) + (budget.actuals?.actual_wants_paise ?? 0);
        setBudgetPct(Math.round((spent / budget.plan.monthly_income_paise) * 100));
      } else {
        setBudgetPct(null);
      }
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      void loadHome(false);
    }, 0);
    return () => clearTimeout(id);
  }, [loadHome]);

  const greeting = t.greetings[getGreetingKey()];
  const hasData = Boolean(health?.overall_score !== null && health?.overall_score !== undefined) || Boolean(netWorth);
  const bestNextAction = health?.float_path?.[0]?.title || "Review your monthly budget and recurring bills.";

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]}>
      <OfflineBanner />
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => loadHome(true)} />}
      >
        <View style={styles.header}>
          <View>
            <Text style={[styles.greeting, { color: palette.ink }]} testID="home-greeting">
              {greeting}
            </Text>
            <Text style={[styles.dateSub, { color: palette.mute }]}>{formatISTDate(new Date())}</Text>
          </View>
          <View style={styles.headerActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Notifications"
              testID="home-bell-btn"
              onPress={() => setSheetOpen("notifications")}
              style={[styles.iconBtn, { backgroundColor: palette.card, borderColor: palette.cardLine }]}
            >
              <Text style={{ color: palette.ink, fontWeight: "700" }}>Bell</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open profile and settings"
              testID="home-avatar-btn"
              onPress={() => router.push("/profile")}
              style={[styles.iconBtn, { backgroundColor: palette.accent, borderColor: palette.accent }]}
            >
              <Text style={{ color: "#ffffff", fontWeight: "700" }}>FL</Text>
            </Pressable>
          </View>
        </View>

        {errorMsg && (
          <View style={[styles.errBox, { borderColor: palette.bad, backgroundColor: palette.soft }]} accessibilityRole="alert">
            <Text style={{ color: palette.bad, fontSize: 13 }}>{errorMsg}</Text>
          </View>
        )}

        {loading ? (
          <ActivityIndicator color={palette.accent} style={{ marginVertical: 24 }} />
        ) : (
          <>
            <WaterlineHero
              score={health?.overall_score ?? null}
              netWorthInr={netWorth ? netWorth.net_worth_paise / 100 : null}
              hasData={hasData}
              onPressDetails={() => setSheetOpen("waterline")}
              onPressFirstStep={() => router.push("/(tabs)/plan")}
            />

            <MoneyWeatherCard
              budgetPctUsed={budgetPct}
              bestNextAction={bestNextAction}
              onPressPath={() => router.push("/(tabs)/plan")}
            />

            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: palette.mute }]}>{t.home.quickActions}</Text>
              <View style={styles.quickRow}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push("/(tabs)/plan")}
                  style={[styles.quickBtn, { backgroundColor: palette.card, borderColor: palette.cardLine }]}
                >
                  <Text style={[styles.quickText, { color: palette.ink }]}>{t.home.uploadStmt}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push("/(tabs)/protect")}
                  style={[styles.quickBtn, { backgroundColor: palette.card, borderColor: palette.cardLine }]}
                >
                  <Text style={[styles.quickText, { color: palette.ink }]}>{t.home.checkMsg}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push("/(tabs)/plan")}
                  style={[styles.quickBtn, { backgroundColor: palette.card, borderColor: palette.cardLine }]}
                >
                  <Text style={[styles.quickText, { color: palette.ink }]}>{t.home.addRecurring}</Text>
                </Pressable>
              </View>
            </View>

            <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.cardLine }]}>
              <Text style={[styles.sectionTitle, { color: palette.mute }]}>{t.home.dueSoon}</Text>
              {!dueSoon || dueSoon.due_soon.length === 0 ? (
                <Text style={{ color: palette.cardMute, fontSize: 13 }}>{t.home.noDueSoon}</Text>
              ) : (
                dueSoon.due_soon.slice(0, 3).map((item) => (
                  <View key={item.commitment_id + item.due_date} style={styles.dueRow}>
                    <Text style={{ color: palette.ink, fontWeight: "600" }}>{item.name}</Text>
                    <Text style={{ color: palette.ink, fontVariant: ["tabular-nums"] }}>
                      {formatINR(item.expected_amount, { hideAmount: hideAmounts })}
                    </Text>
                  </View>
                ))
              )}
            </View>
          </>
        )}
      </ScrollView>

      <BottomSheetModal
        visible={sheetOpen === "waterline"}
        title={t.home.waterlineTitle}
        onClose={() => setSheetOpen(null)}
      >
        <Text style={{ color: palette.ink, fontSize: 14 }}>
          {health?.disclaimer || "Float Health Score and Net Worth are educational indicators only."}
        </Text>
        {(health?.components || []).map((c) => (
          <View key={c.key} style={[styles.sheetItem, { backgroundColor: palette.cardSoft }]}>
            <Text style={{ color: palette.ink, fontWeight: "700" }}>{c.label}: {c.value_display}</Text>
            <Text style={{ color: palette.cardMute, fontSize: 12 }}>{c.why}</Text>
          </View>
        ))}
      </BottomSheetModal>

      <BottomSheetModal
        visible={sheetOpen === "notifications"}
        title={t.home.dueSoon}
        onClose={() => setSheetOpen(null)}
      >
        <Text style={{ color: palette.cardMute, fontSize: 13 }}>
          {dueSoon && dueSoon.due_soon.length > 0
            ? `${dueSoon.due_soon.length} bill(s) due in the next 7 days.`
            : t.home.noDueSoon}
        </Text>
      </BottomSheetModal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: FLOAT_SPACING.lg, gap: FLOAT_SPACING.lg, paddingBottom: 32 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  greeting: { fontSize: 22, fontWeight: "700" },
  dateSub: { fontSize: 12, marginTop: 2 },
  headerActions: { flexDirection: "row", gap: 10 },
  iconBtn: {
    minWidth: FLOAT_SPACING.minTouchTarget,
    minHeight: FLOAT_SPACING.minTouchTarget,
    borderRadius: 24,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 10,
  },
  errBox: { borderWidth: 1, borderRadius: FLOAT_RADII.sm, padding: 12 },
  section: { gap: 8 },
  sectionTitle: { fontSize: 12, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.5 },
  quickRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  quickBtn: {
    minHeight: FLOAT_SPACING.minTouchTarget,
    paddingHorizontal: 14,
    borderRadius: FLOAT_RADII.md,
    borderWidth: 1,
    justifyContent: "center",
  },
  quickText: { fontSize: 13, fontWeight: "600" },
  card: { borderRadius: FLOAT_RADII.md, borderWidth: 1, padding: FLOAT_SPACING.lg, gap: 8 },
  dueRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 },
  sheetItem: { borderRadius: FLOAT_RADII.sm, padding: 12, gap: 4 },
});
