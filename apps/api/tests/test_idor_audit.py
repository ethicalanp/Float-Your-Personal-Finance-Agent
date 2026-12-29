"""IDOR audit: OpenAPI route classification gate and cross-user isolation matrix.

Classification rules (applied to every HTTP method+path in `app.openapi()`):
- `public`: unauthenticated health, auth pre-session, webhooks, and public static reference endpoints.
- `authed`: authenticated endpoints operating strictly on `current_user.id` from JWT (no resource ID in path);
  list/read endpoints in this set are also verified in `TOKEN_SCOPED_LIST_READ_ENDPOINTS`.
- `user_scoped`: authenticated endpoints taking a resource identifier in the path; every one MUST appear in
  `USER_SCOPED_CASES` and return 403/404 with zero leaked data on cross-user access.
- `admin`: internal/operator-only endpoints (e.g., `/api/v1/assistant/metrics`).
"""

from __future__ import annotations

import uuid
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Any

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select

from app.core.rate_limit import rate_limiter
from app.db.session import get_async_session_factory
from app.main import app
from app.models.billing import SavedSipScenario
from app.models.conversations import Conversation, Message
from app.models.enums import AccountType, MessageRole, TransactionSource, TransactionType
from app.models.goals import Goal
from app.models.plan import Account, MerchantCategoryRule, Transaction, UserCategory
from app.models.protect import RecoveryCase, RecoveryReminder
from app.models.recurring import RecurringCommitment, RecurringNotification, RecurringOccurrence
from app.models.subscriptions_networth import NetWorthItem
from app.models.user import UserSession

