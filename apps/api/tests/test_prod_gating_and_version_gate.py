"""Tests for production gating rules and minimum client version gate."""

from __future__ import annotations

import pytest
from httpx import ASGITransport, AsyncClient

from app.core.config import INSECURE_DEV_JWT_SECRET, Settings
from app.main import create_app


def _valid_prod_kwargs(**overrides: object) -> dict[str, object]:
    base: dict[str, object] = {
        "app_env": "production",
        "debug": False,
        "jwt_secret_key": "x" * 40,
        "database_url": "postgresql+psycopg://float:secret@postgres:5432/float",
        "allowed_hosts": "api.float.money",
        "trusted_proxy_hosts": "10.0.0.1",
        "cors_allowed_origins": "https://app.float.money",
        "payment_provider": "disabled",
        "admin_enabled": False,
        "min_supported_app_version": "1.2.0",
        "latest_app_version": "1.4.0",
        "app_update_url": "https://float.money/update",
    }
    base.update(overrides)
    return base


def test_production_config_valid_defaults() -> None:
    settings = Settings(**_valid_prod_kwargs())  # type: ignore[arg-type]
    assert settings.docs_enabled is False
    assert settings.cookie_secure is True


@pytest.mark.parametrize(
    ("override", "match"),
    [
        ({"debug": True}, "debug must be false"),
        ({"jwt_secret_key": INSECURE_DEV_JWT_SECRET}, "PFA_JWT_SECRET_KEY"),
        ({"jwt_secret_key": "short"}, "PFA_JWT_SECRET_KEY"),
        ({"database_url": "sqlite+aiosqlite:///./test.db"}, "PFA_DATABASE_URL"),
        ({"allowed_hosts": "*"}, "PFA_ALLOWED_HOSTS"),
        ({"allowed_hosts": ""}, "PFA_ALLOWED_HOSTS"),
        ({"trusted_proxy_hosts": "*"}, "PFA_TRUSTED_PROXY_HOSTS"),
        ({"trusted_proxy_hosts": ""}, "PFA_TRUSTED_PROXY_HOSTS"),
        ({"cors_allowed_origins": "*"}, "PFA_CORS_ALLOWED_ORIGINS"),
        ({"cors_allowed_origins": ""}, "PFA_CORS_ALLOWED_ORIGINS"),
        ({"payment_provider": "fake"}, "PFA_PAYMENT_PROVIDER=fake"),
        ({"admin_enabled": True, "admin_session_secret_key": None}, "PFA_ADMIN_SESSION_SECRET_KEY"),
        (
            {
                "admin_enabled": True,
                "admin_session_secret_key": "y" * 40,
                "admin_allowed_ips": "*",
            },
            "PFA_ADMIN_ALLOWED_IPS",
        ),
    ],
)
def test_production_config_matrix_rejects_insecure_settings(
    override: dict[str, object], match: str
) -> None:
    with pytest.raises(ValueError, match=match):
        Settings(**_valid_prod_kwargs(**override))  # type: ignore[arg-type]


@pytest.mark.asyncio
async def test_production_app_disables_docs_sets_hsts_and_enforces_hosts() -> None:
    settings = Settings(**_valid_prod_kwargs())  # type: ignore[arg-type]
    app = create_app(settings)
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="https://api.float.money") as client:
        docs_res = await client.get("/docs")
        openapi_res = await client.get("/openapi.json")
        cfg_res = await client.get("/meta/client-config")
        bad_host_res = await client.get(
            "/meta/client-config", headers={"Host": "evil.example.com"}
        )

    assert docs_res.status_code == 404
    assert openapi_res.status_code == 404
    assert cfg_res.status_code == 200
    assert cfg_res.headers.get("Strict-Transport-Security") == "max-age=31536000; includeSubDomains"
    assert bad_host_res.status_code == 400


@pytest.mark.asyncio
async def test_client_version_gate_426_and_exemptions() -> None:
    settings = Settings(**_valid_prod_kwargs())  # type: ignore[arg-type]
    app = create_app(settings)
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="https://api.float.money") as client:
        # Config endpoint returns expected fields and is exempt from 426
        cfg_res = await client.get(
            "/api/v1/meta/client-config", headers={"X-Float-App-Version": "0.9.0"}
        )
        assert cfg_res.status_code == 200
        assert cfg_res.json() == {
            "min_supported_version": "1.2.0",
            "latest_version": "1.4.0",
            "update_url": "https://float.money/update",
        }

        # Outdated mobile client receives 426 update_required
        outdated_res = await client.get(
            "/api/v1/auth/capabilities", headers={"X-Float-App-Version": "1.1.9"}
        )
        assert outdated_res.status_code == 426
        body = outdated_res.json()
        assert body["error"]["code"] == "update_required"

        # Supported mobile client passes version gate
        ok_res = await client.get(
            "/api/v1/auth/capabilities", headers={"X-Float-App-Version": "1.2.0"}
        )
        assert ok_res.status_code == 200

        # Web / unversioned client (no header) is exempt
        web_res = await client.get("/api/v1/auth/capabilities")
        assert web_res.status_code == 200
