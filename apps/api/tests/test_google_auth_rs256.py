from types import SimpleNamespace
from unittest.mock import patch

import jwt
from cryptography.hazmat.primitives.asymmetric import rsa

from app.services.google_auth import verify_google_id_token


def test_pyjwt_supports_rs256_for_google_id_tokens() -> None:
    """Ensure cryptography backend is installed so RS256 Google ID tokens verify without MissingCryptographyError."""
    assert jwt.algorithms.has_crypto is True

    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    public_key = private_key.public_key()
    token = jwt.encode(
        {
            "iss": "https://accounts.google.com",
            "aud": "test-client-id",
            "sub": "google-sub-123",
            "email": "user@example.com",
            "email_verified": True,
        },
        private_key,
        algorithm="RS256",
        headers={"kid": "test-kid"},
    )

    with (
        patch("app.services.google_auth.get_settings") as mock_settings,
        patch("app.services.google_auth.PyJWKClient") as mock_jwks_cls,
    ):
        mock_settings.return_value = SimpleNamespace(
            app_env="production",
            google_client_id="test-client-id",
            google_client_ids="",
            jwt_secret_key="unused-in-rs256",
        )
        mock_jwks_cls.return_value.get_signing_key_from_jwt.return_value = SimpleNamespace(
            key=public_key
        )
        payload = verify_google_id_token(token)

    assert payload["sub"] == "google-sub-123"
    assert payload["email"] == "user@example.com"
