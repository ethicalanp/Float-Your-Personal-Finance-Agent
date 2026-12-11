export interface ApkReleaseInfo {
  url: string;
  version: string;
  sha256: string;
  sizeMb: string;
  isAvailable: boolean;
}

export function getApkReleaseInfo(): ApkReleaseInfo {
  const url = (process.env.NEXT_PUBLIC_APK_URL ?? "").trim();
  const version = (process.env.NEXT_PUBLIC_APK_VERSION ?? "").trim() || "0.1.0";
  const sha256 = (process.env.NEXT_PUBLIC_APK_SHA256 ?? "").trim();
  const sizeMb = (process.env.NEXT_PUBLIC_APK_SIZE_MB ?? "").trim();

  return {
    url,
    version,
    sha256,
    sizeMb,
    isAvailable: Boolean(url),
  };
}

export function isIosUserAgent(userAgent?: string): boolean {
  const ua = userAgent ?? (typeof navigator !== "undefined" ? navigator.userAgent : "");
  return /iPad|iPhone|iPod/i.test(ua);
}
