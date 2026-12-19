import { test, expect } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";

const MOCK_SHA256 = "a".repeat(64);
const SCREENSHOT_DIR = path.resolve(process.cwd(), "..", "..", "docs", "testing", "screenshots");

async function mockAuthenticatedApis(page: import("@playwright/test").Page) {
  const mockMe = {
    user_id: "u-1",
    full_name: "Priya Nair",
    email: "user@example.com",
    phone_number: null,
    preferred_language: "en",
    locale: "en-IN",
    notification_preferences: { security_alerts: true, recurring_reminders: true, product_updates: false },
    methods: ["password"],
    consent: { terms_accepted: true, ai_data_processing_consent: true, consent_version: "v1.0" },
    deletion_requested_at: null,
    deletion_scheduled_for: null,
    created_at: "2026-11-20T00:00:00Z",
  };

  await page.route("**/api/me", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(mockMe) })
  );
  await page.route("**/api/auth/me*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true, user_id: "u-1", consent: mockMe.consent }),
    })
  );
  await page.route("**/api/auth/capabilities", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ google: false, phone: false, email: true }),
    })
  );
  await page.route("**/api/auth/methods", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ has_password: true, methods: [] }),
    })
  );
  await page.route("**/api/auth/sessions", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ sessions: [] }) })
  );
  await page.route("**/api/backend/**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "[]" })
  );
}

