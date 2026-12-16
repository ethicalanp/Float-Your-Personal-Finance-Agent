#!/usr/bin/env bash
set -euo pipefail

# Packages only deploy/ and scripts/server/ (no .env, keys, tests, docs, or app source)
# into dist/float-deploy-<git-sha>.tar.gz + .sha256 for repo-free server delivery.
# Usage: bash scripts/server/ship.sh

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "${REPO_ROOT}"

GIT_SHA="$(git rev-parse --short=12 HEAD)"
mkdir -p "${REPO_ROOT}/dist"

TAR_NAME="float-deploy-${GIT_SHA}.tar.gz"
TAR_PATH="${REPO_ROOT}/dist/${TAR_NAME}"
SHA_PATH="${TAR_PATH}.sha256"

tar -czf "${TAR_PATH}" \
  --exclude='.env' \
  --exclude='.env.local' \
  --exclude='*.pem' \
  --exclude='*.key' \
  deploy \
  scripts/server

if command -v sha256sum >/dev/null 2>&1; then
  (cd "${REPO_ROOT}/dist" && sha256sum "${TAR_NAME}" > "${TAR_NAME}.sha256")
else
  (cd "${REPO_ROOT}/dist" && shasum -a 256 "${TAR_NAME}" > "${TAR_NAME}.sha256")
fi

echo "Built: ${TAR_PATH}"
echo "SHA-256: $(cat "${SHA_PATH}")"
echo ""
echo "Next, copy to server and unpack:"
echo "  scp -i \"<SSH_KEY_PATH>\" \"dist/${TAR_NAME}\" \"dist/${TAR_NAME}.sha256\" <SERVER_USER>@<SERVER_HOST>:/tmp/"
echo "  ssh -i \"<SSH_KEY_PATH>\" <SERVER_USER>@<SERVER_HOST> \"sudo bash -s\" <<'EOF'"
echo "  bash /tmp/unpack.sh /tmp/${TAR_NAME}"
echo "EOF"
echo "  (Or extract unpack.sh first: tar -xzf /tmp/${TAR_NAME} -C /tmp scripts/server/unpack.sh && sudo bash /tmp/scripts/server/unpack.sh /tmp/${TAR_NAME})"
