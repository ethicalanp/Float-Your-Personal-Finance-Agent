import React, { useCallback, useEffect, useState } from "react";
import { AppState, Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { CalendarPlus, ShieldAlert, Sparkles, Upload } from "lucide-react-native";
import { FLOAT_RADII, FLOAT_SHADOWS, FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import type {
  BillRemindersResponse,
  HealthScoreResponse,
  NetWorthOverviewResponse,
} from "@float/api-client";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { formatINR, formatISTDate, getGreetingKey } from "@/lib/format";
import { mapApiError } from "@/lib/errors";
import { addSmsReceivedListener } from "@/modules/float-sms/src";
import {
  flushPendingSmsConsent,
  getSmsPermissionState,
  openAndroidAppSettingsForSms,
  recheckSmsPermissionOnResume,
  saveSmsPermissionState,
  shouldPromptSmsOnLaunch,
  type SmsPermissionState,
} from "@/lib/sms-permissions";
import { autoSyncSmsInBackground, processRealtimeSmsItems, type AutoSmsSyncResult } from "@/lib/sms-sync";
import { WaterlineHero } from "@/components/WaterlineHero";
import { MoneyWeatherCard } from "@/components/MoneyWeatherCard";
import { Card, EmptyState, Screen, ScreenHeader, SectionTitle, Sheet, Skeleton } from "@/components/ui";

export default function HomeScreen() {
  const router = useRouter();
  const { palette, t, hideAmounts, language } = useApp();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [health, setHealth] = useState<HealthScoreResponse | null>(null);
  const [netWorth, setNetWorth] = useState<NetWorthOverviewResponse | null>(null);
  const [dueSoon, setDueSoon] = useState<BillRemindersResponse | null>(null);
  const [smsAutoStatus, setSmsAutoStatus] = useState<AutoSmsSyncResult | null>(null);
  const [smsPermState, setSmsPermState] = useState<SmsPermissionState | null>(null);
  const [budgetPct, setBudgetPct] = useState<number | null>(null);
  const [sheetOpen, setSheetOpen] = useState<"waterline" | "notifications" | null>(null);

  const fontBody = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamRegular : FLOAT_TYPOGRAPHY.bodyFamily;
  const fontSemiBold = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamSemiBold : FLOAT_TYPOGRAPHY.headingFamily;

  const loadHome = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setErrorMsg(null);
    try {
      const smsSync = await autoSyncSmsInBackground().catch(() => null);
      if (smsSync) setSmsAutoStatus(smsSync);

      const api = getMobileApiClient();
      const errors: unknown[] = [];
      const catchErr = (err: unknown) => {
        errors.push(err);
        return null;
      };
      const [hs, nw, ds, budget] = await Promise.all([
        api.plan.getHealthScore().catch(catchErr),
        api.plan.getNetWorth().catch(catchErr),
        api.recurring.getReminders().catch(catchErr),
        api.plan.getBudget().catch(catchErr),
      ]);
      if (errors.length === 4) {
        setErrorMsg(mapApiError(errors[0]).message);
      }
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
      void flushPendingSmsConsent();
      void getSmsPermissionState().then((st) => {
        setSmsPermState(st);
        if (st.status === "unasked" && shouldPromptSmsOnLaunch(st)) {
          router.push("/sms-consent");
        }
      });
    }, 0);
    const appSub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void recheckSmsPermissionOnResume().then(setSmsPermState);
      }
    });
    const smsSub = addSmsReceivedListener((items) => {
      void processRealtimeSmsItems(items).then(() => loadHome(true));
    });
    return () => {
      clearTimeout(id);
      appSub.remove();
      smsSub();
    };
  }, [loadHome, router]);

  const greeting = t.greetings[getGreetingKey()];
  const hasData = Boolean(health?.overall_score !== null && health?.overall_score !== undefined) || Boolean(netWorth);
  const bestNextAction = health?.float_path?.[0]?.title || "Review your monthly budget and recurring bills.";
  const unreadCount = dueSoon?.due_soon?.length ?? 0;

  return (
    <Screen refreshing={refreshing} onRefresh={() => loadHome(true)}>
      <ScreenHeader
        title={greeting}
        subtitle={formatISTDate(new Date())}
        unreadCount={unreadCount}
        onPressBell={() => setSheetOpen("notifications")}
        titleTestID="home-greeting"
      />

      {errorMsg && (
        <Card style={{ borderColor: palette.bad, backgroundColor: palette.soft }}>
          <Text accessibilityRole="alert" style={{ color: palette.bad, fontSize: 13, fontFamily: fontBody }}>
            {errorMsg}
          </Text>
        </Card>
      )}

      {loading ? (
        <View style={styles.skeletonStack} testID="home-skeleton">
          <Skeleton height={180} />
          <Skeleton height={110} />
          <Skeleton height={84} />
        </View>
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
            hasScore={health?.overall_score !== null && health?.overall_score !== undefined}
            bestNextAction={bestNextAction}
            onPressPath={() => router.push("/(tabs)/plan")}
          />

          <View style={styles.section}>
            <SectionTitle>{t.home.quickActions}</SectionTitle>
            <View style={styles.quickGrid} testID="home-quick-actions">
              {[
                {
                  key: "upload",
                  label: t.home.uploadStmt,
                  route: "/(tabs)/plan" as const,
                  Icon: Upload,
                  tone: palette.ocean,
                },
                {
                  key: "scam",
                  label: t.home.checkMsg,
                  route: "/(tabs)/protect" as const,
                  Icon: ShieldAlert,
                  tone: palette.accent,
                },
                {
                  key: "recurring",
                  label: t.home.addRecurring,
                  route: "/(tabs)/plan" as const,
                  Icon: CalendarPlus,
                  tone: palette.ocean,
                },
                {
                  key: "ask",
                  label: "Ask Float.ai",
                  route: "/(tabs)/chat" as const,
                  Icon: Sparkles,
                  tone: palette.accent,
                },
              ].map(({ key, label, route, Icon, tone }) => (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  testID={`quick-action-${key}`}
                  onPress={() => router.push(route)}
                  style={[
                    styles.quickTile,
                    FLOAT_SHADOWS.sm,
                    { backgroundColor: palette.card, borderColor: palette.cardLine },
                  ]}
                >
                  <View style={[styles.quickIconWrap, { backgroundColor: palette.cardSoft }]}>
                    <Icon size={20} color={tone} strokeWidth={2} />
                  </View>
                  <Text style={[styles.quickText, { color: palette.ink, fontFamily: fontSemiBold }]}>{label}</Text>
                </Pressable>
              ))}
            </View>
          </View>

          <Card>
            <SectionTitle>{t.home.dueSoon}</SectionTitle>
            {!dueSoon || dueSoon.due_soon.length === 0 ? (
              <EmptyState
                title={t.home.noDueSoon}
                body="Recurring bills due in the next 7 days appear here."
                mascotState="idle"
              />
            ) : (
              dueSoon.due_soon.slice(0, 3).map((item) => (
                <View key={item.commitment_id + item.due_date} style={styles.dueRow}>
                  <Text style={[styles.dueName, { color: palette.ink, fontFamily: fontSemiBold }]}>{item.name}</Text>
                  <Text style={[styles.dueAmount, { color: palette.ink, fontFamily: fontSemiBold }]}>
                    {formatINR(item.expected_amount, { hideAmount: hideAmounts })}
                  </Text>
                </View>
              ))
            )}
          </Card>

          <Card>
            <View style={styles.dueRow}>
              <SectionTitle>SMS Auto-Sync</SectionTitle>
              <Pressable onPress={() => router.push("/sms-scan")} accessibilityRole="button">
                <Text style={{ color: palette.accent, fontSize: 12, fontFamily: fontSemiBold }}>
                  {smsAutoStatus?.status === "synced"
                    ? "SMS Auto-Sync On"
                    : smsAutoStatus?.status === "paused"
                      ? "SMS Paused"
                      : smsAutoStatus?.status === "no_permission"
                        ? "Enable SMS"
                        : "Scan SMS"}
                </Text>
              </Pressable>
            </View>
            {smsPermState &&
              !smsPermState.bannerDismissed &&
              (smsPermState.status === "denied" ||
                smsPermState.status === "revoked" ||
                smsPermState.status === "blocked") && (
                <View
                  testID="sms-permission-banner"
                  style={[styles.sheetItem, { backgroundColor: palette.cardSoft, marginBottom: 8 }]}
                >
                  <Text style={{ color: palette.ink, fontSize: 12, fontFamily: fontSemiBold }}>
                    {smsPermState.status === "revoked"
                      ? "SMS permission was revoked in system settings. Auto-tracking & real-time capture are stopped."
                      : smsPermState.status === "blocked"
                        ? "SMS permission blocked. For sideloaded APKs: App info → ⋮ → Allow restricted settings, then enable SMS."
                        : "SMS permission was denied. Enable it anytime to auto-track bank alerts."}
                  </Text>
                  <View style={{ flexDirection: "row", gap: 12, marginTop: 6 }}>
                    {smsPermState.status === "blocked" || smsPermState.status === "revoked" ? (
                      <Pressable onPress={() => void openAndroidAppSettingsForSms()} accessibilityRole="button">
                        <Text style={{ color: palette.accent, fontSize: 12, fontFamily: fontSemiBold }}>
                          Open app settings
                        </Text>
                      </Pressable>
                    ) : (
                      shouldPromptSmsOnLaunch(smsPermState) && (
                        <Pressable onPress={() => router.push("/sms-consent")} accessibilityRole="button">
                          <Text style={{ color: palette.accent, fontSize: 12, fontFamily: fontSemiBold }}>
                            Allow SMS
                          </Text>
                        </Pressable>
                      )
                    )}
                    <Pressable
                      onPress={() => void saveSmsPermissionState({ bannerDismissed: true }).then(setSmsPermState)}
                      accessibilityRole="button"
                    >
                      <Text style={{ color: palette.cardMute, fontSize: 12, fontFamily: fontBody }}>Dismiss</Text>
                    </Pressable>
                  </View>
                </View>
              )}
            <EmptyState
              title="Bank SMS tracking"
              body="Bank SMS alerts on Android are filtered on-device in real time or on open."
              mascotState="idle"
            />
          </Card>
        </>
      )}

      <Sheet
        visible={sheetOpen === "waterline"}
        title={t.home.waterlineTitle}
        onClose={() => setSheetOpen(null)}
      >
        <Text style={{ color: palette.ink, fontSize: 14, fontFamily: fontBody }}>
          {health?.disclaimer || "Float Health Score and Net Worth are educational indicators only."}
        </Text>
        {(health?.components || []).map((c) => (
          <View key={c.key} style={[styles.sheetItem, { backgroundColor: palette.cardSoft }]}>
            <Text style={{ color: palette.ink, fontFamily: fontSemiBold }}>{c.label}: {c.value_display}</Text>
            <Text style={{ color: palette.cardMute, fontSize: 12, fontFamily: fontBody }}>{c.why}</Text>
          </View>
        ))}
      </Sheet>

      <Sheet
        visible={sheetOpen === "notifications"}
        title={t.home.dueSoon}
        onClose={() => setSheetOpen(null)}
      >
        <Text style={{ color: palette.cardMute, fontSize: 13, fontFamily: fontBody }}>
          {dueSoon && dueSoon.due_soon.length > 0
            ? `${dueSoon.due_soon.length} bill(s) due in the next 7 days.`
            : t.home.noDueSoon}
        </Text>
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  skeletonStack: { gap: FLOAT_SPACING.md },
  section: { gap: FLOAT_SPACING.sm },
  quickGrid: { flexDirection: "row", flexWrap: "wrap", gap: FLOAT_SPACING.sm },
  quickTile: {
    flexBasis: "48%",
    flexGrow: 1,
    minHeight: 88,
    padding: FLOAT_SPACING.md,
    borderRadius: FLOAT_RADII.md,
    borderWidth: 1,
    justifyContent: "space-between",
    gap: FLOAT_SPACING.sm,
  },
  quickIconWrap: {
    width: 36,
    height: 36,
    borderRadius: FLOAT_RADII.sm,
    justifyContent: "center",
    alignItems: "center",
  },
  quickText: { fontSize: 13, fontWeight: "600", flexShrink: 1 },
  dueRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: FLOAT_SPACING.sm,
    paddingVertical: FLOAT_SPACING.xs,
  },
  dueName: { fontSize: 14, fontWeight: "600", flexShrink: 1 },
  dueAmount: { fontSize: 14, fontWeight: "600", fontVariant: ["tabular-nums"] },
  sheetItem: { borderRadius: FLOAT_RADII.sm, padding: FLOAT_SPACING.md, gap: FLOAT_SPACING.xs },
});
