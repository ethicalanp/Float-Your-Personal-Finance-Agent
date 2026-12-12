import re
from pathlib import Path

from pydantic_core import PydanticUndefined

from app.core.config import Settings

REPO_ROOT = Path(__file__).resolve().parents[3]
PROD_ENV_EXAMPLE = REPO_ROOT / "deploy" / ".env.production.example"

SECRET_PATTERNS = (
    re.compile(r"gsk_[A-Za-z0-9]{20,}"),
    re.compile(r"sk_(?:live|test)_[A-Za-z0-9]{16,}"),
    re.compile(r"AIza[0-9A-Za-z\-_]{25,}"),
    re.compile(r"AKIA[0-9A-Z]{16}"),
    re.compile(r"ghp_[A-Za-z0-9]{20,}"),
    re.compile(r"lsv2_[A-Za-z0-9_]{20,}"),
    re.compile(r"https://[A-Za-z0-9]+@o\d+\.ingest\.sentry\.io/\d+"),
)


def _parse_env_example(path: Path) -> dict[str, str]:
    entries: dict[str, str] = {}
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        entries[key.strip()] = val.strip()
    return entries


def test_prod_env_example_covers_required_and_key_settings() -> None:
    assert PROD_ENV_EXAMPLE.exists(), f"Missing {PROD_ENV_EXAMPLE}"
    entries = _parse_env_example(PROD_ENV_EXAMPLE)

    # Every Settings field without a default must appear in deploy/.env.production.example
    for field_name, field_info in Settings.model_fields.items():
        env_key = f"PFA_{field_name.upper()}"
        if field_info.default is PydanticUndefined and field_info.default_factory is None:
            assert env_key in entries, f"Required Settings field {env_key} missing from .env.production.example"

    # Key production/beta settings must also be documented in deploy/.env.production.example
    for key in (
        "PFA_APP_ENV",
        "PFA_DATABASE_URL",
        "PFA_JWT_SECRET_KEY",
        "PFA_ALLOWED_HOSTS",
        "PFA_CORS_ALLOWED_ORIGINS",
        "PFA_TRUSTED_PROXY_HOSTS",
        "PFA_ERROR_TRACKING_ENABLED",
        "PFA_SENTRY_DSN",
        "PFA_BORROW_MODEL_ENABLED",
        "PFA_ACCOUNT_DELETION_GRACE_DAYS",
        "PFA_PAYMENT_PROVIDER",
        "ECR_REGISTRY",
        "IMAGE_TAG",
    ):
        assert key in entries, f"Missing {key} in deploy/.env.production.example"


def test_prod_env_example_contains_no_real_secrets() -> None:
    entries = _parse_env_example(PROD_ENV_EXAMPLE)
    for key, val in entries.items():
        for pattern in SECRET_PATTERNS:
            assert not pattern.search(val), f"{key} in .env.production.example looks like a real secret"
        if "SECRET" in key or "PASSWORD" in key or "TOKEN" in key or "KEY" in key:
            if val:
                assert "REPLACE_WITH" in val or val in ("false", "true"), (
                    f"{key} should use a REPLACE_WITH_* placeholder or empty value"
                )
