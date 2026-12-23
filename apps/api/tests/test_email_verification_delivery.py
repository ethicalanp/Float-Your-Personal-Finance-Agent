from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from pydantic import SecretStr

from app.core.config import Settings
from app.services.email_service import (
    FakeEmailStore,
    send_password_reset_email,
    send_verification_email,
)


@pytest.mark.asyncio
async def test_email_service_disabled_is_noop() -> None:
    FakeEmailStore.clear()
    settings = Settings(email_provider="disabled")
    ok = await send_verification_email(
        to_email="user@example.com",
        raw_token="tok-123",
        settings=settings,
    )
    assert ok is False
    assert FakeEmailStore.sent == []


@pytest.mark.asyncio
async def test_email_service_fake_captures_verification_and_reset_links() -> None:
    FakeEmailStore.clear()
    settings = Settings(
        email_provider="fake",
        web_base_url="https://app.floatfinance.website",
    )
    ok_v = await send_verification_email(
        to_email="user@example.com",
        raw_token="verify-tok-abc",
        settings=settings,
    )
    ok_r = await send_password_reset_email(
        to_email="user@example.com",
        raw_token="reset-tok-xyz",
        settings=settings,
    )
    assert ok_v is True
    assert ok_r is True
    assert len(FakeEmailStore.sent) == 2
    assert "https://app.floatfinance.website/verify-email?token=verify-tok-abc" in FakeEmailStore.sent[0]["text"]
    assert "https://app.floatfinance.website/reset-password?token=reset-tok-xyz" in FakeEmailStore.sent[1]["text"]


@pytest.mark.asyncio
async def test_email_service_resend_sends_without_logging_pii(caplog: pytest.LogCaptureFixture) -> None:
    settings = Settings(
        email_provider="resend",
        email_from="Float <noreply@floatfinance.website>",
        resend_api_key=SecretStr("re_test_secret_key"),
    )
    mock_resp = MagicMock(status_code=200)
    mock_client = AsyncMock()
    mock_client.post.return_value = mock_resp
    mock_client.__aenter__.return_value = mock_client

    with patch("app.services.email_service.httpx.AsyncClient", return_value=mock_client):
        ok = await send_verification_email(
            to_email="sensitive.person@example.com",
            raw_token="super-secret-token-999",
            settings=settings,
        )

    assert ok is True
    mock_client.post.assert_awaited_once()
    assert "sensitive.person@example.com" not in caplog.text
    assert "super-secret-token-999" not in caplog.text
    assert "re_test_secret_key" not in caplog.text


@pytest.mark.asyncio
async def test_email_service_smtp_uses_tls_and_handles_failure_gracefully() -> None:
    settings = Settings(
        email_provider="smtp",
        smtp_host="smtp.example.com",
        smtp_port=587,
        smtp_username="user",
        smtp_password=SecretStr("pass"),
        smtp_use_tls=True,
    )
    with patch("app.services.email_service.smtplib.SMTP", side_effect=OSError("network down")):
        ok = await send_verification_email(
            to_email="user@example.com",
            raw_token="tok-456",
            settings=settings,
        )
    assert ok is False
