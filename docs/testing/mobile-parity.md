# Mobile Feature Parity & UX Audit (`apps/mobile` vs `apps/web`)

Audit date: 2026-12-10 · Branch: `feature/mobile-parity-audit` (from `origin/develop` `d1b7b34`).

## 1. Status Summary (Web -> Mobile on `origin/develop`)

| Status | Count | Notes |
|---|---:|---|
| **Full / Done** | 17 | Core Plan (Budget, Recurring, Goals/Emergency, Subscriptions/Net Worth, Calculators, Home Overview/Add Cash, Statement Upload, Categories/Merchant Rules), Protect (Scam/UPI Check, Verified Contacts, 1930 & Recovery Cases), Float.ai Chat (SSE, Actions, Feedback), Borrow (Readiness, EMI, Lender Checklist), Core Email Auth & Consent, Profile (DPDP Export/Delete, Sessions, Premium/UpgradeSheet) |
| **Partial** | 3 | Home Health Insurance Flag Toggle (`home.tsx`), Auth Extras (Google/Phone placeholder + no `/verify-email` in `login.tsx`/`signup.tsx`), Profile Auth Method Linking & AI Purge (`profile.tsx`) |
| **Stub ("Soon")** | 0 | All previous `Soon` stubs in `plan.tsx` and `borrow.tsx` are now wired |
| **Missing** | 0 | All core web app features have Full/Done or Partial mobile equivalents |
| **Web only** | 1 | Public SEO & legal pages (`/`, `/privacy`, `/terms`, `/security`, `/download`) |
| **Mobile-only** | 1 | Android SMS Real-Time Capture & Incremental Scan (`sms-consent.tsx`, `sms-scan.tsx`, `modules/float-sms`) |

### Unmerged Branches (Not on `origin/develop`)
- `feature/apply-native-review` (remote + local, 2026-12-05): Native Malayalam/Manglish i18n review fixes, `heldout_v2`, MLflow scam classifier, LangSmith eval.
- `feature/mobile-m2-features` (remote + local, 2026-11-30): Older M2 mobile WIP (`ChatActions` palette tweak).
- `feat/api-security-hardening` (remote + local, 2026-11-20): Older API security hardening branch.
- Local-only stale/WIP branches: `docs/readiness-audit`, `feature/admin-users-table`, `feature/borrow-emi-plan`, `feature/notifications-scheduler`, `feature/protect-upi-1930`, `fix/ci-two-failures`, `wip/all-work-1126`, `wip/stash0`.

---

## 2. Feature Parity Table

