#!/usr/bin/env bash
set -euo pipefail

# Validate deploy/compose.prod.yml and deploy/compose.lean.yml with a temporary dummy env file.
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DUMMY_ENV="$(mktemp)"
trap 'rm -f "${DUMMY_ENV}"' EXIT

cat <<'EOF' > "${DUMMY_ENV}"
FLOAT_WEB_DOMAIN=app.example.com
FLOAT_API_DOMAIN=api.example.com
ACME_EMAIL=ops@example.com
ECR_REGISTRY=123456789012.dkr.ecr.ap-south-1.amazonaws.com
IMAGE_TAG=test-sha
POSTGRES_USER=float
POSTGRES_PASSWORD=dummy-ci-password-not-real
POSTGRES_DB=float
FLOAT_ENV_FILE=/dev/null
EOF

docker compose --env-file "${DUMMY_ENV}" -f "${REPO_ROOT}/deploy/compose.prod.yml" config -q
echo "compose.prod.yml OK"

docker compose --env-file "${DUMMY_ENV}" -f "${REPO_ROOT}/deploy/compose.lean.yml" config -q
echo "compose.lean.yml OK"
