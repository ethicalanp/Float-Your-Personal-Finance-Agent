#!/usr/bin/env bash
set -euo pipefail

# Verifies tarball SHA-256 checksum, unpacks into /opt/float/releases/<sha>,
# updates /opt/float/current symlink, keeps last 3 releases, and sets permissions.
# Usage: sudo bash unpack.sh /tmp/float-deploy-<sha>.tar.gz

TAR_PATH="${1:?Usage: unpack.sh <path-to-float-deploy-<sha>.tar.gz>}"
SHA_PATH="${TAR_PATH}.sha256"
BASE_DIR="/opt/float"
RELEASES_DIR="${BASE_DIR}/releases"
CURRENT_LINK="${BASE_DIR}/current"
DEPLOY_USER="${DEPLOY_USER:-deploy}"

if [ ! -f "${TAR_PATH}" ] || [ ! -f "${SHA_PATH}" ]; then
  echo "ERROR: Missing tarball or checksum file (${TAR_PATH}, ${SHA_PATH})" >&2
  exit 1
fi

TAR_DIR="$(cd "$(dirname "${TAR_PATH}")" && pwd)"
TAR_FILE="$(basename "${TAR_PATH}")"
(cd "${TAR_DIR}" && sha256sum -c "$(basename "${SHA_PATH}")")

RELEASE_SHA="${TAR_FILE#float-deploy-}"
RELEASE_SHA="${RELEASE_SHA%.tar.gz}"
RELEASE_DIR="${RELEASES_DIR}/${RELEASE_SHA}"

mkdir -p "${RELEASES_DIR}" "${RELEASE_DIR}"
tar -xzf "${TAR_PATH}" -C "${RELEASE_DIR}"

# Enforce least-privilege ownership & permissions (scripts 750, .env 600)
chown -R root:"${DEPLOY_USER}" "${RELEASE_DIR}" 2>/dev/null || chown -R root:root "${RELEASE_DIR}"
find "${RELEASE_DIR}/scripts/server" -type f -name '*.sh' -exec chmod 750 {} +
if [ -f "${BASE_DIR}/.env" ]; then
  chown root:root "${BASE_DIR}/.env"
  chmod 600 "${BASE_DIR}/.env"
fi

ln -sfn "${RELEASE_DIR}" "${CURRENT_LINK}"
echo "Activated release: ${CURRENT_LINK} -> ${RELEASE_DIR}"

# Keep only the last 3 releases
cd "${RELEASES_DIR}"
ls -1dt */ 2>/dev/null | tail -n +4 | xargs -r rm -rf --
