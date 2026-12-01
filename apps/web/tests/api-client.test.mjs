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
