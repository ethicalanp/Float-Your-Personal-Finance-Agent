import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { EntitlementsResponse } from "@float/api-client";
import { FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { mapApiError } from "@/lib/errors";
import { formatINR } from "@/lib/format";
import { Badge, Button, Card, Sheet } from "@/components/ui";

interface UpgradeSheetProps {
  visible: boolean;
  onClose: () => void;
  reason?: string | null;
  onUpgraded?: () => void;
}

export function UpgradeSheet({ visible, onClose, reason, onUpgraded }: UpgradeSheetProps) {
  const { palette } = useApp();
  const [ent, setEnt] = useState<EntitlementsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [upgrading, setUpgrading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErrMsg(null);
    try {
      const data = await getMobileApiClient().billing.getEntitlements();
      setEnt(data);
    } catch (err) {
      setErrMsg(mapApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!visible) return;
    const id = setTimeout(() => {
      setMsg(null);
      void load();
    }, 0);
    return () => clearTimeout(id);
  }, [visible, load]);

  const handleUpgrade = async () => {
    if (upgrading) return;
    setUpgrading(true);
    setErrMsg(null);
    setMsg(null);
    try {
      const api = getMobileApiClient();
      const checkout = await api.billing.createCheckout("premium_annual");
      if (checkout.provider === "fake") {
        await api.billing.completeFakeCheckout(checkout.subscription_id);
        setMsg("Float Premium Annual is now active.");
        await load();
        onUpgraded?.();
      } else {
        setMsg(`Checkout ready (${formatINR(checkout.amount_paise / 100)}). Complete payment in browser.`);
      }
    } catch (err) {
      setErrMsg(mapApiError(err).message);
    } finally {
      setUpgrading(false);
    }
  };

  const isPremium = ent?.plan === "premium_annual";

  return (
    <Sheet visible={visible} onClose={onClose} title="Float Plan & Limits">
      <View style={styles.wrap} testID="upgrade-sheet">
        {reason && (
          <Card style={{ backgroundColor: palette.soft, borderColor: palette.warn }}>
            <Text style={[styles.body, { color: palette.ink }]}>{reason}</Text>
          </Card>
        )}

        {loading && (
          <Text style={[styles.body, { color: palette.mute }]}>Loading your plan usage...</Text>
        )}

        {errMsg && (
          <Text accessibilityRole="alert" style={[styles.body, { color: palette.bad }]}>
            {errMsg}
          </Text>
        )}

        {msg && (
          <Text style={[styles.body, { color: palette.ok, fontWeight: "600" }]}>{msg}</Text>
        )}

        {ent && (
          <Card>
            <View style={styles.row}>
              <Text style={[styles.title, { color: palette.ink }]}>
                {isPremium ? "Float Premium Annual" : "Float Free"}
              </Text>
              <Badge
                label={isPremium ? "Active" : "Free Tier"}
                tone={isPremium ? "ok" : "neutral"}
              />
            </View>
            <Text style={[styles.caption, { color: palette.mute }]}>
              Uploads: {ent.usage.uploads_per_month}/{ent.limits.uploads_per_month} • Float.ai today:{" "}
              {ent.usage.chat_per_day}/{ent.limits.chat_per_day}
            </Text>
            <Text style={[styles.caption, { color: palette.mute }]}>
              Goals limit: {ent.limits.goals} • Recurring limit: {ent.limits.recurring} • SIP scenarios:{" "}
              {ent.limits.sip_scenarios}
            </Text>
            <Text style={[styles.caption, { color: palette.ok }]}>
              Safety tools (scam check, 1930, helplines, export & deletion) are always free.
            </Text>
          </Card>
        )}

        {!isPremium && (
          <Button
            label={upgrading ? "Upgrading..." : "Upgrade to Premium — ₹ 999/yr (incl. tax)"}
            onPress={handleUpgrade}
            loading={upgrading}
            testID="upgrade-confirm-btn"
          />
        )}
        <Button label="Close" variant="secondary" onPress={onClose} testID="upgrade-close-btn" />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: FLOAT_SPACING.sm },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontSize: 16, fontWeight: "700", fontFamily: FLOAT_TYPOGRAPHY.headingFamily },
  body: { fontSize: 14, lineHeight: 20, fontFamily: FLOAT_TYPOGRAPHY.bodyFamily },
  caption: { fontSize: 12, lineHeight: 17, marginTop: 4, fontFamily: FLOAT_TYPOGRAPHY.bodyFamily },
});
