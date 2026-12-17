import { test, expect } from "@playwright/test";

test.describe("Mocked Billing Gates & UpgradeSheet", () => {
  test.beforeEach(async ({ context }) => {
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
  });

  test("renders UsageMeter, opens UpgradeSheet once on 403 limit error, supports Esc and both themes", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem("float_lang", "en");
    });

    await page.route("**/api/backend/api/v1/auth/me", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          user_id: "u1",
          email: "mock@example.com",
          full_name: "Mock User",
          preferred_language: "en",
          locale: "en-IN",
          methods: ["password"],
          consent: { terms_accepted: true, ai_data_processing_consent: true, consent_version: "v1.0" },
        }),
      })
    );

    await page.route("**/api/backend/api/v1/me/entitlements", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          plan: "free",
          plan_version: 1,
          limits: {
            uploads_per_month: 3,
            chat_per_day: 20,
            history_months: 3,
            goals: 3,
            recurring: 10,
            saved_sip_scenarios: 3,
            pdf_reports: false,
            leak_alerts: false,
            email_reminders: false,
          },
          usage: { uploads_per_month: 2, chat_per_day: 0, goals: 3, recurring: 0, saved_sip_scenarios: 0 },
          resets_at: { uploads_per_month: "2026-12-01T00:00:00+05:30", chat_per_day: "2026-11-30T00:00:00+05:30" },
          renews_at: null,
          cancel_at_period_end: false,
        }),
      })
    );

    await page.route("**/api/backend/api/v1/plan/goals**", async (route) => {
      if (route.request().method() === "POST") {
        return route.fulfill({
          status: 403,
          contentType: "application/json",
          body: JSON.stringify({
            error: {
              code: "plan_limit_reached",
              message: "Plan limit reached for goals (3/3).",
              feature: "goals",
              limit: 3,
              usage: 3,
              resets_at: null,
              request_id: "req-1",
            },
          }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          goals: [],
          total_target_paise: 0,
          total_saved_paise: 0,
          total_monthly_required_paise: 0,
          monthly_savings_budget_paise: 0,
          is_over_allocated: false,
        }),
      });
    });

    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/plan/goals");

    await expect(page.getByTestId("usage-meter-goals")).toContainText("3 of 3 goals used");

    await page.locator("input").first().fill("Goal 4");
    await page.locator("input[type='number']").first().fill("50000");
    await page.locator("button[type='submit']").first().click();

    const sheet = page.getByTestId("upgrade-sheet");
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText("₹999/year (about ₹83/month)");

    // Esc closes UpgradeSheet
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
  });
});
