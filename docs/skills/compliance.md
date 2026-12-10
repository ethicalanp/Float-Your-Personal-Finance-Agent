# Compliance & Data Protection Skill (Float)

> [!CAUTION]
> **Draft for Qualified Lawyer Review — Not Legal Advice**: All documents in `docs/legal/` are internal engineering drafts prepared for review by a qualified Indian lawyer. Legal deadlines, statutory interpretations (DPDP Act 2023, RBI/CERT-In/Play Store), and retention periods marked `[LAWYER REVIEW REQUIRED]` are **unverified** until signed off by counsel.

## Scope & Architecture Alignment
- **Jurisdiction & Hosting**: Indian personal finance users (18+); primary hosting in **AWS `ap-south-1` (Mumbai)** (`docs/skills/hosting-aws.md`) with nightly encrypted/private S3 backups (14-day lifecycle).
- **Consent Model (`apps/api/app/models/enums.py`)**: Explicit, versioned consent records for `terms`, `privacy`, `ai_data_processing`, `age_18_plus`, and `sms_tracking`. No third-party behavioral analytics SDK is integrated.
- **On-Device SMS Privacy (`apps/mobile/app/sms-consent.tsx`, `apps/api/app/api/v1/sms.py`)**: Raw SMS bodies, OTPs, PINs, CVVs, personal chats, and promotional SMS are filtered natively on Android and never uploaded or logged. Only structured transaction fields (`bank_name`, `account_last4`, `amount_paise`, `direction`, `transaction_at`, sanitized `counterparty`, `channel`, `reference_id`, `category`, `reported_balance_paise`) are synced after explicit `sms_tracking` consent.
- **Cross-Border Transfers**: External LLM inference (e.g., Groq) runs outside India after **mandatory PII masking** (`app/core/pii.py`); LangSmith tracing is dev-only and blocked in production; Sentry-compatible error tracking (`app/core/error_tracking.py`) is **disabled by default** and scrubs PII before send.
- **Data Rights (`apps/api/app/api/v1/profile.py`, `apps/api/app/services/job_runner.py`)**: Self-service JSON export (`POST /api/v1/me/export`), account deletion with a **14-day grace period** (`DELETE /api/v1/me`, cancellable via `POST /api/v1/me/delete/cancel`), hard-delete worker job (`purge_deleted_users`), AI chat purge (`DELETE /api/v1/me/assistant/purge`), and SMS data purge (`DELETE /api/v1/plan/sms-transactions`).

## Legal Pack Index (`docs/legal/`)
1. `docs/legal/data-map.md` — Personal data inventory, storage, access, retention, processors, cross-border transfers.
2. `docs/legal/privacy-notice-draft.md` — Plain-English + Malayalam/Manglish (`needsReview`) DPDP privacy notice draft.
3. `docs/legal/consent-copy.md` — Exact versioned `en` / `ml` / `manglish` in-app consent wording matched to code.
4. `docs/legal/retention-and-deletion.md` — Proposed retention schedule, 14-day grace period, backup handling, code citations.
5. `docs/legal/breach-response-runbook.md` — Detection, triage, containment, and notification roles (statutory deadlines flagged for lawyer).
6. `docs/legal/grievance-redressal.md` — Grievance Officer placeholders, in-app/web channels, SLA placeholders.
7. `docs/legal/play-store-sms-policy-checklist.md` — Google Play `READ_SMS`/`RECEIVE_SMS` policy checklist, declaration answers, direct-APK fallback.
8. `docs/legal/open-questions-for-lawyer.md` — Prioritized legal review checklist.
