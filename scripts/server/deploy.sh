#!/usr/bin/env bash
set -euo pipefail

# Zero-secret single-server deploy & rollback script.
# Usage:
#   bash scripts/server/deploy.sh <git-sha>
#   bash scripts/server/deploy.sh --rollback

REPO_DIR="${REPO_DIR:-/opt/float/repo}"
ENV_FILE="${FLOAT_ENV_FILE:-/opt/float/.env}"
COMPOSE_FILE="${REPO_DIR}/deploy/compose.prod.yml"
STATE_DIR="/opt/float"
CURRENT_SHA_FILE="${STATE_DIR}/.current_sha"
PREVIOUS_SHA_FILE="${STATE_DIR}/.previous_sha"

if [ ! -f "${ENV_FILE}" ]; then
  echo "Missing env file: ${ENV_FILE}" >&2
  exit 1
fi

TARGET_SHA="${1:?Usage: deploy.sh <git-sha> | --rollback}"
if [ "${TARGET_SHA}" = "--rollback" ]; then
  if [ ! -f "${PREVIOUS_SHA_FILE}" ]; then
    echo "No previous SHA recorded at ${PREVIOUS_SHA_FILE}" >&2
    exit 1
  fi
  TARGET_SHA="$(cat "${PREVIOUS_SHA_FILE}")"
  echo "Rolling back to SHA: ${TARGET_SHA}"
fi

REGISTRY_PREFIX="${REGISTRY_PREFIX:-ghcr.io/${GITHUB_REPOSITORY_OWNER:-ethicalanp}}"
export FLOAT_API_IMAGE="${REGISTRY_PREFIX}/float-api:${TARGET_SHA}"
export FLOAT_WEB_IMAGE="${REGISTRY_PREFIX}/float-web:${TARGET_SHA}"
export FLOAT_ENV_FILE="${ENV_FILE}"

echo "Pulling images for ${TARGET_SHA}..."
docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" pull api web

echo "Ensuring postgres is healthy before migrations..."
docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" up -d --wait postgres

echo "Running one-off Alembic migrations before switching..."
docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" run --rm api python -m alembic upgrade head

if [ -f "${CURRENT_SHA_FILE}" ]; then
  cp "${CURRENT_SHA_FILE}" "${PREVIOUS_SHA_FILE}"
fi
printf '%s' "${TARGET_SHA}" > "${CURRENT_SHA_FILE}"

echo "Switching services (api, web, worker, caddy)..."
docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" up -d --remove-orphans

echo "Verifying API /ready inside container..."
docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" exec -T api curl -fsS http://127.0.0.1:8000/ready
echo ""
echo "Deploy complete: ${TARGET_SHA}"
