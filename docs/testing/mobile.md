# Mobile Testing & Build Guide (Expo Development Build)

## Prerequisites
- Node.js >= 20, npm >= 10
- For Android emulator / local dev build: JDK 17 (`java`), Android SDK (`adb`), Android Emulator
- Backend running locally on port `8000` (`python -m uvicorn app.main:app --reload` from `apps/api`)
- Backend local `.env` for Android emulator: add `PFA_ALLOWED_HOSTS=localhost,127.0.0.1,10.0.2.2,testserver` in `apps/api/.env` (local only; never commit `.env`).
- Windows CMake 260-char path limit: `build.gradle` applies `-DCMAKE_OBJECT_PATH_MAX=180` and `buildStagingDirectory` only on Windows; optionally set `float.cxxStagingDir=D:/pfa_cxx` in user-level `~/.gradle/gradle.properties` (or `PFA_CXX_STAGING_DIR` env var).
- Mobile env: copy `apps/mobile/.env.example` to `apps/mobile/.env` (`EXPO_PUBLIC_API_URL=http://10.0.2.2:8000` for Android emulator)

## Unit, Component, Typecheck, Lint & Doctor
From `apps/mobile`:
```bash
npm run typecheck
npm run lint
npm test
npx expo-doctor
```

## Emulator & Maestro E2E Flows
1. Start the Android development build on the emulator:
   ```bash
   cd apps/mobile
   npx expo run:android
   ```
2. Run Maestro flows (requires Maestro CLI + running Android emulator):
   ```bash
   maestro test apps/mobile/.maestro/onboarding.yaml
   maestro test -e MAESTRO_TEST_EMAIL=user@example.com -e MAESTRO_TEST_PASSWORD=... apps/mobile/.maestro/login-success.yaml
   maestro test -e MAESTRO_TEST_EMAIL=user@example.com apps/mobile/.maestro/login-wrong-password.yaml
   maestro test apps/mobile/.maestro/tab-navigation.yaml
   maestro test apps/mobile/.maestro/send-chat-message.yaml
   ```

## EAS Cloud Builds (Development & Preview APK)
Do not trigger cloud builds automatically; run manually when ready:
```bash
cd apps/mobile
npx eas build --profile development --platform android
npx eas build --profile preview --platform android
```

## Shared Package Regression Check
After modifying `packages/api-client`, verify `apps/web`:
```bash
cd apps/web
npx tsc --noEmit && npm test
```

## SMS Tracking Testing (`apps/mobile/.maestro/sms-flow.yaml`)
- Inject synthetic bank SMS on the Android emulator (never use real personal SMS):
  ```cmd
  adb emu sms send AX-HDFCBK-S "Rs 1,250.00 debited from A/c XX4321 to UPI/swiggy@okicici Ref 991122"
  adb emu sms send AX-HDFCBK-S "Your OTP is 482910 for Rs 5000. Do not share OTP."
  ```
- Verify the OTP is dropped natively in Kotlin (`SmsFilterTest.kt`), the debit appears in `/sms-scan` preview, and `"Delete my SMS data"` purges all `source="sms"` rows.
