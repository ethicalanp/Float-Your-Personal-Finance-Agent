import React, { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Calculator, CalendarClock, PiggyBank, Target, TrendingUp } from "lucide-react-native";
import { FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { formatINR } from "@/lib/format";
import { mapApiError } from "@/lib/errors";
import { Card, EmptyState, ListRow, Screen, ScreenHeader, SectionTitle, Sheet, Skeleton } from "@/components/ui";

const PLAN_MODULES = [
  {
    key: "budget",
    title: "Monthly Budget",
    description: "50/30/20 allocation and category spend tracking.",
    Icon: PiggyBank,
  },
  {
    key: "recurring",
    title: "Recurring & Bills",
    description: "Upcoming EMIs, rent, utilities, and due reminders.",
    Icon: CalendarClock,
  },
  {
    key: "goals",
    title: "Goals & Emergency",
    description: "Target milestones and 6-month runway progress.",
    Icon: Target,
  },
  {
    key: "networth",
    title: "Subscriptions & Net Worth",
    description: "Assets, liabilities, and recurring subscription audit.",
    Icon: TrendingUp,
  },
  {
    key: "sip",
    title: "SIP Calculators",
    description: "Deterministic wealth projection and step-up planners.",
    Icon: Calculator,
  },
];

export default function PlanTabScreen() {
  const { palette, hideAmounts } = useApp();
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [incomePaise, setIncomePaise] = useState<number | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await getMobileApiClient().plan.getBudget();
        setIncomePaise(res?.plan?.monthly_income_paise ?? null);
      } catch (err) {
        setErrorMsg(mapApiError(err).message);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  return (
    <Screen>
      <ScreenHeader
        title="Plan Hub"
        subtitle="Budget, bills, goals, net worth & SIP"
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
        </Card>
      )}

      {!loading && !errorMsg && incomePaise === null && (
        <Card testID="plan-empty">
          <EmptyState
            title="No budget plan saved yet"
            body="Create a monthly budget on Float Web or via Float.ai chat to track your 50/30/20 waterline."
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

      <View style={styles.stack}>
        <SectionTitle>Planning tools</SectionTitle>
        {PLAN_MODULES.map(({ key, title, description, Icon }) => (
          <ListRow
            key={key}
            title={title}
            description={description}
            icon={<Icon size={20} color={palette.ocean} strokeWidth={2} />}
            badgeLabel="Soon"
          />
        ))}
      </View>

      <Sheet visible={notifOpen} title="Notifications" onClose={() => setNotifOpen(false)}>
        <Text style={{ color: palette.cardMute, fontSize: 13, fontFamily: FLOAT_TYPOGRAPHY.bodyFamily }}>
          No unread planning alerts right now.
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
