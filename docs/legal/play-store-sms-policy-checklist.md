# Google Play SMS Permissions Policy Checklist (Draft)

> [!CAUTION]
> **Draft for Review by a Qualified Lawyer & Release Reviewer — Not Legal Advice.** Google Play policy enforcement is subject to Google Play Console review at submission time; items marked `[UNVERIFIED]` must be verified against the live Play Console form before submission.

## 1. Official Policy References
- [Google Play Permissions and APIs that Access Sensitive Information (SMS & Call Log)](https://support.google.com/googleplay/android-developer/answer/10208820)
- [Google Play User Data Policy](https://support.google.com/googleplay/android-developer/answer/10144311)
- [Android SMS Retriever API / SMS User Consent API (OTP Alternative)](https://developers.google.com/identity/sms-retriever/overview)

## 2. Policy Requirements for `READ_SMS` & `RECEIVE_SMS`
1. **Restricted Core Functionality Exception:** Google Play restricts `READ_SMS` and `RECEIVE_SMS` to narrow permitted use cases, including **SMS-based money management** (personal finance apps whose core functionality is tracking/budgeting expenses from incoming bank/card/UPI alerts).
2. **OTP / Phone Verification Rule:** `READ_SMS` / `RECEIVE_SMS` must **never** be justified solely for OTP verification — use SMS Retriever / SMS User Consent API if needed (`[UNVERIFIED: verify Phone OTP client implementation before Play submission]`).
3. **Prominent Disclosure & Consent:** Before requesting Android runtime permissions, the app must show a clear in-app disclosure explaining what SMS data is read, what is excluded, and how to revoke (`apps/mobile/app/sms-consent.tsx`).
4. **Merged Manifest Audit:** Verify via Android Studio / `./gradlew` merged manifest that no third-party SDK unexpectedly pulls in `CALL_LOG` or extra SMS permissions (`apps/mobile/android/app/src/main/AndroidManifest.xml`).
5. **Short Video Demonstration:** Play Console requires an unlisted video URL demonstrating the user-triggered consent flow and SMS expense tracking in action.

## 3. Draft Play Console Permissions Declaration Answers
- **Core Functionality Category:** *SMS-based money management / Personal finance expense tracking* (`[UNVERIFIED: match exact dropdown wording in live Play Console]`).
- **Why the app cannot function without `READ_SMS` / `RECEIVE_SMS`:**
  > "Float is a personal finance management app for Indian users whose core functionality automatically tracks bank, credit card, and UPI expenses from transactional SMS alerts. Without `RECEIVE_SMS` and `READ_SMS`, Float cannot detect incoming financial alerts or perform incremental on-device transaction parsing. All filtering runs natively on-device: OTPs, PINs, CVVs, personal messages, and promotional SMS are discarded locally before leaving Android, and raw SMS message text is never uploaded or logged."
- **Data Minimization & Security:**
  > "Only structured financial fields (`bank_name`, `account_last4`, `amount_paise`, `direction`, `transaction_at`, sanitized `counterparty`, `channel`, `reference_id`, `category`, `reported_balance_paise`) are synced over TLS after explicit user consent (`POST /api/v1/plan/sms-consent`). Users can pause tracking, exclude senders, or purge all SMS transactions at any time."
- **Video Demo Checklist:** Record screen showing: (1) Login → Home, (2) `sms-consent.tsx` prominent disclosure, (3) Android system `READ_SMS`/`RECEIVE_SMS` prompt, (4) `sms-scan.tsx` parsing a sample bank alert, (5) `profile.tsx` toggle off + "Delete my SMS data".

## 4. Direct-APK Distribution Alternative (Fallback)
If Google Play rejects `READ_SMS` / `RECEIVE_SMS` or during closed beta:
- **Closed Beta / Sideload APK:** Distribute signed release APK directly via `https://<your-domain>/download` (`apps/web/app/download/page.tsx`) with SHA-256 checksum verification (`docs/skills/mobile.md`).
- **Play Store Without SMS Fallback:** Ship a Play Store variant with `READ_SMS`/`RECEIVE_SMS` stripped (users use CSV/PDF statement upload + manual cash entry), while offering the full SMS-enabled APK on the website (`[UNVERIFIED — verify Play policy on dual-track distribution / app updates]`).
