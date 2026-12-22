# Android Closed-Beta Release Checklist

> Never commit `*.keystore`, `*.jks`, `*.apk`, `*.aab`, or passwords. Keep the release keystore outside the repo (e.g. `D:\keys\float-release.keystore`).

## 1. Set Environment Variables & Build Signed Release APK (Windows)

```cmd
set FLOAT_KEYSTORE_FILE=D:\keys\float-release.keystore
set FLOAT_KEYSTORE_PASSWORD=<your-keystore-password>
set FLOAT_KEY_ALIAS=float-release
set FLOAT_KEY_PASSWORD=<your-key-password>
set EXPO_PUBLIC_API_URL=https://api.floatfinance.website
set GRADLE_USER_HOME=D:\.gradle

scripts\build-release-apk.cmd
```

This outputs:
- `dist\float-<version>-<versionCode>.apk`
- `dist\float-latest.json` (`version`, `versionCode`, `sha256`, `sizeBytes`, `minAppVersion`)
- Printed **APK SHA-256** and **Signing Certificate SHA-1**.

## 2. Verify APK Signature Locally

```cmd
apksigner verify --verbose --print-certs dist\float-1.0.0-1.apk
```
*(Or `keytool -printcert -jarfile dist\float-1.0.0-1.apk | findstr SHA1` if `apksigner` is not on `PATH`.)*

Confirm:
- Signed with your release keystore (NOT `Android Debug`).
- Copy the **SHA-1** fingerprint for Step 4.

## 3. Upload & Publish Atomically to the Production Server

From Git Bash (or via SCP + Session Manager if port 22 is blocked):

```bash
# Direct (if SSH port 22 is reachable):
bash scripts/server/publish-apk.sh dist/float-1.0.0-1.apk dist/float-latest.json ubuntu@13.207.15.40

# Or if using Session Manager + S3 staging:
# aws s3 cp dist/float-1.0.0-1.apk s3://float-pg-backups-958452485500/tmp/ --profile float-admin
# aws s3 cp dist/float-latest.json s3://float-pg-backups-958452485500/tmp/ --profile float-admin
# (On server in Session Manager):
# aws s3 cp s3://float-pg-backups-958452485500/tmp/float-1.0.0-1.apk /tmp/
# aws s3 cp s3://float-pg-backups-958452485500/tmp/float-latest.json /tmp/
# sudo bash /opt/float/current/scripts/server/publish-apk.sh /tmp/float-1.0.0-1.apk /tmp/float-latest.json
```

Verify public download headers and checksum:
```bash
curl -fsSI https://app.floatfinance.website/download/float-latest.apk
curl -fsS https://app.floatfinance.website/download/float-latest.apk.sha256
```

Then verify the web UI checksum display:
1. Open **https://app.floatfinance.website**, scroll to **Download now**, expand **Verify download**, and confirm the displayed SHA-256 matches `https://app.floatfinance.website/download/float-latest.apk.sha256`.
2. Open **https://app.floatfinance.website/profile/settings** and confirm the **Get the Android app** card links to `/download/float-latest.apk` and displays the same SHA-256.

## 4. Register Release SHA-1 in Google Cloud Console (Android OAuth)

1. Open **Google Cloud Console → APIs & Services → Credentials**.
2. Create or edit the **Android OAuth 2.0 Client ID**:
   - **Package name**: `in.floatfinance.app`
   - **SHA-1 certificate fingerprint**: paste the release SHA-1 from Step 2.
3. Add the Android Client ID to `PFA_GOOGLE_CLIENT_IDS` (comma-separated with the Web Client ID) in `/opt/float/.env` and recreate `api`.

## 5. Real-Phone Verification Checklist

1. Download `https://app.floatfinance.website/download/float-latest.apk` on an Android device.
2. Allow installing from browser, install, and confirm Play Protect warning (expected for sideloaded beta APK).
3. Launch Float and confirm it connects to `https://api.floatfinance.website` (no cleartext HTTP).
4. Sign in with Google and Email; confirm Home, Plan, Protect, Borrow, and Float.ai load.
5. **SMS Permission & Auto-Tracking Flow**:
   - Open Consent / SMS Tracking settings, read the in-app disclosure, and grant `READ_SMS` + `RECEIVE_SMS` in the Android system dialog.
   - Trigger a scan or receive a test bank/UPI SMS; confirm only parsed financial metadata is synced and OTPs/personal SMS are ignored.
   - Revoke SMS permission in Android Settings and confirm the app degrades gracefully without crashing.
