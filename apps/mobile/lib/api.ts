import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { FloatApiClient } from "@float/api-client";
import { resolveApiBaseUrl } from "./security";

const ACCESS_TOKEN_KEY = "float_access_token";
const REFRESH_TOKEN_KEY = "float_refresh_token";

let refreshPromise: Promise<string | null> | null = null;
let sessionExpiredHandler: (() => void) | null = null;

export function setSessionExpiredHandler(fn: () => void): void {
  sessionExpiredHandler = fn;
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
