# PR: Mobile Milestone 1 (`feature/mobile-m1`)

## Summary
- Added `apps/mobile` (Expo Router, TypeScript strict, Hermes, Android/iOS dev build — not Expo Go).
- Added shared `packages/ui-tokens` (light/dark/system palettes, spacing, radii) and kept `packages/api-client` `fetch`-only.
- Implemented Splash, 3-slide Onboarding + Permission Primer, Auth (email/password, 18+ age gate, forgot/reset, conditional Google/Phone from `/capabilities`, `expo-secure-store` tokens + single-flight refresh rotation preserving drafts), Home (WaterlineHero, MoneyWeatherCard, Float Path, quick actions, due-soon strip, privacy veil, bottom sheets), Float.ai Chat (drawer, IME-safe composer, citation chips, Why-this-answer sheet, stop/retry), Plan/Protect/Borrow tab shells, and Profile & Settings (language, theme, privacy, screen-capture toggle, logout).
- Added portability fixes for Windows (`build.gradle` CMake path flags gated to Windows + env/property-driven `buildStagingDirectory`), documented `in.floatfinance.app` package ID decision in `docs/skills/mobile.md`, documented `PFA_ALLOWED_HOSTS` emulator setup in `docs/testing/mobile.md` and `apps/api/.env.example`, added `scripts/mobile_screenshots.cmd`, and wrote `docs/testing/mobile-ux-audit.md`.

## Scope Check
- `git diff --stat origin/develop...HEAD` touches only `apps/mobile/`, `packages/ui-tokens/`, `packages/api-client/`, `docs/`, `scripts/mobile_screenshots.cmd`, `.gitignore`, and a commented emulator hint in `apps/api/.env.example`. Zero backend runtime/API code changes.

## Verification
- `apps/mobile`: `npm run typecheck`, `npm run lint`, `npm test` (3 suites, 11/11 passed), `npx expo-doctor` (20/20 passed)
- Android dev build: `npx expo prebuild --platform android --clean`, `gradlew.bat app:assembleDebug`, `adb install` on `emulator-5554` (SDK 35), `npx expo export --platform android` (1305 modules bundled)
- Screenshots & UX audit: `scripts\mobile_screenshots.cmd` + `docs/testing/mobile-ux-audit.md` (P0: 2, P1: 4, P2: 4)
