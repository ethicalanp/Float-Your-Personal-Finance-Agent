#!/usr/bin/env bash
set -euo pipefail

command -v node >/dev/null 2>&1 || { echo "ERROR: Node.js not found" >&2; exit 1; }
echo "Node version: $(node -v)"

: "${FLOAT_KEYSTORE_FILE:?FLOAT_KEYSTORE_FILE is required}"
: "${FLOAT_KEYSTORE_PASSWORD:?FLOAT_KEYSTORE_PASSWORD is required}"
: "${FLOAT_KEY_ALIAS:?FLOAT_KEY_ALIAS is required}"
: "${FLOAT_KEY_PASSWORD:?FLOAT_KEY_PASSWORD is required}"
case "${EXPO_PUBLIC_API_URL:-}" in
  https://*) ;;
  *) echo "ERROR: EXPO_PUBLIC_API_URL must start with https://" >&2; exit 1 ;;
esac

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "${ROOT}/apps/mobile"
CI=1 npx expo prebuild --platform android --non-interactive
(cd android && ./gradlew assembleRelease)

mkdir -p "${ROOT}/dist"
APP_VER="$(node -e "console.log(require('./app.json').expo.version)")"
VER_CODE="$(node -e "console.log(require('./app.json').expo.android.versionCode || 1)")"
APK_OUT="${ROOT}/dist/float-${APP_VER}-${VER_CODE}.apk"
cp "android/app/build/outputs/apk/release/app-release.apk" "${APK_OUT}"

APK_SHA="$(sha256sum "${APK_OUT}" | awk '{print $1}')"
echo "APK SHA-256: ${APK_SHA}"
if command -v apksigner >/dev/null 2>&1; then
  apksigner verify --print-certs "${APK_OUT}" | grep -E "SHA-1|SHA-256" || true
elif command -v keytool >/dev/null 2>&1; then
  keytool -printcert -jarfile "${APK_OUT}" | grep "SHA1" || true
fi

node -e "const fs=require('fs');const s=fs.statSync(process.argv[1]).size;fs.writeFileSync(process.argv[2],JSON.stringify({version:process.argv[3],versionCode:Number(process.argv[4]),sha256:process.argv[5],sizeBytes:s,minAppVersion:process.env.PFA_MIN_SUPPORTED_APP_VERSION||process.argv[3]},null,2));" \
  "${APK_OUT}" "${ROOT}/dist/float-latest.json" "${APP_VER}" "${VER_CODE}" "${APK_SHA}"
echo "Wrote ${APK_OUT} and ${ROOT}/dist/float-latest.json"
