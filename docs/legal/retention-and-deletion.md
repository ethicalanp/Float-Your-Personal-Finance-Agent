# Float Data Retention & Deletion Policy (Draft)

> [!CAUTION]
> **Draft for Review by a Qualified Lawyer — Not Legal Advice.** Proposed retention windows and statutory audit/tax/DPDP exceptions marked `[UNVERIFIED — LAWYER REVIEW REQUIRED]` must be confirmed by counsel.

## 1. Proposed Retention Schedule

| Data Type | Proposed Retention | Deletion Trigger | Code / Infra Implementation |
|---|---|---|---|
| **Active Account & Financial Records** (profile, budgets, manual/statement transactions, goals, recurring, net worth, protect cases, borrow assessments) | Active account lifetime + **14-day grace period** | `DELETE /api/v1/me` (sets `deletion_scheduled_for = now + 14 days`, configurable via `PFA_ACCOUNT_DELETION_GRACE_DAYS=14`); cancellable via `POST /api/v1/me/delete/cancel` | `apps/api/app/api/v1/profile.py`, `apps/api/app/core/config.py`, `apps/api/app/services/job_runner.py` (`purge_deleted_users`) |
| **Parsed SMS Transactions** | Active until user purges SMS data or deletes account | `DELETE /api/v1/plan/sms-transactions` (immediate hard delete of `sms`-sourced transactions & `TransactionImport` rows); `DELETE /api/v1/plan/sms-consent` revokes consent | `apps/api/app/api/v1/sms.py`, `apps/mobile/app/profile.tsx` |
| **Raw SMS Bodies & Raw Uploaded PDF/CSV Files** | **0 seconds persisted** | Dropped natively on Android (OTPs/PINs/promos) or parsed in-memory/temp subprocess without persisting raw blobs | `apps/mobile/app/sms-consent.tsx`, `apps/api/app/services/statement_parser.py` |
| **Float.ai Chat History** | Until user deletes conversation, triggers AI purge, or deletes account | `DELETE /api/v1/me/assistant/purge` or conversation delete | `apps/api/app/api/v1/profile.py`, `apps/api/app/api/v1/assistant.py` |
| **Auth Tokens & Expired Sessions** | Until `expires_at` passes | Background worker `cleanup_expired_auth_records` | `apps/api/app/services/job_runner.py` |
| **Auth Audit & Consent Records** | `[UNVERIFIED — LAWYER REVIEW REQUIRED]` (proposed 1–3 years anonymized audit trail or deleted on user purge) | `DELETE /api/v1/me` anonymizes audit identifiers; final cascade on `purge_deleted_users` | `apps/api/app/api/v1/profile.py`, `apps/api/app/models/user.py` |
| **Nightly PostgreSQL Backups (S3 + Local)** | **14 days** | S3 bucket lifecycle expiration rule (14 days) + `find ... -mtime +14 -delete` | `scripts/server/backup.sh`, `docs/deploy/aws-runbook.md` |

## 2. Backup Handling After Erasure
- Hard-deleted user rows are removed from the live PostgreSQL database on the next `purge_deleted_users` worker cycle.
- Historical snapshots in S3 (`pg_dump -Fc`) expire automatically within **14 days**. If a disaster restore is ever performed from a backup taken before a user's erasure, `purge_deleted_users` / deletion logs must be re-applied before reopening traffic (`[UNVERIFIED — LAWYER REVIEW REQUIRED]`).
