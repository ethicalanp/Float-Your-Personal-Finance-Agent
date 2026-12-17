import json
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
POLICIES_DIR = REPO_ROOT / "infra-policies"

# Only AWS actions that do not support resource-level ARNs may use Resource="*".
ALLOWLISTED_STAR_RESOURCES: dict[tuple[str, str], str] = {
    ("github-ecr-push-policy.json", "AllowEcrGetAuthorizationTokenRequiredStar"): "ecr:GetAuthorizationToken",
    ("ec2-runtime-policy.json", "AllowEcrGetAuthorizationTokenRequiredStar"): "ecr:GetAuthorizationToken",
    ("github-deploy-policy.json", "AllowSsmGetCommandInvocationRequiredStar"): "ssm:GetCommandInvocation",
    ("github-deploy-policy.json", "AllowSsmListCommandInvocationsRequiredStar"): "ssm:ListCommandInvocations",
}


def test_all_infra_policies_parse_and_forbid_unallowlisted_wildcards() -> None:
    json_files = sorted(POLICIES_DIR.glob("*.json"))
    assert json_files, "Expected IAM/budget JSON files under infra-policies/"

    for path in json_files:
        data = json.loads(path.read_text(encoding="utf-8"))
        statements = data.get("Statement")
        if not statements:
            continue

        for stmt in statements:
            actions = stmt.get("Action", [])
            if isinstance(actions, str):
                actions = [actions]
            resources = stmt.get("Resource", [])
            if isinstance(resources, str):
                resources = [resources]

            for act in actions:
                assert act != "*", f"{path.name} ({stmt.get('Sid')}) must not use Action='*'"

            if "*" in resources:
                key = (path.name, str(stmt.get("Sid", "")))
                expected_action = ALLOWLISTED_STAR_RESOURCES.get(key)
                assert expected_action is not None and actions == [expected_action], (
                    f"{path.name} ({stmt.get('Sid')}) uses Resource='*' without an allowlisted AWS reason"
                )
