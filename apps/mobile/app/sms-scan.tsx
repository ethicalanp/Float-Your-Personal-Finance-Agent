import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { FLOAT_RADII, FLOAT_TYPOGRAPHY } from "@float/ui-tokens";
import type { SmsTransactionIn } from "@float/api-client";
import {
  hasSmsPermission,
  isSmsTrackingSupported,
  openAppSmsSettings,
  scanSmsInbox,
} from "@/modules/float-sms/src";
import { useApp } from "@/context/AppContext";
import { getMobileApiClient } from "@/lib/api";
import { mapApiError } from "@/lib/errors";
import { formatINR } from "@/lib/format";
import { hapticSelect } from "@/lib/haptics";
import { parseFilteredSmsBatch, parseSingleFinancialSms } from "@/lib/sms-parser";
import { mergeAllowlists } from "@/lib/sms-allowlist";
import {
  clearOfflineSmsQueue,
  enqueueOfflineSmsBatch,
  getOfflineSmsQueue,
  getSmsSyncMeta,
  saveSmsSyncMeta,
} from "@/lib/sms-sync";
import { Badge, Button, Card, EmptyState, Screen, ScreenHeader, SectionTitle, Skeleton } from "@/components/ui";

const WINDOWS: (30 | 90 | 180)[] = [30, 90, 180];
const CATEGORIES = ["Dining", "Utilities", "Groceries", "EMI", "Subscriptions", "Other"];

