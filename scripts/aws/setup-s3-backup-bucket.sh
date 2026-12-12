#!/usr/bin/env bash
set -euo pipefail

# Creates: Private S3 backup bucket in ap-south-1 with Block Public Access,
#          versioning enabled, default AES-256 SSE encryption, and lifecycle rules
#          (expire postgres/ objects & noncurrent versions, abort incomplete multipart uploads).
# Usage:
#   bash scripts/aws/setup-s3-backup-bucket.sh <bucket-name> [--region ap-south-1] [--dry-run]

BUCKET_NAME="${1:?Usage: setup-s3-backup-bucket.sh <bucket-name> [--region ap-south-1] [--dry-run]}"
shift
AWS_REGION="ap-south-1"
DRY_RUN="false"

while [ $# -gt 0 ]; do
  case "$1" in
    --region) AWS_REGION="${2:?missing region}"; shift 2 ;;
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

LIFECYCLE_JSON='{"Rules":[{"ID":"expire-postgres-backups-14d","Status":"Enabled","Filter":{"Prefix":"postgres/"},"Expiration":{"Days":14},"NoncurrentVersionExpiration":{"NoncurrentDays":14},"AbortIncompleteMultipartUpload":{"DaysAfterInitiation":7}}]}'

run_aws s3api create-bucket --bucket "${BUCKET_NAME}" --region "${AWS_REGION}" --create-bucket-configuration "LocationConstraint=${AWS_REGION}"
run_aws s3api put-public-access-block --bucket "${BUCKET_NAME}" --public-access-block-configuration "BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true"
run_aws s3api put-bucket-versioning --bucket "${BUCKET_NAME}" --versioning-configuration "Status=Enabled"
run_aws s3api put-bucket-encryption --bucket "${BUCKET_NAME}" --server-side-encryption-configuration '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"},"BucketKeyEnabled":true}]}'
run_aws s3api put-bucket-lifecycle-configuration --bucket "${BUCKET_NAME}" --lifecycle-configuration "${LIFECYCLE_JSON}"
