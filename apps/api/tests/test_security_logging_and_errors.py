"""Tests for PII-safe logging redaction and provider-neutral error tracking."""

from __future__ import annotations

import logging
from typing import Any
from unittest.mock import patch

import pytest
from httpx import ASGITransport, AsyncClient
from pydantic import SecretStr

from app.core.config import Settings
from app.core.error_tracking import (
    before_send_scrub,
    capture_exception_safe,
    init_error_tracking,
)
from app.core.middleware import JsonFormatter, PIIRedactionFilter
from app.main import app


@pytest.mark.asyncio
async def test_logging_redacts_pii_and_errors_stay_generic(
    caplog: pytest.LogCaptureFixture,
) -> None:
    logger = logging.getLogger("float.test.pii")
    pii_filter = PIIRedactionFilter()
    logger.addFilter(pii_filter)
    formatter = JsonFormatter()

    secret_email = "priya.nair@example.com"
    secret_phone = "+919876543210"
    secret_jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyLTEyMyJ9.signaturepartxyz"
    secret_acct = "12345678901234"
    secret_sms = "Debited Rs 4500 from A/c 12345678901234"

    with caplog.at_level(logging.INFO):
        logger.info(
            "User %s phone %s token Bearer %s",
            secret_email,
            secret_phone,
            secret_jwt,
            extra={
                "extra_data": {
                    "email": secret_email,
                    "phone_number": secret_phone,
                    "sms_body": secret_sms,
                    "raw_text": "UPI-SECRET-MERCHANT-9876543210",
                    "authorization": f"Bearer {secret_jwt}",
                    "account_number": secret_acct,
                }
            },
        )

    formatted_logs = "\n".join(formatter.format(rec) for rec in caplog.records)
    for sensitive in (secret_email, secret_phone, secret_jwt, secret_acct, secret_sms, "UPI-SECRET-MERCHANT"):
        assert sensitive not in formatted_logs

    # Also verify HTTP error response on malformed/unauthorized call stays generic without PII
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        res = await client.post(
            "/api/v1/auth/login",
            json={"email": secret_email, "password": "WrongPassword123!"},
            headers={"Authorization": f"Bearer {secret_jwt}"},
        )
    assert res.status_code in (401, 422)
    body_text = res.text
    assert secret_email not in body_text
    assert secret_jwt not in body_text
    assert "Traceback" not in body_text


def test_error_tracking_disabled_by_default_and_fail_closed() -> None:
    default_settings = Settings(app_env="test")
    assert default_settings.error_tracking_enabled is False
    assert init_error_tracking(default_settings) is False

    sent_events: list[dict[str, Any]] = []
    assert (
        capture_exception_safe(
            RuntimeError("boom priya@example.com"),
            settings=default_settings,
            user_id="user-opaque-1",
            sender=sent_events.append,
        )
        is False
    )
    assert sent_events == []

    # When enabled, scrubbing strips request body and PII, keeping only opaque user_id
    enabled_settings = Settings(
        app_env="test",
        error_tracking_enabled=True,
        sentry_dsn=SecretStr("https://public@example.ingest.sentry.io/1"),
    )
    assert (
        capture_exception_safe(
            RuntimeError("Failed for priya@example.com +919876543210"),
            settings=enabled_settings,
            user_id="user-opaque-42",
            extra={"request_body": "secret upload", "email": "priya@example.com"},
            sender=sent_events.append,
        )
        is True
    )
    assert len(sent_events) == 1
    ev = sent_events[0]
    assert ev["user"] == {"id": "user-opaque-42"}
    serialized = str(ev)
    assert "priya@example.com" not in serialized
    assert "+919876543210" not in serialized
    assert "secret upload" not in serialized

    # before_send_scrub strips HTTP request bodies and email/username from user
    scrubbed = before_send_scrub(
        {
            "request": {
                "method": "POST",
                "url": "https://api.float.money/login",
                "data": {"password": "my-secret-password"},
                "headers": {"Authorization": "Bearer eyJabc.def.ghi"},
                "cookies": {"session": "secret"},
            },
            "user": {"id": "opaque-99", "email": "user@example.com", "ip_address": "1.2.3.4"},
        }
    )
    assert scrubbed is not None
    assert "data" not in scrubbed["request"]
    assert "headers" not in scrubbed["request"]
    assert "cookies" not in scrubbed["request"]
    assert scrubbed["user"] == {"id": "opaque-99"}

    # Fail-closed: if scrubbing raises, nothing is sent
    with patch("app.core.error_tracking.redact_pii", side_effect=RuntimeError("scrub crash")):
        assert before_send_scrub({"message": "oops"}) is None
        assert (
            capture_exception_safe(
                RuntimeError("oops"),
                settings=enabled_settings,
                user_id="opaque-99",
                sender=sent_events.append,
            )
            is False
        )
    assert len(sent_events) == 1
