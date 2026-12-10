import * as SecureStore from "expo-secure-store";
import { hapticError } from "@/lib/haptics";

const MEMORY_CACHE = new Map<string, unknown>();

/**
 * Store last-good non-sensitive UI summary for instant cold-start render.
 * Falls back to in-memory cache if SecureStore is unavailable or payload exceeds limits.
 */
export async function writeLastGood<T>(key: string, data: T): Promise<void> {
  MEMORY_CACHE.set(key, data);
  try {
    const raw = JSON.stringify({ ts: Date.now(), data });
    if (raw.length <= 1800) {
      await SecureStore.setItemAsync(`float_cache_${key}`, raw);
    }
  } catch {
    // Best-effort cache; ignore storage errors
  }
}

export async function readLastGood<T>(key: string): Promise<T | null> {
  if (MEMORY_CACHE.has(key)) {
    return MEMORY_CACHE.get(key) as T;
  }
  try {
    const raw = await SecureStore.getItemAsync(`float_cache_${key}`);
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
