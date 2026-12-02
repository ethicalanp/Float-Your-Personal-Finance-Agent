import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { Calculator, CalendarClock, PiggyBank, Target, TrendingUp } from "lucide-react-native";
import { FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import type { CashFlowSummary } from "@float/api-client";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { formatINR } from "@/lib/format";
import { mapApiError } from "@/lib/errors";
import { CashFlowBarsChart, CategoryBreakdownBars } from "@/components/CompactCharts";
import { StatementUploadCard } from "@/components/StatementUploadCard";
import { Button, Card, EmptyState, ListRow, Screen, ScreenHeader, SectionTitle, Sheet, Skeleton } from "@/components/ui";

const PLAN_MODULES = [
  {
    key: "budget",
    route: "/plan/budget",
    title: "Monthly Budget",
    description: "50/30/20 allocation, category buckets & merchant rules.",
    Icon: PiggyBank,
  },
  {
    key: "recurring",
    route: "/plan/recurring",
    title: "Recurring & Bills",
    description: "Commitments, upcoming reminders & statement matching.",
    Icon: CalendarClock,
  },
  {
    key: "goals",
    route: "/plan/goals",
    title: "Goals & Emergency",
    description: "Target milestones and 6-month runway progress.",
    Icon: Target,
  },
  {
    key: "networth",
    route: "/plan/networth",
    title: "Subscriptions & Net Worth",
    description: "Assets, liabilities, snapshots & subscription leak audit.",
    Icon: TrendingUp,
  },
  {
    key: "calculators",
    route: "/plan/calculators",
    title: "SIP, Insurance & Tax Calculators",
    description: "Step-up/reverse SIP chart, insurance gap & tax regime compare.",
    Icon: Calculator,
  },
] as const;

export default function PlanTabScreen() {
  const router = useRouter();
  const { palette, hideAmounts, t } = useApp();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [incomePaise, setIncomePaise] = useState<number | null>(null);
  const [cashFlow, setCashFlow] = useState<CashFlowSummary | null>(null);
  const [bucketCats, setBucketCats] = useState<{ category: string; total_amount: number; count: number }[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);

  const loadPlan = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setErrorMsg(null);
    try {
      const api = getMobileApiClient();
      const [res, flow] = await Promise.all([
        api.plan.getBudget(),
        api.plan.getCashFlow().catch(() => null),
      ]);
      setIncomePaise(res?.plan?.monthly_income_paise ?? null);
      setCashFlow(flow);
      if (res?.actuals) {
        const needs = (res.actuals.actual_needs_paise ?? 0) / 100;
        const wants = (res.actuals.actual_wants_paise ?? 0) / 100;
        const savings = (res.actuals.actual_savings_paise ?? 0) / 100;
        setBucketCats(
          [
            { category: "Needs", total_amount: needs, count: 1 },
            { category: "Wants", total_amount: wants, count: 1 },
            { category: "Savings", total_amount: savings, count: 1 },
          ].filter((b) => b.total_amount > 0)
        );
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
      void loadPlan(false);
    }, 0);
    return () => clearTimeout(id);
  }, [loadPlan]);

  return (
    <Screen refreshing={refreshing} onRefresh={() => void loadPlan(true)}>
      <ScreenHeader
        title={t.plan.title}
        subtitle={t.plan.subtitle}
        onPressBell={() => setNotifOpen(true)}
      />

      {loading && (
        <View style={styles.stack} testID="plan-skeleton">
          <Skeleton height={92} />
          <Skeleton height={68} />
          <Skeleton height={68} />
        </View>
      )}

      {errorMsg && (
        <Card style={{ borderColor: palette.bad, backgroundColor: palette.soft }}>
          <Text accessibilityRole="alert" style={{ color: palette.bad, fontFamily: FLOAT_TYPOGRAPHY.bodyFamily }}>
            {errorMsg}
          </Text>
          <View style={{ marginTop: 8 }}>
            <Button label="Retry" variant="ghost" onPress={() => void loadPlan(true)} />
          </View>
        </Card>
      )}

      {!loading && !errorMsg && incomePaise === null && (
        <Card testID="plan-empty">
          <EmptyState
            title="No budget plan saved yet"
            body="Tap Monthly Budget below to set your 50/30/20 allocation."
            mascotState="thinking"
          />
        </Card>
      )}

      {!loading && incomePaise !== null && (
        <Card>
          <Text style={[styles.caption, { color: palette.cardMute }]}>Monthly planned income</Text>
          <Text style={[styles.amount, { color: palette.ink }]}>
            {formatINR(incomePaise / 100, { hideAmount: hideAmounts })}
          </Text>
        </Card>
      )}

      {!loading && <StatementUploadCard onUploaded={() => void loadPlan(true)} />}

      {!loading && cashFlow && (
        <CashFlowBarsChart series={cashFlow.monthly_breakdown ?? []} hideAmounts={hideAmounts} />
      )}

      {!loading && bucketCats.length > 0 && (
        <CategoryBreakdownBars categories={bucketCats} hideAmounts={hideAmounts} title="50/30/20 Bucket Actuals" />
      )}

      <View style={styles.stack}>
        <SectionTitle>Planning tools</SectionTitle>
        {PLAN_MODULES.map(({ key, route, title, description, Icon }) => (
          <ListRow
            key={key}
            title={title}
            description={description}
            icon={<Icon size={20} color={palette.ocean} strokeWidth={2} />}
            onPress={() => {
              void Haptics.selectionAsync().catch(() => undefined);
              router.push(route as never);
            }}
          />
        ))}
      </View>

      <Sheet visible={notifOpen} title="Notifications" onClose={() => setNotifOpen(false)}>
        <Text style={{ color: palette.cardMute, fontSize: 13, fontFamily: FLOAT_TYPOGRAPHY.bodyFamily }}>
          Open Recurring &amp; Bills to view due-soon and overdue reminders.
        </Text>
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: FLOAT_SPACING.sm },
  caption: { fontSize: 12, fontFamily: FLOAT_TYPOGRAPHY.bodyFamily },
  amount: {
    fontSize: 24,
    fontWeight: "700",
    fontFamily: FLOAT_TYPOGRAPHY.displayFamily,
    fontVariant: ["tabular-nums"],
  },
});
