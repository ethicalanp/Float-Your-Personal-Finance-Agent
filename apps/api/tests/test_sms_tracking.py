from __future__ import annotations

from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient

from app.api.v1.sms import _SMS_RATE_LIMIT


def _auth_headers(client: TestClient, email: str) -> dict[str, str]:
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": "StrongPassword!123",
            "full_name": "SMS Tester",
            "age_confirmed": True,
            "age_confirmation_version": "v1",
        },
    )
    assert reg.status_code == 201
    token = reg.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    client.post(
        "/api/v1/auth/consent",
        headers=headers,
        json={"terms": True, "privacy": True, "ai_data_processing": True, "age_confirmed": True},
    )
    return headers


def test_sms_config_consent_ingest_dedupe_and_purge(client: TestClient) -> None:
    _SMS_RATE_LIMIT.clear()
    h_a = _auth_headers(client, "sms_user_a@example.com")
    h_b = _auth_headers(client, "sms_user_b@example.com")

    # 1. Config endpoint returns allowlist & parser version
    cfg = client.get("/api/v1/plan/sms/config", headers=h_a)
    assert cfg.status_code == 200
    assert "HDFCBK" in cfg.json()["sender_allowlist"]
    assert "FEDBNK" in cfg.json()["sender_allowlist"]
    assert cfg.json()["parser_version"]

    # 2. Ingest without consent -> 403
    now = datetime(2026, 11, 15, 10, 30, 0, tzinfo=UTC)
    sample_txn = {
        "bank_name": "HDFC Bank",
        "account_last4": "4321",
        "amount_paise": 125000,
        "direction": "debit",
        "transaction_at": now.isoformat(),
        "counterparty": "<script>alert(1)</script>Swiggy\x00Orders",
        "channel": "UPI",
        "reference_id": "UTR998877",
        "status": "posted",
        "reported_balance_paise": 4500000,
    }
    no_consent = client.post("/api/v1/plan/sms-transactions", headers=h_a, json={"transactions": [sample_txn]})
    assert no_consent.status_code == 403

    # 3. Grant sms_tracking consent -> ingest succeeds, counterparty sanitized
    grant = client.post("/api/v1/plan/sms-consent", headers=h_a, json={"consent_version": "v1"})
    assert grant.status_code == 200
    assert grant.json()["granted"] is True

    ing1 = client.post("/api/v1/plan/sms-transactions", headers=h_a, json={"transactions": [sample_txn]})
    assert ing1.status_code == 200
    assert ing1.json()["imported_count"] == 1
    assert ing1.json()["duplicates_skipped"] == 0

    # 4. Idempotent repeat + +-2 min bank-SMS vs UPI duplicate
    ing2 = client.post(
        "/api/v1/plan/sms-transactions",
        headers=h_a,
        json={
            "transactions": [
                sample_txn,
                {
                    **sample_txn,
                    "bank_name": "GPay UPI",
                    "account_last4": "9999",
                    "reference_id": "UPI-DUP-2",
                    "transaction_at": (now + timedelta(minutes=1)).isoformat(),
                },
            ]
        },
    )
    assert ing2.status_code == 200
    assert ing2.json()["imported_count"] == 0
    assert ing2.json()["duplicates_skipped"] == 2

    # 5. Batch > 200 rejected (422)
    oversized = client.post(
        "/api/v1/plan/sms-transactions",
        headers=h_a,
        json={"transactions": [sample_txn] * 201},
    )
    assert oversized.status_code == 422

    # 6. Export includes sms_tracking consent & accounts
    exp = client.post("/api/v1/me/export", headers=h_a)
    assert exp.status_code == 200
    assert any(c["consent_type"] == "sms_tracking" for c in exp.json()["consents"])

    # 7. Cross-user isolation: User B purging does not delete User A's data
    client.post("/api/v1/plan/sms-consent", headers=h_b, json={"consent_version": "v1"})
    purge_b = client.delete("/api/v1/plan/sms-transactions", headers=h_b)
    assert purge_b.status_code == 200
    assert purge_b.json()["deleted_transactions"] == 0

    # 8. User A purges SMS data + withdraws consent
    purge_a = client.delete("/api/v1/plan/sms-transactions", headers=h_a)
    assert purge_a.status_code == 200
    assert purge_a.json()["deleted_transactions"] == 1

    withdraw = client.delete("/api/v1/plan/sms-consent", headers=h_a)
    assert withdraw.status_code == 200
    assert withdraw.json()["granted"] is False
    after_withdraw = client.post("/api/v1/plan/sms-transactions", headers=h_a, json={"transactions": [sample_txn]})
    assert after_withdraw.status_code == 403


def test_sms_ingest_accepts_gzip_content_encoding(client: TestClient) -> None:
    """Verify GzipRequestMiddleware decompresses Content-Encoding: gzip payloads safely."""
    import gzip
    import json

    reg = client.post(
        "/api/v1/auth/register",
        json={"email": "smsgzip@example.com", "password": "StrongPassword123!", "full_name": "SMS Gzip"},
    )
    assert reg.status_code == 201
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    client.post(
        "/api/v1/auth/consent",
        headers=headers,
        json={"terms_accepted": True, "privacy_accepted": True, "ai_data_processing_consent": True},
    )
    client.post("/api/v1/plan/sms-consent", headers=headers, json={"consent_version": "v1"})

    payload = json.dumps(
        {
            "transactions": [
                {
                    "bank_name": "HDFC Bank",
                    "account_last4": "4321",
                    "amount_paise": 25000,
                    "direction": "debit",
                    "transaction_at": "2026-12-01T10:00:00+05:30",
                    "counterparty": "Swiggy",
                    "channel": "UPI",
                    "reference_id": "GZIP-UTR-1",
                    "status": "posted",
                }
            ]
        }
    ).encode("utf-8")
    compressed = gzip.compress(payload)
    res = client.post(
        "/api/v1/plan/sms-transactions",
        headers={**headers, "Content-Encoding": "gzip", "Content-Type": "application/json"},
        content=compressed,
    )
    assert res.status_code == 200
    assert res.json()["imported_count"] == 1

