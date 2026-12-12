#!/usr/bin/env bash
set -euo pipefail

# Creates: Amazon ECR repositories float-api and float-web in ap-south-1 with
#          scan-on-push enabled and a lifecycle policy keeping the last N images.
# Usage:
#   bash scripts/aws/setup-ecr-repos.sh [--region ap-south-1] [--keep 10] [--dry-run]

AWS_REGION="ap-south-1"
KEEP_COUNT="10"
DRY_RUN="false"

while [ $# -gt 0 ]; do
  case "$1" in
    --region) AWS_REGION="${2:?missing region}"; shift 2 ;;
    --keep) KEEP_COUNT="${2:?missing keep count}"; shift 2 ;;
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

LIFECYCLE_POLICY="{\"rules\":[{\"rulePriority\":1,\"description\":\"Keep last ${KEEP_COUNT} images\",\"selection\":{\"tagStatus\":\"any\",\"countType\":\"imageCountMoreThan\",\"countNumber\":${KEEP_COUNT}},\"action\":{\"type\":\"expire\"}}]}"

for repo in float-api float-web; do
  run_aws ecr create-repository --repository-name "${repo}" --region "${AWS_REGION}" --image-scanning-configuration scanOnPush=true --encryption-configuration encryptionType=AES256
  run_aws ecr put-lifecycle-policy --repository-name "${repo}" --region "${AWS_REGION}" --lifecycle-policy-text "${LIFECYCLE_POLICY}"
done
