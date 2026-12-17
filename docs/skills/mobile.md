# Mobile Skill (Expo / React Native)

## Architecture & Principles
- **Expo Router + TypeScript (strict)**: Development build (not Expo Go) in `apps/mobile` with Hermes enabled.
- **Android Package ID (`in.floatfinance.app`)**: Uses `in.floatfinance.app` instead of `in.float.finance` because `float` is a Java reserved keyword rejected by Android Gradle Plugin (`namespace`). **Permanent once published** to Google Play. iOS `bundleIdentifier` remains `in.float.finance` (or can align before first release).
- **Shared Packages**: Reuses `packages/api-client` (`fetch`-only, no Node APIs) and `packages/ui-tokens` (light/dark/system palettes derived from `apps/web/app/globals.css`).
- **Auth & Token Storage**: Bearer access tokens + opaque refresh tokens stored in `expo-secure-store`. Every 401 triggers single-flight refresh rotation (`/api/v1/auth/refresh`) before falling back to logout (preserving unsent drafts). Google/Phone options render only when `/api/v1/auth/capabilities` enables them.
- **Original Float Identity**: Calm-by-default UI (no streaks, coins, flame gamification, or urgency tricks). 48dp minimum touch targets, dynamic font scaling, tabular figures (`tabular-nums`) for INR money, `Noto Sans Malayalam`, IST (`Asia/Kolkata`) dates, and INR lakh/crore formatting.
- **Navigation**: 5-tab bar (`Home`, `Plan`, centered `Float.ai` buoy mascot button in `react-native-svg` with `idle`/`thinking`/`happy`/`alert` states, `Protect`, `Borrow`) plus header (greeting, notifications bell, avatar -> Profile & Settings).
- **Home**: Animated waterline hero (health score + net worth, milestone buoys; static when `AccessibilityInfo.isReduceMotionEnabled`), deterministic Money Weather from budget status, 3-lane Float Path with single best next action, quick actions, due-soon strip, privacy veil toggle, and detail bottom sheets.
- **Security & Robustness**: NetInfo offline banner, safe-GET retry with exponential backoff, friendly error mapping with `request_id` (401/403/404/413/422/429/5xx/503), error boundaries, deep-link allowlist, optional screen-capture protection toggle (`expo-screen-capture`), zero PII/amounts in logs, and `EXPO_PUBLIC_API_URL` (`http://10.0.2.2:8000` on Android emulator; cleartext HTTP allowed only in dev builds).

## Commands
- **Node 22 Required (`.nvmrc`)**: Install Node 22 via `fnm install 22 && fnm use 22` or `nvm install 22 && nvm use 22` (`engines` requires `>=22 <23`).
- **`.npmrc` (`legacy-peer-deps=true`)**: Kept because `eslint-plugin-react-native-a11y@3.5.1` (latest) only declares `eslint <= 8`, while `eslint-config-expo@58.0.4` uses `eslint@9.x`.
- `cd apps/mobile && npm ci` (or `npm install`)
- `npx tsc --noEmit`
- `npm run lint`
- `npm test` (Jest + React Native Testing Library)
- `npx expo-doctor`
- `npx expo run:android` (requires JDK + Android SDK / emulator)
- `eas build --profile development --platform android` / `preview` (APK)
