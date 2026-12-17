#!/usr/bin/env bash
set -euo pipefail

# Idempotent first-run database & admin bootstrap:
# 1. Starts/waits for postgres
# 2. Ensures pgvector (vector) and pg_trgm extensions exist
# 3. Runs alembic upgrade head and alembic check via the api image
# 4. Prompts interactively (getpass) to create/update the initial admin user
#    via app.admin.create_admin (never reads password from env or CLI args).

CURRENT_DIR="${CURRENT_DIR:-/opt/float/current}"
ENV_FILE="${FLOAT_ENV_FILE:-/opt/float/.env}"
COMPOSE_FILE="${COMPOSE_FILE:-${CURRENT_DIR}/deploy/compose.prod.yml}"

if [ ! -f "${ENV_FILE}" ]; then
  echo "ERROR: Missing env file: ${ENV_FILE}" >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
. "${ENV_FILE}"
set +a

DB_USER="${POSTGRES_USER:-float}"
DB_NAME="${POSTGRES_DB:-float}"

echo "Starting postgres and waiting for health..."
docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" up -d --wait postgres

echo "Ensuring PostgreSQL extensions (vector, pg_trgm) exist..."
docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" exec -T postgres \
  psql -U "${DB_USER}" -d "${DB_NAME}" -v ON_ERROR_STOP=1 \
  -c "CREATE EXTENSION IF NOT EXISTS vector; CREATE EXTENSION IF NOT EXISTS pg_trgm;"

echo "Running Alembic migrations and drift check..."
docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" run --rm api python -m alembic upgrade head
docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" run --rm api python -m alembic check

echo "Creating/updating initial admin user (interactive getpass prompt)..."
docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" run --rm api \
  python -m app.admin.create_admin --superuser

echo "First-run database bootstrap complete."
