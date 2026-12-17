import { parseFilteredSmsBatch, parseSingleFinancialSms } from "@/lib/sms-parser";
import {
  flushPendingSmsConsent,
  getSmsPermissionState,
  recheckSmsPermissionOnResume,
  requestSmsConsentAndPermissions,
  saveSmsPermissionState,
  shouldPromptSmsOnLaunch,
} from "@/lib/sms-permissions";

const mockStore = new Map<string, string>();
jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async (k: string) => mockStore.get(k) ?? null),
  setItemAsync: jest.fn(async (k: string, v: string) => {
    mockStore.set(k, v);
  }),
  deleteItemAsync: jest.fn(async (k: string) => {
    mockStore.delete(k);
  }),
}));

let mockSupported = true;
let mockHasPerm = false;
let mockRequestOutcome: "granted" | "denied" | "never_ask_again" = "granted";
const mockSetNativeAuto = jest.fn(async (_enabled: boolean) => true);

jest.mock("@/modules/float-sms/src", () => ({
  isSmsTrackingSupported: () => mockSupported,
  hasSmsPermission: async () => mockHasPerm,
  requestSmsPermission: async () => mockRequestOutcome,
  openAppSmsSettings: async () => true,
  setNativeAutoTrackingEnabled: (enabled: boolean) => mockSetNativeAuto(enabled),
  setNativeSmsNotificationEnabled: async () => true,
  drainRealtimeSmsQueue: async () => [],
  scanSmsInbox: async () => ({ totalScanned: 0, messages: [] }),
  addSmsReceivedListener: () => () => {},
}));

const mockGrantConsent = jest.fn(async () => ({ status: "granted" }));
jest.mock("@/lib/api", () => ({
  getMobileApiClient: () => ({
    plan: {
      grantSmsConsent: (...args: unknown[]) => mockGrantConsent(...(args as [])),
    },
  }),
}));

describe("SMS Permissions State Machine & Parser Coverage", () => {
  beforeEach(() => {
    mockStore.clear();
    jest.clearAllMocks();
    mockSupported = true;
    mockHasPerm = false;
    mockRequestOutcome = "granted";
  });

  it("defers consent when logged out and flushes after login", async () => {
    mockHasPerm = true;
    const state = await requestSmsConsentAndPermissions(false, "v1");
    expect(state.status).toBe("granted");
    expect(state.pendingConsentChoice).toBe(true);
    expect(mockGrantConsent).not.toHaveBeenCalled();

    const flushed = await flushPendingSmsConsent();
    expect(flushed).toBe(true);
    expect(mockGrantConsent).toHaveBeenCalledWith("v1");
  });

  it("caps denied retry prompts at 2 later opens and handles revoke/re-grant on resume", async () => {
    mockRequestOutcome = "denied";
    const s1 = await requestSmsConsentAndPermissions(true);
    expect(s1.status).toBe("denied");
    expect(shouldPromptSmsOnLaunch(s1)).toBe(true);

    await saveSmsPermissionState({ promptCount: 3 });
    expect(shouldPromptSmsOnLaunch(await getSmsPermissionState())).toBe(false);

    // Grant -> Revoke on resume -> Re-grant on resume
    await saveSmsPermissionState({ status: "granted" });
    mockHasPerm = false;
    const revoked = await recheckSmsPermissionOnResume();
    expect(revoked.status).toBe("revoked");
    expect(mockSetNativeAuto).toHaveBeenCalledWith(false);

    mockHasPerm = true;
    const regranted = await recheckSmsPermissionOnResume();
    expect(regranted.status).toBe("granted");
    expect(mockSetNativeAuto).toHaveBeenCalledWith(true);
  });

  it("parses Federal, South Indian, Credit Card, and Wallet SMS plus per-sender unparsed counts", () => {
    const items = [
      { sender: "JD-FEDBNK-S", body: "Rs.1,250.00 debited from A/c XX4321 at Swiggy Ref 991122", timestampMs: 1_700_000_000_000 },
      { sender: "VM-SIBSMS-S", body: "INR 500.00 credited to A/c XX9901 via UPI Ref 778899", timestampMs: 1_700_000_005_000 },
      { sender: "AX-HDFCBK-S", body: "Spent Rs 2,499.00 on HDFC Credit Card XX1122 at Amazon", timestampMs: 1_700_000_010_000 },
      { sender: "JD-PAYTM-S", body: "Paid Rs.85.00 via Paytm UPI to Chai Point Ref 445566", timestampMs: 1_700_000_015_000 },
      { sender: "VM-FEDBNK-S", body: "Your A/c XX4321 EMI reminder is due soon", timestampMs: 1_700_000_020_000 },
    ];
    for (const item of items.slice(0, 4)) {
      expect(parseSingleFinancialSms(item)).not.toBeNull();
    }
    const res = parseFilteredSmsBatch(items);
    expect(res.parsed).toHaveLength(4);
    expect(res.unparsedCount).toBe(1);
    expect(res.unparsedBySender["Federal Bank"]).toBe(1);
  });

  it("benchmarks 10,000 synthetic messages through JS parser", () => {
    const batch = Array.from({ length: 10_000 }, (_, i) => ({
      sender: i % 2 === 0 ? "AX-HDFCBK-S" : "JD-FEDBNK-S",
      body: `INR 450.00 debited from A/c XX1234 at Swiggy Ref ${100000 + i}`,
      timestampMs: 1_700_000_000_000 + i * 1000,
    }));
    const start = performance.now();
    const res = parseFilteredSmsBatch(batch);
    const elapsedMs = Math.round((performance.now() - start) * 100) / 100;
    console.log(`JS_10K_PARSER_BENCHMARK_MS=${elapsedMs} parsed=${res.parsed.length}`);
    expect(res.parsed).toHaveLength(10_000);
  });
});
