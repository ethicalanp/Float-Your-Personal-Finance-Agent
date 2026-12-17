#!/usr/bin/env bash
set -euo pipefail

# Creates /opt/float/.env from deploy/.env.production.example with umask 077.
# Generates random secrets with openssl, reads external keys silently (no echo),
# refuses to overwrite an existing file, and never prints secret values.

umask 077

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TEMPLATE_FILE="${TEMPLATE_FILE:-${SCRIPT_DIR}/../../deploy/.env.production.example}"
OUT_FILE="${1:-/opt/float/.env}"

if [ -e "${OUT_FILE}" ]; then
  echo "ERROR: ${OUT_FILE} already exists. Refusing to overwrite." >&2
  exit 1
fi

if [ ! -f "${TEMPLATE_FILE}" ]; then
  echo "ERROR: Template not found: ${TEMPLATE_FILE}" >&2
  exit 1
fi

mkdir -p "$(dirname "${OUT_FILE}")"

gen_secret() {
  openssl rand -hex 32
}

gen_db_pass() {
  openssl rand -hex 24
}

read -r -p "Primary domain (e.g. example.com): " INPUT_DOMAIN
read -r -p "TLS contact email (ACME_EMAIL): " INPUT_EMAIL
read -r -p "ECR registry (<acct>.dkr.ecr.ap-south-1.amazonaws.com): " INPUT_ECR
read -r -p "S3 backup bucket name: " INPUT_BUCKET

read -r -s -p "Google OAuth Web Client ID (hidden, optional): " INPUT_GOOGLE_ID
echo ""
read -r -s -p "Groq API Key (hidden, optional): " INPUT_GROQ_KEY
echo ""

PG_PASS="$(gen_db_pass)"
JWT_SECRET="$(gen_secret)"
ADMIN_SECRET="$(gen_secret)"
METRICS_TOKEN="$(gen_secret)"

WEB_DOMAIN="app.${INPUT_DOMAIN}"
API_DOMAIN="api.${INPUT_DOMAIN}"
COOKIE_DOMAIN=".${INPUT_DOMAIN}"

TMP_OUT="$(mktemp)"
trap 'rm -f "${TMP_OUT}"' EXIT
chmod 600 "${TMP_OUT}"

while IFS= read -r line || [ -n "${line}" ]; do
  case "${line}" in
    FLOAT_DOMAIN=*) printf 'FLOAT_DOMAIN=%s\n' "${INPUT_DOMAIN}" ;;
    FLOAT_WEB_DOMAIN=*) printf 'FLOAT_WEB_DOMAIN=%s\n' "${WEB_DOMAIN}" ;;
    FLOAT_API_DOMAIN=*) printf 'FLOAT_API_DOMAIN=%s\n' "${API_DOMAIN}" ;;
    ACME_EMAIL=*) printf 'ACME_EMAIL=%s\n' "${INPUT_EMAIL}" ;;
    FLOAT_COOKIE_DOMAIN=*) printf 'FLOAT_COOKIE_DOMAIN=%s\n' "${COOKIE_DOMAIN}" ;;
    ECR_REGISTRY=*) printf 'ECR_REGISTRY=%s\n' "${INPUT_ECR}" ;;
    IMAGE_TAG=*) printf 'IMAGE_TAG=%s\n' "latest" ;;
    POSTGRES_PASSWORD=*) printf 'POSTGRES_PASSWORD=%s\n' "${PG_PASS}" ;;
    PFA_DATABASE_URL=*) printf 'PFA_DATABASE_URL=postgresql+psycopg://float:%s@postgres:5432/float\n' "${PG_PASS}" ;;
    PFA_JWT_SECRET_KEY=*) printf 'PFA_JWT_SECRET_KEY=%s\n' "${JWT_SECRET}" ;;
    PFA_ALLOWED_HOSTS=*) printf 'PFA_ALLOWED_HOSTS=%s,api\n' "${API_DOMAIN}" ;;
    PFA_CORS_ALLOWED_ORIGINS=*) printf 'PFA_CORS_ALLOWED_ORIGINS=https://%s\n' "${WEB_DOMAIN}" ;;
    PFA_ADMIN_SESSION_SECRET_KEY=*) printf 'PFA_ADMIN_SESSION_SECRET_KEY=%s\n' "${ADMIN_SECRET}" ;;
    PFA_INTERNAL_METRICS_TOKEN=*) printf 'PFA_INTERNAL_METRICS_TOKEN=%s\n' "${METRICS_TOKEN}" ;;
    PFA_APP_UPDATE_URL=*) printf 'PFA_APP_UPDATE_URL=https://%s/download\n' "${WEB_DOMAIN}" ;;
    NEXT_PUBLIC_APP_URL=*) printf 'NEXT_PUBLIC_APP_URL=https://%s\n' "${WEB_DOMAIN}" ;;
    NEXT_PUBLIC_API_URL=*) printf 'NEXT_PUBLIC_API_URL=https://%s\n' "${API_DOMAIN}" ;;
    NEXT_PUBLIC_APK_URL=*) printf 'NEXT_PUBLIC_APK_URL=https://%s/download/float-latest.apk\n' "${WEB_DOMAIN}" ;;
    PFA_GROQ_API_KEY=*) printf 'PFA_GROQ_API_KEY=%s\n' "${INPUT_GROQ_KEY}" ;;
    PFA_GOOGLE_CLIENT_ID=*) printf 'PFA_GOOGLE_CLIENT_ID=%s\n' "${INPUT_GOOGLE_ID}" ;;
    PFA_GOOGLE_CLIENT_IDS=*) printf 'PFA_GOOGLE_CLIENT_IDS=%s\n' "${INPUT_GOOGLE_ID}" ;;
    BACKUP_S3_BUCKET=*) printf 'BACKUP_S3_BUCKET=%s\n' "${INPUT_BUCKET}" ;;
    *) printf '%s\n' "${line}" ;;
  esac
done < "${TEMPLATE_FILE}" > "${TMP_OUT}"

mv "${TMP_OUT}" "${OUT_FILE}"
chmod 600 "${OUT_FILE}"
chown root:root "${OUT_FILE}" 2>/dev/null || true
echo "Created ${OUT_FILE} (mode 600)."
