# Mobile Feature Parity & UX Audit (`apps/mobile` vs `apps/web`)

Audit date: 2026-12-02 · Branch: `feature/mobile-parity-audit` (from `origin/develop` `3c544b5`).

## 1. Status Summary (Web -> Mobile)

| Status | Count | Notes |
|---|---:|---|
| **Full** | 5 | Home Overview & Cash Entry, Statement Upload (PDF/CSV), Borrow Indicative Readiness, Core Email Auth & Consent, Android SMS Real-Time/Scan (mobile-only) |
| **Partial** | 5 | Protect 1930 & Recovery Cases, Home Health Insurance Toggle, Float.ai Chat, Auth Extras (Google/Phone/Email Verify), Profile & Settings |
| **Stub ("Soon")** | 6 | Plan Budget Editor, Plan Recurring & Bills, Plan Goals & Emergency Fund, Plan Subscriptions & Net Worth, Plan SIP Calculator, Borrow EMI/Lender sub-tools (`badgeLabel="Soon"`) |
| **Missing** | 6 | Protect Scam/UPI Checker, Protect Verified Contacts Directory, Category Taxonomy & Merchant Rules UI, Insurance Gap & Tax Calculators, Premium Billing / Entitlements / UpgradeSheet, Web Public/Legal Pages |

---

## 2. Feature Parity Table

