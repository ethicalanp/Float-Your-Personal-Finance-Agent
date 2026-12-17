import * as ScreenCapture from "expo-screen-capture";

const ALLOWED_DEEP_LINK_PREFIXES = [
  "/",
  "/home",
  "/plan",
  "/chat",
  "/protect",
  "/borrow",
  "/profile",
  "/settings",
  "/consent",
  "/login",
  "/signup",
  "/forgot-password",
  "/reset-password",
  "/verify-email",
];

export function isAllowedDeepLink(urlOrPath: string): boolean {
  const path = urlOrPath.replace(/^float:\/\//, "/").split("?")[0] || "/";
  return ALLOWED_DEEP_LINK_PREFIXES.some((prefix) => path === prefix || (prefix !== "/" && path.startsWith(`${prefix}/`)));
}

export function resolveApiBaseUrl(rawEnvUrl?: string, isDev = false, isAndroid = false): string {
  const fallback = isAndroid && isDev ? "http://10.0.2.2:8000" : "http://127.0.0.1:8000";
  const candidate = (rawEnvUrl || fallback).trim().replace(/\/+$/, "");
  if (!isDev && candidate.startsWith("http://")) {
    throw new Error("Cleartext HTTP API URL is allowed only in development builds.");
  }
  return candidate;
}

export async function applyScreenCaptureProtection(enabled: boolean): Promise<void> {
  try {
    if (enabled) {
      await ScreenCapture.preventScreenCaptureAsync();
    } else {
      await ScreenCapture.allowScreenCaptureAsync();
    }
  } catch {
    // Ignore on platforms where screen capture API is unsupported (e.g. web/tests)
  }
}

export function logSafeEvent(event: string, meta?: Record<string, string | number | boolean>): void {
  if (typeof __DEV__ !== "undefined" && __DEV__) {
    // Never log PII, raw text, tokens, or financial amounts
    console.info(`[float-mobile] ${event}`, meta ?? {});
  }
}
