#!/usr/bin/env bash
set -euo pipefail

# Host preflight check for Float single-server deployment (Ubuntu 24.04 LTS x86_64).
# Checks RAM, disk, swap, Docker & Compose, ports 80/443, IMDSv2 IAM role, and required .env keys (names only).

ENV_FILE="${FLOAT_ENV_FILE:-/opt/float/.env}"
MIN_DISK_GB="${MIN_DISK_GB:-10}"
MIN_RAM_MB="${MIN_RAM_MB:-1800}"
FAILURES=0

pass() { echo "[PASS] $*"; }
warn() { echo "[WARN] $*" >&2; }
fail() { echo "[FAIL] $*" >&2; FAILURES=$((FAILURES + 1)); }

# 1. RAM check
TOTAL_RAM_MB="$(awk '/MemTotal/ { printf "%d", $2 / 1024 }' /proc/meminfo)"
if [ "${TOTAL_RAM_MB}" -ge "${MIN_RAM_MB}" ]; then
  pass "RAM: ${TOTAL_RAM_MB} MB (>= ${MIN_RAM_MB} MB)"
else
  fail "RAM too low: ${TOTAL_RAM_MB} MB (< ${MIN_RAM_MB} MB)"
fi

# 2. Disk free space check (/)
AVAIL_DISK_GB="$(df -BG --output=avail / | tail -n 1 | tr -dc '0-9')"
if [ "${AVAIL_DISK_GB}" -ge "${MIN_DISK_GB}" ]; then
  pass "Disk free on /: ${AVAIL_DISK_GB} GB (>= ${MIN_DISK_GB} GB)"
else
  fail "Disk free too low on /: ${AVAIL_DISK_GB} GB (< ${MIN_DISK_GB} GB)"
fi

# 3. Swap check
if swapon --show | grep -q '/'; then
  SWAP_MB="$(awk '/SwapTotal/ { printf "%d", $2 / 1024 }' /proc/meminfo)"
  pass "Swap active: ${SWAP_MB} MB"
else
  fail "No active swap detected (expected 2 GB /swapfile)"
fi

# 4. Docker & Compose plugin check
if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
  pass "Docker & Compose plugin installed: $(docker compose version --short 2>/dev/null || echo ok)"
else
  fail "Docker or docker compose plugin missing"
fi

# 5. Ports 80 and 443 free check
for port in 80 443; do
  if ss -tln | awk '{print $4}' | grep -Eq "[:.]${port}$"; then
    fail "Port ${port} is already in use"
  else
    pass "Port ${port} is free"
  fi
done

# 6. EC2 IMDSv2 IAM instance role reachable (never print credentials)
IMDS_TOKEN="$(curl -fsS -m 2 -X PUT "http://169.254.169.254/latest/api/token" -H "X-aws-ec2-metadata-token-ttl-seconds: 60" || true)"
if [ -n "${IMDS_TOKEN}" ]; then
  ROLE_NAME="$(curl -fsS -m 2 -H "X-aws-ec2-metadata-token: ${IMDS_TOKEN}" "http://169.254.169.254/latest/meta-data/iam/security-credentials/" || true)"
  if [ -n "${ROLE_NAME}" ]; then
    pass "EC2 IAM instance role reachable (role attached)"
  else
    fail "EC2 IMDSv2 reachable but no IAM instance role attached"
  fi
else
  warn "EC2 IMDSv2 not reachable (expected outside EC2; ECR/S3 instance role unavailable)"
fi

# 7. Required .env keys present (names only; never print values)
REQUIRED_KEYS=(
  PFA_APP_ENV
  PFA_DATABASE_URL
  PFA_JWT_SECRET_KEY
  PFA_ALLOWED_HOSTS
  PFA_CORS_ALLOWED_ORIGINS
  PFA_TRUSTED_PROXY_HOSTS
  POSTGRES_PASSWORD
  FLOAT_WEB_DOMAIN
  FLOAT_API_DOMAIN
  ECR_REGISTRY
)

if [ ! -f "${ENV_FILE}" ]; then
  fail "Env file missing: ${ENV_FILE}"
else
  for key in "${REQUIRED_KEYS[@]}"; do
    if grep -Eq "^${key}=[^[:space:]]+" "${ENV_FILE}"; then
      pass "Env key set: ${key}"
    else
      fail "Env key missing or empty in ${ENV_FILE}: ${key}"
    fi
  done
fi

if [ "${FAILURES}" -gt 0 ]; then
  echo "Preflight failed with ${FAILURES} error(s)." >&2
  exit 1
fi
echo "Preflight passed."
