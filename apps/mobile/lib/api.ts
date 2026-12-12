import * as SecureStore from "expo-secure-store";
import Constants from "expo-constants";
import { Platform } from "react-native";
import { FloatApiClient } from "@float/api-client";
import { resolveApiBaseUrl } from "./security";

const ACCESS_TOKEN_KEY = "float_access_token";
const REFRESH_TOKEN_KEY = "float_refresh_token";

export interface UpdateRequiredInfo {
  updateUrl: string;
  minSupportedVersion?: string;
  latestVersion?: string;
}

export interface ClientVersionConfig {
  min_supported_version: string;
  latest_version: string;
  update_url: string;
}

let refreshPromise: Promise<string | null> | null = null;
let sessionExpiredHandler: (() => void) | null = null;
let updateRequiredHandler: ((info: UpdateRequiredInfo) => void) | null = null;

export function setSessionExpiredHandler(fn: () => void): void {
  sessionExpiredHandler = fn;
}

export function setUpdateRequiredHandler(fn: (info: UpdateRequiredInfo) => void): void {
  updateRequiredHandler = fn;
}

export function getAppVersion(): string {
  return Constants.expoConfig?.version || "1.0.0";
}

export function isVersionBelow(current: string, minimum: string): boolean {
  const parse = (v: string) =>
    v
      .split(".")
      .slice(0, 3)
      .map((n) => Number.parseInt(n.replace(/\D.*$/, ""), 10) || 0);
  const a = parse(current);
  const b = parse(minimum);
  for (let i = 0; i < 3; i++) {
    if ((a[i] ?? 0) < (b[i] ?? 0)) return true;
    if ((a[i] ?? 0) > (b[i] ?? 0)) return false;
  }
  return false;
}

export async function fetchClientConfig(): Promise<ClientVersionConfig | null> {
  try {
    const res = await fetch(`${getApiBaseUrl()}/meta/client-config`, {
      headers: { "X-Float-App-Version": getAppVersion() },
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data && typeof data.min_supported_version === "string" && typeof data.update_url === "string") {
      return data as ClientVersionConfig;
    }
    return null;
  } catch {
    return null;
  }
}

export function getApiBaseUrl(): string {
  const isDev = typeof __DEV__ !== "undefined" ? __DEV__ : process.env.NODE_ENV !== "production";
  const isAndroid = Platform.OS === "android";
  return resolveApiBaseUrl(process.env.EXPO_PUBLIC_API_URL, isDev, isAndroid);
}

export async function saveTokens(accessToken: string, refreshToken?: string | null): Promise<void> {
  await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, accessToken);
  if (refreshToken) {
    await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, refreshToken);
  }
}

export async function getAccessToken(): Promise<string | null> {
  return SecureStore.getItemAsync(ACCESS_TOKEN_KEY);
}

export async function getRefreshToken(): Promise<string | null> {
  return SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
}

export async function clearTokens(): Promise<void> {
  await SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY);
  await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
}

async function rotateTokensOnce(baseUrl: string): Promise<string | null> {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    try {
      const rt = await getRefreshToken();
      if (!rt) return null;
      const res = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: rt }),
      });
      if (!res.ok) {
        await clearTokens();
        return null;
      }
      const data = await res.json();
      if (data?.access_token) {
        await saveTokens(data.access_token, data.refresh_token);
        return data.access_token as string;
      }
      return null;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

export async function mobileFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const method = (init?.method || "GET").toUpperCase();
  const isSafeGet = method === "GET";
  const maxRetries = isSafeGet ? 2 : 0;
  const baseUrl = getApiBaseUrl();

  const attachToken = async (reqInit?: RequestInit): Promise<RequestInit> => {
    const token = await getAccessToken();
    const headers = new Headers(reqInit?.headers || {});
    if (token && !headers.has("Authorization")) {
      headers.set("Authorization", `Bearer ${token}`);
    }
    if (!headers.has("X-Float-App-Version")) {
      headers.set("X-Float-App-Version", getAppVersion());
    }
    return { ...reqInit, headers };
  };

  let attempt = 0;
  while (true) {
    try {
      let prepared = await attachToken(init);
      let res = await fetch(input, prepared);

      if (res.status === 401 && !String(input).includes("/auth/refresh") && !String(input).includes("/auth/login")) {
        const newToken = await rotateTokensOnce(baseUrl);
        if (newToken) {
          const retryHeaders = new Headers(init?.headers || {});
          retryHeaders.set("Authorization", `Bearer ${newToken}`);
          res = await fetch(input, { ...init, headers: retryHeaders });
        } else {
          sessionExpiredHandler?.();
        }
      }

      if (res.status === 426) {
        const clone = res.clone();
        const body = await clone.json().catch(() => null);
        const cfg = await fetchClientConfig();
        updateRequiredHandler?.({
          updateUrl: body?.error?.update_url || cfg?.update_url || "https://float.money/download",
          minSupportedVersion: cfg?.min_supported_version,
          latestVersion: cfg?.latest_version,
        });
      }

      if (isSafeGet && [502, 503, 504].includes(res.status) && attempt < maxRetries) {
        attempt++;
        const backoff = Math.min(150 * Math.pow(2, attempt), 1200);
        await new Promise((r) => setTimeout(r, backoff));
        continue;
      }
      return res;
    } catch (err) {
      if (isSafeGet && attempt < maxRetries) {
        attempt++;
        const backoff = Math.min(150 * Math.pow(2, attempt), 1200);
        await new Promise((r) => setTimeout(r, backoff));
        continue;
      }
      throw err;
    }
  }
}

let clientSingleton: FloatApiClient | null = null;

export function getMobileApiClient(): FloatApiClient {
  if (!clientSingleton) {
    clientSingleton = new FloatApiClient({
      baseUrl: getApiBaseUrl(),
      fetch: mobileFetch,
    });
  }
  return clientSingleton;
}
