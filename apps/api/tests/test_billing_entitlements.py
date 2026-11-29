import asyncio
import hashlib
import hmac
import json
from datetime import datetime, timedelta, timezone

import httpx
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy import select

from app.ai.tools.base import ToolContext
from app.ai.tools.financial_tools import PlanStatusToolInput, handle_get_plan_status
from app.core.config import Settings
from app.main import create_app
from app.models.billing import BillingNotification, Subscription
from app.services.billing_service import get_admin_subscription_counts, run_subscription_lifecycle_job
from app.services.entitlements_service import consume_metered_quota


def _register_and_auth(client: TestClient, email: str, password: str = "StrongPass!123") -> tuple[str, dict[str, str]]:
    res = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": password,
            "full_name": "Billing Tester",
            "age_confirmed": True,
            "age_confirmation_version": "v1",
        },
    )
    assert res.status_code == 201, res.text
    token = res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    consent = client.post(
        "/api/v1/auth/consent",
        headers=headers,
        json={"terms_accepted": True, "ai_data_processing_consent": True, "consent_version": "v1.0"},
    )
    assert consent.status_code in (200, 201), consent.text
    me = client.get("/api/v1/auth/me", headers=headers)
    assert me.status_code == 200
    return me.json()["user_id"], headers


def test_production_refuses_fake_payment_provider() -> None:
    with pytest.raises((ValidationError, ValueError)):
        Settings(
            app_env="production",
            debug=False,
            enable_synthetic_ml_demos=False,
            jwt_secret_key="x" * 40,
            database_url="postgresql+psycopg://float:pass@localhost:5432/float",
            allowed_hosts="api.float.in",
            cors_allowed_origins="https://app.float.in",
            payment_provider="fake",
            _env_file=None,
        )


