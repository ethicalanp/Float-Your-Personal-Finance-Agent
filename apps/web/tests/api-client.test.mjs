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