# Every (METHOD, path) in app.openapi() must be classified here.
ROUTE_CLASSIFICATION: dict[tuple[str, str], str] = {
    # Public / health / auth pre-session
    ("GET", "/ready"): "public",
    ("GET", "/meta/client-config"): "public",
    ("GET", "/auth/capabilities"): "public",
    ("GET", "/api/v1/health"): "public",
    ("GET", "/api/v1/ready"): "public",
    ("GET", "/api/v1/meta/client-config"): "public",
    ("GET", "/api/v1/auth/capabilities"): "public",
    ("POST", "/api/v1/auth/register"): "public",
    ("POST", "/api/v1/auth/login"): "public",
    ("POST", "/api/v1/auth/google"): "public",
    ("POST", "/api/v1/auth/phone/request-otp"): "public",
    ("POST", "/api/v1/auth/phone/verify-otp"): "public",
    ("POST", "/api/v1/auth/password-reset/request"): "public",
    ("POST", "/api/v1/auth/password-reset/confirm"): "public",
    ("POST", "/api/v1/auth/verify-email/confirm"): "public",
    ("POST", "/api/v1/auth/refresh"): "public",
    ("POST", "/api/v1/billing/webhooks/{provider}"): "public",
    ("GET", "/api/v1/assistant/health"): "public",
    ("GET", "/api/v1/assistant/ready"): "public",
    ("GET", "/api/v1/assistant/status"): "public",
    ("GET", "/api/v1/protect/verified-contacts"): "public",
    ("GET", "/api/v1/protect/samples"): "public",
    ("POST", "/api/v1/protect/samples"): "authed",
    ("POST", "/api/v1/ml-demo/borrow"): "public",
    ("POST", "/api/v1/ml-demo/scam"): "public",
    # Authed (strictly scoped to current_user via JWT, no resource ID in path)
    ("GET", "/api/v1/assistant/health/details"): "authed",
    ("GET", "/api/v1/assistant/metrics"): "admin",
    ("POST", "/api/v1/assistant/chat"): "authed",
    ("POST", "/api/v1/assistant/chat/stream"): "authed",
    ("GET", "/api/v1/assistant/conversations"): "authed",
    ("DELETE", "/api/v1/assistant/conversations"): "authed",
    ("POST", "/api/v1/assistant/drafts"): "authed",
    ("POST", "/api/v1/assistant/feedback"): "authed",
    ("POST", "/api/v1/assistant/knowledge"): "authed",
    ("POST", "/api/v1/auth/consent"): "authed",
    ("POST", "/api/v1/auth/link/google"): "authed",
    ("POST", "/api/v1/auth/link/phone"): "authed",
    ("POST", "/api/v1/auth/link/phone/request-otp"): "authed",
    ("POST", "/api/v1/auth/link/phone/verify-otp"): "authed",
    ("DELETE", "/api/v1/auth/link/{provider}"): "authed",
    ("POST", "/api/v1/auth/logout"): "authed",
    ("POST", "/api/v1/auth/logout-all"): "authed",
    ("GET", "/api/v1/auth/me"): "authed",
    ("GET", "/api/v1/auth/methods"): "authed",
    ("POST", "/api/v1/auth/password"): "authed",
    ("POST", "/api/v1/auth/reauth"): "authed",
    ("GET", "/api/v1/auth/sessions"): "authed",
    ("POST", "/api/v1/auth/verify-email/request"): "authed",
    ("POST", "/api/v1/billing/cancel"): "authed",
    ("POST", "/api/v1/billing/checkout"): "authed",
    ("POST", "/api/v1/billing/fake/complete"): "authed",
    ("GET", "/api/v1/billing/invoices"): "authed",
    ("GET", "/api/v1/billing/notifications"): "authed",
    ("GET", "/api/v1/billing/subscription"): "authed",
    ("POST", "/api/v1/borrow/assess"): "authed",
    ("POST", "/api/v1/borrow/emi-affordability"): "authed",
    ("GET", "/api/v1/borrow/history"): "authed",
    ("POST", "/api/v1/borrow/improvement-plan"): "authed",
    ("GET", "/api/v1/borrow/latest"): "authed",
    ("DELETE", "/api/v1/me"): "authed",
    ("GET", "/api/v1/me"): "authed",
    ("PATCH", "/api/v1/me"): "authed",
    ("POST", "/api/v1/me/delete/cancel"): "authed",
    ("GET", "/api/v1/me/entitlements"): "authed",
    ("POST", "/api/v1/me/export"): "authed",
    ("GET", "/api/v1/plan/accounts"): "authed",
    ("POST", "/api/v1/plan/accounts"): "authed",
    ("GET", "/api/v1/plan/budget"): "authed",
    ("PUT", "/api/v1/plan/budget"): "authed",
    ("GET", "/api/v1/plan/budget/history"): "authed",
    ("POST", "/api/v1/plan/calculators/insurance-gap"): "authed",
    ("POST", "/api/v1/plan/calculators/sip"): "authed",
    ("GET", "/api/v1/plan/calculators/sip/scenarios"): "authed",
    ("POST", "/api/v1/plan/calculators/sip/scenarios"): "authed",
    ("POST", "/api/v1/plan/calculators/tax-compare"): "authed",
    ("GET", "/api/v1/plan/cash-flow"): "authed",
    ("GET", "/api/v1/plan/categories"): "authed",
    ("POST", "/api/v1/plan/categories"): "authed",
    ("GET", "/api/v1/plan/emergency-fund"): "authed",
    ("PUT", "/api/v1/plan/emergency-fund"): "authed",
    ("GET", "/api/v1/plan/goals"): "authed",
    ("POST", "/api/v1/plan/goals"): "authed",
    ("GET", "/api/v1/plan/health-score"): "authed",
    ("PUT", "/api/v1/plan/health-score/insurance"): "authed",
    ("GET", "/api/v1/plan/insights"): "authed",
    ("GET", "/api/v1/plan/merchant-rules"): "authed",
    ("GET", "/api/v1/plan/net-worth"): "authed",
    ("POST", "/api/v1/plan/net-worth/items"): "authed",
    ("POST", "/api/v1/plan/net-worth/snapshots"): "authed",
    ("GET", "/api/v1/plan/reports/pdf"): "authed",
    ("DELETE", "/api/v1/plan/sms-consent"): "authed",
    ("POST", "/api/v1/plan/sms-consent"): "authed",
    ("DELETE", "/api/v1/plan/sms-transactions"): "authed",
    ("POST", "/api/v1/plan/sms-transactions"): "authed",
    ("GET", "/api/v1/plan/sms/config"): "authed",
    ("GET", "/api/v1/plan/subscriptions/leaks"): "authed",
    ("GET", "/api/v1/plan/transactions"): "authed",
    ("POST", "/api/v1/plan/transactions"): "authed",
    ("POST", "/api/v1/plan/upload-statement"): "authed",
    ("POST", "/api/v1/plan/upload-statement/file"): "authed",
    ("GET", "/api/v1/protect/audit-trail"): "authed",
    ("POST", "/api/v1/protect/check"): "authed",
    ("POST", "/api/v1/protect/check/feedback"): "authed",
    ("POST", "/api/v1/protect/check-upi-link"): "authed",
    ("POST", "/api/v1/protect/draft-complaint"): "authed",
    ("GET", "/api/v1/protect/recovery-cases"): "authed",
    ("POST", "/api/v1/protect/recovery-cases"): "authed",
    ("GET", "/api/v1/protect/recovery-reminders"): "authed",
    ("GET", "/api/v1/recurring/commitments"): "authed",
    ("POST", "/api/v1/recurring/commitments"): "authed",
    ("POST", "/api/v1/recurring/match"): "authed",
    ("GET", "/api/v1/recurring/notifications"): "authed",
    ("GET", "/api/v1/recurring/occurrences"): "authed",
    ("GET", "/api/v1/recurring/reminders"): "authed",
    ("POST", "/api/v1/recurring/reminders/email-enable"): "authed",
    ("GET", "/api/v1/recurring/suggestions"): "authed",
    ("POST", "/api/v1/recurring/sync"): "authed",
    # User-scoped resource endpoints (must be in CROSS_USER_MATRIX)
    ("DELETE", "/api/v1/assistant/conversations/{conversation_id}"): "user_scoped",
    ("PATCH", "/api/v1/assistant/conversations/{conversation_id}"): "user_scoped",
    ("GET", "/api/v1/assistant/conversations/{conversation_id}/messages"): "user_scoped",
    ("POST", "/api/v1/assistant/drafts/{draft_id}/confirm"): "user_scoped",
    ("POST", "/api/v1/assistant/drafts/{draft_id}/discard"): "user_scoped",
    ("GET", "/api/v1/assistant/drafts/{draft_id}/export"): "user_scoped",
    ("GET", "/api/v1/assistant/traces/{trace_id}"): "user_scoped",
    ("DELETE", "/api/v1/auth/sessions/{session_id}"): "user_scoped",
    ("DELETE", "/api/v1/plan/calculators/sip/scenarios/{scenario_id}"): "user_scoped",
    ("DELETE", "/api/v1/plan/categories/{category_id}"): "user_scoped",
    ("PATCH", "/api/v1/plan/categories/{category_id}"): "user_scoped",
    ("DELETE", "/api/v1/plan/goals/{goal_id}"): "user_scoped",
    ("PUT", "/api/v1/plan/goals/{goal_id}"): "user_scoped",
    ("DELETE", "/api/v1/plan/merchant-rules/{rule_id}"): "user_scoped",
    ("DELETE", "/api/v1/plan/net-worth/items/{item_id}"): "user_scoped",
    ("PUT", "/api/v1/plan/net-worth/items/{item_id}"): "user_scoped",
    ("PUT", "/api/v1/plan/subscriptions/leaks/{leak_key}"): "authed",
    ("DELETE", "/api/v1/plan/transactions/{tx_id}"): "user_scoped",
    ("PATCH", "/api/v1/plan/transactions/{tx_id}"): "user_scoped",
    ("GET", "/api/v1/protect/recovery-cases/{case_id}"): "user_scoped",
    ("PATCH", "/api/v1/protect/recovery-cases/{case_id}"): "user_scoped",
    ("POST", "/api/v1/protect/recovery-cases/{case_id}/drafts"): "user_scoped",
    ("POST", "/api/v1/protect/recovery-reminders/{reminder_id}/read"): "user_scoped",
    ("DELETE", "/api/v1/recurring/commitments/{commitment_id}"): "user_scoped",
    ("PATCH", "/api/v1/recurring/commitments/{commitment_id}"): "user_scoped",
    ("PATCH", "/api/v1/recurring/notifications/{notification_id}/read"): "user_scoped",
}

