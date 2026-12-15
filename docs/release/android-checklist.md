# Android Beta Release & Distribution Checklist (`in.floatfinance.app`)

Keep `<DOMAIN>` in env vars (`EXPO_PUBLIC_API_URL=https://api.<DOMAIN>`), never hardcoded.

## 1. Google OAuth Configuration (Google Cloud Console)
- **Android OAuth Client**: Package name `in.floatfinance.app` + the **release keystore SHA-1** printed by `scripts/build-release-apk.{cmd,sh}` (NOT the debug SHA-1).
- **Web OAuth Client**: Authorized JavaScript origins `https://app.<DOMAIN>` and `https://api.<DOMAIN>` (exact origins, no wildcards); store client IDs in `/opt/float/.env` (`PFA_GOOGLE_CLIENT_ID`, `PFA_GOOGLE_CLIENT_IDS`).

## 2. Build Signed Release APK
```bash
export EXPO_PUBLIC_API_URL="https://api.<DOMAIN>"
# Set FLOAT_KEYSTORE_FILE, FLOAT_KEYSTORE_PASSWORD, FLOAT_KEY_ALIAS, FLOAT_KEY_PASSWORD locally
bash scripts/build-release-apk.sh   # or scripts\build-release-apk.cmd on Windows
```
Verify `dist/float-<version>-<versionCode>.apk` and `dist/float-latest.json` exist, and record the printed **SHA-256** and certificate **SHA-1**.

## 3. Publish to Server (`/srv/downloads`)
```bash
bash scripts/server/publish-apk.sh dist/float-<version>-<versionCode>.apk dist/float-latest.json deploy@<ELASTIC_IP>
```
Update `NEXT_PUBLIC_APK_URL=https://app.<DOMAIN>/download/float-<version>-<versionCode>.apk`, `NEXT_PUBLIC_APK_VERSION`, `NEXT_PUBLIC_APK_SHA256`, and `NEXT_PUBLIC_APK_SIZE_MB` on web, then redeploy.

## 4. Tester Sideloading Instructions
1. Open `https://app.<DOMAIN>/download` and verify the SHA-256 checksum matches.
2. Tap **Download Android APK**; when prompted, allow **Install unknown apps** for your browser.
3. Open the downloaded `.apk` file; if Google Play Protect prompts, tap **More details -> Install anyway**.
4. **Android 13+ SMS Permissions (`[UNVERIFIED until tested on a physical phone]`)**: If Android disables `READ_SMS`/`RECEIVE_SMS` for sideloaded apps, open **Settings -> Apps -> Float -> (top-right 3-dot menu) -> Allow restricted settings**, then grant SMS permission in-app.

## 5. Rollback & Forced Update
- **Rollback a bad APK**: Re-run `scripts/server/publish-apk.sh` with the previous `float-<prev>-<prevCode>.apk` and update `NEXT_PUBLIC_APK_*` env vars.
- **Force minimum app version**: Raise `PFA_MIN_SUPPORTED_APP_VERSION` in `/opt/float/.env` and restart `api`; older apps receive HTTP `426 update_required` and show `UpdateRequiredScreen`.