| Feature | Web (route & endpoints) | Mobile Status | Gap (with file paths) | Effort | Priority |
|---|---|---|---|---|---|
| **Budget Plan (50/30/20 editor, month picker, history)** | `/plan` (`apps/web/app/plan/page.tsx`) · `GET/PUT /api/v1/plan/budget`, `GET /api/v1/plan/budget/history` | Stub ("Soon") | `apps/mobile/app/(tabs)/plan.tsx` shows planned income + bucket chart only; `Monthly Budget` row has `badgeLabel="Soon"` and no editor/month switcher (`apps/mobile/tests/cash-upload-borrow.test.tsx`). | M | P0 (Plan) |
| **Recurring & Bills (commitments CRUD, reminders, suggestions, match)** | `/plan/recurring` (`apps/web/app/plan/recurring/page.tsx`) · `GET/POST/PATCH/DELETE /api/v1/recurring/commitments`, `GET /reminders`, `GET /suggestions`, `POST /match` | Stub ("Soon") | `apps/mobile/app/(tabs)/plan.tsx` lists `Recurring & Bills` with `badgeLabel="Soon"` (`home.tsx` only shows read-only due-soon strip). No commitment CRUD or match flow. | L | P0 (Plan) |
| **Goals & Emergency Fund (CRUD, 6-month runway config)** | `/plan/goals`, `/plan/emergency-fund` (`apps/web/app/plan/goals/page.tsx`, `emergency-fund/page.tsx`) · `GET/POST/PATCH/DELETE /api/v1/plan/goals`, `GET/PUT /api/v1/plan/emergency-fund` | Stub ("Soon") | `apps/mobile/app/(tabs)/plan.tsx` lists `Goals & Emergency` with `badgeLabel="Soon"`. No goal creation, progress update, or runway editor. | M | P0 (Plan) |
| **Subscriptions Leak Audit & Net Worth Snapshots** | `/plan/subscriptions`, `/plan/net-worth` (`apps/web/app/plan/subscriptions/page.tsx`, `net-worth/page.tsx`) · `GET /api/v1/plan/subscriptions/leaks`, `POST .../decision`, `GET/POST/PATCH/DELETE /api/v1/plan/net-worth*` | Stub ("Soon") | `apps/mobile/app/(tabs)/plan.tsx` lists `Subscriptions & Net Worth` with `badgeLabel="Soon"` (`home.tsx` only shows net worth hero summary). | L | P0 (Plan) |
| **Scam / UPI / Link Checker** | `/protect` (`apps/web/app/protect/page.tsx`) · `POST /api/v1/protect/check` | Missing | `apps/mobile/app/(tabs)/protect.tsx` has 1930 dial, `cybercrime.gov.in`, and recovery cases/drafts, but no interactive scam text / UPI ID / URL checker. | M | P0 (Protect) |
| **Verified Official Contacts Directory & Search** | `/protect` (`apps/web/app/protect/page.tsx`) · `GET /api/v1/protect/verified-contacts`, `GET /verified-contacts/search` | Missing | `apps/mobile/app/(tabs)/protect.tsx` has no searchable directory of RBI/bank/Cybercrime verified helplines. | S | P0 (Protect) |
| **Protect 1930 Guided Flow, Recovery Cases & Drafts** | `/protect` (`apps/web/app/protect/page.tsx`) · `GET/POST/PATCH /api/v1/protect/recovery-cases*`, `POST .../draft`, `GET /recovery-reminders` | Partial | `apps/mobile/app/(tabs)/protect.tsx` implements 1930 dial, case create/checklist/ack refs, reminders sheet, and multi-language drafts (`en`/`ml`/`manglish`); lacks tab switcher & inline 1930 first-hour step cards (`apps/mobile/tests/components.test.tsx`). | S | P0 (Protect) |
| **Home Overview, Waterline, Add Cash, Undo & Recent Activity** | `/home` (`apps/web/app/home/page.tsx`, `AddTransactionModal.tsx`, `VirtualizedTransactions.tsx`) · `GET /api/v1/plan/health-score`, `/cash-flow`, `POST/PATCH/DELETE /api/v1/plan/transactions`, `POST /merchant-rules` | Full | `apps/mobile/app/(tabs)/home.tsx` + `apps/mobile/components/AddCashSheet.tsx` + `CompactCharts.tsx` cover health score, waterline, add/edit/delete cash, 10s undo, recategorize + merchant rule (`apps/mobile/tests/cash-upload-borrow.test.tsx`). | — | P0 (Plan) |
| **Statement Upload (PDF/CSV multipart, 10MB, progress, 413/415)** | `/home`, `/plan` (`apps/web/app/home/page.tsx`) · `POST /api/v1/plan/upload-statement/file` | Full | `apps/mobile/components/StatementUploadCard.tsx` supports `expo-document-picker`, progress bar, cancel, 10MB guard, 413/415/password/scanned PDF messages (`apps/mobile/tests/cash-upload-borrow.test.tsx`). | — | P0 (Plan) |
| **Category Taxonomy & Merchant Rules Manager** | `/home` (`apps/web/components/AddTransactionModal.tsx`) · `GET/POST/PATCH/DELETE /api/v1/plan/categories`, `GET/DELETE /api/v1/plan/merchant-rules` | Missing | `AddCashSheet.tsx` can create/select categories, but mobile has no dedicated screen/sheet to rename/archive custom categories or list/delete merchant rules. | S | P1 (Plan) |
| **Home Health Insurance Flag Toggle** | `/home` (`apps/web/app/home/page.tsx`) · `PATCH /api/v1/plan/health-score/insurance` | Partial | `apps/mobile/app/(tabs)/home.tsx` displays health score and WaterlineHero, but lacks the interactive essential-insurance toggle that updates health score. | S | P1 (Plan) |
| **SIP Calculator (Step-up, Reverse Mode, Save Scenario)** | `/plan/calculators` (`apps/web/app/plan/calculators/page.tsx`) · `POST /api/v1/plan/calculators/sip`, `POST /api/v1/plan/calculators/sip/save` | Stub ("Soon") | `apps/mobile/app/(tabs)/plan.tsx` marks `SIP Calculators` as `Soon`. No interactive calculator inputs or yearly schedule chart. | M | P1 (Plan) |
| **Insurance Gap & Tax Regime Calculators** | `/plan/calculators` (`apps/web/app/plan/calculators/page.tsx`) · `POST /api/v1/plan/calculators/insurance-gap`, `POST /tax-compare` | Missing | Not present anywhere in `apps/mobile/app/(tabs)/plan.tsx`. | M | P1 (Plan) |
| **Float.ai Chat (SSE streaming, conversations, actions, feedback)** | `/chat` (`apps/web/app/chat/page.tsx`, `AssistantActions.tsx`) · `POST /api/v1/assistant/chat/stream`, `GET/PATCH/DELETE /conversations*`, `POST /feedback` | Partial | `apps/mobile/app/(tabs)/chat.tsx` uses non-streaming `api.assistant.chat`, supports history drawer & consent gate, but lacks SSE streaming, conversation rename/delete, `AssistantActions` draft cards, and thumbs-up/down feedback. | M | P2 (Float.ai) |
| **Borrow Indicative Readiness Assessment** | `/borrow` (`apps/web/app/borrow/page.tsx`) · `POST /api/v1/borrow/assess` | Full | `apps/mobile/app/(tabs)/borrow.tsx` renders `readiness_band`, `mode`, `model_version`, `FactorItem` positive/negative drivers, and indicative disclaimer (`apps/mobile/tests/cash-upload-borrow.test.tsx`). | — | P3 (Borrow) |
| **Borrow EMI Simulator & RBI Lender Checklist** | `/borrow` (`apps/web/app/borrow/page.tsx` summary cards) · `—` | Stub ("Soon") | `apps/mobile/app/(tabs)/borrow.tsx` shows `Readiness Assessment`, `EMI Affordability Simulator`, and `RBI-Registered Lender Checklist` with `badgeLabel="Soon"`. | S | P3 (Borrow) |
| **Core Auth (Email login/signup, forgot/reset password, DPDP consent)** | `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/consent` · `POST /api/v1/auth/login`, `/register`, `/password-reset/*`, `/consent` | Full | `apps/mobile/app/login.tsx`, `apps/mobile/app/signup.tsx`, `apps/mobile/app/forgot-password.tsx`, `apps/mobile/app/reset-password.tsx`, `apps/mobile/app/consent.tsx` implement full email auth, password reset, and versioned DPDP consent (`apps/mobile/tests/auth-flow.test.tsx`). | — | P4 (Profile) |
| **Auth Extras (Google Sign-In, Phone OTP, Email Verification)** | `/login`, `/signup`, `/verify-email` · `POST /api/v1/auth/google`, `/phone/*`, `/verify-email/*` | Partial | `apps/mobile/app/login.tsx` and `signup.tsx` render capabilities banner when Google/Phone enabled but only implement email/password submission; no `/verify-email` route. | M | P4 (Profile) |
| **Profile & Settings (DPDP Export/Delete, Sessions, Auth Linking, AI Purge)** | `/profile`, `/profile/settings` (`apps/web/app/profile/page.tsx`, `settings/page.tsx`) · `GET/PATCH/DELETE /api/v1/me`, `POST /me/export`, `/me/delete/cancel`, `/auth/methods*`, `/sessions*`, `/assistant/purge` | Partial | `apps/mobile/app/profile.tsx` (+ `settings.tsx` alias) has language/theme/hideAmounts/screenCapture/SMS toggles, but `exportData` and `deleteAccount` are non-interactive `<Text>` labels; no session revocation, auth method linking, display name edit, or AI purge. | M | P4 (Profile) |
| **Premium Entitlements, UsageMeter & Razorpay UpgradeSheet** | `/profile/settings`, `/home`, `/plan`, `/chat` (`apps/web/components/billing/*`) · `GET /api/v1/me/entitlements`, `/billing/subscription`, `/billing/invoices`, `POST /billing/checkout` | Missing | `apps/mobile` has no `UpgradeSheet`, `UsageMeter`, `PlanBadge`, or billing/subscription screen. | L | P4 (Profile) |
| **Public Pages (`/`, `/privacy`, `/terms`, `/security`, `/download`)** | `/`, `/privacy`, `/terms`, `/security`, `/download` (`apps/web/app/page.tsx` etc.) · `POST /api/v1/protect/check` (LiveScamDemo) | Missing | Web marketing/legal pages; mobile uses `apps/mobile/app/onboarding.tsx` instead (legal links in consent/profile should still open web URLs or in-app sheets). | S | P4 (Profile) |
| **Android SMS Real-Time Capture & Incremental Scan (Mobile-only)** | N/A (mobile-native) · `GET /api/v1/plan/sms/config`, `POST /sms-consent`, `POST /sms-transactions` (gzip) | Full | `apps/mobile/app/sms-consent.tsx`, `apps/mobile/app/sms-scan.tsx`, `apps/mobile/modules/float-sms` (`apps/mobile/tests/sms-realtime-permissions.test.ts`, `sms-sync.test.ts`, `sms-parser.test.ts`). | — | Mobile-only |

