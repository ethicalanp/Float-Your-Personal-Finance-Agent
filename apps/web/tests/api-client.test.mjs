import test from "node:test";
import assert from "node:assert/strict";
import { FloatApiClient } from "../../../packages/api-client/src/client.ts";
import { ApiError } from "../../../packages/api-client/src/errors.ts";

test("FloatApiClient - initialization and defaults", () => {
  const client = new FloatApiClient({ baseUrl: "http://localhost:8000" });
  assert.ok(client);
  assert.ok(client.auth);
  assert.ok(client.plan);
  assert.ok(client.protect);
  assert.ok(client.borrow);
  assert.ok(client.assistant);
});

test("FloatApiClient - token management", async () => {
  let capturedHeaders = null;
  const mockFetch = async (url, init) => {
    capturedHeaders = init.headers;
    return new Response(JSON.stringify({ status: "ok", consent: { terms_accepted: true, ai_data_processing_consent: true } }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  const client = new FloatApiClient({ baseUrl: "http://localhost:8000", fetch: mockFetch });
  client.setToken("test-jwt-token-xyz");

  await client.auth.getConsent();
  assert.ok(capturedHeaders);
  assert.equal(capturedHeaders.get("Authorization"), "Bearer test-jwt-token-xyz");
});

test("FloatApiClient - ApiError parsing", async () => {
  const mockFetch = async () => {
    return new Response(
      JSON.stringify({
        error: {
          code: "VALIDATION_ERROR",
          message: "Request payload invalid",
          details: [{ loc: ["body", "email"], msg: "invalid email format" }],
          request_id: "req-12345",
        },
      }),
      { status: 422, headers: { "Content-Type": "application/json" } }
    );
  };

  const client = new FloatApiClient({ baseUrl: "http://localhost:8000", fetch: mockFetch });

  await assert.rejects(
    async () => {
      await client.auth.login({ email: "invalid", password: "123" });
    },
    (err) => {
      assert.ok(err instanceof ApiError);
      assert.equal(err.status, 422);
      assert.equal(err.code, "VALIDATION_ERROR");
      assert.equal(err.message, "Request payload invalid");
      assert.equal(err.requestId, "req-12345");
      assert.equal(err.details.length, 1);
      return true;
    }
  );
});

test("FloatApiClient - protect scam check method", async () => {
  const mockFetch = async (url, init) => {
    const body = JSON.parse(init.body);
    assert.equal(body.message, "Electricity bill unpaid");
    return new Response(
      JSON.stringify({
        status: "success",
        analysis: {
          is_scam: true,
          risk_tier: "HIGH",
          risk_score: 85,
          reasons: ["Urgent utility disconnection threat"],
          recommendations: ["Call 1930 immediately"],
          detected_patterns: ["electricity_bill"],
        },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  };

  const client = new FloatApiClient({ baseUrl: "http://localhost:8000", fetch: mockFetch });
  const result = await client.protect.checkScam("Electricity bill unpaid");
  assert.equal(result.status, "success");
  assert.equal(result.analysis.is_scam, true);
  assert.equal(result.analysis.risk_tier, "HIGH");
  assert.ok(result.analysis.recommendations[0].includes("1930"));
});

test("FloatApiClient - recovery report pack create, draft, update, and reminders", async () => {
  const mockFetch = async (url, init) => {
    const u = String(url);
    if (u.includes("/recovery-cases/case-1/drafts")) {
      return new Response(
        JSON.stringify({
          draft_kind: "bank_email",
          language: "en",
          needs_review: false,
          subject: "Fraud Report",
          body: "Request investigation and reversal as per applicable RBI guidelines.",
          recipient_email: "report.phishing@hdfcbank.com",
          verified_contact: { institution: "HDFC Bank", matched: true },
          portal_url: "https://cybercrime.gov.in",
          helpline: "1930",
          mailto_url: "mailto:report.phishing@hdfcbank.com?subject=Fraud%20Report&body=Test",
          mailto_truncated: false,
          missing_fields: [],
          generated_at: "2026-12-01T10:00:00Z",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (u.includes("/recovery-reminders")) {
      return new Response(
        JSON.stringify([
          {
            id: "rem-1",
            case_id: "case-1",
            milestone_key: "24h",
            scheduled_for: "2026-12-02T10:00:00Z",
            sent_at: null,
            is_read: false,
            title: "24h Follow-Up",
            body: "Check NCRP ack.",
          },
        ]),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (u.includes("/recovery-cases") && init.method === "POST") {
      return new Response(
        JSON.stringify({
          id: "case-1",
          user_id: "u1",
          scam_type: "upi_fraud",
          amount_lost: 5000,
          status: "reported",
          next_step: { step: "call_1930", title: "Call 1930 National Cybercrime Helpline" },
          progress: { completed: 0, total: 5 },
          created_at: "2026-12-01T10:00:00Z",
        }),
        { status: 201, headers: { "Content-Type": "application/json" } }
      );
    }
    return new Response(JSON.stringify([]), { status: 200, headers: { "Content-Type": "application/json" } });
  };

  const client = new FloatApiClient({ baseUrl: "http://localhost:8000", fetch: mockFetch });
  const created = await client.protect.createRecoveryCase({
    scam_type: "upi_fraud",
    amount_lost: 5000,
    bank_name: "HDFC Bank",
    incident_summary: "QR scam",
  });
  assert.equal(created.next_step?.step, "call_1930");

  const draft = await client.protect.generateRecoveryDraft("case-1", { draft_kind: "bank_email", language: "en" });
  assert.equal(draft.recipient_email, "report.phishing@hdfcbank.com");
  assert.equal(draft.needs_review, false);

  const rems = await client.protect.listRecoveryReminders();
  assert.equal(rems.length, 1);
});

test("FloatApiClient - createTransaction and listTransactions", async () => {
  let capturedBody = null;
  const mockFetch = async (url, init) => {
    if (String(url).includes("/api/v1/plan/transactions") && init.method === "POST") {
      capturedBody = JSON.parse(init.body);
      return new Response(
        JSON.stringify({
          id: "tx-cash-1",
          account_id: capturedBody.account_id,
          date: "2026-12-01T10:00:00Z",
          amount: capturedBody.amount,
          transaction_type: capturedBody.transaction_type,
          category: capturedBody.category || "Cash",
          description: capturedBody.description,
          source: "manual",
        }),
        { status: 201, headers: { "Content-Type": "application/json" } }
      );
    }
    return new Response(JSON.stringify([{ id: "tx-cash-1", amount: 150, transaction_type: "debit" }]), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  const client = new FloatApiClient({ baseUrl: "http://localhost:8000", fetch: mockFetch });
  const created = await client.plan.createTransaction({
    account_id: "acc-1",
    amount: 150,
    transaction_type: "debit",
    description: "Chai and snacks",
    category: "Food",
    client_request_id: "req-123",
  });
  assert.equal(created.id, "tx-cash-1");
  assert.equal(capturedBody.client_request_id, "req-123");

  const list = await client.plan.listTransactions();
  assert.equal(list.length, 1);
});

test("FloatApiClient - borrow assess handles rules-v1.0.0 FactorItem shape", async () => {
  const mockFetch = async () =>
    new Response(
      JSON.stringify({
        id: "borrow-1",
        user_id: "user-1",
        mode: "rules",
        model_version: "rules-v1.0.0",
        feature_version: "v1.0.0",
        default_probability: 0.22,
        readiness_band: "Tier 2 - Moderate",
        top_factors: [],
        positive_factors: [
          {
            feature: "savings_rate",
            label: "Healthy Savings Rate",
            value: 0.28,
            impact: -0.12,
            direction: "positive",
            description: "Your monthly savings rate is 28%.",
          },
        ],
        negative_factors: [],
        recommendations: [{ category: "savings", title: "Keep buffer", action: "Maintain 6m emergency fund." }],
        input_features: {},
        legal_disclaimer: "Indicative readiness only. Not a credit score or loan approval.",
        created_at: "2026-12-01T10:00:00Z",
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );

  const client = new FloatApiClient({ baseUrl: "http://localhost:8000", fetch: mockFetch });
  const res = await client.borrow.assess();
  assert.equal(res.mode, "rules");
  assert.equal(res.model_version, "rules-v1.0.0");
  assert.equal(typeof res.positive_factors[0], "object");
  assert.equal(res.positive_factors[0].label, "Healthy Savings Rate");
  assert.ok(res.legal_disclaimer.toLowerCase().includes("indicative readiness"));
});

test("FloatApiClient - categories, update/delete transaction, and merchant rules", async () => {
  const calls = [];
  const mockFetch = async (url, init) => {
    const u = String(url);
    calls.push({ url: u, method: init?.method });
    if (u.endsWith("/api/v1/plan/categories") && init?.method === "GET") {
      return new Response(
        JSON.stringify({
          categories: [{ id: null, name: "Groceries", bucket: "needs", is_custom: false, is_archived: false }],
          recent: ["Groceries"],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (u.endsWith("/api/v1/plan/categories") && init?.method === "POST") {
      return new Response(
        JSON.stringify({ id: "cat-1", name: "Pet Care", bucket: "needs", is_custom: true, is_archived: false }),
        { status: 201, headers: { "Content-Type": "application/json" } }
      );
    }
    if (u.includes("/api/v1/plan/transactions/tx-1") && init?.method === "PATCH") {
      return new Response(
        JSON.stringify({ id: "tx-1", account_id: "acc-1", date: "2026-12-01", amount: 250, transaction_type: "debit", category: "Health", description: "Pharmacy" }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (u.includes("/api/v1/plan/transactions/tx-1") && init?.method === "DELETE") {
      return new Response(JSON.stringify({ deleted: true, id: "tx-1" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (u.endsWith("/api/v1/plan/merchant-rules") && init?.method === "GET") {
      return new Response(
        JSON.stringify([{ id: "rule-1", merchant_key: "kaveri", merchant_display: "Kaveri", category: "Groceries", created_at: "2026-12-01" }]),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    return new Response(JSON.stringify({ deleted: true, id: "rule-1" }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  const client = new FloatApiClient({ baseUrl: "http://localhost:8000", fetch: mockFetch });
  const cats = await client.plan.listCategories();
  assert.equal(cats.recent[0], "Groceries");
  const createdCat = await client.plan.createCategory({ name: "Pet Care", bucket: "needs" });
  assert.equal(createdCat.id, "cat-1");
  const updated = await client.plan.updateTransaction("tx-1", { category: "Health", always_for_merchant: true });
  assert.equal(updated.category, "Health");
  const deleted = await client.plan.deleteTransaction("tx-1");
  assert.equal(deleted.deleted, true);
  const rules = await client.plan.listMerchantRules();
  assert.equal(rules[0].merchant_display, "Kaveri");
  await client.plan.deleteMerchantRule("rule-1");
  assert.equal(calls.length, 6);
});
