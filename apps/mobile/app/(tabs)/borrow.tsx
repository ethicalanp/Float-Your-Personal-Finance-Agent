import React, { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Calculator, Gauge, Landmark } from "lucide-react-native";
import { FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import type { BorrowAssessResponse, BorrowFactorItem } from "@float/api-client";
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
  const { palette, language } = useApp();
  const fontBody = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamRegular : FLOAT_TYPOGRAPHY.bodyFamily;
  const fontSemi = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamSemiBold : FLOAT_TYPOGRAPHY.headingFamily;
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [assessment, setAssessment] = useState<BorrowAssessResponse | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await getMobileApiClient().borrow.assess();
        setAssessment(res ?? null);
      } catch (err) {
        setErrorMsg(mapApiError(err).message);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const band = assessment?.readiness_band ?? null;
  const renderFactor = (f: BorrowFactorItem | string, idx: number, positive: boolean) => {
    if (typeof f === "string") {
      return (
        <Text key={`${positive ? "p" : "n"}-${idx}`} style={{ color: palette.ink, fontSize: 12, fontFamily: fontBody }}>
          • {f}
        </Text>
      );
    }
    return (
      <View key={f.feature || `${idx}`} style={styles.factorRow}>
        <Text style={{ color: positive ? palette.ok : palette.bad, fontSize: 12, fontFamily: fontSemi }}>
          {positive ? "↑" : "↓"} {f.label}
        </Text>
        <Text style={{ color: palette.cardMute, fontSize: 12, fontFamily: fontBody }}>{f.description}</Text>
      </View>
    );
  };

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
          {band ? (
            <View style={styles.stack}>
              <View style={styles.badgeRow}>
                <Badge label={`Band: ${band}`} tone="ocean" />
                {assessment?.mode && <Badge label={`Mode: ${assessment.mode}`} tone="neutral" />}
                {assessment?.model_version && <Badge label={assessment.model_version} tone="neutral" />}
              </View>
              <Text style={{ color: palette.ink, fontSize: 14, fontFamily: fontSemi }}>
                Indicative readiness: {band}
              </Text>
              {(assessment?.positive_factors?.length ?? 0) > 0 && (
                <View style={styles.stack}>
                  <Text style={{ color: palette.ok, fontSize: 12, fontFamily: fontSemi }}>Positive Factors</Text>
                  {assessment?.positive_factors.map((f, idx) => renderFactor(f, idx, true))}
                </View>
              )}
              {(assessment?.negative_factors?.length ?? 0) > 0 && (
                <View style={styles.stack}>
                  <Text style={{ color: palette.bad, fontSize: 12, fontFamily: fontSemi }}>Areas to Improve</Text>
                  {(assessment?.negative_factors ?? []).map((f, idx) => renderFactor(f, idx, false))}
                </View>
              )}
              <Text style={{ color: palette.cardMute, fontSize: 11, fontFamily: fontBody }}>
                {assessment?.legal_disclaimer ||
                  "Indicative readiness only — not a credit score, bureau pull, or loan approval."}
              </Text>
            </View>
          ) : (
            <EmptyState
              title="No indicative assessment yet"
              body="Borrow readiness is an educational indicator only — never a credit score or loan offer."
              mascotState="idle"
            />
          )}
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
  badgeRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  factorRow: { gap: 2 },
});