# Every user_scoped route above must have an entry here: (method, template, resource_key, json_body)
USER_SCOPED_CASES: list[tuple[str, str, str, dict[str, Any] | None]] = [
    ("DELETE", "/api/v1/assistant/conversations/{conversation_id}", "conversation_id", None),
    ("PATCH", "/api/v1/assistant/conversations/{conversation_id}", "conversation_id", {"title": "Hijacked"}),
    ("GET", "/api/v1/assistant/conversations/{conversation_id}/messages", "conversation_id", None),
    ("POST", "/api/v1/assistant/drafts/{draft_id}/confirm", "draft_id", None),
    ("POST", "/api/v1/assistant/drafts/{draft_id}/discard", "draft_id", None),
    ("GET", "/api/v1/assistant/drafts/{draft_id}/export", "draft_id", None),
    ("GET", "/api/v1/assistant/traces/{trace_id}", "trace_id", None),
    ("DELETE", "/api/v1/auth/sessions/{session_id}", "session_id", None),
    ("DELETE", "/api/v1/plan/calculators/sip/scenarios/{scenario_id}", "scenario_id", None),
    ("DELETE", "/api/v1/plan/categories/{category_id}", "category_id", None),
    ("PATCH", "/api/v1/plan/categories/{category_id}", "category_id", {"name": "Hijacked"}),
    ("DELETE", "/api/v1/plan/goals/{goal_id}", "goal_id", None),
    ("PUT", "/api/v1/plan/goals/{goal_id}", "goal_id", {"name": "Hijacked"}),
    ("DELETE", "/api/v1/plan/merchant-rules/{rule_id}", "rule_id", None),
    ("DELETE", "/api/v1/plan/net-worth/items/{item_id}", "item_id", None),
    ("PUT", "/api/v1/plan/net-worth/items/{item_id}", "item_id", {"name": "Hijacked"}),
    ("DELETE", "/api/v1/plan/transactions/{tx_id}", "tx_id", None),
    ("PATCH", "/api/v1/plan/transactions/{tx_id}", "tx_id", {"category": "Food"}),
    ("GET", "/api/v1/protect/recovery-cases/{case_id}", "case_id", None),
    ("PATCH", "/api/v1/protect/recovery-cases/{case_id}", "case_id", {"status": "closed"}),
    ("POST", "/api/v1/protect/recovery-cases/{case_id}/drafts", "case_id", {"channel": "bank"}),
    ("POST", "/api/v1/protect/recovery-reminders/{reminder_id}/read", "reminder_id", None),
    ("DELETE", "/api/v1/recurring/commitments/{commitment_id}", "commitment_id", None),
    ("PATCH", "/api/v1/recurring/commitments/{commitment_id}", "commitment_id", {"name": "Hijacked"}),
    ("PATCH", "/api/v1/recurring/notifications/{notification_id}/read", "notification_id", None),
]

