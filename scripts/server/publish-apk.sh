#!/usr/bin/env bash
# Copy a signed release APK and its float-latest.json metadata to the server's
# /srv/downloads directory and verify the SHA-256 checksum after transfer.
#
# Usage:
#   bash scripts/server/publish-apk.sh <apk-path> <json-path> [ssh-target]
# Example:
#   bash scripts/server/publish-apk.sh dist/float-0.1.0-1.apk dist/float-latest.json deploy@your-server

set -euo pipefail

APK_PATH="${1:-}"
JSON_PATH="${2:-}"
SSH_TARGET="${3:-}"
DEST_DIR="/srv/downloads"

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
  ssh "$SSH_TARGET" "sudo mkdir -p '$DEST_DIR' && sudo chown \$(whoami) '$DEST_DIR'"
  scp "$APK_PATH" "${SSH_TARGET}:${DEST_DIR}/${APK_BASENAME}"
  scp "$JSON_PATH" "${SSH_TARGET}:${DEST_DIR}/${JSON_BASENAME}"
  REMOTE_SHA256="$(ssh "$SSH_TARGET" "sha256sum '${DEST_DIR}/${APK_BASENAME}' | awk '{print \$1}'")"
else
  mkdir -p "$DEST_DIR"
  cp "$APK_PATH" "${DEST_DIR}/${APK_BASENAME}"
  cp "$JSON_PATH" "${DEST_DIR}/${JSON_BASENAME}"
  chmod 0644 "${DEST_DIR}/${APK_BASENAME}" "${DEST_DIR}/${JSON_BASENAME}"
  REMOTE_SHA256="$(sha256sum "${DEST_DIR}/${APK_BASENAME}" | awk '{print $1}')"
fi

if [ "$LOCAL_SHA256" != "$REMOTE_SHA256" ]; then
  echo "ERROR: Checksum mismatch after copy! local=$LOCAL_SHA256 remote=$REMOTE_SHA256" >&2
  exit 1
fi

echo "Published $APK_BASENAME and $JSON_BASENAME to $DEST_DIR (SHA-256 verified: $REMOTE_SHA256)"
