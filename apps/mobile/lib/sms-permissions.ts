import * as SecureStore from "expo-secure-store";
import { Linking } from "react-native";
import {
  hasSmsPermission,
  isSmsTrackingSupported,
  openAppSmsSettings,
  requestSmsPermission,
  setNativeAutoTrackingEnabled,
} from "@/modules/float-sms/src";
import { getMobileApiClient } from "@/lib/api";

const SMS_PERM_STATE_KEY = "float_sms_perm_state_v1";

export type SmsPermissionStatus =
  | "unsupported"
  | "unasked"
  | "granted"
  | "denied"
  | "blocked"
  | "revoked";

export interface SmsPermissionState {
  status: SmsPermissionStatus;
  promptCount: number;
  bannerDismissed: boolean;
  pendingConsentChoice: boolean;
  consentVersion: string;
}

const DEFAULT_PERM_STATE: SmsPermissionState = {
  status: "unasked",
  promptCount: 0,
  bannerDismissed: false,
  pendingConsentChoice: false,
  consentVersion: "v1",
};

export async function getSmsPermissionState(): Promise<SmsPermissionState> {
  if (!isSmsTrackingSupported()) {
    return { ...DEFAULT_PERM_STATE, status: "unsupported" };
  }
  try {
    const raw = await SecureStore.getItemAsync(SMS_PERM_STATE_KEY);
    if (!raw) return DEFAULT_PERM_STATE;
    return { ...DEFAULT_PERM_STATE, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_PERM_STATE;
  }
}

export async function saveSmsPermissionState(
  patch: Partial<SmsPermissionState>
): Promise<SmsPermissionState> {
  const current = await getSmsPermissionState();
  const next = { ...current, ...patch };
  await SecureStore.setItemAsync(SMS_PERM_STATE_KEY, JSON.stringify(next)).catch(() => undefined);
  return next;
}

/**
 * Flush any locally held SMS consent decision once the user completes login.
 */
export async function flushPendingSmsConsent(): Promise<boolean> {
  const state = await getSmsPermissionState();
  if (!state.pendingConsentChoice) return false;
  try {
    await getMobileApiClient().plan.grantSmsConsent(state.consentVersion || "v1");
    await saveSmsPermissionState({ pendingConsentChoice: false });
    return true;
  } catch {
    return false;
  }
}

/**
 * Request READ_SMS + RECEIVE_SMS together after the in-app explanation screen.
 * Records consent on the server, or holds it locally if not yet logged in.
 */
export async function requestSmsConsentAndPermissions(
  isAuthenticated: boolean,
  consentVersion = "v1"
): Promise<SmsPermissionState> {
  if (!isSmsTrackingSupported()) {
    return { ...DEFAULT_PERM_STATE, status: "unsupported" };
  }

  const current = await getSmsPermissionState();
  if (isAuthenticated) {
    try {
      await getMobileApiClient().plan.grantSmsConsent(consentVersion);
    } catch {
      await saveSmsPermissionState({ pendingConsentChoice: true, consentVersion });
    }
  } else {
    await saveSmsPermissionState({ pendingConsentChoice: true, consentVersion });
  }

  const outcome = await requestSmsPermission();
  if (outcome === "granted" || (await hasSmsPermission())) {
    await setNativeAutoTrackingEnabled(true);
    return saveSmsPermissionState({
      status: "granted",
      bannerDismissed: false,
      promptCount: current.promptCount + 1,
    });
  }

  await setNativeAutoTrackingEnabled(false);
  return saveSmsPermissionState({
    status: outcome === "never_ask_again" ? "blocked" : "denied",
    bannerDismissed: false,
    promptCount: current.promptCount + 1,
  });
}

/**
 * Re-check Android SMS permission on every app resume.
 * - If revoked in system settings: stops scan & receiver and surfaces "revoked" banner.
 * - If re-granted in system settings: resumes auto-tracking.
 */
export async function recheckSmsPermissionOnResume(): Promise<SmsPermissionState> {
  if (!isSmsTrackingSupported()) {
    return { ...DEFAULT_PERM_STATE, status: "unsupported" };
  }
  const current = await getSmsPermissionState();
  const grantedNow = await hasSmsPermission();

  if (!grantedNow && current.status === "granted") {
    await setNativeAutoTrackingEnabled(false);
    return saveSmsPermissionState({
      status: "revoked",
      bannerDismissed: false,
    });
  }

  if (grantedNow && current.status !== "granted") {
    await setNativeAutoTrackingEnabled(true);
    return saveSmsPermissionState({
      status: "granted",
      bannerDismissed: false,
    });
  }

  return current;
}

export function shouldPromptSmsOnLaunch(state: SmsPermissionState): boolean {
  if (state.status === "unsupported" || state.status === "granted" || state.status === "blocked") {
    return false;
  }
  // Never nag: ask initially + at most twice on later opens if previously denied
  return state.promptCount < 3;
}

export async function openAndroidAppSettingsForSms(): Promise<void> {
  const openedNative = await openAppSmsSettings().catch(() => false);
  if (!openedNative) {
    await Linking.openSettings().catch(() => undefined);
  }
}
