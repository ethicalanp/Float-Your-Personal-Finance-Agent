import { test, expect } from "@playwright/test";

test.describe("Android APK Download & Post-Login Modal", () => {
  test("Landing page shows Download now section and /download renders release info", async ({ page }) => {
    await page.goto("/");
    const section = page.locator('[data-testid="landing-download-section"]');
    await expect(section).toBeVisible();
    await expect(section).toContainText("For better experience and protection, use our mobile app");

    await page.goto("/download");
    await expect(page.locator("h1")).toContainText("Get Float on Your Phone");
    await expect(page.locator("main")).toContainText("Release Notes");
  });

  test("Post-login modal appears once on authenticated navigation and dismisses via Maybe later", async ({
    page,
  }) => {
    await page.route("**/api/me", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ user_id: "u-1", email: "user@example.com", consent: { privacy: true } }),
      })
    );
    await page.route("**/api/auth/me*", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, user_id: "u-1", consent: { privacy: true } }),
      })
    );
    await page.route("**/api/backend/**", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: "[]" })
    );

    await page.goto("/profile");
    await expect(page.locator('[data-testid="get-app-prompt"]')).toHaveCount(0);

    await page.goto("/home");
    const modal = page.locator('[data-testid="get-app-prompt"]');
    await expect(modal).toBeVisible();
    await expect(modal).toHaveAttribute("role", "dialog");
    await expect(modal).toHaveAttribute("aria-modal", "true");
    await expect(modal).toContainText("For better experience and protection, use our mobile app");

    await page.click('[data-testid="get-app-maybe-later"]');
    await expect(modal).toHaveCount(0);

    // Reloading or navigating again should not re-open the modal for the same version
    await page.goto("/protect");
    await expect(page.locator('[data-testid="get-app-prompt"]')).toHaveCount(0);
  });
});
