# Mobile Release & APK Distribution Skill (Float)

## 1. Release Signing (Survives `expo prebuild`)
- Configured via [withFloatReleaseSigning.js](file:///d:/PersonalFinanceAgent/apps/mobile/plugins/withFloatReleaseSigning.js) in `apps/mobile/app.json`.
- Reads keystore settings from environment variables or the developer's local `~/.gradle/gradle.properties` (never committed):
  - `FLOAT_KEYSTORE_FILE`
  - `FLOAT_KEYSTORE_PASSWORD`
  - `FLOAT_KEY_ALIAS`
  - `FLOAT_KEY_PASSWORD`
- **Fail-Loud Guards**:
  1. Release tasks (`assembleRelease`, `bundleRelease`) fail loudly if any of the 4 `FLOAT_KEYSTORE_*` properties are missing.
  2. Release builds fail loudly if `EXPO_PUBLIC_API_URL` is missing or does not start with `https://` (`http://` cleartext traffic is allowed only in debug builds).

## 2. Version Bump Rule
- On every release:
  1. Increment `expo.version` (SemVer `MAJOR.MINOR.PATCH`) and strictly increment `expo.android.versionCode` (`+1` integer) in `apps/mobile/app.json`.
  2. Keep `NEXT_PUBLIC_APK_VERSION` (web) and `PFA_LATEST_APP_VERSION` (API `/meta/client-config`) aligned with `expo.version`.
  3. Only bump `PFA_MIN_SUPPORTED_APP_VERSION` when forcing older clients to the `426 update_required` screen.

## 3. Building & Publishing
- **Build**: Run `scripts\build-release-apk.cmd` (Windows) or `scripts/build-release-apk.sh` (Linux/macOS) -> outputs `dist/float-<versionName>-<versionCode>.apk` + `dist/float-latest.json` (`{version, versionCode, sha256, sizeBytes, minAppVersion}`) and prints APK SHA-256 + signing certificate SHA-1.
- **Publish (Beta)**: Run `scripts/server/publish-apk.sh` to upload APK + JSON to `/srv/downloads` (served by Caddy `/download/*` with `application/vnd.android.package-archive`, `Content-Disposition: attachment`, no directory listing) and verify remote SHA-256.
- **Post-Beta**: Move APK hosting to private/CloudFront-fronted S3 (`docs/deploy/aws-runbook.md`).
