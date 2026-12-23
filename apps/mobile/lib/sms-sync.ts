import * as SecureStore from "expo-secure-store";
import type { SmsTransactionIn } from "@float/api-client";
import {
  drainRealtimeSmsQueue,
  hasSmsPermission,
  isSmsTrackingSupported,
  scanSmsInbox,
  setNativeAutoTrackingEnabled,
  setNativeSmsNotificationEnabled,
  type FilteredSmsItem,
} from "@/modules/float-sms/src";
import { detectBank, parseFilteredSmsBatch } from "@/lib/sms-parser";
import { getMobileApiClient } from "@/lib/api";

const SMS_META_KEY = "float_sms_meta_v1";
const SMS_QUEUE_KEY = "float_sms_offline_queue_v1";

export interface SmsDiagnosticsSnapshot {
  updatedAtIso: string;
  permissionGranted: boolean;
  totalInboxRows: number;
  droppedOutsideWindow: number;
  droppedExcluded: number;
  droppedNotAllowlisted: number;
  droppedOtpOrSecret: number;
  droppedNotFinancial: number;
  keptForParser: number;
  parsedCount: number;
  parseFailedCount: number;
  duplicateCount: number;
  ignoredSenders: Record<string, number>;
  lastErrorCode: string | null;
}

export interface SmsSyncMeta {
  paused: boolean;
  notificationsEnabled: boolean;
  windowDays: 30 | 90 | 180;
  lastScannedMs: number | null;
  lastScannedId?: number;
  parserVersion: string | null;
  excludedSenders: string[];
  customBankSenders: string[];
  consecutiveFailures?: number;
  nextRetryAfterMs?: number | null;
  lastDiagnostics?: SmsDiagnosticsSnapshot | null;
  counts: {
    financialRead: number;
    parsed: number;
    unparsed: number;
    unparsedBySender?: Record<string, number>;
  };
}

const DEFAULT_META: SmsSyncMeta = {
  paused: false,
  notificationsEnabled: true,
  windowDays: 90,
  lastScannedMs: null,
  lastScannedId: 0,
  parserVersion: null,
  excludedSenders: [],
  customBankSenders: [],
  consecutiveFailures: 0,
  nextRetryAfterMs: null,
  lastDiagnostics: null,
  counts: { financialRead: 0, parsed: 0, unparsed: 0, unparsedBySender: {} },
};

