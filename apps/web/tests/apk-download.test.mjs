import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const WEB_ROOT = process.cwd();
const REPO_ROOT = path.resolve(WEB_ROOT, "..", "..");

test("lib/apk.ts - defaults to same-origin /download/float-latest.apk with optional NEXT_PUBLIC_APK_* overrides", () => {
  const apkLibSrc = fs.readFileSync(path.join(WEB_ROOT, "lib", "apk.ts"), "utf-8");

  assert.ok(apkLibSrc.includes('DEFAULT_APK_URL = "/download/float-latest.apk"'), "Must default to /download/float-latest.apk");
  assert.ok(apkLibSrc.includes('DEFAULT_APK_SHA256_URL = "/download/float-latest.apk.sha256"'), "Must default sha256 URL");
  assert.ok(apkLibSrc.includes("parseSha256Text"), "Must export SHA-256 parser helper");

  for (const envKey of [
    "NEXT_PUBLIC_APK_URL",
    "NEXT_PUBLIC_APK_VERSION",
    "NEXT_PUBLIC_APK_SHA256",
    "NEXT_PUBLIC_APK_SIZE_MB",
  ]) {
    assert.ok(apkLibSrc.includes(envKey), `lib/apk.ts must support optional ${envKey} override`);
  }
});

test("GetAppPrompt modal - working download link, floating non-blocking dialog, focus trap, iOS, no tracking", () => {
  const src = fs.readFileSync(path.join(WEB_ROOT, "components", "GetAppPrompt.tsx"), "utf-8");

  assert.ok(src.includes('role="dialog"'), "Modal must use role=dialog");
  assert.ok(src.includes('aria-modal="true"'), "Modal must set aria-modal=true");
  assert.ok(src.includes('e.key === "Escape"'), "Esc must close the modal");
  assert.ok(src.includes('e.key === "Tab"'), "Focus trap must handle Tab navigation");
  assert.ok(src.includes("float_apk_prompt_seen_v_"), "Must track once per device per version");
  assert.ok(src.includes("inMemorySeenRef"), "Must work when localStorage is unavailable");
  assert.ok(src.includes("try {"), "localStorage must be wrapped in try/catch");
  assert.ok(src.includes("!isIos && apk.isAvailable"), "Must hide download link on iOS");
  assert.ok(src.includes('rel="noopener"'), "Download link must include rel=noopener");
  assert.ok(src.includes("t.iosOnlyNote"), "Must show iOS note on iOS");
  assert.ok(src.includes("t.maybeLater"), "Must include Maybe later button");
  assert.ok(!src.includes("gtag") && !src.includes("posthog") && !src.includes("mixpanel"), "Must have no tracking");
});

test("Landing DownloadSection, /download page, and Settings page - consistent download link, runtime sha256, 3 steps", () => {
  const landingSrc = fs.readFileSync(path.join(WEB_ROOT, "components", "DownloadSection.tsx"), "utf-8");
  const pageSrc = fs.readFileSync(path.join(WEB_ROOT, "app", "download", "page.tsx"), "utf-8");
  const settingsSrc = fs.readFileSync(path.join(WEB_ROOT, "app", "profile", "settings", "page.tsx"), "utf-8");
  const homePageSrc = fs.readFileSync(path.join(WEB_ROOT, "app", "page.tsx"), "utf-8");
  const checksumSrc = fs.readFileSync(path.join(WEB_ROOT, "components", "ApkChecksumDetails.tsx"), "utf-8");

  assert.ok(homePageSrc.includes("DownloadSection"), "Landing page must mount DownloadSection");
  assert.ok(landingSrc.includes("t.leadMessage"), "Landing section must show lead message");
  assert.ok(landingSrc.includes("t.betaNote"), "Landing section must show beta note");
  assert.ok(landingSrc.includes("t.smsOptionalNote"), "Landing section must show optional SMS note");
  assert.ok(landingSrc.includes("ApkChecksumDetails"), "Landing section must render runtime SHA-256 details");
  assert.ok(landingSrc.includes('rel="noopener"'), "Landing link must include rel=noopener");
  assert.ok(landingSrc.includes("t.installStep1") && landingSrc.includes("t.installStep3"), "Landing section must show 3 install steps");

  assert.ok(pageSrc.includes("t.releaseNotesTitle") && pageSrc.includes("t.releaseNotesPlaceholder"), "/download must include release notes");
  assert.ok(pageSrc.includes("ApkChecksumDetails"), "/download must render runtime SHA-256 details");

  assert.ok(settingsSrc.includes("settings-android-app-card"), "Settings page must include Get the Android app card");
  assert.ok(settingsSrc.includes("settings-apk-download-link"), "Settings page must include APK download link");
  assert.ok(settingsSrc.includes("ApkChecksumDetails"), "Settings page must render runtime SHA-256 details");

  assert.ok(checksumSrc.includes("<details") && checksumSrc.includes("if (!sha256) return null;"), "ApkChecksumDetails must collapse and hide silently on failure");
});

test("i18n appDownload dictionary - en, ml, manglish parity with required copy", () => {
  const i18nSrc = fs.readFileSync(path.join(WEB_ROOT, "lib", "i18n.ts"), "utf-8");
  assert.ok(
    i18nSrc.includes("For better experience and Protection use our mobile app"),
    "English leadMessage must match required copy"
  );
  assert.ok(
    i18nSrc.includes("Beta - install only from this page"),
    "English betaNote must match required copy"
  );
  assert.ok(i18nSrc.includes("Android only for now"), "English iosOnlyNote must match required copy");
  assert.ok(i18nSrc.includes("Verify download"), "English verifyDownload must match required copy");
  assert.ok(i18nSrc.includes("Get the Android app"), "English settingsCardTitle must match required copy");
  assert.ok(i18nSrc.includes("Maybe later"), "English maybeLater must match required copy");
  const matches = i18nSrc.match(/appDownload:\s*\{/g) ?? [];
  assert.equal(matches.length, 3, "appDownload must exist in en, ml, and manglish");
});

test("Caddyfile & publish-apk.sh - /download/* static route and checksum verification", () => {
  const caddySrc = fs.readFileSync(path.join(REPO_ROOT, "deploy", "Caddyfile"), "utf-8");
  const publishSrc = fs.readFileSync(path.join(REPO_ROOT, "scripts", "server", "publish-apk.sh"), "utf-8");

  assert.ok(caddySrc.includes("handle_path /download/*"), "Caddyfile must route /download/*");
  assert.ok(caddySrc.includes("root * /srv/downloads"), "Caddyfile must serve from /srv/downloads");
  assert.ok(
    caddySrc.includes("application/vnd.android.package-archive"),
    "Caddyfile must set APK Content-Type"
  );
  assert.ok(caddySrc.includes("Content-Disposition"), "Caddyfile must set Content-Disposition attachment");
  assert.ok(!/\bfile_server\s+browse\b/.test(caddySrc), "Caddyfile must not enable directory listing");
  assert.ok(publishSrc.includes("sha256sum"), "publish-apk.sh must verify SHA-256 checksum");
});