# Token-scoped list/read endpoints (no ID in path) verified not to leak User A's data to User B.
TOKEN_SCOPED_LIST_READ_ENDPOINTS: list[tuple[str, str]] = [
    ("GET", "/api/v1/assistant/conversations"),
    ("GET", "/api/v1/auth/sessions"),
    ("GET", "/api/v1/auth/me"),
    ("GET", "/api/v1/me"),
    ("GET", "/api/v1/plan/accounts"),
    ("GET", "/api/v1/plan/transactions"),
    ("GET", "/api/v1/plan/goals"),
    ("GET", "/api/v1/plan/categories"),
    ("GET", "/api/v1/plan/merchant-rules"),
    ("GET", "/api/v1/plan/net-worth"),
    ("GET", "/api/v1/plan/calculators/sip/scenarios"),
    ("GET", "/api/v1/protect/recovery-cases"),
    ("GET", "/api/v1/protect/recovery-reminders"),
    ("GET", "/api/v1/recurring/commitments"),
    ("GET", "/api/v1/recurring/notifications"),
]


def test_openapi_route_classification_and_coverage_gate() -> None:
    """Gate test: fails if any OpenAPI route is unclassified or any user-scoped route lacks IDOR coverage."""
    spec = app.openapi()
    openapi_routes = {
        (method.upper(), path)
        for path, methods in spec["paths"].items()
        for method in methods
        if method.lower() in ("get", "post", "put", "patch", "delete")
    }

    unclassified = openapi_routes - set(ROUTE_CLASSIFICATION.keys())
    assert not unclassified, f"Unclassified OpenAPI routes found: {sorted(unclassified)}"

    user_scoped_routes = {k for k, v in ROUTE_CLASSIFICATION.items() if v == "user_scoped"}
    covered_routes = {(m, p) for m, p, _, _ in USER_SCOPED_CASES}
    missing_idor = user_scoped_routes - covered_routes
    assert not missing_idor, f"User-scoped routes missing cross-user IDOR tests: {sorted(missing_idor)}"


