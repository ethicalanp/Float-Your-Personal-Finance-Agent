#!/usr/bin/env bash
set -euo pipefail

# Restore a PostgreSQL custom-format dump into a throwaway drill DB by default.
# Usage:
#   bash scripts/server/restore.sh /var/backups/float/float_20261210_023000.dump
#   bash scripts/server/restore.sh /var/backups/float/float_20261210_023000.dump --target-db float_restore_drill

DUMP_FILE="${1:?Usage: restore.sh <dump-file> [--target-db <db>]}"
TARGET_DB="float_restore_drill"
if [ "${2:-}" = "--target-db" ] && [ -n "${3:-}" ]; then
  TARGET_DB="${3}"
fi

REPO_DIR="${REPO_DIR:-/opt/float/repo}"
ENV_FILE="${FLOAT_ENV_FILE:-/opt/float/.env}"
COMPOSE_FILE="${REPO_DIR}/deploy/compose.prod.yml"

set -a
# shellcheck disable=SC1090
. "${ENV_FILE}"
set +a

DB_USER="${POSTGRES_USER:-float}"

echo "Restoring ${DUMP_FILE} into database '${TARGET_DB}'..."
docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" exec -T postgres \
  psql -U "${DB_USER}" -d postgres -c "DROP DATABASE IF EXISTS \"${TARGET_DB}\";"
docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" exec -T postgres \
  psql -U "${DB_USER}" -d postgres -c "CREATE DATABASE \"${TARGET_DB}\" OWNER \"${DB_USER}\";"

docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" exec -T postgres \
  pg_restore -U "${DB_USER}" -d "${TARGET_DB}" --no-owner --no-privileges < "${DUMP_FILE}"

echo "Verifying table count in '${TARGET_DB}'..."
docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" exec -T postgres \
  psql -U "${DB_USER}" -d "${TARGET_DB}" -c "SELECT count(*) AS table_count FROM information_schema.tables WHERE table_schema = 'public';"

echo "Restore drill complete. Drop '${TARGET_DB}' when finished:"
echo "  docker compose -f ${COMPOSE_FILE} --env-file ${ENV_FILE} exec -T postgres psql -U ${DB_USER} -d postgres -c \"DROP DATABASE IF EXISTS \\\"${TARGET_DB}\\\";\""