| Feature | Web (route & endpoints) | Mobile Status | Gap (with file paths) | Effort | Priority |
|---|---|---|---|---|---|
| **Budget Plan (50/30/20 editor, month picker, history)** | `/plan` (`apps/web/app/plan/page.tsx`) · `GET/PUT /api/v1/plan/budget`, `GET /api/v1/plan/budget/history` | Done | `apps/mobile/app/(tabs)/plan.tsx` & `apps/mobile/app/plan/budget.tsx` (`apps/mobile/tests/plan-parity.test.tsx`). | — | P0 (Plan) |
| **Recurring & Bills (commitments CRUD, reminders, suggestions, match)** | `/plan/recurring` (`apps/web/app/plan/recurring/page.tsx`) · `GET/POST/PATCH/DELETE /api/v1/recurring/commitments`, `GET /reminders`, `GET /suggestions`, `POST /match` | Done | `apps/mobile/app/plan/recurring.tsx` (`apps/mobile/tests/plan-parity.test.tsx`). | — | P0 (Plan) |
| **Goals & Emergency Fund (CRUD, 6-month runway config)** | `/plan/goals`, `/plan/emergency-fund` (`apps/web/app/plan/goals/page.tsx`, `emergency-fund/page.tsx`) · `GET/POST/PATCH/DELETE /api/v1/plan/goals`, `GET/PUT /api/v1/plan/emergency-fund` | Done | `apps/mobile/app/plan/goals.tsx` (`apps/mobile/tests/plan-parity.test.tsx`). | — | P0 (Plan) |
| **Subscriptions Leak Audit & Net Worth Snapshots** | `/plan/subscriptions`, `/plan/net-worth` (`apps/web/app/plan/subscriptions/page.tsx`, `net-worth/page.tsx`) · `GET /api/v1/plan/subscriptions/leaks`, `POST .../decision`, `GET/POST/PATCH/DELETE /api/v1/plan/net-worth*` | Done | `apps/mobile/app/plan/networth.tsx` (`apps/mobile/tests/plan-parity.test.tsx`). | — | P0 (Plan) |
| **Scam / UPI / Link Checker** | `/protect` (`apps/web/app/protect/page.tsx`) · `POST /api/v1/protect/check` | Done | `apps/mobile/app/(tabs)/protect.tsx` + `apps/mobile/plugins/withFloatShareIntent.js` (`apps/mobile/tests/protect-parity.test.tsx`). | — | P0 (Protect) |
| **Verified Official Contacts Directory & Search** | `/protect` (`apps/web/app/protect/page.tsx`) · `GET /api/v1/protect/verified-contacts`, `GET /verified-contacts/search` | Done | `apps/mobile/app/(tabs)/protect.tsx` (`apps/mobile/tests/protect-parity.test.tsx`). | — | P0 (Protect) |
| **Protect 1930 Guided Flow, Recovery Cases & Drafts** | `/protect` (`apps/web/app/protect/page.tsx`) · `GET/POST/PATCH /api/v1/protect/recovery-cases*`, `POST .../draft`, `GET /recovery-reminders` | Done | `apps/mobile/app/(tabs)/protect.tsx` (`apps/mobile/tests/protect-parity.test.tsx`, `apps/mobile/tests/components.test.tsx`). | — | P0 (Protect) |
| **Home Overview, Waterline, Add Cash, Undo & Recent Activity** | `/home` (`apps/web/app/home/page.tsx`, `AddTransactionModal.tsx`, `VirtualizedTransactions.tsx`) · `GET /api/v1/plan/health-score`, `/cash-flow`, `POST/PATCH/DELETE /api/v1/plan/transactions`, `POST /merchant-rules` | Full | `apps/mobile/app/(tabs)/home.tsx` + `apps/mobile/components/AddCashSheet.tsx` + `apps/mobile/components/CompactCharts.tsx` (`apps/mobile/tests/cash-upload-borrow.test.tsx`). | — | P0 (Plan) |
| **Statement Upload (PDF/CSV multipart, 10MB, progress, 413/415)** | `/home`, `/plan` (`apps/web/app/home/page.tsx`) · `POST /api/v1/plan/upload-statement/file` | Full | `apps/mobile/components/StatementUploadCard.tsx` + `apps/mobile/app/(tabs)/plan.tsx` (`apps/mobile/tests/cash-upload-borrow.test.tsx`). | — | P0 (Plan) |
| **Category Taxonomy & Merchant Rules Manager** | `/home` (`apps/web/components/AddTransactionModal.tsx`) · `GET/POST/PATCH/DELETE /api/v1/plan/categories`, `GET/DELETE /api/v1/plan/merchant-rules` | Done | `apps/mobile/app/plan/budget.tsx` + `apps/mobile/components/AddCashSheet.tsx` (`apps/mobile/tests/plan-parity.test.tsx`). | — | P1 (Plan) |
| **Home Health Insurance Flag Toggle** | `/home` (`apps/web/app/home/page.tsx`) · `PATCH /api/v1/plan/health-score/insurance` | Partial | `apps/mobile/app/(tabs)/home.tsx` renders health score and `WaterlineHero`, but lacks the interactive essential-insurance toggle that updates health score. | S | P1 (Plan) |
| **SIP Calculator (Step-up, Reverse Mode, Save Scenario)** | `/plan/calculators` (`apps/web/app/plan/calculators/page.tsx`) · `POST /api/v1/plan/calculators/sip`, `POST /api/v1/plan/calculators/sip/save` | Done | `apps/mobile/app/plan/calculators.tsx` (`apps/mobile/tests/plan-parity.test.tsx`). | — | P1 (Plan) |
| **Insurance Gap & Tax Regime Calculators** | `/plan/calculators` (`apps/web/app/plan/calculators/page.tsx`) · `POST /api/v1/plan/calculators/insurance-gap`, `POST /tax-compare` | Done | `apps/mobile/app/plan/calculators.tsx` (`apps/mobile/tests/plan-parity.test.tsx`). | — | P1 (Plan) |
| **Float.ai Chat (SSE streaming, conversations, actions, feedback)** | `/chat` (`apps/web/app/chat/page.tsx`, `AssistantActions.tsx`) · `POST /api/v1/assistant/chat/stream`, `GET/PATCH/DELETE /conversations*`, `POST /feedback` | Done | `apps/mobile/app/(tabs)/chat.tsx` (`apps/mobile/tests/chat-parity.test.tsx`, `apps/mobile/tests/components.test.tsx`). | — | P2 (Float.ai) |
| **Borrow Indicative Readiness Assessment** | `/borrow` (`apps/web/app/borrow/page.tsx`) · `POST /api/v1/borrow/assess` | Full | `apps/mobile/app/(tabs)/borrow.tsx` renders `readiness_band`, `mode`, `model_version`, positive/negative drivers, and indicative disclaimer (`apps/mobile/tests/cash-upload-borrow.test.tsx`). | — | P3 (Borrow) |
| **Borrow EMI Simulator & RBI Lender Checklist** | `/borrow` (`apps/web/app/borrow/page.tsx` summary cards) · `—` | Done | `apps/mobile/app/(tabs)/borrow.tsx` (`apps/mobile/tests/borrow-parity.test.tsx`, `apps/mobile/tests/cash-upload-borrow.test.tsx`). | — | P3 (Borrow) |
| **Core Auth (Email login/signup, forgot/reset password, DPDP consent)** | `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/consent` · `POST /api/v1/auth/login`, `/register`, `/password-reset/*`, `/consent` | Full | `apps/mobile/app/login.tsx`, `apps/mobile/app/signup.tsx`, `apps/mobile/app/forgot-password.tsx`, `apps/mobile/app/reset-password.tsx`, `apps/mobile/app/consent.tsx` (`apps/mobile/tests/auth-flow.test.tsx`). | — | P4 (Profile) |
| **Auth Extras (Google Sign-In, Phone OTP, Email Verification)** | `/login`, `/signup`, `/verify-email` · `POST /api/v1/auth/google`, `/phone/*`, `/verify-email/*` | Partial | `apps/mobile/app/login.tsx` (`login-google`, `login-phone`) shows placeholder error text instead of full OAuth/OTP flow; no `/verify-email` route. | M | P4 (Profile) |
| **Profile & Settings (DPDP Export/Delete, Sessions)** | `/profile`, `/profile/settings` (`apps/web/app/profile/page.tsx`, `settings/page.tsx`) · `GET/PATCH/DELETE /api/v1/me`, `POST /me/export`, `/sessions*` | Done | `apps/mobile/app/profile.tsx` & `apps/mobile/app/settings.tsx` (`apps/mobile/tests/profile-parity.test.tsx`). | — | P4 (Profile) |
| **Profile Auth Linking & AI History Purge** | `/profile/settings` (`apps/web/app/profile/settings/page.tsx`) · `GET/POST/DELETE /api/v1/me/auth/methods*`, `DELETE /api/v1/me/assistant/purge` | Partial | `apps/mobile/app/profile.tsx` covers DPDP export/delete & sessions, but lacks auth-method linking/unlinking and AI history purge controls. | S | P4 (Profile) |
| **Premium Entitlements, UsageMeter & Razorpay UpgradeSheet** | `/profile/settings`, `/home`, `/plan`, `/chat` (`apps/web/components/billing/*`) · `GET /api/v1/me/entitlements`, `/billing/subscription`, `POST /billing/checkout` | Done | `apps/mobile/app/profile.tsx` (`apps/mobile/tests/profile-parity.test.tsx`). | — | P4 (Profile) |
| **Public Pages (`/`, `/privacy`, `/terms`, `/security`, `/download`)** | `/`, `/privacy`, `/terms`, `/security`, `/download` (`apps/web/app/page.tsx` etc.) · `POST /api/v1/protect/check` | Web only | Public SEO landing & legal web pages; mobile uses `apps/mobile/app/onboarding.tsx` and in-app consent/Protect tabs. | — | Web only |
| **Android SMS Real-Time Capture & Incremental Scan (Mobile-only)** | N/A (mobile-native) · `GET /api/v1/plan/sms/config`, `POST /sms-consent`, `POST /sms-transactions` | Full | `apps/mobile/app/sms-consent.tsx`, `apps/mobile/app/sms-scan.tsx`, `apps/mobile/modules/float-sms` (`apps/mobile/tests/sms-realtime-permissions.test.ts`, `sms-sync.test.ts`, `sms-parser.test.ts`). | — | Mobile-only |

