import json
import re
from pathlib import Path

import yaml

REPO_ROOT = Path(__file__).resolve().parents[3]
POLICIES_DIR = REPO_ROOT / "infra-policies"
DEPLOY_WORKFLOW = REPO_ROOT / "docs" / "ci" / "deploy.yml"
DEPLOY_SCRIPT = REPO_ROOT / "scripts" / "server" / "deploy.sh"

SHA40_RE = re.compile(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+@[0-9a-f]{40}$")


def test_github_deploy_trust_policy_scoped_to_production_env() -> None:
    trust = json.loads((POLICIES_DIR / "github-deploy-trust.json").read_text(encoding="utf-8"))
    stmts = trust["Statement"]
    assert len(stmts) == 1
    cond = stmts[0]["Condition"]["StringEquals"]
    assert cond["token.actions.githubusercontent.com:aud"] == "sts.amazonaws.com"
    assert (
        cond["token.actions.githubusercontent.com:sub"]
        == "repo:ethicalanp/Float-Your-Personal-Finance-Agent:environment:production"
    )


def test_github_deploy_policy_least_privilege() -> None:
    policy = json.loads((POLICIES_DIR / "github-deploy-policy.json").read_text(encoding="utf-8"))
    stmts = policy["Statement"]
    actions_seen: set[str] = set()
    for stmt in stmts:
        acts = stmt["Action"] if isinstance(stmt["Action"], list) else [stmt["Action"]]
        for act in acts:
            assert act != "*"
            assert not act.startswith("s3:Delete")
            actions_seen.add(act)
    assert {
        "s3:PutObject",
        "ssm:SendCommand",
        "ssm:GetCommandInvocation",
        "ssm:ListCommandInvocations",
        "ecr:DescribeImages",
    }.issubset(actions_seen)


def test_ec2_runtime_policy_allows_release_get_only() -> None:
    policy = json.loads((POLICIES_DIR / "ec2-runtime-policy.json").read_text(encoding="utf-8"))
    found_release_get = False
    for stmt in policy["Statement"]:
        acts = stmt["Action"] if isinstance(stmt["Action"], list) else [stmt["Action"]]
        for act in acts:
            assert not act.startswith("s3:Delete"), "EC2 runtime role must not have s3:Delete*"
        if stmt.get("Resource") == "arn:aws:s3:::RELEASE_BUCKET_NAME/releases/*":
            assert acts == ["s3:GetObject"]
            found_release_get = True
    assert found_release_get, "ec2-runtime-policy.json must grant s3:GetObject on releases/*"


def test_deploy_workflow_yaml_pins_and_vars_only() -> None:
    raw = DEPLOY_WORKFLOW.read_text(encoding="utf-8")
    assert "${{ secrets." not in raw, "deploy.yml must not reference GitHub secrets"

    data = yaml.safe_load(raw)
    assert data["concurrency"]["group"] == "deploy-production"
    assert data["concurrency"]["cancel-in-progress"] is False

    deploy_job = data["jobs"]["deploy_production"]
    assert deploy_job["environment"] == "production"
    assert deploy_job["permissions"]["id-token"] == "write"
    assert deploy_job["permissions"]["contents"] == "read"

    uses_refs = [step["uses"] for step in deploy_job["steps"] if "uses" in step]
    assert uses_refs, "Expected at least one action step in deploy.yml"
    for ref in uses_refs:
        assert SHA40_RE.match(ref), f"Action must be pinned to 40-char SHA: {ref}"


def test_deploy_script_non_interactive_and_safe() -> None:
    raw = DEPLOY_SCRIPT.read_text(encoding="utf-8")
    assert "set -euo pipefail" in raw
    assert "--rollback" in raw
    assert "read -p" not in raw and "read -r -p" not in raw
    assert "cat \"${ENV_FILE}\"" not in raw
