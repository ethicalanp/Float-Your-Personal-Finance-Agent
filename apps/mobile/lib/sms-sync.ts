import * as SecureStore from "expo-secure-store";
import type { SmsTransactionIn } from "@float/api-client";
import { hasSmsPermission, isSmsTrackingSupported, scanSmsInbox } from "@/modules/float-sms/src";
import { parseFilteredSmsBatch } from "@/lib/sms-parser";
import { getMobileApiClient } from "@/lib/api";

const SMS_META_KEY = "float_sms_meta_v1";
const SMS_QUEUE_KEY = "float_sms_offline_queue_v1";

export interface SmsSyncMeta {
  paused: boolean;
  windowDays: 30 | 90 | 180;
  lastScannedMs: number | null;
  parserVersion: string | null;
  excludedSenders: string[];
  consecutiveFailures?: number;
  nextRetryAfterMs?: number | null;
  counts: {
    financialRead: number;
    parsed: number;
    unparsed: number;
  };
}

const DEFAULT_META: SmsSyncMeta = {
  paused: false,
  windowDays: 90,
  lastScannedMs: null,
  parserVersion: null,
  excludedSenders: [],
  consecutiveFailures: 0,
  nextRetryAfterMs: null,
  counts: { financialRead: 0, parsed: 0, unparsed: 0 },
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
    return { status: "no_permission", imported: 0, lastScannedMs: meta.lastScannedMs };
  }

  try {
    const api = getMobileApiClient();
    const consent = (await api.auth.getConsent()) as unknown as { sms_tracking?: boolean };
    if (consent && consent.sms_tracking === false) {
      await clearOfflineSmsQueue();
      return { status: "consent_withdrawn", imported: 0, lastScannedMs: meta.lastScannedMs };
    }

    const queued = await getOfflineSmsQueue();
    let totalImported = 0;
    if (queued.length > 0) {
      const qRes = await api.plan.ingestSmsTransactions(queued);
      totalImported += qRes.imported_count;
      await clearOfflineSmsQueue();
    }

    const cfg = await api.plan.getSmsConfig();
    const parserChanged = meta.parserVersion && meta.parserVersion !== cfg.parser_version;
    const sinceMs =
      meta.lastScannedMs && !parserChanged
        ? meta.lastScannedMs - 300_000
        : Date.now() - meta.windowDays * 86_400_000;

    const scanRes = await scanSmsInbox({
      sinceMs,
      maxMessages: 200,
      pageSize: 200,
      senderAllowlist: cfg.sender_allowlist,
      excludedSenders: meta.excludedSenders,
    });
    const { parsed, unparsedCount: unparsed } = parseFilteredSmsBatch(scanRes.messages);

    if (parsed.length > 0) {
      const ingestRes = await api.plan.ingestSmsTransactions(parsed);
      totalImported += ingestRes.imported_count;
    }

    const nowMs = Date.now();
    await saveSmsSyncMeta({
      lastScannedMs: nowMs,
      parserVersion: cfg.parser_version,
      consecutiveFailures: 0,
      nextRetryAfterMs: null,
      counts: {
        financialRead: scanRes.messages.length,
        parsed: parsed.length,
        unparsed,
      },
    });
    return { status: "synced", imported: totalImported, lastScannedMs: nowMs };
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
