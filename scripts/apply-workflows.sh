#!/usr/bin/env bash
set -euo pipefail

# Copies selected docs/ci workflow files into .github/ and removes obsolete workflows.
# Supports --dry-run, prompts for confirmation, and never runs git add or git commit.

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DRY_RUN="false"

if [ "${1:-}" = "--dry-run" ]; then
  DRY_RUN="true"
fi

COPIES=(
  "docs/ci/build-images.yml:.github/workflows/build-images.yml"
  "docs/ci/deploy.yml:.github/workflows/deploy.yml"
  "docs/ci/ci.yml:.github/workflows/ci.yml"
  "docs/ci/web.yml:.github/workflows/web.yml"
  "docs/ci/mobile.yml:.github/workflows/mobile.yml"
  "docs/ci/security.yml:.github/workflows/security.yml"
  "docs/ci/dependabot.yml:.github/dependabot.yml"
)
OBSOLETE=(
  ".github/workflows/terraform.yml"
  ".github/workflows/deploy-gcp.yml"
)

echo "Planned workflow actions in ${REPO_ROOT}:"
for pair in "${COPIES[@]}"; do
  src="${pair%%:*}"
  dst="${pair##*:}"
  echo "  COPY   ${src} -> ${dst}"
done
for obs in "${OBSOLETE[@]}"; do
  if [ -e "${REPO_ROOT}/${obs}" ]; then
    echo "  DELETE ${obs}"
  fi
done

if [ "${DRY_RUN}" = "true" ]; then
  echo "[DRY-RUN] No files modified."
  exit 0
fi

read -r -p "Apply these changes to .github/? [y/N] " reply
case "${reply}" in
  [yY]|[yY][eE][sS]) ;;
  *) echo "Aborted."; exit 1 ;;
esac

mkdir -p "${REPO_ROOT}/.github/workflows"
for pair in "${COPIES[@]}"; do
  src="${pair%%:*}"
  dst="${pair##*:}"
  cp "${REPO_ROOT}/${src}" "${REPO_ROOT}/${dst}"
done
for obs in "${OBSOLETE[@]}"; do
  if [ -e "${REPO_ROOT}/${obs}" ]; then
    rm -f "${REPO_ROOT}/${obs}"
  fi
done

cd "${REPO_ROOT}"
git status
git diff --stat
