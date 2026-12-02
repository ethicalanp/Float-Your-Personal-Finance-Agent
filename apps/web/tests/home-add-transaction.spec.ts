import { test, expect } from "@playwright/test";

test.describe("Web Add Cash Transaction Dialog & Rules", () => {
  test("open Add cash dialog, create expense, undo, and recategorize with merchant rule", async ({ page, context }) => {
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
    await page.addInitScript(() => {
      localStorage.setItem("float_lang", "en");
    });
    await page.route("**/api/backend/api/v1/auth/me", async (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ id: "u1", email: "user@example.com", full_name: "Test User", onboarding_completed: true }),
      })
    );
    await page.route("**/api/auth/me", async (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ id: "u1", email: "user@example.com", full_name: "Test User", onboarding_completed: true }),
      })
    );
    const transactions = [
      {
        id: "tx-stmt-1",
        account_id: "acc-1",
        date: "2026-12-01T10:00:00Z",
        amount: 320,
        transaction_type: "debit",
        category: "Other",
        bucket: "wants",
        description: "Kaveri Mart",
        source: "csv_upload",
      },
    ];
    let createdCounter = 0;

    await page.route("**/api/backend/api/v1/**", async (route) => {
      const req = route.request();
      const url = req.url();
      const method = req.method();

      if (url.includes("/plan/accounts")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([{ id: "acc-1", name: "Cash Wallet", account_type: "savings", reported_balance: 5000 }]),
        });
      }
      if (url.includes("/plan/categories") && method === "GET") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            categories: [
              { id: null, name: "Groceries", bucket: "needs", is_custom: false, is_archived: false },
              { id: null, name: "Dining", bucket: "wants", is_custom: false, is_archived: false },
              { id: null, name: "Salary", bucket: "income", is_custom: false, is_archived: false },
            ],
            recent: ["Groceries"],
          }),
        });
      }
      if (url.includes("/plan/cash-flow")) {
        const outflow = transactions.reduce((s, t) => s + t.amount, 0);
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            total_inflow: 50000,
            total_outflow: outflow,
            net_savings: 50000 - outflow,
            savings_rate: 98,
            top_categories: [{ category: "Groceries", total_amount: outflow, percentage: 100 }],
            monthly_series: [{ month: "2026-12", inflow: 50000, outflow, net: 50000 - outflow }],
          }),
        });
      }
      if (url.includes("/plan/health-score")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            overall_score: 78,
            band: "steady",
            formula_version: "v1.0.0",
            components: [],
            float_path: [],
          }),
        });
      }
      if (url.includes("/plan/transactions") && method === "GET") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(transactions),
        });
      }
      if (url.includes("/plan/transactions") && method === "POST") {
        const body = req.postDataJSON();
        createdCounter += 1;
        const row = {
          id: `tx-manual-${createdCounter}`,
          account_id: body.account_id,
          date: body.transaction_date || "2026-12-01T12:00:00Z",
          amount: body.amount,
          transaction_type: body.transaction_type,
          category: body.category || "Groceries",
          bucket: "needs",
          description: body.description,
          channel: body.payment_mode,
          source: "manual",
        };
        transactions.unshift(row);
        return route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify(row) });
      }
      if (url.includes("/plan/transactions/") && method === "DELETE") {
        const id = url.split("/").pop();
        const idx = transactions.findIndex((t) => t.id === id);
        if (idx >= 0) transactions.splice(idx, 1);
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ deleted: true, id }) });
      }
      if (url.includes("/plan/transactions/") && method === "PATCH") {
        const id = url.split("/").pop();
        const body = req.postDataJSON();
        const target = transactions.find((t) => t.id === id);
        if (target && body.category) target.category = body.category;
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(target) });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({}) });
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/home");

    await page.getByRole("button", { name: "Add Cash Entry" }).click();
    const dialog = page.getByRole("dialog", { name: /Add Transaction/i });
    await expect(dialog).toBeVisible();

    await dialog.getByLabel(/Amount/i).fill("450");
    await dialog.getByRole("button", { name: /Groceries/i }).first().click();
    await dialog.getByLabel(/Note or Merchant/i).fill("Fresh veggies");
    await dialog.getByRole("button", { name: /^Save$/i }).click();

    await expect(page.getByText(/Fresh veggies/i)).toBeVisible();
    const undoBtn = page.getByRole("button", { name: "Undo" });
    await expect(undoBtn).toBeVisible();
    await undoBtn.click();
    await expect(page.getByText(/Fresh veggies/i)).toHaveCount(0);

    // Re-categorize statement row with merchant rule
    const recatBtn = page.getByRole("button", { name: /Re-categorize Kaveri Mart/i });
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await recatBtn.click();
    const recatDialog = page.getByRole("dialog", { name: /Re-categorize Transaction/i });
    await recatDialog.getByLabel(/Category/i).selectOption("Groceries");
    await recatDialog.getByLabel(/Always for this merchant/i).check();
    await recatDialog.getByRole("button", { name: "Apply" }).click();
    await expect(page.getByText(/Groceries/i).first()).toBeVisible();
  });
});
