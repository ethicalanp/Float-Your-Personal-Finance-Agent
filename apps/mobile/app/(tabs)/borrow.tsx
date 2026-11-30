import React, { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Calculator, Gauge, Landmark } from "lucide-react-native";
import { FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { mapApiError } from "@/lib/errors";
import { Badge, Card, EmptyState, ListRow, Screen, ScreenHeader, SectionTitle, Sheet, Skeleton } from "@/components/ui";

const BORROW_MODULES = [
  {
    key: "readiness",
    title: "Readiness Assessment",
    description: "Indicative readiness factors based on income, savings, and obligations.",
    Icon: Gauge,
  },
  {
    key: "emi",
    title: "EMI Affordability Simulator",
    description: "Check safe monthly EMI headroom without affecting your credit report.",
    Icon: Calculator,
  },
  {
    key: "lenders",
    title: "RBI-Registered Lender Checklist",
    description: "Verify NBFC/bank registration and transparent APR disclosures.",
    Icon: Landmark,
  },
];

export default function BorrowTabScreen() {
  const { palette } = useApp();
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [band, setBand] = useState<string | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await getMobileApiClient().borrow.assess();
        setBand(res?.readiness_band ?? null);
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
        title="Borrow Readiness"
        subtitle="Indicative readiness only — not a credit score"
        onPressBell={() => setNotifOpen(true)}
      />

      {loading && (
        <View style={styles.stack} testID="borrow-skeleton">
          <Skeleton height={110} />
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

      {!loading && !errorMsg && (
        <Card testID="borrow-empty">
          {band && (
            <View style={styles.badgeRow}>
              <Badge label={`Band: ${band}`} tone="ocean" />
            </View>
          )}
          <EmptyState
            title={band ? `Latest indicative band: ${band}` : "No indicative assessment yet"}
            body="Borrow readiness is an educational indicator only — never a credit score or loan offer."
            mascotState="idle"
          />
        </Card>
      )}

      <View style={styles.stack}>
        <SectionTitle>Borrowing tools</SectionTitle>
        {BORROW_MODULES.map(({ key, title, description, Icon }) => (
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
          No unread borrowing alerts right now.
        </Text>
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: FLOAT_SPACING.sm },
  badgeRow: { flexDirection: "row" },
});
