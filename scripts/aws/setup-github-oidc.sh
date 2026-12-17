#!/usr/bin/env bash
set -euo pipefail

# Creates: GitHub Actions IAM OIDC identity provider (token.actions.githubusercontent.com)
#          and FloatGitHubEcrPushRole scoped to ethicalanp/Float-Your-Personal-Finance-Agent (main/develop)
#          with least-privilege ECR push permissions from infra-policies/.
# Usage:
#   bash scripts/aws/setup-github-oidc.sh [--account-id 123456789012] [--dry-run]

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ROLE_NAME="FloatGitHubEcrPushRole"
POLICY_NAME="FloatGitHubEcrPushPolicy"
ACCOUNT_ID=""
DRY_RUN="false"

while [ $# -gt 0 ]; do
  case "$1" in
    --account-id) ACCOUNT_ID="${2:?missing account id}"; shift 2 ;;
    --dry-run) DRY_RUN="true"; shift ;;
    *) echo "Unknown flag: $1" >&2; exit 1 ;;
  esac
done

run_aws() {
  if [ "${DRY_RUN}" = "true" ]; then
    echo "[DRY-RUN] aws $*"
  else
    aws "$@"
  fi
}

if [ -z "${ACCOUNT_ID}" ]; then
  if [ "${DRY_RUN}" = "true" ]; then
    ACCOUNT_ID="123456789012"
  else
    ACCOUNT_ID="$(aws sts get-caller-identity --query Account --output text)"
  fi
fi

TMP_TRUST="$(mktemp)"
TMP_PERM="$(mktemp)"
trap 'rm -f "${TMP_TRUST}" "${TMP_PERM}"' EXIT
sed "s/ACCOUNT_ID/${ACCOUNT_ID}/g" "${REPO_ROOT}/infra-policies/github-ecr-push-trust.json" > "${TMP_TRUST}"
sed "s/ACCOUNT_ID/${ACCOUNT_ID}/g" "${REPO_ROOT}/infra-policies/github-ecr-push-policy.json" > "${TMP_PERM}"

run_aws iam create-open-id-connect-provider --url "https://token.actions.githubusercontent.com" --client-id-list "sts.amazonaws.com"
run_aws iam create-role --role-name "${ROLE_NAME}" --assume-role-policy-document "file://${TMP_TRUST}"
run_aws iam put-role-policy --role-name "${ROLE_NAME}" --policy-name "${POLICY_NAME}" --policy-document "file://${TMP_PERM}"
