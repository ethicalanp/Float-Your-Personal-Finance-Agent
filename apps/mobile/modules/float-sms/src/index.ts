import { Platform } from "react-native";

export interface FilteredSmsItem {
  sender: string;
  body: string;
  timestampMs: number;
  simSlot: number;
}

export interface SmsScanResult {
  totalScanned: number;
  messages: FilteredSmsItem[];
}

export interface ScanOptions {
  sinceMs: number;
  maxMessages?: number;
  pageSize?: number;
  senderAllowlist: string[];
  excludedSenders?: string[];
}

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

export async function requestSmsPermission(): Promise<"granted" | "denied"> {
  const mod = getNativeModule();
  if (!mod?.requestPermission) return "denied";
  const res = await mod.requestPermission();
  return res === "granted" ? "granted" : "denied";
}

export async function openAppSmsSettings(): Promise<boolean> {
  const mod = getNativeModule();
  if (!mod?.openAppSettings) return false;
  return Boolean(await mod.openAppSettings());
}

export async function scanSmsInbox(options: ScanOptions): Promise<SmsScanResult> {
  const mod = getNativeModule();
  if (!mod?.scanInbox) return { totalScanned: 0, messages: [] };
  return mod.scanInbox(options);
}
