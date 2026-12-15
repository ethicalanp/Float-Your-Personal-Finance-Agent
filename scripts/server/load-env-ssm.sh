#!/usr/bin/env bash
set -euo pipefail

# Optional SSM Parameter Store loader: renders /opt/float/.env from /float/prod/*
# at deploy time using the EC2 IAM role (requires ec2-ssm-params-optional-policy.json).
# Never prints parameter values.

umask 077
SSM_PATH="${SSM_PATH:-/float/prod}"
AWS_REGION="${AWS_REGION:-ap-south-1}"
OUT_FILE="${1:-/opt/float/.env}"

mkdir -p "$(dirname "${OUT_FILE}")"
TMP_OUT="$(mktemp)"
trap 'rm -f "${TMP_OUT}"' EXIT
chmod 600 "${TMP_OUT}"

aws ssm get-parameters-by-path \
  --path "${SSM_PATH}" \
  --with-decryption \
  --recursive \
  --region "${AWS_REGION}" \
  --query 'Parameters[*].[Name,Value]' \
  --output text | while IFS=$'\t' read -r full_name value; do
    key="${full_name##*/}"
    printf '%s=%s\n' "${key}" "${value}"
  done > "${TMP_OUT}"

mv "${TMP_OUT}" "${OUT_FILE}"
chmod 600 "${OUT_FILE}"
chown root:root "${OUT_FILE}" 2>/dev/null || true
echo "Rendered ${OUT_FILE} from SSM ${SSM_PATH} (mode 600)."