---

## 3. Top 10 Gaps (Remaining on `origin/develop`)

1. **Auth Extras — Google Sign-In, Phone OTP & `/verify-email`** (`Partial`, `M`, `P4`) — `login.tsx` capability buttons render placeholder messages; no `/verify-email` route.
2. **Home Essential Health Insurance Flag Toggle (`PATCH /api/v1/plan/health-score/insurance`)** (`Partial`, `S`, `P1`) — score displays without interactive insurance toggle.
3. **Profile Auth Method Linking & AI Conversation Purge (`/me/auth/methods*`, `/me/assistant/purge`)** (`Partial`, `S`, `P4`) — missing from `profile.tsx`.
4. **Incomplete Malayalam/Manglish Localization (`smoke-2026-12-03.md`)** (`Partial`, `M`, `P1`) — section headers, CTAs, and Borrow factors still mix EN/ML when Malayalam is active.
5. **Android Hardware Back on Root Tabs (`smoke-2026-12-03.md`)** (`Partial`, `S`, `P1`) — `GO_BACK` unhandled console error on root tab back press.
6. **Monthly Budget Cash Flow Bar Scale vs `₹0` Labels (`smoke-2026-12-03.md`)** (`Partial`, `S`, `P0`) — bars render full height when month totals are `₹0`.
7. **Profile Blank Top Cards / Persistent Skeleton (`smoke-2026-12-03.md`)** (`Partial`, `S`, `P4`) — top cards above Subscription & Usage render blank dark boxes on initial open.
8. **Float.ai Internal Enum Leak in Budget Refusal Copy (`smoke-2026-12-03.md`)** (`Partial`, `S`, `P2`) — displays raw `status = not_configured`.
9. **List Virtualization on Unbounded Activity/Case/Goal Lists** (`UX / Perf`, `S`, `P2`) — `home.tsx`, `protect.tsx`, `plan/recurring.tsx` use `.map()` inside `ScrollView` instead of `FlatList`.
10. **Web Public & Legal Pages (`/`, `/privacy`, `/terms`, `/security`, `/download`)** (`Web only`, `—`, `Web only`) — web-only marketing/legal routes.

