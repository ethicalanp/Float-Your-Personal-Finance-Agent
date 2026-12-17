#!/usr/bin/env bash
# Creates: Private S3 release bundle bucket with Block Public Access, versioning,
#          default AES-256 SSE encryption, and 30-day lifecycle expiry on releases/.
# Usage:
#   bash scripts/aws/setup-release-bucket.sh <bucket-name> [region] [--dry-run]

set -euo pipefail

BUCKET_NAME="${1:-}"
REGION="${2:-ap-south-1}"
DRY_RUN="false"

for arg in "$@"; do
  if [ "${arg}" = "--dry-run" ]; then
    DRY_RUN="true"
  fi
done

if [ -z "${BUCKET_NAME}" ] || [ "${BUCKET_NAME}" = "--dry-run" ]; then
  echo "Usage: $0 <bucket-name> [region] [--dry-run]" >&2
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
  run_aws s3api create-bucket --bucket "${BUCKET_NAME}" --region "${REGION}" \
    --create-bucket-configuration "LocationConstraint=${REGION}"
else
  if aws s3api head-bucket --bucket "${BUCKET_NAME}" --region "${REGION}" 2>/dev/null; then
    echo "[OK] Bucket already exists: ${BUCKET_NAME}"
  else
    aws s3api create-bucket --bucket "${BUCKET_NAME}" --region "${REGION}" \
      --create-bucket-configuration "LocationConstraint=${REGION}"
  fi
fi

run_aws s3api put-public-access-block --bucket "${BUCKET_NAME}" --region "${REGION}" \
  --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true

run_aws s3api put-bucket-versioning --bucket "${BUCKET_NAME}" --region "${REGION}" \
  --versioning-configuration Status=Enabled

SSE_FILE="$(mktemp)"
LIFE_FILE="$(mktemp)"
trap 'rm -f "${SSE_FILE}" "${LIFE_FILE}"' EXIT

cat > "${SSE_FILE}" <<'EOF'
{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"},"BucketKeyEnabled":true}]}
EOF

cat > "${LIFE_FILE}" <<'EOF'
{
  "Rules": [
    {
      "ID": "expire-releases-30d",
      "Status": "Enabled",
      "Filter": { "Prefix": "releases/" },
      "Expiration": { "Days": 30 },
      "NoncurrentVersionExpiration": { "NoncurrentDays": 30 },
      "AbortIncompleteMultipartUpload": { "DaysAfterInitiation": 7 }
    }
  ]
}
EOF

run_aws s3api put-bucket-encryption --bucket "${BUCKET_NAME}" --region "${REGION}" \
  --server-side-encryption-configuration "file://${SSE_FILE}"

run_aws s3api put-bucket-lifecycle-configuration --bucket "${BUCKET_NAME}" --region "${REGION}" \
  --lifecycle-configuration "file://${LIFE_FILE}"

echo "[OK] Release bucket configured: ${BUCKET_NAME} (${REGION})"
