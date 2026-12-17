#!/usr/bin/env bash
# Copy a signed release APK and its float-latest.json metadata to the server's
# /srv/downloads directory atomically (temp file + mv), set 0644, write
# float-latest.apk.sha256, and verify the SHA-256 checksum after transfer.
#
# Usage:
#   bash scripts/server/publish-apk.sh <apk-path> <json-path> [ssh-target]
# Example:
#   bash scripts/server/publish-apk.sh dist/float-1.0.0-1.apk dist/float-latest.json ubuntu@13.207.15.40

set -euo pipefail

APK_PATH="${1:-}"
JSON_PATH="${2:-}"
SSH_TARGET="${3:-}"
DEST_DIR="/srv/downloads"
LATEST_APK="float-latest.apk"
LATEST_SHA="${LATEST_APK}.sha256"

if [ -z "$APK_PATH" ] || [ -z "$JSON_PATH" ]; then
  echo "Usage: $0 <apk-path> <json-path> [ssh-target]" >&2
  exit 1
fi

if [ ! -f "$APK_PATH" ] || [ ! -f "$JSON_PATH" ]; then
  echo "ERROR: APK or JSON file not found." >&2
  exit 1
fi

APK_BASENAME="$(basename "$APK_PATH")"
JSON_BASENAME="$(basename "$JSON_PATH")"
LOCAL_SHA256="$(sha256sum "$APK_PATH" | awk '{print $1}')"

echo "Local SHA-256 ($APK_BASENAME): $LOCAL_SHA256"

if [ -n "$SSH_TARGET" ]; then
  TMP_APK="${DEST_DIR}/.${LATEST_APK}.tmp.$$"
  TMP_JSON="${DEST_DIR}/.${JSON_BASENAME}.tmp.$$"
  TMP_SHA="${DEST_DIR}/.${LATEST_SHA}.tmp.$$"
  ssh "$SSH_TARGET" "sudo mkdir -p '${DEST_DIR}' && sudo chown \$(whoami) '${DEST_DIR}'"
  scp "$APK_PATH" "${SSH_TARGET}:${TMP_APK}"
  scp "$JSON_PATH" "${SSH_TARGET}:${TMP_JSON}"
  REMOTE_SHA256="$(ssh "$SSH_TARGET" "
    set -euo pipefail
    chmod 0644 '${TMP_APK}' '${TMP_JSON}'
    mv -f '${TMP_APK}' '${DEST_DIR}/${LATEST_APK}'
    mv -f '${TMP_JSON}' '${DEST_DIR}/${JSON_BASENAME}'
    sha256sum '${DEST_DIR}/${LATEST_APK}' | awk '{print \$1 \"  ${LATEST_APK}\"}' > '${TMP_SHA}'
    chmod 0644 '${TMP_SHA}'
    mv -f '${TMP_SHA}' '${DEST_DIR}/${LATEST_SHA}'
    awk '{print \$1}' '${DEST_DIR}/${LATEST_SHA}'
  ")"
else
  mkdir -p "$DEST_DIR"
  TMP_APK="${DEST_DIR}/.${LATEST_APK}.tmp.$$"
  TMP_JSON="${DEST_DIR}/.${JSON_BASENAME}.tmp.$$"
  TMP_SHA="${DEST_DIR}/.${LATEST_SHA}.tmp.$$"
  cp "$APK_PATH" "$TMP_APK"
  cp "$JSON_PATH" "$TMP_JSON"
  chmod 0644 "$TMP_APK" "$TMP_JSON"
  mv -f "$TMP_APK" "${DEST_DIR}/${LATEST_APK}"
  mv -f "$TMP_JSON" "${DEST_DIR}/${JSON_BASENAME}"
  printf '%s  %s\n' "$(sha256sum "${DEST_DIR}/${LATEST_APK}" | awk '{print $1}')" "${LATEST_APK}" > "$TMP_SHA"
  chmod 0644 "$TMP_SHA"
  mv -f "$TMP_SHA" "${DEST_DIR}/${LATEST_SHA}"
  REMOTE_SHA256="$(awk '{print $1}' "${DEST_DIR}/${LATEST_SHA}")"
fi

if [ "$LOCAL_SHA256" != "$REMOTE_SHA256" ]; then
  echo "ERROR: Checksum mismatch after copy! local=$LOCAL_SHA256 remote=$REMOTE_SHA256" >&2
  exit 1
fi

echo "Published ${LATEST_APK}, ${LATEST_SHA}, and ${JSON_BASENAME} to ${DEST_DIR} (SHA-256 verified: ${REMOTE_SHA256})"