export async function getSmsSyncMeta(): Promise<SmsSyncMeta> {
  try {
    const raw = await SecureStore.getItemAsync(SMS_META_KEY);
    if (!raw) return DEFAULT_META;
    return { ...DEFAULT_META, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_META;
  }
}

export async function saveSmsSyncMeta(patch: Partial<SmsSyncMeta>): Promise<SmsSyncMeta> {
  const current = await getSmsSyncMeta();
  const next = { ...current, ...patch };
  await SecureStore.setItemAsync(SMS_META_KEY, JSON.stringify(next)).catch(() => undefined);
  if (typeof patch.paused === "boolean") {
    await setNativeAutoTrackingEnabled(!patch.paused).catch(() => false);
    if (patch.paused) {
      await clearOfflineSmsQueue();
    }
  }
  if (typeof patch.notificationsEnabled === "boolean") {
    await setNativeSmsNotificationEnabled(patch.notificationsEnabled).catch(() => false);
  }
  return next;
}

export async function enqueueOfflineSmsBatch(items: SmsTransactionIn[]): Promise<void> {
  if (items.length === 0) return;
  try {
    const existingRaw = await SecureStore.getItemAsync(SMS_QUEUE_KEY);
    const existing: SmsTransactionIn[] = existingRaw ? JSON.parse(existingRaw) : [];
    const merged = [...existing, ...items].slice(-200);
    await SecureStore.setItemAsync(SMS_QUEUE_KEY, JSON.stringify(merged));
  } catch {
    // ignore secure-store errors
  }
}

export async function getOfflineSmsQueue(): Promise<SmsTransactionIn[]> {
  try {
    const raw = await SecureStore.getItemAsync(SMS_QUEUE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export async function clearOfflineSmsQueue(): Promise<void> {
  await SecureStore.deleteItemAsync(SMS_QUEUE_KEY).catch(() => undefined);
}

export interface AutoSmsSyncResult {
  status:
    | "unsupported"
    | "paused"
    | "no_permission"
    | "consent_withdrawn"
    | "backoff"
    | "synced"
    | "queued"
    | "error";
  imported: number;
  lastScannedMs: number | null;
}

async function uploadInBatches(items: SmsTransactionIn[]): Promise<number> {
  const api = getMobileApiClient();
  let total = 0;
  for (let i = 0; i < items.length; i += 200) {
    const chunk = items.slice(i, i + 200);
    const res = await api.plan.ingestSmsTransactions(chunk);
    total += res.imported_count;
  }
  return total;
}

export async function processRealtimeSmsItems(items: FilteredSmsItem[]): Promise<number> {
  if (items.length === 0 || !isSmsTrackingSupported()) return 0;
  const meta = await getSmsSyncMeta();
  if (meta.paused) return 0;
  const { parsed, unparsedCount, unparsedBySender } = parseFilteredSmsBatch(items);
  let imported = 0;
  if (parsed.length > 0) {
    try {
      imported = await uploadInBatches(parsed);
    } catch {
      await enqueueOfflineSmsBatch(parsed);
    }
  }
  if (unparsedCount > 0) {
    const mergedBySender = { ...(meta.counts.unparsedBySender || {}) };
    for (const [k, v] of Object.entries(unparsedBySender)) {
      mergedBySender[k] = (mergedBySender[k] || 0) + v;
    }
    await saveSmsSyncMeta({
      counts: {
        ...meta.counts,
        financialRead: meta.counts.financialRead + items.length,
        parsed: meta.counts.parsed + parsed.length,
        unparsed: meta.counts.unparsed + unparsedCount,
        unparsedBySender: mergedBySender,
      },
    });
  }
  return imported;
}

/** On-open / pull-to-sync Android SMS scan: stops on consent withdrawal or permission revoke, backs off on failures. */
export async function autoSyncSmsInBackground(): Promise<AutoSmsSyncResult> {
  if (!isSmsTrackingSupported()) {
    return { status: "unsupported", imported: 0, lastScannedMs: null };
  }
  const meta = await getSmsSyncMeta();
  if (meta.paused) {
    return { status: "paused", imported: 0, lastScannedMs: meta.lastScannedMs };
  }
  if (meta.nextRetryAfterMs && Date.now() < meta.nextRetryAfterMs) {
    return { status: "backoff", imported: 0, lastScannedMs: meta.lastScannedMs };
  }
  const perm = await hasSmsPermission();
  if (!perm) {
    await setNativeAutoTrackingEnabled(false).catch(() => false);
    return { status: "no_permission", imported: 0, lastScannedMs: meta.lastScannedMs };
  }

  try {
    const api = getMobileApiClient();
    const consent = (await api.auth.getConsent()) as unknown as { sms_tracking?: boolean };
    if (consent && consent.sms_tracking === false) {
      await clearOfflineSmsQueue();
      await setNativeAutoTrackingEnabled(false).catch(() => false);
      return { status: "consent_withdrawn", imported: 0, lastScannedMs: meta.lastScannedMs };
    }

    const queued = await getOfflineSmsQueue();
    let totalImported = 0;
    if (queued.length > 0) {
      totalImported += await uploadInBatches(queued);
      await clearOfflineSmsQueue();
    }

    // Drain any financial SMS captured by SmsBroadcastReceiver while backgrounded
    const nativeRealtime = await drainRealtimeSmsQueue().catch(() => [] as FilteredSmsItem[]);
    let realtimeParsedCount = 0;
    let realtimeUnparsedCount = 0;
    const mergedBySender = { ...(meta.counts.unparsedBySender || {}) };
    if (nativeRealtime.length > 0) {
      const rt = parseFilteredSmsBatch(nativeRealtime);
      realtimeParsedCount = rt.parsed.length;
      realtimeUnparsedCount = rt.unparsedCount;
      for (const [k, v] of Object.entries(rt.unparsedBySender)) {
        mergedBySender[k] = (mergedBySender[k] || 0) + v;
      }
      if (rt.parsed.length > 0) {
        totalImported += await uploadInBatches(rt.parsed);
      }
    }

    const cfg = await api.plan.getSmsConfig();
    const parserChanged = meta.parserVersion && meta.parserVersion !== cfg.parser_version;
    const sinceMs =
      meta.lastScannedMs && !parserChanged
        ? meta.lastScannedMs
        : Date.now() - meta.windowDays * 86_400_000;

    const scanRes = await scanSmsInbox({
      sinceMs,
      lastId: parserChanged ? 0 : meta.lastScannedId || 0,
      maxMessages: 2000,
      pageSize: 500,
      senderAllowlist: cfg.sender_allowlist,
      excludedSenders: meta.excludedSenders,
    });
    const { parsed, unparsedCount: unparsed, unparsedBySender } = parseFilteredSmsBatch(scanRes.messages);
    for (const [k, v] of Object.entries(unparsedBySender)) {
      mergedBySender[k] = (mergedBySender[k] || 0) + v;
    }

    if (parsed.length > 0) {
      totalImported += await uploadInBatches(parsed);
    }

    const nextDateMs = scanRes.lastDateMs || Date.now();
    const nextLastId = scanRes.lastId ?? meta.lastScannedId ?? 0;
    await saveSmsSyncMeta({
      lastScannedMs: nextDateMs,
      lastScannedId: nextLastId,
      parserVersion: cfg.parser_version,
      consecutiveFailures: 0,
      nextRetryAfterMs: null,
      counts: {
        financialRead: scanRes.messages.length + nativeRealtime.length,
        parsed: parsed.length + realtimeParsedCount,
        unparsed: unparsed + realtimeUnparsedCount,
        unparsedBySender: mergedBySender,
      },
    });
    return { status: "synced", imported: totalImported, lastScannedMs: nextDateMs };
  } catch (err: unknown) {
    const status = (err as { status?: number })?.status;
    if (status === 403) {
      await clearOfflineSmsQueue();
      return { status: "consent_withdrawn", imported: 0, lastScannedMs: meta.lastScannedMs };
    }
    const failures = (meta.consecutiveFailures ?? 0) + 1;
    const delayMs = Math.min(15 * 60_000, 30_000 * 2 ** (failures - 1));
    await saveSmsSyncMeta({
      consecutiveFailures: failures,
      nextRetryAfterMs: Date.now() + delayMs,
    });
    return { status: "error", imported: 0, lastScannedMs: meta.lastScannedMs };
  }
}

export { detectBank };