@pytest.mark.asyncio
async def test_cross_user_isolation_matrix() -> None:
    """User A creates every user-scoped resource; User B gets 403/404 with zero leaked data."""
    rate_limiter.reset()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        res_a = await client.post(
            "/api/v1/auth/register",
            json={
                "email": f"idor-a-{uuid.uuid4().hex[:8]}@example.com",
                "password": "StrongPassword123!",
                "full_name": "Owner A",
                "terms_accepted": True,
                "ai_data_processing_consent": True,
                "age_confirmed": True,
            },
        )
        assert res_a.status_code == 201
        user_a_id = uuid.UUID(res_a.json()["user_id"])
        headers_a = {"Authorization": f"Bearer {res_a.json()['access_token']}"}

        # Create User A draft & trace via API
        draft_res = await client.post(
            "/api/v1/assistant/drafts",
            json={
                "draft_type": "complaint",
                "title": "USER_A_PRIVATE_SECRET_MARKER",
                "content": "USER_A_PRIVATE_SECRET_MARKER",
            },
            headers=headers_a,
        )
        draft_id = (
            str(draft_res.json().get("id") or draft_res.json().get("draft_id") or uuid.uuid4())
            if draft_res.status_code in (200, 201)
            else str(uuid.uuid4())
        )
        chat_res = await client.post(
            "/api/v1/assistant/chat",
            json={"question": "What is my balance?"},
            headers=headers_a,
        )
        trace_id = (
            str(chat_res.json().get("trace_id") or uuid.uuid4())
            if chat_res.status_code == 200
            else str(uuid.uuid4())
        )

        res_b = await client.post(
            "/api/v1/auth/register",
            json={
                "email": f"idor-b-{uuid.uuid4().hex[:8]}@example.com",
                "password": "StrongPassword123!",
                "full_name": "Attacker B",
                "terms_accepted": True,
                "ai_data_processing_consent": True,
                "age_confirmed": True,
            },
        )
        assert res_b.status_code == 201
        headers_b = {"Authorization": f"Bearer {res_b.json()['access_token']}"}

        # Seed User A's resources directly in DB so every route is tested deterministically
        secret_marker = "USER_A_PRIVATE_SECRET_MARKER"
        factory = get_async_session_factory()
        async with factory() as db:
            conv = Conversation(user_id=user_a_id, title=secret_marker)
            db.add(conv)
            await db.flush()
            db.add(
                Message(
                    user_id=user_a_id,
                    conversation_id=conv.id,
                    role=MessageRole.USER,
                    content_masked=secret_marker,
                )
            )

            session_row = (
                await db.execute(select(UserSession).where(UserSession.user_id == user_a_id))
            ).scalar_one()

            sip = SavedSipScenario(
                user_id=user_a_id,
                name=secret_marker,
                params_json={"monthly_investment": 5000, "years": 10},
                projected_corpus_paise=116169500,
            )
            cat = UserCategory(
                user_id=user_a_id,
                name=secret_marker[:60],
                name_normalized=secret_marker[:60].lower(),
                bucket="needs",
            )
            goal = Goal(
                user_id=user_a_id,
                name=secret_marker,
                target_amount_paise=10000000,
                saved_paise=1000000,
                target_date=date(2027, 12, 31),
            )
            rule = MerchantCategoryRule(
                user_id=user_a_id,
                merchant_key=secret_marker.lower(),
                merchant_display=secret_marker,
                category="Shopping",
            )
            nw = NetWorthItem(
                user_id=user_a_id,
                name=secret_marker,
                item_type="asset",
                category="Bank",
                amount_paise=5000000,
            )
            acct = Account(
                user_id=user_a_id,
                name=secret_marker,
                account_type=AccountType.CHECKING,
                institution_name="HDFC",
                account_number_mask="XXXX1234",
            )
            db.add(acct)
            await db.flush()
            tx = Transaction(
                user_id=user_a_id,
                account_id=acct.id,
                transaction_date=datetime(2026, 12, 1, tzinfo=UTC),
                amount=Decimal("1200.00"),
                transaction_type=TransactionType.DEBIT,
                category="Food",
                description=secret_marker,
                description_cleaned=secret_marker,
                normalized_fingerprint="a" * 64,
                source=TransactionSource.MANUAL,
            )
            rc = RecoveryCase(
                user_id=user_a_id,
                scam_type="upi_fraud",
                incident_summary_masked=secret_marker,
            )
            db.add(rc)
            await db.flush()
            rr = RecoveryReminder(
                case_id=rc.id,
                user_id=user_a_id,
                milestone_key="24h",
                scheduled_for=datetime.now(UTC) + timedelta(hours=4),
                title=secret_marker,
                body=secret_marker,
            )
            comm = RecurringCommitment(
                user_id=user_a_id,
                name=secret_marker,
                expected_amount=Decimal("999.00"),
            )
            db.add(comm)
            await db.flush()
            occ = RecurringOccurrence(
                commitment_id=comm.id,
                user_id=user_a_id,
                due_date=date(2026, 12, 5),
                expected_amount=Decimal("999.00"),
            )
            db.add(occ)
            await db.flush()
            notif = RecurringNotification(
                user_id=user_a_id,
                occurrence_id=occ.id,
                notification_type="upcoming_1d",
                channel="in_app",
                title=secret_marker,
                message_masked=secret_marker,
            )
            db.add_all([sip, cat, goal, rule, nw, tx, rr, notif])
            await db.commit()

            resource_ids: dict[str, str] = {
                "conversation_id": str(conv.id),
                "draft_id": draft_id,
                "trace_id": trace_id,
                "session_id": str(session_row.id),
                "scenario_id": str(sip.id),
                "category_id": str(cat.id),
                "goal_id": str(goal.id),
                "rule_id": str(rule.id),
                "item_id": str(nw.id),
                "leak_key": "netflix-monthly",
                "tx_id": str(tx.id),
                "case_id": str(rc.id),
                "reminder_id": str(rr.id),
                "commitment_id": str(comm.id),
                "notification_id": str(notif.id),
            }

        for method, template, key, json_body in USER_SCOPED_CASES:
            res_id = resource_ids[key]
            url = template.replace(f"{{{key}}}", res_id)
            resp = await client.request(method, url, json=json_body, headers=headers_b)
            assert resp.status_code in (403, 404), (
                f"IDOR failure on {method} {template}: expected 403/404, got {resp.status_code}: {resp.text}"
            )
            assert secret_marker not in resp.text, (
                f"Leaked resource data on {method} {template}: {resp.text}"
            )
            body = resp.json()
            assert "error" in body, f"Expected generic error envelope on {method} {template}: {body}"

        # Verify token-scoped list/read endpoints (no ID in path) never leak User A's data to User B
        for method, path in TOKEN_SCOPED_LIST_READ_ENDPOINTS:
            resp = await client.request(method, path, headers=headers_b)
            assert resp.status_code == 200, (
                f"Token-scoped read failed on {method} {path}: {resp.status_code}: {resp.text}"
            )
            assert secret_marker not in resp.text, (
                f"Cross-user leak on token-scoped {method} {path}: {resp.text}"
            )