export default function SmsScanScreen() {
  const { palette, hideAmounts, isOffline } = useApp();
  const [windowDays, setWindowDays] = useState<30 | 90 | 180>(90);
  const [hasPerm, setHasPerm] = useState<boolean>(true);
  const [scanning, setScanning] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [previewItems, setPreviewItems] = useState<SmsTransactionIn[]>([]);
  const [ignoredKeys, setIgnoredKeys] = useState<Set<string>>(new Set());
  const [lastIgnoredKey, setLastIgnoredKey] = useState<string | null>(null);
  const [unparsedCount, setUnparsedCount] = useState(0);
  const [pasteText, setPasteText] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const cancelledRef = useRef(false);

  const checkPerm = useCallback(async () => {
    if (!isSmsTrackingSupported()) return;
    setHasPerm(await hasSmsPermission());
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      void checkPerm();
      void getSmsSyncMeta().then((m) => setWindowDays(m.windowDays));
    }, 0);
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") void checkPerm();
    });
    return () => {
      clearTimeout(id);
      sub.remove();
    };
  }, [checkPerm]);

  const runScan = async () => {
    if (scanning) return;
    cancelledRef.current = false;
    setScanning(true);
    setErrorMsg(null);
    setStatusMsg(null);
    setProgressText("Fetching bank allowlist & scanning inbox...");

    try {
      const api = getMobileApiClient();
      const meta = await getSmsSyncMeta();
      let serverAllowlist: string[] = [];
      let parserVersion = meta.parserVersion || "sms-parser-v1.0.0";
      try {
        const cfg = await api.plan.getSmsConfig();
        serverAllowlist = cfg.sender_allowlist || [];
        parserVersion = cfg.parser_version || parserVersion;
      } catch {
        // Offline or server config unavailable: continue with bundled default + local custom bank senders
      }

      const mergedAllowlist = mergeAllowlists(serverAllowlist, meta.customBankSenders);
      const sinceMs = Date.now() - windowDays * 86_400_000;

      const scanRes = await scanSmsInbox({
        sinceMs,
        maxMessages: 5000,
        pageSize: 500,
        senderAllowlist: mergedAllowlist,
        excludedSenders: meta.excludedSenders,
      });

      if (cancelledRef.current) return;
      const { parsed, unparsedCount: unparsed } = parseFilteredSmsBatch(scanRes.messages);
      const seenKeys = new Set<string>();
      const deduped = [];
      let duplicateCount = 0;
      for (const item of parsed) {
        const key = item.dedupe_key || `${item.transaction_at}|${item.amount_paise}|${item.counterparty}`;
        if (seenKeys.has(key)) {
          duplicateCount += 1;
        } else {
          seenKeys.add(key);
          deduped.push(item);
        }
      }

      hapticSelect();
      setPreviewItems(deduped);
      setUnparsedCount(unparsed);
      setIgnoredKeys(new Set());
      const diag = scanRes.diagnostics;
      await saveSmsSyncMeta({
        windowDays,
        parserVersion,
        counts: {
          financialRead: scanRes.messages.length,
          parsed: deduped.length,
          unparsed,
        },
        lastDiagnostics: {
          updatedAtIso: new Date().toISOString(),
          permissionGranted: true,
          totalInboxRows: diag?.totalInboxRows ?? scanRes.totalScanned,
          droppedOutsideWindow: diag?.droppedOutsideWindow ?? 0,
          droppedExcluded: diag?.droppedExcluded ?? 0,
          droppedNotAllowlisted: diag?.droppedNotAllowlisted ?? 0,
          droppedOtpOrSecret: diag?.droppedOtpOrSecret ?? 0,
          droppedNotFinancial: diag?.droppedNotFinancial ?? 0,
          keptForParser: diag?.keptForParser ?? scanRes.messages.length,
          parsedCount: deduped.length,
          parseFailedCount: unparsed,
          duplicateCount,
          ignoredSenders: diag?.ignoredSenders ?? {},
          lastErrorCode: null,
        },
      });
      setProgressText(null);
    } catch (err: any) {
      const code = err?.code || err?.name || "ERR_SMS_SCAN";
      await saveSmsSyncMeta({
        lastDiagnostics: {
          updatedAtIso: new Date().toISOString(),
          permissionGranted: hasPerm,
          totalInboxRows: 0,
          droppedOutsideWindow: 0,
          droppedExcluded: 0,
          droppedNotAllowlisted: 0,
          droppedOtpOrSecret: 0,
          droppedNotFinancial: 0,
          keptForParser: 0,
          parsedCount: 0,
          parseFailedCount: 0,
          duplicateCount: 0,
          ignoredSenders: {},
          lastErrorCode: String(code),
        },
      });
      if (!cancelledRef.current) setErrorMsg(mapApiError(err).message);
    } finally {
      setScanning(false);
      setProgressText(null);
    }
  };

  const confirmAndUpload = async () => {
    const active = previewItems.filter((item, idx) => !ignoredKeys.has(item.dedupe_key || String(idx)));
    if (active.length === 0 || uploading) return;
    setUploading(true);
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      if (isOffline) {
        await enqueueOfflineSmsBatch(active.slice(0, 200));
        setStatusMsg(`Offline: queued ${active.length} transaction(s) in encrypted storage.`);
        return;
      }
      const api = getMobileApiClient();
      const queued = await getOfflineSmsQueue();
      const combined = [...queued, ...active].slice(0, 200);
      const res = await api.plan.ingestSmsTransactions(combined);
      await clearOfflineSmsQueue();
      await saveSmsSyncMeta({ lastScannedMs: Date.now() });
      setStatusMsg(
        `Synced ${res.imported_count} new (${res.duplicates_skipped} duplicates skipped, ${res.recurring_matched} recurring matched).`,
      );
      setPreviewItems([]);
    } catch (err) {
      setErrorMsg(mapApiError(err).message);
    } finally {
      setUploading(false);
    }
  };

  const handlePasteFallback = async () => {
    const parsed = parseSingleFinancialSms({
      sender: "MANUAL-PASTE",
      body: pasteText,
      timestampMs: Date.now(),
    });
    if (!parsed) {
      setErrorMsg("Could not parse a valid financial transaction (OTPs and non-financial SMS are blocked).");
      return;
    }
    setPreviewItems((prev) => [parsed, ...prev]);
    setPasteText("");
    setStatusMsg("Parsed locally — review and tap Confirm & Sync.");
  };

  const bankCount = new Set(previewItems.map((i) => i.bank_name)).size;
  const visibleItems = previewItems.filter((item, idx) => !ignoredKeys.has(item.dedupe_key || String(idx)));

  return (
    <Screen keyboardAvoiding refreshing={scanning} onRefresh={() => void runScan()}>
      <ScreenHeader title="New from SMS" subtitle="Preview & confirm before sync" />

      {!hasPerm && isSmsTrackingSupported() && (
        <Card style={{ borderColor: palette.warn, backgroundColor: palette.soft }}>
          <Text style={[styles.body, { color: palette.ink }]}>
            SMS permission was revoked. Re-enable READ_SMS in Settings or use Paste-a-message below.
          </Text>
          <View style={{ marginTop: 8 }}>
            <Button label="Open Settings" variant="secondary" onPress={() => void openAppSmsSettings()} />
          </View>
        </Card>
      )}

      <Card>
        <SectionTitle>Scan Window</SectionTitle>
        <View style={styles.rowWrap}>
          {WINDOWS.map((d) => (
            <Pressable
              key={d}
              onPress={() => setWindowDays(d)}
              style={[styles.pill, { borderColor: windowDays === d ? palette.accent : palette.line }]}
            >
              <Text style={{ color: palette.ink, fontWeight: "700", fontSize: 12 }}>{d} days</Text>
            </Pressable>
          ))}
        </View>
        <View style={styles.rowGap}>
          <Button label={scanning ? "Scanning..." : "Scan Inbox"} onPress={runScan} loading={scanning} testID="sms-scan-btn" />
          {scanning && (
            <Button
              label="Cancel"
              variant="secondary"
              onPress={() => {
                cancelledRef.current = true;
                setScanning(false);
              }}
            />
          )}
        </View>
        {progressText && <Text style={[styles.caption, { color: palette.accent }]}>{progressText}</Text>}
      </Card>

      {scanning && (
        <View style={{ gap: 8 }} testID="sms-scan-skeleton">
          <Skeleton height={84} />
          <Skeleton height={84} />
        </View>
      )}
      {errorMsg && (
        <Card style={{ borderColor: palette.bad, backgroundColor: palette.soft }}>
          <Text accessibilityRole="alert" style={{ color: palette.bad }}>{errorMsg}</Text>
        </Card>
      )}
      {statusMsg && (
        <Card style={{ borderColor: palette.ok, backgroundColor: palette.soft }}>
          <Text style={{ color: palette.ok, fontWeight: "600" }}>{statusMsg}</Text>
        </Card>
      )}

      {visibleItems.length > 0 && (
        <Card testID="sms-preview-banner">
          <SectionTitle>
            {`Found ${visibleItems.length} transaction(s) from ${bankCount} bank(s)`}
          </SectionTitle>
          <Text style={[styles.caption, { color: palette.mute }]}>
            Unparsed financial alerts (counted only, never uploaded): {unparsedCount}
          </Text>
          <View style={{ marginTop: 10 }}>
            <Button label={uploading ? "Syncing..." : "Confirm & Sync"} onPress={confirmAndUpload} loading={uploading} testID="sms-confirm-sync-btn" />
          </View>
        </Card>
      )}

      {lastIgnoredKey && (
        <Button
          label="Undo Last Ignore"
          variant="secondary"
          onPress={() => {
            setIgnoredKeys((prev) => {
              const next = new Set(prev);
              next.delete(lastIgnoredKey);
              return next;
            });
            setLastIgnoredKey(null);
          }}
        />
      )}

      {visibleItems.length === 0 ? (
        <Card>
          <EmptyState title="No pending SMS transactions" body="Tap Scan Inbox or paste a bank alert below." />
        </Card>
      ) : (
        visibleItems.map((item, idx) => {
          const key = item.dedupe_key || String(idx);
          return (
            <Card key={key}>
              <View style={styles.rowBetween}>
                <Text style={[styles.title, { color: palette.ink }]}>{item.counterparty}</Text>
                <View style={{ flexDirection: "row", gap: 6 }}>
                  <Badge label="SMS" tone="ocean" />
                  <Badge label={item.status} tone={item.status === "posted" ? "ok" : "warn"} />
                </View>
              </View>
              <Text style={[styles.body, { color: palette.ink, fontVariant: ["tabular-nums"] }]}>
                {item.direction === "debit" ? "-" : "+"}
                {formatINR(item.amount_paise / 100, { hideAmount: hideAmounts })} • {item.bank_name} ••{item.account_last4}
              </Text>
              <View style={styles.rowWrap}>
                {CATEGORIES.map((cat) => (
                  <Pressable
                    key={cat}
                    onPress={() =>
                      setPreviewItems((prev) =>
                        prev.map((x, j) => ((x.dedupe_key || String(j)) === key ? { ...x, category: cat } : x)),
                      )
                    }
                    style={[styles.pill, { borderColor: item.category === cat ? palette.accent : palette.line }]}
                  >
                    <Text style={{ color: palette.ink, fontSize: 11 }}>{cat}</Text>
                  </Pressable>
                ))}
                <Pressable
                  onPress={() => {
                    setIgnoredKeys((prev) => new Set(prev).add(key));
                    setLastIgnoredKey(key);
                  }}
                  style={[styles.pill, { borderColor: palette.bad }]}
                >
                  <Text style={{ color: palette.bad, fontSize: 11 }}>Ignore</Text>
                </Pressable>
              </View>
            </Card>
          );
        })
      )}

      <Card>
        <SectionTitle>Paste-a-Message Fallback</SectionTitle>
        <TextInput
          value={pasteText}
          onChangeText={setPasteText}
          multiline
          placeholder="Paste one bank transaction SMS to parse locally..."
          placeholderTextColor={palette.mute}
          style={[styles.textarea, { color: palette.ink, borderColor: palette.line }]}
          testID="sms-paste-input"
        />
        <Button label="Parse Locally" variant="secondary" onPress={handlePasteFallback} testID="sms-paste-btn" />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  rowGap: { flexDirection: "row", gap: 8, marginTop: 8 },
  rowWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
  pill: { borderWidth: 1, borderRadius: FLOAT_RADII.pill, paddingHorizontal: 10, paddingVertical: 5 },
  title: { fontSize: 15, fontWeight: "700", fontFamily: FLOAT_TYPOGRAPHY.headingFamily },
  body: { fontSize: 14, marginTop: 4, fontFamily: FLOAT_TYPOGRAPHY.bodyFamily },
  caption: { fontSize: 12, marginTop: 4, fontFamily: FLOAT_TYPOGRAPHY.bodyFamily },
  textarea: { borderWidth: 1, borderRadius: FLOAT_RADII.sm, padding: 10, minHeight: 80, textAlignVertical: "top", fontSize: 13, marginVertical: 8 },
});
