import React, { memo, useCallback, useEffect, useRef, useState } from "react";
import { AppState, FlatList, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { CalendarPlus, Plus, ShieldAlert, Sparkles, Upload } from "lucide-react-native";
import { FLOAT_RADII, FLOAT_SHADOWS, FLOAT_SPACING, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import type {
  AccountResponse,
  BillRemindersResponse,
  CashFlowSummary,
  CategoryTaxonomyItem,
  HealthScoreResponse,
  NetWorthOverviewResponse,
  TransactionRecord,
} from "@float/api-client";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { formatINR, formatISTDate, getGreetingKey } from "@/lib/format";
import { mapApiError } from "@/lib/errors";
import { readLastGood, runOptimistic, writeLastGood } from "@/lib/cache";
import { hapticSelect, hapticSuccess } from "@/lib/haptics";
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
import { AddCashSheet } from "@/components/AddCashSheet";
import { CashFlowBarsChart, CategoryBreakdownBars } from "@/components/CompactCharts";
import { WaterlineHero } from "@/components/WaterlineHero";
import { MoneyWeatherCard } from "@/components/MoneyWeatherCard";
import { Badge, Button, Card, EmptyState, Screen, ScreenHeader, SectionTitle, Sheet, Skeleton } from "@/components/ui";

const RecentTxRow = memo(function RecentTxRow({
  tx,
  palette,
  hideAmounts,
  fontBody,
  fontSemiBold,
  onRecat,
  onEdit,
  onDelete,
}: {
  tx: TransactionRecord;
  palette: ReturnType<typeof useApp>["palette"];
  hideAmounts: boolean;
  fontBody: string;
  fontSemiBold: string;
  onRecat: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const isCredit = tx.transaction_type === "credit";
  const isManual = tx.source === "manual";
  const sourceLabel = tx.source === "sms" ? "SMS" : isManual ? "Cash" : "Statement";
  return (
    <View style={styles.txBlock}>
      <View style={styles.dueRow}>
        <View style={{ flex: 1, paddingRight: 8 }}>
          <Text numberOfLines={1} style={[styles.dueName, { color: palette.ink, fontFamily: fontSemiBold }]}>
            {tx.description || tx.category}
          </Text>
          <View style={styles.badgeLine}>
            <Badge label={sourceLabel} tone={tx.source === "sms" ? "ocean" : "neutral"} />
            <Text style={{ color: palette.cardMute, fontSize: 11, fontFamily: fontBody }}>
              {tx.category}
              {tx.channel ? ` • ${tx.channel.toUpperCase()}` : ""}
            </Text>
          </View>
        </View>
        <Text style={[styles.dueAmount, { color: isCredit ? palette.ok : palette.ink, fontFamily: fontSemiBold }]}>
          {isCredit ? "+" : "-"}
          {formatINR(tx.amount, { hideAmount: hideAmounts })}
        </Text>
      </View>
      <View style={styles.txActions}>
        <Pressable
          onPress={onRecat}
          accessibilityRole="button"
          accessibilityLabel={`Re-categorize ${tx.description || tx.category}`}
          style={[styles.actionBtn, { borderColor: palette.cardLine }]}
        >
          <Text style={{ color: palette.ink, fontSize: 11, fontFamily: fontSemiBold }}>Re-categorize</Text>
        </Pressable>
        {isManual && (
          <>
            <Pressable
              onPress={onEdit}
              accessibilityRole="button"
              accessibilityLabel={`Edit ${tx.description || tx.category}`}
              style={[styles.actionBtn, { borderColor: palette.cardLine }]}
            >
              <Text style={{ color: palette.ink, fontSize: 11, fontFamily: fontSemiBold }}>Edit</Text>
            </Pressable>
            <Pressable
              onPress={onDelete}
              accessibilityRole="button"
              accessibilityLabel={`Delete ${tx.description || tx.category}`}
              style={[styles.actionBtn, { borderColor: palette.bad }]}
            >
              <Text style={{ color: palette.bad, fontSize: 11, fontFamily: fontSemiBold }}>Delete</Text>
            </Pressable>
          </>
        )}
      </View>
    </View>
  );
});

export default function HomeScreen() {
  const router = useRouter();
  const { palette, t, hideAmounts, language } = useApp();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [health, setHealth] = useState<HealthScoreResponse | null>(null);
  const [netWorth, setNetWorth] = useState<NetWorthOverviewResponse | null>(null);
  const [dueSoon, setDueSoon] = useState<BillRemindersResponse | null>(null);
  const [accounts, setAccounts] = useState<AccountResponse[]>([]);
  const [cashFlow, setCashFlow] = useState<CashFlowSummary | null>(null);
  const [recentTxs, setRecentTxs] = useState<TransactionRecord[]>([]);
  const [categories, setCategories] = useState<CategoryTaxonomyItem[]>([]);
  const [recentCategories, setRecentCategories] = useState<string[]>([]);
  const [smsAutoStatus, setSmsAutoStatus] = useState<AutoSmsSyncResult | null>(null);
  const [smsPermState, setSmsPermState] = useState<SmsPermissionState | null>(null);
  const [budgetPct, setBudgetPct] = useState<number | null>(null);
  const [sheetOpen, setSheetOpen] = useState<"waterline" | "notifications" | null>(null);
  const [cashSheetOpen, setCashSheetOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<TransactionRecord | null>(null);
  const [recatTx, setRecatTx] = useState<TransactionRecord | null>(null);
  const [recatCat, setRecatCat] = useState("Groceries");
  const [recatAlways, setRecatAlways] = useState(false);
  const [savingRecat, setSavingRecat] = useState(false);
  const [undoBanner, setUndoBanner] = useState<{ id: string; message: string } | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fontBody = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamRegular : FLOAT_TYPOGRAPHY.bodyFamily;
  const fontSemiBold = language === "ml" ? FLOAT_TYPOGRAPHY.malayalamSemiBold : FLOAT_TYPOGRAPHY.headingFamily;

  const loadHome = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      const cached = await readLastGood<{
        health: HealthScoreResponse | null;
        netWorth: NetWorthOverviewResponse | null;
        budgetPct: number | null;
      }>("home_summary");
      if (cached) {
        setHealth(cached.health);
        setNetWorth(cached.netWorth);
        setBudgetPct(cached.budgetPct);
        setLoading(false);
      } else {
        setLoading(true);
      }
    }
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
      const [hs, nw, ds, budget, accts, flow, txs, catData] = await Promise.all([
        api.plan.getHealthScore().catch(catchErr),
        api.plan.getNetWorth().catch(catchErr),
        api.recurring.getReminders().catch(catchErr),
        api.plan.getBudget().catch(catchErr),
        api.plan.getAccounts().catch(() => [] as AccountResponse[]),
        api.plan.getCashFlow().catch(() => null),
        api.plan.listTransactions().catch(() => [] as TransactionRecord[]),
        api.plan.listCategories().catch(() => null),
      ]);
      if (errors.length === 4) {
        setErrorMsg(mapApiError(errors[0]).message);
      }
      setHealth(hs);
      setNetWorth(nw);
      setDueSoon(ds);
      setAccounts(Array.isArray(accts) ? accts : []);
      setCashFlow(flow);
      setRecentTxs(Array.isArray(txs) ? txs : []);
      if (catData) {
        setCategories(catData.categories);
        setRecentCategories(catData.recent);
      }
      if (budget?.plan && budget.plan.monthly_income_paise > 0) {
        const spent = (budget.actuals?.actual_needs_paise ?? 0) + (budget.actuals?.actual_wants_paise ?? 0);
        const pct = Math.round((spent / budget.plan.monthly_income_paise) * 100);
        setBudgetPct(pct);
        void writeLastGood("home_summary", { health: hs, netWorth: nw, budgetPct: pct });
      } else {
        setBudgetPct(null);
        void writeLastGood("home_summary", { health: hs, netWorth: nw, budgetPct: null });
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

  const showUndoToast = (id: string, message: string) => {
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    setUndoBanner({ id, message });
    undoTimerRef.current = setTimeout(() => setUndoBanner(null), 10_000);
  };

  const handleUndoCreate = async () => {
    if (!undoBanner) return;
    const id = undoBanner.id;
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    setUndoBanner(null);
    try {
      await getMobileApiClient().plan.deleteTransaction(id);
      hapticSelect();
      await loadHome(true);
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    }
  };

  const handleDeleteManual = async (tx: TransactionRecord) => {
    try {
      await runOptimistic({
        snapshot: recentTxs,
        apply: () => {
          setRecentTxs((prev) => prev.filter((item) => item.id !== tx.id));
          hapticSelect();
        },
        rollback: (prev) => setRecentTxs(prev),
        commit: () => getMobileApiClient().plan.deleteTransaction(tx.id),
      });
      hapticSuccess();
      await loadHome(true);
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    }
  };

  const handleSaveRecat = async () => {
    if (!recatTx || savingRecat) return;
    const targetTx = recatTx;
    setSavingRecat(true);
    try {
      await runOptimistic({
        snapshot: recentTxs,
        apply: () => {
          setRecentTxs((prev) =>
            prev.map((item) => (item.id === targetTx.id ? { ...item, category: recatCat } : item)),
          );
          setRecatTx(null);
          setRecatAlways(false);
          hapticSelect();
        },
        rollback: (prev) => setRecentTxs(prev),
        commit: () =>
          getMobileApiClient().plan.updateTransaction(targetTx.id, {
            category: recatCat,
            always_for_merchant: recatAlways,
          }),
      });
      hapticSuccess();
      await loadHome(true);
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    } finally {
      setSavingRecat(false);
    }
  };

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

          <Card>
            <View style={styles.dueRow}>
              <Text style={[styles.dueName, { color: palette.ink, fontFamily: fontSemiBold, flex: 1 }]}>
                {t.home.healthInsurance}
              </Text>
              <Switch
                accessibilityLabel={t.home.healthInsurance}
                testID="health-insurance-toggle"
                value={Boolean(health?.has_essential_insurance)}
                onValueChange={async (val: boolean) => {
                  hapticSelect();
                  try {
                    const updated = await getMobileApiClient().plan.updateHealthInsuranceFlag({
                      has_essential_insurance: val,
                    });
                    setHealth(updated);
                  } catch (err) {
                    setErrorMsg(mapApiError(err).message);
                  }
                }}
              />
            </View>
          </Card>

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
                  label: t.home.askFloatAi,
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

          {smsPermState &&
            !smsPermState.bannerDismissed &&
            (smsPermState.status === "denied" ||
              smsPermState.status === "revoked" ||
              smsPermState.status === "blocked") && (
              <Card>
                <View
                  testID="sms-permission-banner"
                  style={[styles.sheetItem, { backgroundColor: palette.cardSoft }]}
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
              </Card>
            )}

          {undoBanner && (
            <Card style={{ borderColor: palette.ok, backgroundColor: palette.cardSoft }} testID="undo-toast">
              <View style={styles.dueRow}>
                <Text style={{ color: palette.ink, fontSize: 13, fontFamily: fontSemiBold, flex: 1 }}>
                  {undoBanner.message}
                </Text>
                <Pressable
                  onPress={handleUndoCreate}
                  accessibilityRole="button"
                  accessibilityLabel="Undo last transaction"
                  style={[styles.undoBtn, { backgroundColor: palette.ok }]}
                >
                  <Text style={{ color: palette.card, fontSize: 12, fontFamily: fontSemiBold }}>Undo</Text>
                </Pressable>
              </View>
            </Card>
          )}

          <Card>
            <View style={styles.dueRow}>
              <SectionTitle>{t.home.quickCash}</SectionTitle>
              <Pressable
                onPress={() => {
                  setEditingTx(null);
                  setCashSheetOpen(true);
                }}
                accessibilityRole="button"
                accessibilityLabel="Add cash transaction"
                testID="add-cash-btn"
                style={[styles.addCashPill, { backgroundColor: palette.ink }]}
              >
                <Plus size={14} color={palette.card} strokeWidth={2.5} />
                <Text style={{ color: palette.card, fontSize: 12, fontFamily: fontSemiBold }}>+ Add cash</Text>
              </Pressable>
            </View>
          </Card>

          {!loading && cashFlow && (
            <>
              <CashFlowBarsChart series={cashFlow.monthly_breakdown ?? []} hideAmounts={hideAmounts} />
              <CategoryBreakdownBars categories={cashFlow.top_categories ?? []} hideAmounts={hideAmounts} />
            </>
          )}

          <Card>
            <View style={styles.dueRow}>
              <SectionTitle>Quick Cash Entry</SectionTitle>
              <Pressable
                onPress={() => {
                  setEditingTx(null);
                  setCashSheetOpen(true);
                }}
                accessibilityRole="button"
                accessibilityLabel="Add cash transaction"
                testID="add-cash-btn"
                style={[styles.addCashPill, { backgroundColor: palette.ink }]}
              >
                <Plus size={14} color={palette.card} strokeWidth={2.5} />
                <Text style={{ color: palette.card, fontSize: 12, fontFamily: fontSemiBold }}>+ Add cash</Text>
              </Pressable>
            </View>
          </Card>

          {!loading && cashFlow && (
            <>
              <CashFlowBarsChart series={cashFlow.monthly_breakdown ?? []} hideAmounts={hideAmounts} />
              <CategoryBreakdownBars categories={cashFlow.top_categories ?? []} hideAmounts={hideAmounts} />
            </>
          )}

          {!loading && (
            <Card>
              <View style={styles.dueRow}>
                <SectionTitle>Recent Activity</SectionTitle>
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
              {recentTxs.length === 0 ? (
                <EmptyState
                  title="No transactions yet"
                  body="Tap + Add cash above or upload a PDF/CSV statement in Plan."
                  mascotState="idle"
                />
              ) : (
                <FlatList
                  data={recentTxs}
                  scrollEnabled={false}
                  keyExtractor={(item) => item.id}
                  initialNumToRender={8}
                  maxToRenderPerBatch={10}
                  windowSize={5}
                  renderItem={({ item: tx }) => (
                    <RecentTxRow
                      tx={tx}
                      palette={palette}
                      hideAmounts={hideAmounts}
                      fontBody={fontBody}
                      fontSemiBold={fontSemiBold}
                      onRecat={() => {
                        setRecatTx(tx);
                        setRecatCat(tx.category || "Other");
                        setRecatAlways(false);
                      }}
                      onEdit={() => {
                        setEditingTx(tx);
                        setCashSheetOpen(true);
                      }}
                      onDelete={() => void handleDeleteManual(tx)}
                    />
                  )}
                />
              )}
            </Card>
          )}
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

      <AddCashSheet
        visible={cashSheetOpen}
        onClose={() => {
          setCashSheetOpen(false);
          setEditingTx(null);
        }}
        accounts={accounts}
        categories={categories}
        recentCategories={recentCategories}
        editingTx={editingTx}
        onCategoryCreated={(cat) => setCategories((prev) => [...prev, cat])}
        onSaved={async (saved, { addAnother, isEdit }) => {
          if (!addAnother) {
            setCashSheetOpen(false);
            setEditingTx(null);
          }
          if (!isEdit) {
            showUndoToast(saved.id, `Saved ${formatINR(saved.amount, { hideAmount: hideAmounts })} (${saved.category})`);
          }
          await loadHome(true);
        }}
      />

      <Sheet visible={Boolean(recatTx)} title="Re-categorize Transaction" onClose={() => setRecatTx(null)}>
        <Text style={{ color: palette.cardMute, fontSize: 12, fontFamily: fontBody }}>
          {recatTx?.description || recatTx?.category}
        </Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 6 }}>
          {categories
            .filter((c) => !c.is_archived)
            .map((c) => {
              const selected = recatCat.toLowerCase() === c.name.toLowerCase();
              return (
                <Pressable
                  key={c.id || c.name}
                  onPress={() => setRecatCat(c.name)}
                  accessibilityRole="button"
                  style={[
                    styles.actionBtn,
                    {
                      borderColor: selected ? palette.ink : palette.cardLine,
                      backgroundColor: selected ? palette.ink : palette.card,
                    },
                  ]}
                >
                  <Text style={{ color: selected ? palette.card : palette.ink, fontSize: 12, fontFamily: fontSemiBold }}>
                    {c.name}
                  </Text>
                </Pressable>
              );
            })}
        </ScrollView>
        <Pressable
          onPress={() => setRecatAlways((p) => !p)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: recatAlways }}
          style={styles.badgeLine}
        >
          <View
            style={[
              styles.checkbox,
              {
                borderColor: recatAlways ? palette.accent : palette.cardLine,
                backgroundColor: recatAlways ? palette.accent : "transparent",
              },
            ]}
          />
          <Text style={{ color: palette.ink, fontSize: 12, fontFamily: fontBody }}>Always for this merchant</Text>
        </Pressable>
        <Button label={savingRecat ? "Saving..." : "Apply"} onPress={handleSaveRecat} loading={savingRecat} />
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
  undoBtn: { paddingHorizontal: 14, minHeight: FLOAT_SPACING.minTouchTarget, justifyContent: "center", borderRadius: FLOAT_RADII.sm },
  addCashPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 14,
    borderRadius: 999,
    minHeight: FLOAT_SPACING.minTouchTarget,
  },
  txBlock: {
    paddingVertical: FLOAT_SPACING.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#e2e8f0",
    gap: 6,
  },
  badgeLine: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 },
  txActions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  actionBtn: {
    borderWidth: 1,
    borderRadius: FLOAT_RADII.sm,
    paddingHorizontal: 12,
    minHeight: FLOAT_SPACING.minTouchTarget,
    justifyContent: "center",
  },
  checkbox: { width: 18, height: 18, borderRadius: 4, borderWidth: 1.5 },
});
