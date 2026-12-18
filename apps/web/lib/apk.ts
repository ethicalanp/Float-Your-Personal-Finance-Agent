export const DEFAULT_APK_URL = "/download/float-latest.apk";
export const DEFAULT_APK_SHA256_URL = "/download/float-latest.apk.sha256";

export interface ApkReleaseInfo {
  url: string;
  sha256Url: string;
  version: string;
  sha256: string;
  sizeMb: string;
  isAvailable: boolean;
}

export function getApkReleaseInfo(): ApkReleaseInfo {
  const envUrl = (process.env.NEXT_PUBLIC_APK_URL ?? "").trim();
  const url = envUrl || DEFAULT_APK_URL;
  const sha256Url = url.endsWith(".apk") ? `${url}.sha256` : DEFAULT_APK_SHA256_URL;
  const version = (process.env.NEXT_PUBLIC_APK_VERSION ?? "").trim() || "1.0.0";
  const sha256 = (process.env.NEXT_PUBLIC_APK_SHA256 ?? "").trim();
  const sizeMb = (process.env.NEXT_PUBLIC_APK_SIZE_MB ?? "").trim();

  return {
    url,
    sha256Url,
    version,
    sha256,
    sizeMb,
    isAvailable: Boolean(url),
  };
}

export function parseSha256Text(raw: string): string | null {
  const match = raw.trim().match(/^([a-fA-F0-9]{64})\b/);
  return match ? match[1].toLowerCase() : null;
}

export function isIosUserAgent(userAgent?: string): boolean {
  const ua = userAgent ?? (typeof navigator !== "undefined" ? navigator.userAgent : "");
  return /iPad|iPhone|iPod/i.test(ua);
}
