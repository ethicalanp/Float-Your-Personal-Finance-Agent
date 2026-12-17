#!/usr/bin/env bash
# Creates: IAM role FloatGitHubDeployRole with GitHub OIDC trust limited to
#          environment:production and inline least-privilege policy for S3 releases,
#          SSM SendCommand/GetCommandInvocation, and ECR DescribeImages.
# Usage:
#   bash scripts/aws/setup-deploy-role.sh <account-id> <instance-id> <release-bucket> [region] [role-name] [--dry-run]

set -euo pipefail

ACCOUNT_ID="${1:-}"
INSTANCE_ID="${2:-}"
RELEASE_BUCKET="${3:-}"
REGION="${4:-ap-south-1}"
ROLE_NAME="${5:-FloatGitHubDeployRole}"
DRY_RUN="false"

for arg in "$@"; do
  if [ "${arg}" = "--dry-run" ]; then
    DRY_RUN="true"
  fi
done

if [ -z "${ACCOUNT_ID}" ] || [ -z "${INSTANCE_ID}" ] || [ -z "${RELEASE_BUCKET}" ]; then
  echo "Usage: $0 <account-id> <instance-id> <release-bucket> [region] [role-name] [--dry-run]" >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
POLICIES_DIR="${SCRIPT_DIR}/../../infra-policies"

TRUST_FILE="$(mktemp)"
POLICY_FILE="$(mktemp)"
trap 'rm -f "${TRUST_FILE}" "${POLICY_FILE}"' EXIT

sed "s/ACCOUNT_ID/${ACCOUNT_ID}/g" "${POLICIES_DIR}/github-deploy-trust.json" > "${TRUST_FILE}"
sed -e "s/ACCOUNT_ID/${ACCOUNT_ID}/g" \
    -e "s/AWS_REGION/${REGION}/g" \
    -e "s/EC2_INSTANCE_ID/${INSTANCE_ID}/g" \
    -e "s/RELEASE_BUCKET_NAME/${RELEASE_BUCKET}/g" \
    "${POLICIES_DIR}/github-deploy-policy.json" > "${POLICY_FILE}"

if grep -qE "ACCOUNT_ID|AWS_REGION|EC2_INSTANCE_ID|RELEASE_BUCKET_NAME" "${TRUST_FILE}" "${POLICY_FILE}"; then
  echo "ERROR: Unresolved placeholder found in rendered IAM policy." >&2
  exit 1
fi

run_aws() {
  if [ "${DRY_RUN}" = "true" ]; then
    echo "[DRY-RUN] aws $*"
    return 0
  fi
  aws "$@"
}

if [ "${DRY_RUN}" = "true" ]; then
  run_aws iam create-role --role-name "${ROLE_NAME}" --assume-role-policy-document "file://${TRUST_FILE}"
else
  if aws iam get-role --role-name "${ROLE_NAME}" >/dev/null 2>&1; then
    echo "[OK] IAM role already exists: ${ROLE_NAME}; updating trust policy"
    aws iam update-assume-role-policy --role-name "${ROLE_NAME}" --policy-document "file://${TRUST_FILE}"
  else
    aws iam create-role --role-name "${ROLE_NAME}" --assume-role-policy-document "file://${TRUST_FILE}"
  fi
fi

run_aws iam put-role-policy \
  --role-name "${ROLE_NAME}" \
  --policy-name "${ROLE_NAME}Policy" \
  --policy-document "file://${POLICY_FILE}"

echo "[OK] Deploy role configured: arn:aws:iam::${ACCOUNT_ID}:role/${ROLE_NAME}"
