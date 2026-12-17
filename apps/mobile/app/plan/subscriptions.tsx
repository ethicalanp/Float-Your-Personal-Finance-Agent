import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import type { SubscriptionLeaksResponse } from "@float/api-client";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { mapApiError } from "@/lib/errors";
import { formatINR } from "@/lib/format";
import { Badge, Button, Card, EmptyState, Screen, ScreenHeader, Skeleton } from "@/components/ui";

export default function SubscriptionsScreen() {
  const router = useRouter();
  const { palette, hideAmounts } = useApp();
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [data, setData] = useState<SubscriptionLeaksResponse | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      setData(await getMobileApiClient().plan.getSubscriptionLeaks());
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

  const decide = async (key: string, action: "cancel" | "keep") => {
    if (savingKey) return;
    setSavingKey(key);
    try {
      setData(await getMobileApiClient().plan.setSubscriptionLeakDecision(key, action));
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <Screen>
      <ScreenHeader
        title="Subscription Leaks"
        subtitle="Audit unused recurring charges"
        onPressBell={() => router.push("/notifications")}
      />
      {loading && <Skeleton height={120} />}
      {errorMsg && (
        <Card style={{ borderColor: palette.bad, backgroundColor: palette.soft }}>
          <Text accessibilityRole="alert" style={{ color: palette.bad }}>{errorMsg}</Text>
        </Card>
      )}

      {data && (
        <Card>
          <Text style={[styles.caption, { color: palette.cardMute }]}>Potential annual savings</Text>
          <Text style={[styles.figure, { color: palette.ok }]}>
            {formatINR(data.potential_yearly_savings_paise / 100, { hideAmount: hideAmounts })}
          </Text>
        </Card>
      )}

      {!loading && (!data || data.leaks.length === 0) ? (
        <Card>
          <EmptyState title="No subscription leaks spotted" body="Import statements or confirm recurring subscriptions to audit unused charges." />
        </Card>
      ) : (
        data?.leaks.map((leak) => (
          <Card key={leak.leak_key}>
            <View style={styles.rowBetween}>
              <Text style={[styles.title, { color: palette.ink }]}>{leak.merchant}</Text>
              <Badge label={leak.decision || "undecided"} tone={leak.decision === "cancel" ? "bad" : leak.decision === "keep" ? "ok" : "warn"} />
            </View>
            <Text style={[styles.caption, { color: palette.mute }]}>
              {formatINR(leak.monthly_amount_paise / 100, { hideAmount: hideAmounts })}/mo •{" "}
              {formatINR(leak.annual_cost_paise / 100, { hideAmount: hideAmounts })}/yr
            </Text>
            <Text style={[styles.caption, { color: palette.mute }]}>{leak.explanation}</Text>
            <View style={styles.btns}>
              {(["cancel", "keep"] as const).map((act) => (
                <Button
                  key={act}
                  label={act}
                  variant={leak.decision === act ? "primary" : "secondary"}
                  onPress={() => void decide(leak.leak_key, act)}
                  loading={savingKey === leak.leak_key}
                />
              ))}
            </View>
          </Card>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  btns: { flexDirection: "row", gap: FLOAT_SPACING.xs, marginTop: 10 },
  title: { fontSize: 15, fontWeight: "700", fontFamily: FLOAT_TYPOGRAPHY.headingFamily },
  figure: { fontSize: 22, fontWeight: "700", fontVariant: ["tabular-nums"], marginTop: 4 },
  caption: { fontSize: 12, marginTop: 4, fontFamily: FLOAT_TYPOGRAPHY.bodyFamily },
});
