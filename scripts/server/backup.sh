#!/usr/bin/env bash
set -euo pipefail

# Nightly PostgreSQL custom-format backup to local disk + private S3 bucket.
# Cron/systemd example (02:30 UTC daily):
#   30 2 * * * root /opt/float/repo/scripts/server/backup.sh >> /var/log/float-backup.log 2>&1

REPO_DIR="${REPO_DIR:-/opt/float/current}"
ENV_FILE="${FLOAT_ENV_FILE:-/opt/float/.env}"
COMPOSE_FILE="${REPO_DIR}/deploy/compose.prod.yml"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/float}"

if [ ! -f "${ENV_FILE}" ]; then
  echo "Missing env file: ${ENV_FILE}" >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
. "${ENV_FILE}"
set +a

mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

TIMESTAMP="$(date -u +%Y%m%d_%H%M%S)"
DUMP_FILE="${BACKUP_DIR}/float_${TIMESTAMP}.dump"

docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" exec -T postgres \
  pg_dump -U "${POSTGRES_USER:-float}" -Fc "${POSTGRES_DB:-float}" > "${DUMP_FILE}"
chmod 600 "${DUMP_FILE}"

# Upload to private S3 bucket (uses EC2 IAM instance role via IMDSv2, or local AWS profile on Lightsail)
if [ -n "${BACKUP_S3_BUCKET:-}" ]; then
  if command -v aws >/dev/null 2>&1; then
    aws s3 cp "${DUMP_FILE}" "s3://${BACKUP_S3_BUCKET}/postgres/float_${TIMESTAMP}.dump" \
      --region "${AWS_REGION:-ap-south-1}" \
      --sse AES256 \
      --only-show-errors
    echo "Uploaded backup to s3://${BACKUP_S3_BUCKET}/postgres/float_${TIMESTAMP}.dump"
  else
    echo "WARNING: aws CLI not installed; backup kept locally at ${DUMP_FILE}" >&2
  fi
fi

# Retain local backups for 14 days (S3 bucket uses a 14-day lifecycle expiration rule)
find "${BACKUP_DIR}" -type f -name 'float_*.dump' -mtime +14 -delete
echo "Backup completed: ${DUMP_FILE}"
