import { Platform } from "react-native";

export interface FilteredSmsItem {
  id?: number;
  sender: string;
  body: string;
  timestampMs: number;
  simSlot: number;
}

export interface NativeSmsDiagnostics {
  totalInboxRows: number;
  droppedOutsideWindow: number;
  droppedExcluded: number;
  droppedNotAllowlisted: number;
  droppedOtpOrSecret: number;
  droppedNotFinancial: number;
  keptForParser: number;
  ignoredSenders: Record<string, number>;
}

export interface SmsScanResult {
  totalScanned: number;
  lastDateMs?: number;
  lastId?: number;
  diagnostics?: NativeSmsDiagnostics;
  messages: FilteredSmsItem[];
}

export interface ScanOptions {
  sinceMs: number;
  lastId?: number;
  maxMessages?: number;
  pageSize?: number;
  senderAllowlist: string[];
  excludedSenders?: string[];
}

export interface SmsScanProgressEvent {
  page: number;
  scanned: number;
  matched: number;
}

export type SmsPermissionOutcome = "granted" | "denied" | "never_ask_again";

function getNativeModule(): any {
  if (Platform.OS !== "android") return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { requireOptionalNativeModule } = require("expo-modules-core");
    return requireOptionalNativeModule("FloatSms");
  } catch {
    return null;
  }
}

export function isSmsTrackingSupported(): boolean {
  const mod = getNativeModule();
  return Platform.OS === "android" && Boolean(mod?.isSupported?.());
}

export async function hasSmsPermission(): Promise<boolean> {
  const mod = getNativeModule();
  if (!mod?.hasPermission) return false;
  return Boolean(await mod.hasPermission());
}

export async function requestSmsPermission(): Promise<SmsPermissionOutcome> {
  const mod = getNativeModule();
  if (!mod?.requestPermission) return "denied";
  const res = await mod.requestPermission();
  if (res === "granted") return "granted";
  if (res === "never_ask_again") return "never_ask_again";
  return "denied";
}

export async function openAppSmsSettings(): Promise<boolean> {
  const mod = getNativeModule();
  if (!mod?.openAppSettings) return false;
  return Boolean(await mod.openAppSettings());
}

export async function setNativeAutoTrackingEnabled(enabled: boolean): Promise<boolean> {
  const mod = getNativeModule();
  if (!mod?.setAutoTrackingEnabled) return false;
  return Boolean(await mod.setAutoTrackingEnabled(enabled));
}

export async function setNativeSmsNotificationEnabled(enabled: boolean): Promise<boolean> {
  const mod = getNativeModule();
  if (!mod?.setNotificationEnabled) return false;
  return Boolean(await mod.setNotificationEnabled(enabled));
}

export async function drainRealtimeSmsQueue(): Promise<FilteredSmsItem[]> {
  const mod = getNativeModule();
  if (!mod?.drainRealtimeQueue) return [];
  return (await mod.drainRealtimeQueue()) ?? [];
}

export async function scanSmsInbox(options: ScanOptions): Promise<SmsScanResult> {
  const mod = getNativeModule();
  if (!mod?.scanInbox) return { totalScanned: 0, messages: [] };
  return mod.scanInbox(options);
}

export function addSmsReceivedListener(cb: (items: FilteredSmsItem[]) => void): () => void {
  const mod = getNativeModule();
  if (!mod?.addListener) return () => {};
  const sub = mod.addListener("onSmsTransactionReceived", (ev: { messages?: FilteredSmsItem[] }) => {
    if (ev?.messages && ev.messages.length > 0) cb(ev.messages);
  });
  return () => sub?.remove?.();
}

export function addSmsScanProgressListener(cb: (ev: SmsScanProgressEvent) => void): () => void {
  const mod = getNativeModule();
  if (!mod?.addListener) return () => {};
  const sub = mod.addListener("onSmsScanProgress", cb);
  return () => sub?.remove?.();
}
