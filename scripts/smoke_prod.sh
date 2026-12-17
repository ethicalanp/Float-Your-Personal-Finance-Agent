#!/usr/bin/env bash
set -euo pipefail

# Production smoke check taking a base domain (e.g. example.com) or https://app.<DOMAIN>.
# Usage: bash scripts/smoke_prod.sh <domain-or-web-url> [apk-filename]

RAW_INPUT="${1:?Usage: smoke_prod.sh <domain-or-web-url> [apk-filename]}"
DOMAIN="${RAW_INPUT#https://}"
DOMAIN="${DOMAIN#http://}"
DOMAIN="${DOMAIN#app.}"
DOMAIN="${DOMAIN%%/*}"

WEB_URL="https://app.${DOMAIN}"
API_URL="https://api.${DOMAIN}"
APK_FILE="${2:-float-latest.apk}"
FAILS=0

ok() { echo "[PASS] $*"; }
bad() { echo "[FAIL] $*" >&2; FAILS=$((FAILS + 1)); }

# 1. TLS certificate valid and not expiring within 14 days (1209600s)
if echo | openssl s_client -servername "app.${DOMAIN}" -connect "app.${DOMAIN}:443" 2>/dev/null | openssl x509 -noout -checkend 1209600 >/dev/null 2>&1; then
  ok "TLS cert valid (>14d remaining) for app.${DOMAIN}"
else
  bad "TLS cert invalid or expiring within 14d for app.${DOMAIN}"
fi

# 2. HTTP -> HTTPS redirect
REDIR="$(curl -sSI -o /dev/null -w '%{http_code}:%{redirect_url}' "http://app.${DOMAIN}/" || true)"
case "${REDIR}" in
  301:https://*|308:https://*) ok "HTTP -> HTTPS redirect (${REDIR})" ;;
  *) bad "Expected 301/308 HTTPS redirect for http://app.${DOMAIN}/, got ${REDIR}" ;;
esac

# 3. HSTS and security headers
HEADERS="$(curl -fsSI "${WEB_URL}/" || true)"
for hdr in "strict-transport-security:" "x-content-type-options: nosniff" "x-frame-options: DENY" "referrer-policy:"; do
  if printf '%s' "${HEADERS}" | grep -iq "${hdr}"; then
    ok "Header present: ${hdr}"
  else
    bad "Missing security header: ${hdr}"
  fi
done

# 4. API /ready and /meta/client-config
if curl -fsS "${API_URL}/ready" >/dev/null; then
  ok "API /ready returns 200"
else
  bad "API /ready failed"
fi
if curl -fsS "${API_URL}/meta/client-config" >/dev/null; then
  ok "API /meta/client-config returns 200"
else
  bad "API /meta/client-config failed"
fi

# 5. CORS preflight allowed for app.<DOMAIN>, denied for evil origin
ALLOW_CORS="$(curl -sSI -X OPTIONS "${API_URL}/api/v1/health" -H "Origin: ${WEB_URL}" -H "Access-Control-Request-Method: GET" | grep -i "access-control-allow-origin:" || true)"
if printf '%s' "${ALLOW_CORS}" | grep -iq "${WEB_URL}"; then
  ok "CORS preflight allows ${WEB_URL}"
else
  bad "CORS preflight did not allow ${WEB_URL}"
fi
DENY_CORS="$(curl -sSI -X OPTIONS "${API_URL}/api/v1/health" -H "Origin: https://evil.example.com" -H "Access-Control-Request-Method: GET" | grep -i "access-control-allow-origin:" || true)"
if [ -z "${DENY_CORS}" ]; then
  ok "CORS preflight denies unknown origin"
else
  bad "CORS preflight leaked allow-origin for unknown origin: ${DENY_CORS}"
fi

# 6. Docs/OpenAPI disabled in production
for doc_path in /docs /redoc /openapi.json; do
  CODE="$(curl -sS -o /dev/null -w '%{http_code}' "${API_URL}${doc_path}" || true)"
  if [ "${CODE}" = "404" ]; then
    ok "${doc_path} disabled (404)"
  else
    bad "Expected 404 for ${doc_path}, got ${CODE}"
  fi
done

# 7. Admin path blocked from outside allowlist
ADMIN_CODE="$(curl -sS -o /dev/null -w '%{http_code}' "${API_URL}/admin" || true)"
if [ "${ADMIN_CODE}" = "403" ] || [ "${ADMIN_CODE}" = "404" ]; then
  ok "/admin blocked externally (${ADMIN_CODE})"
else
  bad "Expected 403/404 for /admin, got ${ADMIN_CODE}"
fi

# 8. /download/ APK headers (if published)
DL_HDR="$(curl -sSI "${WEB_URL}/download/${APK_FILE}" || true)"
if printf '%s' "${DL_HDR}" | grep -iq "200"; then
  if printf '%s' "${DL_HDR}" | grep -iq "application/vnd.android.package-archive"; then
    ok "/download/${APK_FILE} serves APK Content-Type"
  else
    bad "/download/${APK_FILE} missing APK Content-Type"
  fi
else
  echo "[INFO] /download/${APK_FILE} not published yet (skipping Content-Type check)"
fi

if [ "${FAILS}" -gt 0 ]; then
  echo "Smoke check failed with ${FAILS} error(s)." >&2
  exit 1
fi
echo "Production smoke checks passed for ${DOMAIN}."
