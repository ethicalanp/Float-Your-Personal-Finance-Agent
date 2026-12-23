import * as SecureStore from "expo-secure-store";
import { formatINR } from "./format";

export const DAILY_SPEND_NOTIF_PREF_KEY = "float_daily_spend_notif_enabled";
export const DAILY_SPEND_NOTIF_ID_KEY = "float_daily_spend_notif_id";
export const DAILY_SPEND_NOTIF_HOUR = 21; // 9:00 PM local time
export const DAILY_SPEND_NOTIF_MINUTE = 0;

export interface SpendTransactionLike {
  amount?: number | string | null;
  amount_paise?: number | null;
  direction?: string | null;
  transaction_type?: string | null;
  occurred_at?: string | null;
  transaction_date?: string | null;
  created_at?: string | null;
}

function getLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Deterministically sum today's debit/expense transactions in paise.
 */
export function computeTodaySpendPaise(
  transactions: SpendTransactionLike[],
  now: Date = new Date()
): number {
  const todayKey = getLocalDateKey(now);
  let totalPaise = 0;

  for (const tx of transactions) {
    const rawDate = tx.occurred_at ?? tx.transaction_date ?? tx.created_at;
    if (!rawDate) continue;
    const parsed = new Date(rawDate);
    if (Number.isNaN(parsed.getTime())) continue;
    if (getLocalDateKey(parsed) !== todayKey) continue;

    const dir = (tx.direction ?? tx.transaction_type ?? "").toLowerCase();
    const isDebit = dir === "debit" || dir === "expense" || dir === "outflow";

    if (typeof tx.amount_paise === "number") {
      if (isDebit || tx.amount_paise < 0) {
        totalPaise += Math.abs(Math.round(tx.amount_paise));
      }
      continue;
    }

    const numeric = Number(tx.amount ?? 0);
    if (!Number.isFinite(numeric) || numeric === 0) continue;
    if (isDebit || numeric < 0) {
      totalPaise += Math.round(Math.abs(numeric) * 100);
    }
  }

  return totalPaise;
}

export function formatDailySpendMessage(totalSpendPaise: number): string {
  if (totalSpendPaise <= 0) {
    return "You spent ₹0 today. Nice job staying on track.";
  }
  const rupees = totalSpendPaise / 100;
  return `You spent ${formatINR(rupees)} today`;
}

export async function getDailySpendNotifEnabled(): Promise<boolean> {
  try {
    const val = await SecureStore.getItemAsync(DAILY_SPEND_NOTIF_PREF_KEY);
    return val === "1";
  } catch {
    return false;
  }
}

export async function setDailySpendNotifEnabled(enabled: boolean): Promise<void> {
  try {
    await SecureStore.setItemAsync(DAILY_SPEND_NOTIF_PREF_KEY, enabled ? "1" : "0");
  } catch {
    // Ignore storage failures
  }
  if (!enabled) {
    await cancelNightlySpendNotification();
  }
}

export async function cancelNightlySpendNotification(): Promise<void> {
  try {
    const Notifications = await import("expo-notifications");
    const existingId = await SecureStore.getItemAsync(DAILY_SPEND_NOTIF_ID_KEY);
    if (existingId) {
      await Notifications.cancelScheduledNotificationAsync(existingId);
      await SecureStore.deleteItemAsync(DAILY_SPEND_NOTIF_ID_KEY);
    }
  } catch {
    // Ignore if notifications module or storage is unavailable
  }
}

/**
 * Schedule or refresh the 9:00 PM nightly spend summary notification.
 */
export async function scheduleNightlySpendNotification(
  totalSpendPaise: number
): Promise<boolean> {
  const enabled = await getDailySpendNotifEnabled();
  if (!enabled) return false;

  try {
    const Notifications = await import("expo-notifications");
    const perm = await Notifications.getPermissionsAsync();
    let status = perm.status;
    if (status !== "granted") {
      const req = await Notifications.requestPermissionsAsync();
      status = req.status;
    }
    if (status !== "granted") return false;

    await cancelNightlySpendNotification();

    const body = formatDailySpendMessage(totalSpendPaise);
    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title: "Float Daily Spend",
        body,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour: DAILY_SPEND_NOTIF_HOUR,
        minute: DAILY_SPEND_NOTIF_MINUTE,
      },
    });
    await SecureStore.setItemAsync(DAILY_SPEND_NOTIF_ID_KEY, id);
    return true;
  } catch {
    return false;
  }
}