---

## 3. Top 10 Gaps (by Priority)

1. **Protect Scam / UPI / Link Checker (`POST /api/v1/protect/check`)** — Missing on mobile (`P0`, `M`).
2. **Plan Budget 50/30/20 Editor & Month History** — Stubbed as `Soon` in `plan.tsx` (`P0`, `M`).
3. **Plan Recurring & Bills Commitments + Reminders + Match** — Stubbed as `Soon` in `plan.tsx` (`P0`, `L`).
4. **Plan Goals & Emergency Fund Runway Config** — Stubbed as `Soon` in `plan.tsx` (`P0`, `M`).
5. **Plan Subscriptions Leak Audit & Net Worth Snapshots** — Stubbed as `Soon` in `plan.tsx` (`P0`, `L`).
6. **Protect Verified Official Contacts Directory** — Missing on mobile (`P0`, `S`).
7. **Category Taxonomy & Merchant Rules Management UI** — Missing on mobile (`P1`, `S`).
8. **Plan Calculators (SIP Step-Up/Reverse, Insurance Gap, Tax Regime)** — Stubbed/Missing (`P1`, `M`).
9. **Float.ai SSE Streaming, Action Drafts, Conversation Rename/Delete & Feedback** — Partial in `chat.tsx` (`P2`, `M`).
10. **Profile DPDP Export/Delete, Sessions/Auth Linking & Billing `UpgradeSheet`** — Partial/Missing in `profile.tsx` (`P4`, `M`/`L`).

