import { test, expect } from "@playwright/test";
import { createUniqueUserAndContext, runBasicA11yAndThemeCheck } from "./pages";

test.describe("Fullstack Billing & Entitlements Upgrade Flow", () => {
  test("hit upload limit -> UpgradeSheet -> fake checkout -> premium active -> upload works", async ({
    browser,
    baseURL,
  }) => {
    const url = baseURL || "http://127.0.0.1:3010";
    const { context, page } = await createUniqueUserAndContext(browser, url, "billing");

    try {
      await page.goto("/home");
      await expect(page.getByTestId("usage-meter-uploads_per_month")).toContainText("0 of 3 uploads this month used");

      const fileInput = page.locator("input[type='file']").first();
      for (let i = 1; i <= 3; i++) {
        await fileInput.setInputFiles({
          name: `stmt_${i}.csv`,
          mimeType: "text/csv",
          buffer: Buffer.from(`date,amount,description,type\n2026-11-0${i},${100 + i},Coffee ${i},debit\n`),
        });
        await expect(page.locator("main")).toContainText(/imported successfully/i);
      }

      await expect(page.getByTestId("usage-meter-uploads_per_month")).toContainText("3 of 3 uploads this month used");

      // 4th upload hits 403 plan_limit_reached and opens UpgradeSheet
      await fileInput.setInputFiles({
        name: "stmt_4.csv",
        mimeType: "text/csv",
        buffer: Buffer.from("date,amount,description,type\n2026-11-05,250,Blocked Coffee,debit\n"),
      });

      const sheet = page.getByTestId("upgrade-sheet");
      await expect(sheet).toBeVisible();
      await expect(sheet).toContainText("₹999/year (about ₹83/month)");

      await page.getByTestId("upgrade-pay-button").click();
      await expect(sheet).toBeHidden({ timeout: 10000 });

      await expect(page.getByTestId("usage-meter-uploads_per_month")).toContainText("3 of 30 uploads this month used");

      // Retry 4th upload now succeeds!
      await fileInput.setInputFiles({
        name: "stmt_4_ok.csv",
        mimeType: "text/csv",
        buffer: Buffer.from("date,amount,description,type\n2026-11-05,250,Premium Coffee,debit\n"),
      });
      await expect(page.locator("main")).toContainText(/imported successfully/i);

      // Verify /profile/settings shows Subscription section + invoice
      await page.goto("/profile/settings");
      await expect(page.getByTestId("subscription-settings-section")).toContainText(/Premium/i);
      await expect(page.getByTestId("subscription-settings-section")).toContainText(/FLT-/);

      await runBasicA11yAndThemeCheck(page, "/profile/settings");
    } finally {
      await context.close();
    }
  });
});
