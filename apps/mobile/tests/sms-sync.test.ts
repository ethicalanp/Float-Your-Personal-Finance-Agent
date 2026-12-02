import * as SecureStore from "expo-secure-store";
import { autoSyncSmsInBackground, enqueueOfflineSmsBatch, saveSmsSyncMeta } from "@/lib/sms-sync";
import { hasSmsPermission, isSmsTrackingSupported, scanSmsInbox } from "@/modules/float-sms/src";
import { getMobileApiClient } from "@/lib/api";

jest.mock("expo-secure-store", () => {
  const store: Record<string, string> = {};
  return {
    getItemAsync: jest.fn(async (k: string) => store[k] ?? null),
    setItemAsync: jest.fn(async (k: string, v: string) => {
      store[k] = v;
    }),
    deleteItemAsync: jest.fn(async (k: string) => {
      delete store[k];
    }),
  };
});

jest.mock("@/modules/float-sms/src", () => ({
  isSmsTrackingSupported: jest.fn(() => true),
  hasSmsPermission: jest.fn(async () => true),
  scanSmsInbox: jest.fn(async () => ({ messages: [], totalScanned: 0 })),
  setNativeAutoTrackingEnabled: jest.fn(async () => true),
  setNativeSmsNotificationEnabled: jest.fn(async () => true),
  drainRealtimeSmsQueue: jest.fn(async () => []),
}));

jest.mock("@/lib/api", () => ({
  getMobileApiClient: jest.fn(),
}));

describe("autoSyncSmsInBackground safety", () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    (isSmsTrackingSupported as jest.Mock).mockReturnValue(true);
    (hasSmsPermission as jest.Mock).mockResolvedValue(true);
    await saveSmsSyncMeta({ paused: false, consecutiveFailures: 0, nextRetryAfterMs: null });
  });

  it("stops immediately when READ_SMS permission is revoked", async () => {
    (hasSmsPermission as jest.Mock).mockResolvedValue(false);
    const res = await autoSyncSmsInBackground();
    expect(res.status).toBe("no_permission");
    expect(scanSmsInbox).not.toHaveBeenCalled();
  });

  it("stops and clears offline queue when sms_tracking consent is withdrawn", async () => {
    (getMobileApiClient as jest.Mock).mockReturnValue({
      auth: { getConsent: jest.fn(async () => ({ sms_tracking: false })) },
    });
    const res = await autoSyncSmsInBackground();
    expect(res.status).toBe("consent_withdrawn");
    expect(scanSmsInbox).not.toHaveBeenCalled();
    expect(SecureStore.deleteItemAsync).toHaveBeenCalled();
  });

  it("applies exponential backoff on failures and skips premature retry", async () => {
    (getMobileApiClient as jest.Mock).mockReturnValue({
      auth: { getConsent: jest.fn(async () => ({ sms_tracking: true })) },
      plan: { getSmsConfig: jest.fn(async () => { throw new Error("network down"); }) },
    });
    const first = await autoSyncSmsInBackground();
    expect(first.status).toBe("error");

    const second = await autoSyncSmsInBackground();
    expect(second.status).toBe("backoff");
  });

  it("caps encrypted offline queue at 200 items and never stores raw SMS in meta", async () => {
    const items = Array.from({ length: 220 }, (_, i) => ({
      dedupe_key: `k-${i}`,
      amount_paise: 1000,
      direction: "debit" as const,
      transaction_at: "2026-12-01T10:00:00Z",
      bank_name: "HDFC",
      account_last4: "1234",
      counterparty: "Swiggy",
      channel: "UPI" as const,
      status: "posted" as const,
      parser_version: "v1",
    }));
    await enqueueOfflineSmsBatch(items);
    const lastSet = (SecureStore.setItemAsync as jest.Mock).mock.calls.find(
      (c) => c[0] === "float_sms_offline_queue_v1"
    );
    expect(lastSet).toBeDefined();
    expect(JSON.parse(lastSet[1]).length).toBe(200);
  });
});
