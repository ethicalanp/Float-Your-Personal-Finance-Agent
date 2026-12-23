# SMS Real-Time & Inbox Diagnostics Skill

## Privacy & Security Rules (Non-Negotiable)
- **Never log, print, or commit real SMS bodies, OTPs, or phone numbers.** Use synthetic fixtures only in tests and docs.
- **OTP / PIN / CVV messages are never stored, never uploaded, and never alerted.**
- **Diagnostics are counts-only:** show permission state, total inbox rows queried, rows kept/dropped per filter stage with reason codes, and last error code. For ignored senders, show only the alphanumeric DLT header (e.g. `VM-XYZ: 12 ignored`) or a masked phone number (`+91XXXXX****`). Never show message bodies.
- **Two separate pipelines:**
  1. **Transaction ingestion (Plan):** uses the normalised bank/UPI/wallet sender allowlist (bundled default + server extension + user-added local bank headers).
  2. **Scam detection (Protect — Phase 2/3):** evaluates messages from **non-allowlisted senders too** (on-device deterministic rules first; only with AI consent may masked text go to Protect API; never upload the inbox).

## Sender Normalisation
- Case-insensitive (`uppercase`).
- Strip 2-letter TRAI DLT operator/circle prefix (e.g. `VM-`, `AX-`, `JD-`, `AD-`, `VK-`, `BZ-`, `CP-`, `HP-`, `JK-`, `QP-`, `TM-`, `TX-`).
- Strip optional trailing DLT category suffix (`-S`, `-T`, `-P`, `-G`).
- Match the normalised 6-char header against the allowlist (exact or token match).

## Phased Rollout
- **Phase 1 (Current):** Diagnose & fix inbox scan on Android 10+ (API 29+):
  - Counts-only SMS Diagnostics screen in Settings (accessible via 5-tap or beta link) with "Treat this sender as a bank" local override.
  - Robust sender normalisation + bundled offline default allowlist + server extension + user custom bank headers.
  - Separate transaction allowlist from scam detection pipeline.
  - Safe `ContentResolver.query` (no `LIMIT` in `sortOrder` that breaks on Android 10 / OEM providers), R8 keep rules for `floatfinance.sms.*`, background thread execution, no swallowed exceptions, expanded en/ml/manglish parser templates.
- **Phase 2 (After Phase 1 confirmation):** Foreground/active real-time listener (`ContentObserver` / dynamic receiver), on-device scam first pass in en/ml/manglish, local "Scam alerts" notification channel, secure-store toggles cleared on logout/switch/delete.
- **Phase 3 (Opt-in):** Background `SMS_RECEIVED` receiver (off by default) with `goAsync`, on-device rules only, masked queue for network check on app open.
