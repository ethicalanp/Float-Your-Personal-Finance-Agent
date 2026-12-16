import json
import re
from pathlib import Path

import pytest
import yaml
from pydantic import ValidationError

from app.core.config import Settings

REPO_ROOT = Path(__file__).resolve().parents[3]


def test_compose_prod_and_lean_configs() -> None:
    prod = yaml.safe_load((REPO_ROOT / "deploy" / "compose.prod.yml").read_text(encoding="utf-8"))
    lean = yaml.safe_load((REPO_ROOT / "deploy" / "compose.lean.yml").read_text(encoding="utf-8"))

    assert set(prod["services"].keys()) == {"postgres", "api", "web", "worker", "caddy"}
    for svc_name, svc in prod["services"].items():
        assert "build" not in svc, f"{svc_name} in compose.prod.yml must pull from ECR, not build"
        assert "mem_limit" in svc, f"{svc_name} in compose.prod.yml must define mem_limit"

    assert set(lean["services"].keys()) == {"postgres", "api", "caddy"}
    for svc_name, svc in lean["services"].items():
        assert "build" not in svc, f"{svc_name} in compose.lean.yml must pull from ECR, not build"
        assert "mem_limit" in svc, f"{svc_name} in compose.lean.yml must define mem_limit"

    api_cmd = " ".join(lean["services"]["api"]["command"])
    assert "--workers 1" in api_cmd
    pg_cmd = " ".join(lean["services"]["postgres"]["command"])
    assert "shared_buffers=128MB" in pg_cmd
    assert "max_connections=30" in pg_cmd


def test_build_images_workflow_yaml_and_server_scripts() -> None:
    wf = yaml.safe_load((REPO_ROOT / "docs" / "ci" / "build-images.yml").read_text(encoding="utf-8"))
    assert wf["permissions"] == {"contents": "read"}
    assert wf["jobs"]["push_ecr"]["permissions"]["id-token"] == "write"
    all_steps = [s for job in wf["jobs"].values() for s in job.get("steps", [])]
    step_uses = [s.get("uses", "") for s in all_steps]
    assert any(u.startswith("aws-actions/configure-aws-credentials@") for u in step_uses)
    assert any(u.startswith("aquasecurity/trivy-action@") for u in step_uses)

    bootstrap = (REPO_ROOT / "scripts" / "server" / "bootstrap.sh").read_text(encoding="utf-8")
    assert "PermitRootLogin no" in bootstrap
    assert "PasswordAuthentication no" in bootstrap
    assert "Amazon Linux 2023" in bootstrap

    preflight = (REPO_ROOT / "scripts" / "server" / "preflight.sh").read_text(encoding="utf-8")
    assert "169.254.169.254" in preflight
    assert "PFA_TRUSTED_PROXY_HOSTS" in preflight

    offline_script = (REPO_ROOT / "scripts" / "verify_offline_embedder.sh").read_text(encoding="utf-8")
    assert "--network none" in offline_script
    assert "LocalEmbedder" in offline_script


def test_production_refuses_http_and_wildcard_cors_origins() -> None:
    base_kwargs = {
        "app_env": "production",
        "database_url": "postgresql+psycopg://user:pass@localhost:5432/float",
        "jwt_secret_key": "x" * 32,
        "allowed_hosts": "api.example.com",
        "trusted_proxy_hosts": "172.28.0.0/24",
        "_env_file": None,
    }
    with pytest.raises(ValidationError, match="https://"):
        Settings(**base_kwargs, cors_allowed_origins="http://app.example.com")  # type: ignore[arg-type]

    with pytest.raises(ValidationError, match="wildcard"):
        Settings(**base_kwargs, cors_allowed_origins="*")  # type: ignore[arg-type]


def test_caddyfile_deploy_yml_and_cloudwatch_config() -> None:
    caddy = (REPO_ROOT / "deploy" / "Caddyfile").read_text(encoding="utf-8")
    assert "{$FLOAT_DOMAIN}, www.{$FLOAT_DOMAIN}" in caddy
    assert "redir https://{$FLOAT_WEB_DOMAIN}{uri} 301" in caddy
    assert "handle_path /download/*" in caddy
    assert "max_size 15MB" in caddy
    assert "roll_size 10mb" in caddy
    assert "handle /ready" in caddy

    deploy_wf = yaml.safe_load((REPO_ROOT / "docs" / "ci" / "deploy.yml").read_text(encoding="utf-8"))
    assert deploy_wf["jobs"]["deploy_production"]["environment"] == "production"
    assert deploy_wf["jobs"]["deploy_production"]["permissions"]["id-token"] == "write"

    cw = json.loads((REPO_ROOT / "deploy" / "cloudwatch-agent-config.json").read_text(encoding="utf-8"))
    assert cw["metrics"]["namespace"] == "Float/EC2"


def test_docs_ci_pins_non_official_actions_by_full_sha() -> None:
    official_owners = ("actions/", "docker/", "aws-actions/", "github/")
    sha_ref_re = re.compile(r"^[0-9a-f]{40}$")

    for wf_path in sorted((REPO_ROOT / "docs" / "ci").glob("*.yml")):
        data = yaml.safe_load(wf_path.read_text(encoding="utf-8"))
        jobs = data.get("jobs", {}) if isinstance(data, dict) else {}
        for job in jobs.values():
            for step in job.get("steps", []):
                uses = step.get("uses")
                if not uses or "@" not in uses:
                    continue
                action, ref = uses.split("@", 1)
                if action.startswith(official_owners):
                    continue
                assert sha_ref_re.match(ref), (
                    f"{wf_path.name}: third-party action {uses} must pin a full 40-char commit SHA"
                )