---

## 4. Mobile UX Quality Audit (All 23 App Files, Top 10 Worst Screens)

Checklist: (1) Tap targets ≥48dp, (2) One clear primary action, (3) Loading skeleton, (4) Empty/error/offline states, (5) Pull-to-refresh, (6) Haptics on key actions, (7) Keyboard handling, (8) Back-gesture behaviour, (9) 2.0x font scale safety, (10) Dark mode tokens, (11) Screen-reader labels, (12) Jank risks (JS-thread work, un-memoized lists, large images).

| Rank | Screen (`apps/mobile/app/...`) | Checklist Failures & Risks Observed in Code |
|---:|---|---|
| **1** | `settings.tsx` | Thin alias wrapper with no standalone `Skeleton`, `RefreshControl`, `Haptics`, or `accessibilityLabel`. |
| **2** | `consent.tsx` | No `Skeleton`, `RefreshControl`, `Haptics`, or `accessibilityLabel`; 2.0x font scale can push footer CTA off-screen on 360dp height. |
| **3** | `sms-scan.tsx` | No `Skeleton` during inbox scan; no `Haptics`; un-memoized `.map()` transaction preview list. |
| **4** | `sms-consent.tsx` | No `Skeleton` during permission/consent check; no `Haptics`; secondary link height at 2.0x font scale needs verification. |
| **5** | `login.tsx` | Multiple competing buttons when Google/Phone capability buttons appear; no `Haptics`; Android `keyboardAvoiding` (`behavior="height"`) lacks auto-scroll to focused field. |
| **6** | `signup.tsx` | Same Android `keyboardAvoiding` caveat as `login.tsx`; no `Haptics`; password + consent block crowds 360dp viewports at 2.0x font scale. |
| **7** | `(tabs)/protect.tsx` | Un-memoized `.map()` case/contact lists inside `ScrollView`; `Sheet` modal inputs can crowd small viewports at 2.0x font scale. |
| **8** | `(tabs)/home.tsx` | Multiple inline `.map()` lists (`recentTxs`, `dueSoon`) inside `ScrollView` without virtualization; JS-thread `PanResponder` + SVG waterline animation. |
| **9** | `(tabs)/chat.tsx` | Missing `Skeleton` and pull-to-refresh on conversation list; inline `.map()` for action chips/suggestions. |
| **10** | `profile.tsx` | `sessions.map()` inside `Sheet`; missing `KeyboardAvoidingView` on delete confirmation; blank top skeleton boxes on initial open (`smoke-2026-12-03.md`). |
| — | `plan/budget.tsx`, `plan/goals.tsx`, `plan/networth.tsx`, `plan/recurring.tsx` | Have `Skeleton`, `RefreshControl`, `Haptics`, `A11y`; minor `.map()` list un-memoized risk. |
| — | `(tabs)/plan.tsx`, `(tabs)/borrow.tsx`, `plan/calculators.tsx` | Have `RefreshControl`, `Haptics`, `A11y`; `calculators.tsx` lacks `Skeleton` (static local/calc inputs). |
| — | `forgot-password.tsx`, `reset-password.tsx`, `onboarding.tsx` | Clean single primary CTA, `KeyboardAvoidingView`, `A11y`, 48dp targets; missing `Haptics` on submit. |
| — | `index.tsx`, `_layout.tsx`, `(tabs)/_layout.tsx` | Boot redirect / navigators; `(tabs)/_layout.tsx` enforces 48dp targets + light `Haptics`; Android root-tab `GO_BACK` bug tracked in `smoke-2026-12-03.md`. |
