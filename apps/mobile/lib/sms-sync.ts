import * as SecureStore from "expo-secure-store";
import type { SmsTransactionIn } from "@float/api-client";

const SMS_META_KEY = "float_sms_meta_v1";
const SMS_QUEUE_KEY = "float_sms_offline_queue_v1";

export interface SmsSyncMeta {
  paused: boolean;
  windowDays: 30 | 90 | 180;
  lastScannedMs: number | null;
  parserVersion: string | null;
  excludedSenders: string[];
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
