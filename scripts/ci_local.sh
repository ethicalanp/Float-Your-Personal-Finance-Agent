#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

echo "==================================================="
echo "[CI Local - Linux] Running API CI checks via Docker"
echo "==================================================="

cd "${REPO_ROOT}"
docker compose --profile test run --rm test