def test_fake_complete_route_not_registered_outside_local_or_test(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("ENV", raising=False)
    dev_settings = Settings(
        app_env="development",
        database_url="sqlite+aiosqlite:///:memory:",
        jwt_secret_key="dev-secret-key-for-unit-tests-only-min32",
        payment_provider="disabled",
        _env_file=None,
    )
    dev_app = create_app(dev_settings)
    paths = {getattr(route, "path", None) for route in dev_app.routes}
    assert "/api/v1/billing/fake/complete" not in paths

    prod_settings = Settings(
        app_env="production",
        debug=False,
        enable_synthetic_ml_demos=False,
        jwt_secret_key="x" * 40,
        database_url="postgresql+psycopg://float:pass@localhost:5432/float",
        allowed_hosts="api.float.in",
        cors_allowed_origins="https://app.float.in",
        payment_provider="disabled",
        _env_file=None,
    )
    prod_app = create_app(prod_settings)
    prod_paths = {getattr(route, "path", None) for route in prod_app.routes}
    assert "/api/v1/billing/fake/complete" not in prod_paths


def test_disabled_payment_provider_fails_closed(client: TestClient, settings: Settings) -> None:
    _, headers = _register_and_auth(client, "disabled-pay@example.com")
    original = settings.payment_provider
    settings.payment_provider = "disabled"
    try:
        res = client.post("/api/v1/billing/checkout", headers=headers, json={"plan_id": "premium_annual"})
        assert res.status_code == 503
        assert res.json()["error"]["code"] == "PAYMENT_GATEWAY_DISABLED"
    finally:
        settings.payment_provider = original


def test_entitlements_limits_upgrade_and_safety_never_gated(client: TestClient) -> None:
    _, headers_a = _register_and_auth(client, "usera@example.com")
    _, headers_b = _register_and_auth(client, "userb@example.com")

    # Initial free entitlements
    ent = client.get("/api/v1/me/entitlements", headers=headers_a)
    assert ent.status_code == 200
    body = ent.json()
    assert body["plan"] == "free"
    assert body["limits"]["uploads_per_month"] == 3
    assert body["limits"]["goals"] == 3
    assert body["limits"]["saved_sip_scenarios"] == 3
    assert body["limits"]["pdf_reports"] is False

    # Create bank account & hit upload limit (3 free, 4th -> 403 plan_limit_reached)
    acc = client.post(
        "/api/v1/plan/accounts",
        headers=headers_a,
        json={"name": "Main Savings", "account_type": "savings", "institution": "SBI"},
    )
    assert acc.status_code == 201
    account_id = acc.json()["id"]

    for idx in range(3):
        csv = f"date,amount,description,type\n2026-11-0{idx + 1},100.00,Coffee {idx},debit\n"
        up = client.post(
            "/api/v1/plan/upload-statement",
            headers=headers_a,
            json={"account_id": account_id, "format": "csv", "content": csv},
        )
        assert up.status_code == 200, up.text

    csv_4 = "date,amount,description,type\n2026-11-05,150.00,Blocked Upload,debit\n"
    up_4 = client.post(
        "/api/v1/plan/upload-statement",
        headers=headers_a,
        json={"account_id": account_id, "format": "csv", "content": csv_4},
    )
    assert up_4.status_code == 403
    err = up_4.json()["error"]
    assert err["code"] == "plan_limit_reached"
    assert err["feature"] == "uploads_per_month"
    assert err["limit"] == 3
    assert err["usage"] == 3
    assert err["resets_at"] is not None

    # Safety endpoints (scam check, UPI/link check, 1930 recovery, helplines, export) are NEVER gated
    scam = client.post(
        "/api/v1/protect/check",
        headers=headers_a,
        json={"message": "Your KYC is suspended, click http://bit.ly/fake to update"},
    )
    assert scam.status_code == 200
    upi_check = client.post(
        "/api/v1/protect/check",
        headers=headers_a,
        json={"message": "Claim cashback via upi://pay?pa=fraud@okaxis&am=5000"},
    )
    assert upi_check.status_code == 200
    recovery_1930 = client.post(
        "/api/v1/protect/recovery-cases",
        headers=headers_a,
        json={
            "scam_type": "upi_fraud",
            "amount_lost": 5000.0,
            "platform": "WhatsApp",
            "incident_summary": "Reported to 1930 cybercrime helpline",
        },
    )
    assert recovery_1930.status_code == 201
    contacts = client.get("/api/v1/protect/verified-contacts", headers=headers_a)
    assert contacts.status_code == 200
    export_res = client.post("/api/v1/me/export", headers=headers_a)
    assert export_res.status_code == 200

    # Premium-only PDF export & email reminders return 403 premium_required
    pdf_free = client.get("/api/v1/plan/reports/pdf", headers=headers_a)
    assert pdf_free.status_code == 403
    assert pdf_free.json()["error"]["code"] == "premium_required"

    email_free = client.post("/api/v1/recurring/reminders/email-enable", headers=headers_a)
    assert email_free.status_code == 403
    assert email_free.json()["error"]["code"] == "premium_required"

    # Goals limit (3 free, 4th -> 403)
    for idx in range(3):
        g = client.post(
            "/api/v1/plan/goals",
            headers=headers_a,
            json={"name": f"Goal {idx}", "target_amount_paise": 500000, "target_date": "2027-12-31"},
        )
        assert g.status_code == 201
    g4 = client.post(
        "/api/v1/plan/goals",
        headers=headers_a,
        json={"name": "Goal 4", "target_amount_paise": 500000, "target_date": "2027-12-31"},
    )
    assert g4.status_code == 403
    assert g4.json()["error"]["code"] == "plan_limit_reached"

    # Saved SIP scenarios limit (3 free, 4th -> 403)
    for idx in range(3):
        s = client.post(
            "/api/v1/plan/calculators/sip/scenarios",
            headers=headers_a,
            json={"name": f"SIP {idx}", "params": {"monthly_sip_paise": 500000, "years": 10}},
        )
        assert s.status_code == 201
    s4 = client.post(
        "/api/v1/plan/calculators/sip/scenarios",
        headers=headers_a,
        json={"name": "SIP 4", "params": {"monthly_sip_paise": 500000, "years": 10}},
    )
    assert s4.status_code == 403

    # Fake checkout + cross-user 404 check + activation
    chk = client.post("/api/v1/billing/checkout", headers=headers_a, json={"plan_id": "premium_annual"})
    assert chk.status_code == 201
    sub_id = chk.json()["subscription_id"]
    assert chk.json()["amount_paise"] == 99900

    cross_complete = client.post(
        "/api/v1/billing/fake/complete",
        headers=headers_b,
        json={"subscription_id": sub_id},
    )
    assert cross_complete.status_code == 404

    comp = client.post(
        "/api/v1/billing/fake/complete",
        headers=headers_a,
        json={"subscription_id": sub_id},
    )
    assert comp.status_code == 200
    assert comp.json()["status"] == "active"

    # Immediate upgrade: upload #4, goal #4, PDF report, and email reminders now succeed!
    up_4_ok = client.post(
        "/api/v1/plan/upload-statement",
        headers=headers_a,
        json={"account_id": account_id, "format": "csv", "content": csv_4},
    )
    assert up_4_ok.status_code == 200

    g4_ok = client.post(
        "/api/v1/plan/goals",
        headers=headers_a,
        json={"name": "Goal 4", "target_amount_paise": 500000, "target_date": "2027-12-31"},
    )
    assert g4_ok.status_code == 201

    pdf_ok = client.get("/api/v1/plan/reports/pdf", headers=headers_a)
    assert pdf_ok.status_code == 200
    assert pdf_ok.content.startswith(b"%PDF-1.4")

    email_ok = client.post("/api/v1/recurring/reminders/email-enable", headers=headers_a)
    assert email_ok.status_code == 200

    # Invoices list & cancel
    inv = client.get("/api/v1/billing/invoices", headers=headers_a)
    assert inv.status_code == 200
    assert len(inv.json()) == 1
    assert inv.json()[0]["amount_paise"] == 99900

    cancel = client.post("/api/v1/billing/cancel", headers=headers_a)
    assert cancel.status_code == 200
    assert cancel.json()["cancel_at_period_end"] is True

    # Account deletion (DPDP) is never gated and warns when an active subscription exists
    reauth = client.post(
        "/api/v1/auth/reauth",
        headers=headers_a,
        json={"method": "password", "password": "StrongPass!123"},
    )
    assert reauth.status_code == 200
    reauth_headers = {"Authorization": f"Bearer {reauth.json()['access_token']}"}
    del_res = client.delete("/api/v1/me", headers=reauth_headers)
    assert del_res.status_code == 200
    assert del_res.json()["active_subscription_warning"] is not None


def test_webhook_signature_idempotency_and_out_of_order(client: TestClient, settings: Settings) -> None:
    _, headers = _register_and_auth(client, "webhook@example.com")
    chk = client.post("/api/v1/billing/checkout", headers=headers, json={"plan_id": "premium_annual"})
    assert chk.status_code == 201
    order_id = chk.json()["checkout_payload"]["order_id"]

    from pydantic import SecretStr

    orig_provider = settings.payment_provider
    orig_kid = settings.razorpay_key_id
    orig_ksec = settings.razorpay_key_secret
    orig_wsec = settings.razorpay_webhook_secret
    settings.payment_provider = "razorpay"
    settings.razorpay_key_id = "rzp_test_key"
    settings.razorpay_key_secret = SecretStr("rzp_test_secret")
    settings.razorpay_webhook_secret = SecretStr("whsec_test_123")
    try:
        refund_payload = json.dumps(
            {
                "id": "evt_refund_1",
                "event": "payment.refunded",
                "payload": {"payment": {"entity": {"id": "pay_1", "order_id": order_id}}},
            }
        ).encode("utf-8")

        # Invalid signature rejected
        bad = client.post(
            "/api/v1/billing/webhooks/razorpay",
            content=refund_payload,
            headers={"X-Razorpay-Signature": "bad_sig"},
        )
        assert bad.status_code == 400

        # Valid refund webhook processed
        sig_refund = hmac.new(b"whsec_test_123", refund_payload, hashlib.sha256).hexdigest()
        ok_refund = client.post(
            "/api/v1/billing/webhooks/razorpay",
            content=refund_payload,
            headers={"X-Razorpay-Signature": sig_refund},
        )
        assert ok_refund.status_code == 200
        assert ok_refund.json()["status"] == "processed"

        # Replay with same event id -> idempotent already_processed
        replay = client.post(
            "/api/v1/billing/webhooks/razorpay",
            content=refund_payload,
            headers={"X-Razorpay-Signature": sig_refund},
        )
        assert replay.status_code == 200
        assert replay.json()["status"] == "already_processed"

        # Out-of-order late payment.captured does NOT resurrect refunded subscription
        cap_payload = json.dumps(
            {
                "id": "evt_cap_late",
                "event": "payment.captured",
                "payload": {"payment": {"entity": {"id": "pay_1", "order_id": order_id}}},
            }
        ).encode("utf-8")
        sig_cap = hmac.new(b"whsec_test_123", cap_payload, hashlib.sha256).hexdigest()
        late = client.post(
            "/api/v1/billing/webhooks/razorpay",
            content=cap_payload,
            headers={"X-Razorpay-Signature": sig_cap},
        )
        assert late.status_code == 200
        sub_res = client.get("/api/v1/billing/subscription", headers=headers)
        assert sub_res.json()["status"] == "refunded"
    finally:
        settings.payment_provider = orig_provider
        settings.razorpay_key_id = orig_kid
        settings.razorpay_key_secret = orig_ksec
        settings.razorpay_webhook_secret = orig_wsec


@pytest.mark.asyncio
async def test_lifecycle_job_reminders_expiry_downgrade_and_atomic_quota(app) -> None:
    from app.db.session import get_db

    # Use test app's overridden get_db session factory
    override_db = app.dependency_overrides[get_db]
    gen = override_db()
    db = await gen.__anext__()
    try:
        from app.models.user import User

        user = User(
            email="lifecycle@example.com",
            normalized_email="lifecycle@example.com",
            full_name="Lifecycle Tester",
        )
        db.add(user)
        await db.commit()
        await db.refresh(user)

        now = datetime(2026, 11, 1, 10, 0, tzinfo=timezone.utc)
        sub = Subscription(
            user_id=user.id,
            plan_id="premium_annual",
            status="active",
            period_start=now - timedelta(days=358),
            period_end=now + timedelta(days=7),
            provider="fake",
            price_paid_paise=99900,
            created_at=now - timedelta(days=358),
            updated_at=now - timedelta(days=358),
        )
        db.add(sub)
        await db.commit()

        # 7-day reminder fires once (idempotent on second run)
        r1 = await run_subscription_lifecycle_job(db, now=now)
        assert r1["reminders_sent"] == 1
        r2 = await run_subscription_lifecycle_job(db, now=now)
        assert r2["reminders_sent"] == 0

        # Expiry after period_end
        r3 = await run_subscription_lifecycle_job(db, now=now + timedelta(days=8))
        assert r3["expired"] == 1
        await db.refresh(sub)
        assert sub.status == "expired"

        notifs = (
            await db.execute(select(BillingNotification).where(BillingNotification.user_id == user.id))
        ).scalars().all()
        assert len(notifs) == 2

        # Atomic usage counter never overflows 3 under repeated calls
        for _ in range(3):
            await consume_metered_quota(db, user.id, "uploads_per_month", now=now)
        from app.core.errors import PlanLimitException

        with pytest.raises(PlanLimitException) as exc_info:
            await consume_metered_quota(db, user.id, "uploads_per_month", now=now)
        assert exc_info.value.code == "plan_limit_reached"

        # Read-only assistant tool & admin counts
        tool_res = await handle_get_plan_status(
            ToolContext(session=db, user_id=user.id, request_id="test-req"), PlanStatusToolInput()
        )
        assert tool_res.data["plan"] == "free"
        counts = await get_admin_subscription_counts(db)
        assert counts.get("expired", 0) >= 1
    finally:
        await gen.aclose()


@pytest.mark.asyncio
async def test_concurrent_uploads_respect_atomic_limit(tmp_path) -> None:
    import os

    from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
    from sqlalchemy.pool import NullPool

    from app.db.session import Base, get_db
    from app.models.billing import Plan
    from tests.conftest import APP_TABLES

    pg_url = os.getenv("PFA_DATABASE_URL", "").strip()
    is_pg = pg_url.startswith("postgresql")
    db_url = pg_url if is_pg else f"sqlite+aiosqlite:///{tmp_path / 'conc.db'}"
    engine = create_async_engine(
        db_url,
        poolclass=NullPool,
        connect_args={} if is_pg else {"timeout": 30},
    )
    if not is_pg:
        async with engine.begin() as conn:
            await conn.run_sync(lambda sc: Base.metadata.create_all(sc, tables=APP_TABLES))
        session_factory = async_sessionmaker(engine, expire_on_commit=False)
        async with session_factory() as s:
            s.add_all(
                [
                    Plan(id="free", name="Float Free", price_paise=0, duration_days=0, tax_inclusive=True, version=1),
                    Plan(
                        id="premium_annual",
                        name="Float Premium Annual",
                        price_paise=99900,
                        duration_days=365,
                        tax_inclusive=True,
                        version=1,
                    ),
                ]
            )
            await s.commit()
    else:
        session_factory = async_sessionmaker(engine, expire_on_commit=False)

    conc_settings = Settings(
        app_env="test",
        database_url=db_url,
        jwt_secret_key="test-secret-key-for-unit-tests-only-min32chars",
        internal_metrics_token="test-internal-metrics-token",
        payment_provider="fake",
        _env_file=None,
    )
    conc_app = create_app(conc_settings)

    async def override_get_db():
        async with session_factory() as session:
            yield session

    conc_app.dependency_overrides[get_db] = override_get_db

    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=conc_app), base_url="http://testserver"
        ) as ac:
            reg = await ac.post(
                "/api/v1/auth/register",
                json={
                    "email": "concurrent@example.com",
                    "password": "StrongPass!123",
                    "full_name": "Concurrent Tester",
                    "age_confirmed": True,
                    "age_confirmation_version": "v1",
                },
            )
            assert reg.status_code == 201
            headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
            await ac.post(
                "/api/v1/auth/consent",
                headers=headers,
                json={"terms_accepted": True, "ai_data_processing_consent": True, "consent_version": "v1.0"},
            )
            acc = await ac.post(
                "/api/v1/plan/accounts",
                headers=headers,
                json={"name": "Main", "account_type": "savings", "institution": "SBI"},
            )
            assert acc.status_code == 201
            account_id = acc.json()["id"]

            async def do_upload(idx: int) -> int:
                csv = f"date,amount,description,type\n2026-11-1{idx},100.00,Item {idx},debit\n"
                res = await ac.post(
                    "/api/v1/plan/upload-statement",
                    headers=headers,
                    json={"account_id": account_id, "format": "csv", "content": csv},
                )
                return res.status_code

            statuses = await asyncio.gather(*(do_upload(i) for i in range(6)))
            assert statuses.count(200) == 3
            assert statuses.count(403) == 3

            ent = await ac.get("/api/v1/me/entitlements", headers=headers)
            assert ent.status_code == 200
            assert ent.json()["usage"]["uploads_per_month"] == 3
    finally:
        await engine.dispose()