---

## 4. Mobile UX Quality Audit (All 17 Screens)

Checklist: (1) Tap targets ≥48dp, (2) One clear primary action, (3) Loading skeleton, (4) Empty/error/offline states, (5) Pull-to-refresh, (6) Haptics on key actions, (7) Keyboard handling, (8) Back-gesture behaviour, (9) 2.0x font scale safety, (10) Dark mode tokens, (11) Screen-reader labels, (12) Jank risks (JS-thread work, un-memoized lists, large images).

| Screen (`apps/mobile/app/...`) | Checklist Failures Observed in Code | Severity / Rank |
|---|---|---|
| `profile.tsx` (+ `settings.tsx` alias) | No `Skeleton` for sessions/methods fetch; no pull-to-refresh; `exportData` & `deleteAccount` are unclickable `<Text>` elements (not ≥48dp buttons); no error state for failed auth/SMS calls; no haptics on toggles. | **#1 Worst** |
| `(tabs)/plan.tsx` | No pull-to-refresh (`onRefresh` omitted); 5 `PLAN_MODULES` rows are non-interactive `Soon` stubs; no retry button on `errorMsg`; no haptics on module/action taps; un-memoized `.map()` list. | **#2 Worst** |
| `(tabs)/borrow.tsx` | No pull-to-refresh (`onRefresh` omitted); 3 `BORROW_MODULES` rows are non-interactive `Soon` stubs; no retry button on `errorMsg`; no haptics; un-memoized factor/module `.map()`. | **#3 Worst** |
| `sms-scan.tsx` | Missing `keyboardAvoiding` on `<Screen>` despite `<TextInput>` paste textarea (keyboard can cover input & Parse button); no `Skeleton` during inbox scan; no pull-to-refresh; no haptics; un-memoized preview list. | **#4 Worst** |
| `(tabs)/protect.tsx` | `<Sheet>` modal wraps `<ScrollView>` without `KeyboardAvoidingView` (fields in Report Incident / Ack Ref sheets can be hidden by keyboard); `pillBtn` & `stepRow` lack explicit `minHeight: 48`; no haptics on case create/draft share; un-memoized `.map()` case list. | **#5 Worst** |
| `(tabs)/home.tsx` | `addCashPill` (`minHeight: 36`) and `undoBtn` (`minHeight: 32`) are below 48dp touch target; `PanResponder` swipe + multiple inline `.map()` lists (`recentTxs`, `dueSoon`) without `React.memo`; multiple competing actions in Quick Actions + Cash Entry. | **#6 Worst** |
| `(tabs)/chat.tsx` | No pull-to-refresh on conversation drawer; `sendMessage` uses non-streaming JSON wait (perceived latency); `whyBtn` / `retry` text pressables in error banner lack explicit `minHeight: 48` + `hitSlop`; no haptics on send/copy. | **#7 Worst** |
| `sms-consent.tsx` | No `Skeleton` during permission/consent check; no haptics on Allow/Skip; secondary link button styling not verified ≥48dp across small viewports at 2.0x font scale. | **#8 Worst** |
| `consent.tsx` | No `keyboardAvoiding` (safe today since no text inputs, but checkboxes/links at 2.0x font scale can push footer off-screen on 360dp height); no haptics on consent acceptance. | **#9 Worst** |
| `login.tsx` | Multiple primary-looking buttons when capabilities banner appears; no haptics on submit/error; relies on `Screen` `keyboardAvoiding` (`behavior="height"` on Android) without `ScrollView` auto-scroll to focused field. | **#10 Worst** |
| `signup.tsx` | Same `keyboardAvoiding` Android `height` caveat as `login.tsx`; no haptics on submit/error; password/consent block can crowd 360dp viewports at 2.0x font scale. | Pass (minor) |
| `forgot-password.tsx` | Missing `Haptics` on submit; clean single primary action, `keyboardAvoiding`, 48dp `minTouchTarget`, dark mode tokens. | Pass (minor) |
| `reset-password.tsx` | Missing `Haptics` on submit; clean single primary action, `keyboardAvoiding`, 48dp `minTouchTarget`, dark mode tokens. | Pass (minor) |
| `onboarding.tsx` | Missing `Haptics` on slide advance; static `FloatMascot` SVG, 48dp skip/next targets, clean back/skip flow, 2.0x safe. | Pass (minor) |
| `index.tsx` | Redirect/boot gate only; no interactive UI to fail checklist. | Pass |
| `_layout.tsx` / `(tabs)/_layout.tsx` | Tab bar enforces `minHeight: 48` + light `Haptics.impactAsync`; deep-link allowlist & ErrorBoundary present. | Pass |

### Top 10 Worst Screens (Summary)
1. `apps/mobile/app/profile.tsx` (and `settings.tsx`)
2. `apps/mobile/app/(tabs)/plan.tsx`
3. `apps/mobile/app/(tabs)/borrow.tsx`
4. `apps/mobile/app/sms-scan.tsx`
5. `apps/mobile/app/(tabs)/protect.tsx`
6. `apps/mobile/app/(tabs)/home.tsx`
7. `apps/mobile/app/(tabs)/chat.tsx`
8. `apps/mobile/app/sms-consent.tsx`
9. `apps/mobile/app/consent.tsx`
10. `apps/mobile/app/login.tsx`
