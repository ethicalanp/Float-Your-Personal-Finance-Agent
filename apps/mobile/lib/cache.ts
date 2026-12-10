import * as SecureStore from "expo-secure-store";
import { hapticError } from "@/lib/haptics";

const MEMORY_CACHE = new Map<string, unknown>();
const KNOWN_CACHE_KEYS = ["home_summary"] as const;

function storageKey(key: string): string {
  return `float_cache_${key}`;
}

/**
 * Store last-good financial summary in Android Keystore-backed encrypted SecureStore
 * (excluded from Android backup via android:allowBackup="false") + memory for instant render.
 */
export async function writeLastGood<T>(key: string, data: T): Promise<void> {
  MEMORY_CACHE.set(key, data);
  try {
    const raw = JSON.stringify({ ts: Date.now(), data });
    if (raw.length <= 1800) {
      await SecureStore.setItemAsync(storageKey(key), raw);
    }
  } catch {
    // Best-effort encrypted cache; ignore storage errors
  }
}

export async function readLastGood<T>(key: string): Promise<T | null> {
  if (MEMORY_CACHE.has(key)) {
    return MEMORY_CACHE.get(key) as T;
  }
  try {
    const raw = await SecureStore.getItemAsync(storageKey(key));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { data?: T };
    if (parsed && "data" in parsed && parsed.data !== undefined) {
      MEMORY_CACHE.set(key, parsed.data);
      return parsed.data;
    }
    return null;
  } catch {
    return null;
  }
}

export function clearMemoryCache(): void {
  MEMORY_CACHE.clear();
}

/** Clear all cached financial summaries from both memory and encrypted SecureStore. */
export async function clearLastGoodCache(): Promise<void> {
  MEMORY_CACHE.clear();
  await Promise.all(
    KNOWN_CACHE_KEYS.map((key) => SecureStore.deleteItemAsync(storageKey(key)).catch(() => undefined)),
  );
}

/**
 * Apply an optimistic UI state update immediately (<100ms), commit via async API call,
 * and roll back cleanly with haptic error feedback if the commit fails.
 */
export async function runOptimistic<T, R>(opts: {
  snapshot: T;
  apply: () => void;
  rollback: (prev: T) => void;
  commit: () => Promise<R>;
}): Promise<R> {
  opts.apply();
  try {
    return await opts.commit();
  } catch (err) {
    opts.rollback(opts.snapshot);
    hapticError();
    throw err;
  }
}
