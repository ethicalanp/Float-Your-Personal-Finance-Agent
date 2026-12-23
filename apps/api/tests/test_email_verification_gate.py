import re
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.services.email_service import FakeEmailStore


def test_signup_requires_email_verification_when_email_provider_enabled(client: TestClient) -> None:
    FakeEmailStore.clear()
    fake_settings = Settings(
        app_env="test",
        email_provider="fake",
        web_base_url="https://app.floatfinance.website",
    )
    email = "verify-gate-user@example.com"
    password = "StrongPassword!123"

    with patch("app.api.v1.auth.get_settings", return_value=fake_settings):
        reg_res = client.post(
            "/api/v1/auth/register",
            json={
                "email": email,
                "password": password,
                "full_name": "Verify User",
                "terms_accepted": True,
                "privacy_accepted": True,
                "ai_data_processing_consent": True,
                "age_confirmed": True,
            },
        )
        assert reg_res.status_code == 201
        assert reg_res.json()["access_token"] == ""
        assert len(FakeEmailStore.sent) == 1

        login_before = client.post(
            "/api/v1/auth/login",
            json={"email": email, "password": password},
        )
        assert login_before.status_code == 403
        assert "verify your email" in login_before.json()["error"]["message"].lower()

        match = re.search(r"token=([A-Za-z0-9_\-]+)", FakeEmailStore.sent[0]["text"])
        assert match is not None
        confirm_res = client.post(
            "/api/v1/auth/verify-email/confirm",
            json={"token": match.group(1)},
        )
        assert confirm_res.status_code == 200

        login_after = client.post(
            "/api/v1/auth/login",
            json={"email": email, "password": password},
        )
        assert login_after.status_code == 200
        assert login_after.json()["access_token"]
