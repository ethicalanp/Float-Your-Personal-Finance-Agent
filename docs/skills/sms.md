# SMS Tracking Skill (Android Direct-APK, Privacy-First)

## Scope & Distribution Policy
- **Android only** (`READ_SMS` + `RECEIVE_SMS` declared via `apps/mobile/plugins/withFloatSmsPermissions.js` for direct-APK distribution).
- **Direct-APK distribution & Play-Policy Reminder**: Direct-APK sideloaded builds on Android 13+ require the user to tap `App info → ⋮ → Allow restricted settings` if SMS is blocked. Before any Google Play release, verify Google Play's `READ_SMS` / `RECEIVE_SMS` restricted-permission policy and complete the Play Console Permissions Declaration (or remove `RECEIVE_SMS` if Play policy restricts it).
- **Privacy Notice Reminder**: Show the in-app explanation screen (what Float reads, what it never reads/uploads, how to stop, how to delete) BEFORE requesting runtime SMS permissions, and record `sms_tracking` consent on the server (holding it locally if login isn't finished yet).
- Hide all SMS auto-tracking UI on platforms/devices without SMS support (e.g. iOS, web).

## Native Filtering Boundary (Kotlin, Before JS)
- Implemented in `apps/mobile/modules/float-sms` (local Expo module in Kotlin; **no** third-party/community SMS libraries).
- **Incremental Scan**: `ContentResolver` queries `content://sms/inbox` with projection `(_id, address, body, date, thread_id)`, cursor `(date > lastDateMs OR (date == lastDateMs AND _id > lastId))`, ordered `date ASC, _id ASC`, paged (`<= 500` per page) on a background `ExecutorService` (never the UI thread), emitting `onSmsScanProgress`.
- **Real-Time Capture**: Manifest-registered `SmsBroadcastReceiver` (`goAsync()` + background executor) filters incoming SMS natively with precompiled patterns and `HashSet` sender headers, queues financial items only into Android Keystore AES-GCM `SmsEncryptedQueue`, and emits `onSmsTransactionReceived` when foregrounded or posts a privacy-safe `"New transaction detected"` notification (no amounts on lock screen). Zero auth tokens in native code; zero background network calls.
- **Three-stage native filter BEFORE any data crosses to JS**:
  1. **Sender allowlist**: Match DLT-style headers (e.g. `XX-HDFCBK-S`, `VM-SBIINB`, `AX-FEDBNK`, `JD-SIBSMS`) from `GET /api/v1/plan/sms/config`.
  2. **Financial intent**: Body must contain financial indicators (`debited`, `credited`, `spent`, `upi`, `a/c`, `rs`, `inr`, `₹`, `emi`, `atm`, etc.).
  3. **Strict secret drop**: Immediately DROP any message containing `OTP`, `one-time password`, `do not share`, `CVV`, or `PIN`. Non-financial SMS and OTPs never reach JS, logs, local storage, or the server.
- Never log or display raw SMS text anywhere; apply the privacy veil to every amount.

## On-Device Parser & Untrusted Data
- TypeScript parser (`apps/mobile/lib/sms-parser.ts`) supports major Indian banks (HDFC, SBI, ICICI, Axis, Kotak, Federal Bank, South Indian Bank), credit cards, UPI, NEFT/IMPS, ATM, and EMI/ECS, plus a generic fallback.
- Extracts integer paise amounts (handling Indian lakh/crore commas), direction, timestamp, sanitized counterparty (max 80 chars, control chars stripped), channel, account last 4, optional balance, reference ID, status (`posted`/`failed`/`declined`/`reversal`/`refund`), confidence score, and `parser_version`.
- Unparsed financial messages are only counted locally (`unparsed_count`), never uploaded.
- Counterparty names and SMS-derived fields are **untrusted text** everywhere downstream (including Float.ai) and carry lower trust (`source="sms"`, editable, never used for Protect scam verdicts).

## Backend Contract (`apps/api`)
- Separate purpose-specific `sms_tracking` consent with version, grant/withdraw endpoints, and audit trail.
- `POST /api/v1/plan/sms-transactions`: batch ≤ 200, requires active `sms_tracking` consent, per-user rate limit & size caps, idempotent by `dedupe_key`, cross-source dedupe against statement imports and ±2 minute bank-SMS vs UPI duplicates, runs recurring matching & budget actuals.
- `DELETE /api/v1/plan/sms-transactions`: purges all SMS-sourced transactions and imports; DPDP export and account deletion include SMS data.
- `GET /api/v1/plan/sms/config`: returns sender allowlist and `parser_version` as plain JSON data.
