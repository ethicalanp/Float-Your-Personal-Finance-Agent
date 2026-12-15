from pathlib import Path

import yaml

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
