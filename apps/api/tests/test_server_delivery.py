import re
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
SCRIPTS_SERVER = REPO_ROOT / "scripts" / "server"
if str(SCRIPTS_SERVER) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_SERVER))

import prelaunch_check  # noqa: E402


def test_prelaunch_check_valid_and_invalid_fixtures(tmp_path: Path) -> None:
    valid_env = tmp_path / "valid.env"
    valid_env.write_text(
        "\n".join(
            [
                "PFA_APP_ENV=production",
                "PFA_DEBUG=false",
                "PFA_DATABASE_URL=postgresql+psycopg://float:StrongPass123456@postgres:5432/float",
                "POSTGRES_PASSWORD=StrongPass123456",
                "PFA_JWT_SECRET_KEY=" + ("a" * 40),
                "PFA_ALLOWED_HOSTS=api.myfloat.in",
                "PFA_TRUSTED_PROXY_HOSTS=172.28.0.0/24",
                "PFA_CORS_ALLOWED_ORIGINS=https://app.myfloat.in",
                "FLOAT_WEB_DOMAIN=app.myfloat.in",
                "FLOAT_API_DOMAIN=api.myfloat.in",
            ]
        ),
        encoding="utf-8",
    )
    assert prelaunch_check.main(["--env-file", str(valid_env), "--skip-network", "--skip-ports"]) == 0

    bad_env = tmp_path / "bad.env"
    bad_env.write_text(
        "\n".join(
            [
                "PFA_APP_ENV=development",
                "PFA_DEBUG=true",
                "PFA_DATABASE_URL=sqlite+aiosqlite:///dev.db",
                "POSTGRES_PASSWORD=REPLACE_WITH_STRONG_RANDOM_PASSWORD",
                "PFA_JWT_SECRET_KEY=short",
                "PFA_ALLOWED_HOSTS=*",
                "PFA_TRUSTED_PROXY_HOSTS=*",
                "PFA_CORS_ALLOWED_ORIGINS=http://app.myfloat.in",
                "FLOAT_WEB_DOMAIN=app.example.com",
                "FLOAT_API_DOMAIN=api.example.com",
            ]
        ),
        encoding="utf-8",
    )
    assert prelaunch_check.main(["--env-file", str(bad_env), "--skip-network", "--skip-ports"]) == 1
    errs = prelaunch_check.validate_env_rules(prelaunch_check.parse_env_file(bad_env))
    assert len(errs) >= 8


def test_ship_script_and_no_secret_echoes_in_server_scripts() -> None:
    ship_sh = (SCRIPTS_SERVER / "ship.sh").read_text(encoding="utf-8")
    assert "--exclude='.env'" in ship_sh
    assert "deploy" in ship_sh and "scripts/server" in ship_sh

    secret_vars = (
        "PFA_JWT_SECRET_KEY",
        "POSTGRES_PASSWORD",
        "PFA_ADMIN_SESSION_SECRET_KEY",
        "PFA_GROQ_API_KEY",
        "PFA_DATABASE_URL",
        "INPUT_GROQ_KEY",
        "JWT_SECRET",
        "PG_PASS",
        "ADMIN_SECRET",
    )
    for script in SCRIPTS_SERVER.glob("*.sh"):
        text = script.read_text(encoding="utf-8")
        for line in text.splitlines():
            stripped = line.strip()
            if stripped.startswith("#"):
                continue
            if re.match(r"^(echo|printf)\b", stripped):
                for var in secret_vars:
                    assert f"${var}" not in stripped and f"${{{var}}}" not in stripped, (
                        f"{script.name} must never echo secret variable {var}"
                    )


def test_systemd_units_exist() -> None:
    svc = (REPO_ROOT / "deploy" / "systemd" / "float.service").read_text(encoding="utf-8")
    assert "WorkingDirectory=/opt/float/current" in svc
    timer = (REPO_ROOT / "deploy" / "systemd" / "float-backup.timer").read_text(encoding="utf-8")
    assert "OnCalendar=" in timer
