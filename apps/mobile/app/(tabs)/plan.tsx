import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import {
  Calculator,
  CalendarClock,
  PiggyBank,
  Repeat,
  Target,
  TrendingUp,
  Upload,
} from "lucide-react-native";
import { FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { formatINR } from "@/lib/format";
import { mapApiError } from "@/lib/errors";
import {
  Button,
  Card,
  EmptyState,
  ListRow,
  Screen,
  ScreenHeader,
  SectionTitle,
  Skeleton,
} from "@/components/ui";

const PLAN_ROUTES = [
  {
    key: "budget",
    route: "/plan/budget" as const,
    title: "Monthly Budget",
    description: "INR income, 50/30/20 touch sliders & plan vs actual.",
    Icon: PiggyBank,
  },
  {
    key: "recurring",
    route: "/plan/recurring" as const,
    title: "Recurring & Bills",
    description: "Due-soon strip, commitments, match tags & inbox.",
    Icon: CalendarClock,
  },
  {
    key: "goals",
    route: "/plan/goals" as const,
    title: "Goals & Emergency Fund",
    description: "Target rings, priorities & 6-month runway.",
    Icon: Target,
  },
  {
    key: "subscriptions",
    route: "/plan/subscriptions" as const,
    title: "Subscription Leaks",
    description: "Spot recurring leaks and decide what to keep.",
    Icon: Repeat,
  },
  {
    key: "networth",
    route: "/plan/net-worth" as const,
    title: "Net Worth & Snapshots",
    description: "Assets, liabilities, trend chart & stale checks.",
    Icon: TrendingUp,
  },
  {
    key: "calculators",
    route: "/plan/calculators" as const,
    title: "Calculators",
    description: "SIP forward/reverse, insurance gap & tax regimes.",
    Icon: Calculator,
  },
  {
    key: "upload",
    route: "/plan/upload" as const,
    title: "Import Statement",
    description: "Upload CSV statements up to 10 MB with dedup.",
    Icon: Upload,
  },
];

export default function PlanTabScreen() {
  const router = useRouter();
  const { palette, hideAmounts } = useApp();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [incomePaise, setIncomePaise] = useState<number | null>(null);
  const [dueCount, setDueCount] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);

  const loadSummary = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setErrorMsg(null);
    try {
      const api = getMobileApiClient();
      const [budgetRes, remRes, notifs] = await Promise.all([
        api.plan.getBudget().catch((e) => {
          setErrorMsg(mapApiError(e).message);
          return null;
        }),
        api.recurring.getReminders().catch(() => null),
        api.recurring.listNotifications().catch(() => []),
      ]);
      setIncomePaise(budgetRes?.plan?.monthly_income_paise ?? null);
      setDueCount(remRes?.due_soon?.length ?? 0);
      setUnreadCount(Array.isArray(notifs) ? notifs.filter((n) => !n.is_read).length : 0);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      void loadSummary(false);
    }, 0);
    return () => clearTimeout(id);
  }, [loadSummary]);

  return (
    <Screen refreshing={refreshing} onRefresh={() => loadSummary(true)}>
      <ScreenHeader
        title="Plan Hub"
        subtitle="Budget, bills, goals, net worth & calculators"
        unreadCount={unreadCount}
        onPressBell={() => router.push("/notifications")}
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
        </Card>
      )}

      {!loading && incomePaise === null && (
        <Card testID="plan-empty">
          <EmptyState
            title="No budget plan saved yet"
            body="Set your monthly take-home income and 50/30/20 split to track your waterline."
            mascotState="thinking"
          />
          <View style={{ marginTop: FLOAT_SPACING.sm }}>
            <Button
              label="Set Monthly Budget"
              onPress={() => router.push("/plan/budget")}
              testID="plan-setup-budget-btn"
            />
          </View>
        </Card>
      )}

      {!loading && incomePaise !== null && (
        <Card>
          <Text style={[styles.caption, { color: palette.cardMute }]}>Monthly planned income</Text>
          <Text style={[styles.figure, { color: palette.cardInk }]}>
            {formatINR(incomePaise / 100, { hideAmount: hideAmounts })}
          </Text>
          <Text style={[styles.sub, { color: palette.cardMute }]}>
            {dueCount > 0 ? `${dueCount} bill(s) due in next 7 days` : "No bills due in next 7 days"}
          </Text>
        </Card>
      )}

      <SectionTitle>Tools & Planners</SectionTitle>
      <View style={styles.stack}>
        {PLAN_ROUTES.map(({ key, route, title, description, Icon }) => (
          <ListRow
            key={key}
            title={title}
            description={description}
            icon={<Icon size={20} color={palette.accent} />}
            onPress={() => router.push(route)}
            testID={`plan-nav-${key}`}
          />
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: FLOAT_SPACING.sm },
  caption: { fontSize: 12, fontFamily: FLOAT_TYPOGRAPHY.bodyFamily },
  figure: { fontSize: 24, fontWeight: "700", fontVariant: ["tabular-nums"], marginTop: 4 },
  sub: { fontSize: 12, marginTop: 4, fontFamily: FLOAT_TYPOGRAPHY.bodyFamily },
});