test.describe("Android APK Download, Runtime SHA-256, Settings & Post-Login Modal", () => {
  test("Landing page wires /download/float-latest.apk, shows runtime sha256, and /download renders release info", async ({
    page,
  }) => {
    await page.route("**/download/float-latest.apk.sha256", (route) =>
      route.fulfill({ status: 200, contentType: "text/plain", body: `${MOCK_SHA256}  float-latest.apk\n` })
    );

    await page.goto("/");
    const section = page.locator('[data-testid="landing-download-section"]');
    await expect(section).toBeVisible();
    await expect(section).toContainText("For better experience and Protection use our mobile app");
    await expect(section).toContainText("Beta - install only from this page");
    await expect(section).toContainText("SMS access is optional");

    const downloadLink = page.locator('[data-testid="landing-apk-download-link"]');
    await expect(downloadLink).toHaveAttribute("href", "/download/float-latest.apk");
    await expect(downloadLink).toHaveAttribute("rel", "noopener");

    const verifyDetails = page.locator('[data-testid="landing-apk-verify"]');
    await expect(verifyDetails).toBeVisible();
    await verifyDetails.locator("summary").click();
    await expect(page.locator('[data-testid="landing-apk-verify-value"]')).toHaveText(MOCK_SHA256);

    await page.goto("/download");
    await expect(page.locator("h1")).toContainText("Get Float on Your Phone");
    await expect(page.locator('[data-testid="android-download-button"]')).toHaveAttribute(
      "href",
      "/download/float-latest.apk"
    );
    await expect(page.locator("main")).toContainText("Release Notes");
  });

  test("Landing page hides Verify download silently when sha256 file is missing (404)", async ({ page }) => {
    await page.route("**/download/float-latest.apk.sha256", (route) =>
      route.fulfill({ status: 404, contentType: "text/plain", body: "Not Found" })
    );

    await page.goto("/");
    const section = page.locator('[data-testid="landing-download-section"]');
    await expect(section).toBeVisible();
    await expect(page.locator('[data-testid="landing-apk-download-link"]')).toHaveAttribute(
      "href",
      "/download/float-latest.apk"
    );
    await expect(page.locator('[data-testid="landing-apk-verify"]')).toHaveCount(0);
  });

  test("Post-login popup & Settings page show working APK links and dismiss via Maybe later", async ({
    page,
    context,
  }) => {
    await context.addCookies([
      {
        name: "float_token",
        value: "mock_e2e_jwt_token",
        domain: "127.0.0.1",
        path: "/",
        httpOnly: true,
        sameSite: "Lax",
      },
    ]);
    await mockAuthenticatedApis(page);
    await page.route("**/download/float-latest.apk.sha256", (route) =>
      route.fulfill({ status: 200, contentType: "text/plain", body: `${MOCK_SHA256}  float-latest.apk\n` })
    );

    await page.goto("/profile");
    await expect(page.locator('[data-testid="get-app-prompt"]')).toHaveCount(0);

    await page.click('[data-testid="open-profile-settings-link"]');
    await page.waitForURL("**/profile/settings");

    // Floating non-blocking popup with working Download link
    const modal = page.locator('[data-testid="get-app-prompt"]');
    await expect(modal).toBeVisible();
    await expect(modal).toHaveAttribute("role", "dialog");
    await expect(modal).toHaveAttribute("aria-modal", "true");
    await expect(modal).toContainText("For better experience and Protection use our mobile app");
    await expect(page.locator('[data-testid="get-app-download-link"]')).toHaveAttribute(
      "href",
      "/download/float-latest.apk"
    );

    await page.click('[data-testid="get-app-maybe-later"]');
    await expect(modal).toHaveCount(0);

    // Settings "Get the Android app" card
    const settingsCard = page.locator('[data-testid="settings-android-app-card"]');
    await expect(settingsCard).toBeVisible();
    await expect(page.locator('[data-testid="settings-apk-download-link"]')).toHaveAttribute(
      "href",
      "/download/float-latest.apk"
    );
    const settingsVerify = page.locator('[data-testid="settings-apk-verify"]');
    await expect(settingsVerify).toBeVisible();
    await settingsVerify.locator("summary").click();
    await expect(page.locator('[data-testid="settings-apk-verify-value"]')).toHaveText(MOCK_SHA256);

    // Navigating again should not re-open the modal for the same version
    await page.goto("/protect");
    await expect(page.locator('[data-testid="get-app-prompt"]')).toHaveCount(0);
  });

  test("Capture light/dark mobile & desktop screenshots of landing, popup, and settings", async ({
    page,
    context,
  }) => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    await context.addCookies([
      {
        name: "float_token",
        value: "mock_e2e_jwt_token",
        domain: "127.0.0.1",
        path: "/",
        httpOnly: true,
        sameSite: "Lax",
      },
    ]);
    await mockAuthenticatedApis(page);
    await page.route("**/download/float-latest.apk.sha256", (route) =>
      route.fulfill({ status: 200, contentType: "text/plain", body: `${MOCK_SHA256}  float-latest.apk\n` })
    );

    const configs = [
      { theme: "light", width: 390, height: 844, label: "mobile-390" },
      { theme: "light", width: 1280, height: 800, label: "desktop-1280" },
      { theme: "dark", width: 390, height: 844, label: "mobile-390" },
      { theme: "dark", width: 1280, height: 800, label: "desktop-1280" },
    ] as const;

    for (const cfg of configs) {
      await page.setViewportSize({ width: cfg.width, height: cfg.height });
      await page.goto("/");
      await page.evaluate((t) => {
        localStorage.clear();
        sessionStorage.clear();
        localStorage.setItem("theme", t);
        document.documentElement.classList.toggle("dark", t === "dark");
      }, cfg.theme);
      await page.reload();
      await page.locator('[data-testid="landing-download-section"]').scrollIntoViewIfNeeded();
      await page.locator('[data-testid="landing-download-section"]').screenshot({
        path: path.join(SCREENSHOT_DIR, `apk-landing-${cfg.theme}-${cfg.label}.png`),
      });

      await page.goto("/profile");
      await page.evaluate((t) => {
        document.documentElement.classList.toggle("dark", t === "dark");
      }, cfg.theme);
      await page.click('[data-testid="open-profile-settings-link"]');
      await page.waitForURL("**/profile/settings");
      await expect(page.locator('[data-testid="get-app-prompt"]')).toBeVisible();
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `apk-popup-${cfg.theme}-${cfg.label}.png`),
      });

      await page.click('[data-testid="get-app-maybe-later"]');
      await page.locator('[data-testid="settings-android-app-card"]').scrollIntoViewIfNeeded();
      await page.locator('[data-testid="settings-android-app-card"]').screenshot({
        path: path.join(SCREENSHOT_DIR, `apk-settings-${cfg.theme}-${cfg.label}.png`),
      });
    }
  });
});
