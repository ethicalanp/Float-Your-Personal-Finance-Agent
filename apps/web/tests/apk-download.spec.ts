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
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(mockMe),
      })
    );
    await page.route("**/api/auth/me*", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          user_id: "u-1",
          consent: mockMe.consent,
        }),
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
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ sessions: [] }),
      })
    );
    await page.route("**/api/backend/**", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: "[]" })
    );

    await page.goto("/profile");
    await expect(page.locator('[data-testid="get-app-prompt"]')).toHaveCount(0);

    // Client-side navigation to another authenticated route triggers the modal once
    await page.click('[data-testid="open-profile-settings-link"]');
    await page.waitForURL("**/profile/settings");
    const modal = page.locator('[data-testid="get-app-prompt"]');
    await expect(modal).toBeVisible();
    await expect(modal).toHaveAttribute("role", "dialog");
    await expect(modal).toHaveAttribute("aria-modal", "true");
    await expect(modal).toContainText("For better experience and protection, use our mobile app");

    await page.click('[data-testid="get-app-maybe-later"]');
    await expect(modal).toHaveCount(0);

    // Navigating again should not re-open the modal for the same version
    await page.goto("/protect");
    await expect(page.locator('[data-testid="get-app-prompt"]')).toHaveCount(0);
  });
});
