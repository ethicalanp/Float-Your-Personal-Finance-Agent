import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import type { AssistantAction, DraftCardAction, ScreenRouteKey } from "@float/api-client";
import { FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { mapApiError } from "@/lib/errors";
import { Button, Card } from "@/components/ui";

const MOBILE_ROUTE_MAP: Record<ScreenRouteKey, string> = {
  plan: "/(tabs)/plan",
  protect: "/(tabs)/protect",
  borrow: "/(tabs)/borrow",
  profile: "/profile",
  goals: "/plan/goals",
  recurring: "/plan/recurring",
  budget: "/plan/budget",
};

export function filterKnownMobileActions(raw: unknown): AssistantAction[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is AssistantAction => {
    if (!item || typeof item !== "object") return false;
    const obj = item as Record<string, unknown>;
    if (obj.type === "open_screen") {
      return typeof obj.route_key === "string" && obj.route_key in MOBILE_ROUTE_MAP && typeof obj.label === "string";
    }
    if (obj.type === "draft_card") {
      return (
        (obj.draft_kind === "goal" || obj.draft_kind === "recurring" || obj.draft_kind === "budget") &&
        typeof obj.title === "string" &&
        typeof obj.summary === "string"
      );
    }
    return false;
  });
}

function DraftCardView({ action }: { action: DraftCardAction }) {
  const { palette } = useApp();
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const handleConfirm = async () => {
    if (status === "saving" || status === "saved") return;
    setStatus("saving");
    setErrMsg(null);
    const api = getMobileApiClient();
    const payload = (action.payload || {}) as Record<string, any>;
    try {
      if (action.draft_kind === "goal") {
        await api.plan.createGoal({
          name: String(payload.name || "Savings Goal"),
          target_amount_paise: Number(payload.target_amount_paise || 100000),
          saved_paise: Number(payload.saved_paise || 0),
          target_date: String(payload.target_date || "2027-12-31"),
          priority: Number(payload.priority || 1),
        });
      } else if (action.draft_kind === "recurring") {
        await api.recurring.createCommitment({
          name: String(payload.name || "Monthly Commitment"),
          category: String(payload.category || "Subscriptions"),
          amount_type: payload.amount_type === "variable_band" ? "variable_band" : "fixed",
          expected_amount: Number(payload.expected_amount || 1000),
          frequency: (payload.frequency as any) || "monthly",
          due_rule_day: Number(payload.due_rule_day || 1),
        });
      } else if (action.draft_kind === "budget") {
        await api.plan.upsertBudget({
          monthly_income_paise: Number(payload.monthly_income_paise || 6000000),
          extra_income_paise: Number(payload.extra_income_paise || 0),
          needs_pct: Number(payload.needs_pct ?? 50),
          wants_pct: Number(payload.wants_pct ?? 30),
          savings_pct: Number(payload.savings_pct ?? 20),
        });
      }
      setStatus("saved");
    } catch (err) {
      setStatus("error");
      setErrMsg(mapApiError(err).message);
    }
  };

  return (
    <Card style={{ backgroundColor: palette.soft }}>
      <Text style={[styles.title, { color: palette.ink }]}>{action.title}</Text>
      <Text style={[styles.summary, { color: palette.mute }]}>{action.summary}</Text>
      <View style={{ marginTop: 8 }}>
        {status === "saved" ? (
          <Text style={{ color: palette.good, fontWeight: "700", fontSize: 13 }}>Saved</Text>
        ) : (
          <Button
            label={status === "saving" ? "Saving..." : "Confirm"}
            onPress={handleConfirm}
            loading={status === "saving"}
            testID={`chat-draft-confirm-${action.draft_kind}`}
          />
        )}
        {errMsg && <Text style={{ color: palette.bad, fontSize: 12, marginTop: 4 }}>{errMsg}</Text>}
      </View>
    </Card>
  );
}

export function ChatActionsList({ actions }: { actions?: unknown }) {
  const router = useRouter();
  const valid = filterKnownMobileActions(actions);
  if (valid.length === 0) return null;

  return (
    <View style={styles.wrap} testID="chat-actions-list">
      <View style={styles.btnRow}>
        {valid.map((a, idx) =>
          a.type === "open_screen" ? (
            <Button
              key={`open-${a.route_key}-${idx}`}
              label={a.label}
              variant="secondary"
              onPress={() => router.push(MOBILE_ROUTE_MAP[a.route_key] as never)}
            />
          ) : null,
        )}
      </View>
      {valid.map((a, idx) =>
        a.type === "draft_card" ? <DraftCardView key={`draft-${a.draft_kind}-${idx}`} action={a} /> : null,
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: FLOAT_SPACING.xs, marginTop: FLOAT_SPACING.xs },
  btnRow: { flexDirection: "row", flexWrap: "wrap", gap: FLOAT_SPACING.xs },
  title: { fontSize: 13, fontWeight: "700", fontFamily: FLOAT_TYPOGRAPHY.headingFamily },
  summary: { fontSize: 12, marginTop: 2, fontFamily: FLOAT_TYPOGRAPHY.bodyFamily },
});
