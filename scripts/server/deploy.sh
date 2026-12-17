#!/usr/bin/env bash
set -euo pipefail
set +x

# ECR single-server deploy & automatic rollback script (uses EC2 IAM instance role).
# Usage:
#   ECR_REGISTRY=<acct>.dkr.ecr.ap-south-1.amazonaws.com bash scripts/server/deploy.sh <image-tag>
#   ECR_REGISTRY=<acct>.dkr.ecr.ap-south-1.amazonaws.com bash scripts/server/deploy.sh --rollback

REPO_DIR="${REPO_DIR:-/opt/float/current}"
ENV_FILE="${FLOAT_ENV_FILE:-/opt/float/.env}"
COMPOSE_FILE="${COMPOSE_FILE:-${REPO_DIR}/deploy/compose.prod.yml}"
AWS_REGION="${AWS_REGION:-ap-south-1}"
STATE_DIR="/opt/float"
CURRENT_TAG_FILE="${STATE_DIR}/.current_sha"
PREVIOUS_TAG_FILE="${STATE_DIR}/.previous_sha"

if [ ! -f "${ENV_FILE}" ]; then
  echo "Missing env file: ${ENV_FILE}" >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
. "${ENV_FILE}"
set +a

: "${ECR_REGISTRY:?Set ECR_REGISTRY (e.g. 123456789012.dkr.ecr.ap-south-1.amazonaws.com)}"

TARGET_TAG="${1:?Usage: deploy.sh <image-tag> | --rollback}"
if [ "${TARGET_TAG}" = "--rollback" ]; then
  if [ ! -f "${PREVIOUS_TAG_FILE}" ]; then
    echo "No previous tag recorded at ${PREVIOUS_TAG_FILE}" >&2
    exit 1
  fi
  TARGET_TAG="$(cat "${PREVIOUS_TAG_FILE}")"
  echo "Rolling back to tag: ${TARGET_TAG}"
fi

echo "Logging into Amazon ECR (${ECR_REGISTRY}) using instance role..."
aws ecr get-login-password --region "${AWS_REGION}" | docker login --username AWS --password-stdin "${ECR_REGISTRY}"

deploy_tag() {
  local tag="$1"
  export IMAGE_TAG="${tag}"
  export ECR_REGISTRY
  export FLOAT_ENV_FILE="${ENV_FILE}"

  echo "Pulling images for tag ${tag}..."
  docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" pull

  echo "Ensuring postgres is healthy before migrations..."
  docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" up -d --wait postgres

  echo "Running one-off Alembic migrations before switching..."
  docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" run --rm api python -m alembic upgrade head

  echo "Switching services..."
  docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" up -d --remove-orphans

  echo "Verifying API /ready inside container..."
  docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" exec -T api curl -fsS -H "Host: ${FLOAT_API_DOMAIN:-localhost}" http://127.0.0.1:8000/ready
}

PREV_TAG=""
if [ -f "${CURRENT_TAG_FILE}" ]; then
  PREV_TAG="$(cat "${CURRENT_TAG_FILE}")"
fi

if ! deploy_tag "${TARGET_TAG}"; then
  echo "Deploy of ${TARGET_TAG} failed /ready check." >&2
  if [ -n "${PREV_TAG}" ] && [ "${PREV_TAG}" != "${TARGET_TAG}" ]; then
    echo "Rolling back automatically to previous tag ${PREV_TAG}..." >&2
    deploy_tag "${PREV_TAG}"
  fi
  exit 1
fi

if [ -n "${PREV_TAG}" ]; then
  printf '%s' "${PREV_TAG}" > "${PREVIOUS_TAG_FILE}"
fi
printf '%s' "${TARGET_TAG}" > "${CURRENT_TAG_FILE}"

# Keep history of the last 3 deployed tags and prune older dangling/unused images
TAG_HISTORY_FILE="${STATE_DIR}/.tag_history"
touch "${TAG_HISTORY_FILE}"
grep -vxF "${TARGET_TAG}" "${TAG_HISTORY_FILE}" > "${TAG_HISTORY_FILE}.tmp" || true
{ echo "${TARGET_TAG}"; head -n 2 "${TAG_HISTORY_FILE}.tmp"; } > "${TAG_HISTORY_FILE}"
rm -f "${TAG_HISTORY_FILE}.tmp"

docker image prune -f --filter "until=72h" >/dev/null 2>&1 || true
echo ""
echo "Deploy complete: ${TARGET_TAG} (retained recent tags in ${TAG_HISTORY_FILE})"
