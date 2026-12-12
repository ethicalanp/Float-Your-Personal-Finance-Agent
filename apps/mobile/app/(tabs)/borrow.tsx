import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { Calculator, Gauge, Landmark } from "lucide-react-native";
import { FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import type { BorrowAssessResponse, BorrowFactorItem } from "@float/api-client";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { mapApiError } from "@/lib/errors";
import { Badge, Button, Card, EmptyState, ListRow, Screen, ScreenHeader, SectionTitle, Sheet, Skeleton } from "@/components/ui";

export default function BorrowTabScreen() {
  const router = useRouter();
  const { palette, language, setChatDraft, t } = useApp();
  const fontBody = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamRegular : FLOAT_TYPOGRAPHY.bodyFamily;
  const fontSemi = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamSemiBold : FLOAT_TYPOGRAPHY.headingFamily;
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [assessment, setAssessment] = useState<BorrowAssessResponse | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [activeSheet, setActiveSheet] = useState<"emi" | "plan" | "lenders" | null>(null);

  const loadBorrow = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setErrorMsg(null);
    try {
      const res = await getMobileApiClient().borrow.assess();
      setAssessment(res ?? null);
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const id = setTimeout(() => void loadBorrow(false), 0);
    return () => clearTimeout(id);
  }, [loadBorrow]);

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
    <Screen refreshing={refreshing} onRefresh={() => void loadBorrow(true)}>
      <ScreenHeader
        title={t.borrow.title}
        subtitle={t.borrow.subtitle}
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
          <View style={{ marginTop: 8 }}>
            <Button label="Retry" variant="ghost" onPress={() => void loadBorrow(true)} />
          </View>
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
                {assessment?.legal_disclaimer || t.borrow.disclaimer}
              </Text>
            </View>
          ) : (
            <EmptyState
              title="No indicative assessment yet"
              body={t.borrow.disclaimer}
              mascotState="idle"
            />
          )}
        </Card>
      )}

      <View style={styles.stack}>
        <SectionTitle>{t.borrow.toolsTitle}</SectionTitle>
        <ListRow
          title={t.borrow.planTitle}
          description="Actionable steps from your readiness assessment."
          icon={<Gauge size={20} color={palette.ocean} strokeWidth={2} />}
          onPress={() => {
            void Haptics.selectionAsync().catch(() => undefined);
            setActiveSheet("plan");
          }}
        />
        <ListRow
          title={t.borrow.emiTitle}
          description="Review EMI headroom safely without a credit bureau pull."
          icon={<Calculator size={20} color={palette.ocean} strokeWidth={2} />}
          onPress={() => {
            void Haptics.selectionAsync().catch(() => undefined);
            setActiveSheet("emi");
          }}
        />
        <ListRow
          title={t.borrow.lendersTitle}
          description="Verify RBI NBFC/bank registration and Key Fact Statement (KFS)."
          icon={<Landmark size={20} color={palette.ocean} strokeWidth={2} />}
          onPress={() => {
            void Haptics.selectionAsync().catch(() => undefined);
            setActiveSheet("lenders");
          }}
        />
      </View>

      <Sheet visible={activeSheet === "plan"} title={t.borrow.planTitle} onClose={() => setActiveSheet(null)}>
        {(assessment?.recommendations?.length ?? 0) > 0 ? (
          assessment!.recommendations!.map((rec, i) => (
            <Card key={i}>
              <Text style={{ color: palette.ink, fontSize: 13, fontFamily: fontSemi }}>{rec.title}</Text>
              <Text style={{ color: palette.cardMute, fontSize: 12, fontFamily: fontBody }}>{rec.action}</Text>
            </Card>
          ))
        ) : (
          <Text style={{ color: palette.cardMute, fontSize: 13, fontFamily: fontBody }}>
            Upload 1+ months of statements or cash entries to unlock tailored improvement steps.
          </Text>
        )}
        <Text style={{ color: palette.cardMute, fontSize: 11, fontFamily: fontBody }}>{t.borrow.disclaimer}</Text>
      </Sheet>

      <Sheet visible={activeSheet === "emi"} title={t.borrow.emiTitle} onClose={() => setActiveSheet(null)}>
        <Text style={{ color: palette.ink, fontSize: 13, fontFamily: fontBody }}>
          Keep total monthly EMIs well below 35% of take-home pay and confirm a 3–6 month emergency buffer first.
        </Text>
        <Button
          label="Ask Float.ai to review EMI headroom"
          onPress={() => {
            setActiveSheet(null);
            setChatDraft("Check my EMI affordability based on my current monthly budget and recurring EMIs.");
            router.push("/chat" as never);
          }}
        />
        <Text style={{ color: palette.cardMute, fontSize: 11, fontFamily: fontBody }}>{t.borrow.disclaimer}</Text>
      </Sheet>

      <Sheet visible={activeSheet === "lenders"} title={t.borrow.lendersTitle} onClose={() => setActiveSheet(null)}>
        <Text style={{ color: palette.ink, fontSize: 13, fontFamily: fontSemi }}>Before borrowing, verify:</Text>
        <Text style={{ color: palette.cardMute, fontSize: 12, fontFamily: fontBody }}>
          1. Lender appears on RBI&apos;s official NBFC / Scheduled Commercial Bank list.
        </Text>
        <Text style={{ color: palette.cardMute, fontSize: 12, fontFamily: fontBody }}>
          2. You received a Key Fact Statement (KFS) showing APR, processing fee, and cooling-off period.
        </Text>
        <Text style={{ color: palette.cardMute, fontSize: 12, fontFamily: fontBody }}>
          3. Never install loan apps requesting contacts or gallery access.
        </Text>
      </Sheet>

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
