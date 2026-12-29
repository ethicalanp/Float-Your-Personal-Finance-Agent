# Admin panel skill (SQLAdmin)

Float provides an internal operational administration panel mounted at `/admin` using SQLAdmin.

## Core Rules & Guardrails
- **Operational data only**: Knowledge documents, verified contacts, audit/trace metadata, feature flags, and a read-only Users view with strict allowlisted columns (email masked by default; reveal is permanently audited). NEVER register accounts, transactions, balances, conversations, or messages.
- **Sensitive data prohibited**: Financial accounts, transactions, balances, conversations, messages, and raw sensitive user credentials (hashed passwords, tokens, full name, phone, PAN/Aadhaar) are strictly forbidden from appearing in the admin panel. Unit tests strictly enforce this guardrail.
- **Dedicated admin authentication**: Separate admin authentication (not normal user tokens), short session expiry (30m), disabled unless `PFA_ADMIN_ENABLED=true`, internal IP allowlist by default.
- **Explicit column lists**: Never show embedding vectors, `content_tsv`, or raw credentials. Truncate long text in list and detail views.
- **Audit trail & actor identity**: Every admin write (create, edit, delete, lifecycle action) and email reveal permanently records the acting admin's ID, action, resource ID, and timestamp; never raw content or unmasked email addresses.

## Architecture & Configuration
- **Package**: `sqladmin==0.32.0` (pinned in `apps/api/pyproject.toml`, with `wtforms>=3.1.0`, `itsdangerous>=2.2.0`, `python-multipart>=0.0.18`).
- **Column filters**: In `sqladmin >= 0.20` (pinned `0.32.0`), `column_filters` MUST use `sqladmin.filters` objects (`BooleanFilter`, `AllUniqueStringValuesFilter`, `OperationColumnFilter`, etc.), never bare SQLAlchemy columns (which crash list pages with `AttributeError: ... has no attribute 'parameter_name'`).
- **Feature flag**: `PFA_ADMIN_ENABLED=false` (default off).
- **Security controls**:
  - `AdminIPAllowlistMiddleware`: Restricts `/admin` paths to configured IPs (default `["127.0.0.1", "::1"]`).
  - `AdminAuth`: SQLAdmin `AuthenticationBackend` validating credentials against `admin_users` table with bcrypt password hashing.
  - Rate limiting on `/admin/login` to prevent credential brute-forcing (5 attempts / 60 seconds).
  - Short session expiry (default 1800s / 30m).

## Controlled User Actions & Audit Log
`UserAdmin` remains read-only (`can_create=can_edit=can_delete=can_export=False`) with masked emails, `Email Verified` / `Email Verified At` columns, and zero password hashes/tokens/phone numbers. Only two controlled POST actions are permitted:
1. **Disable / Re-enable User** (`POST /admin/user/actions/toggle-active`): toggles `is_active` and immediately revokes all `UserSession` rows / refresh tokens on disable.
2. **Delete User (DPDP)** (`POST /admin/user/actions/delete-user`): calls the shared `schedule_user_account_deletion` service (identical cascade, retention, session revocation, conversation purge, and audit anonymization as self-service `DELETE /api/v1/profile`). Requires typed confirmation of the full user ID and a second confirmation checkbox.
- **Safety guardrails**: Both actions require a session-bound CSRF token, are rate-limited per admin (10 actions / 60s), and refuse to disable or delete self, another admin, or the last active admin.
- **Append-only `admin_audit_log`**: Records `created_at`, `admin_identity`, `action`, `target_user_id`, `result` (`success`/`refused`/`failed`), `reason_code`, `request_id`, and `source_ip` (after proxy middleware). Zero PII (no emails, phones, tokens, or message content). Exposed read-only via `AdminAuditLogAdmin`.

## Reaching `/admin` in Production
`/admin` is gated by `PFA_ADMIN_ENABLED=true` and `AdminIPAllowlistMiddleware` (default `127.0.0.1,::1`). Never open `/admin` to the public internet.
- **Preferred (AWS SSM port-forwarding, no SSH port needed)**:
  ```bash
  aws ssm start-session --target <EC2_INSTANCE_ID> --document-name AWS-StartPortForwardingSession --parameters '{"portNumber":["8000"],"localPortNumber":["8000"]}'
  ```
  Then open `http://127.0.0.1:8000/admin` locally (request arrives from loopback `127.0.0.1`, which is allowlisted).
- **Alternative (SSH tunnel)**: `ssh -L 8000:127.0.0.1:8000 ubuntu@<server-ip>` and open `http://127.0.0.1:8000/admin`.

## CLI & Local Usage
- Create an admin user:
  ```bash
  python -m app.admin.create_admin --username admin --password "StrongAdminPass123!" --superuser
  ```
- Run server with admin enabled:
  ```bash
  set PFA_ADMIN_ENABLED=true
  python -m uvicorn app.main:create_app --factory --port 8000
  ```
- Open panel: Navigate to `http://127.0.0.1:8000/admin`.

## SQLAdmin Gotchas & Implementation Notes
1. **Column Exclusions vs Inclusions**: Do not specify both `column_list` and `column_exclude_list` on the same `ModelView` in sqladmin 0.32.0; it raises `AssertionError: Cannot use column_list and column_exclude_list together`. Explicitly enumerate allowed columns in `column_list` and `column_details_list`.
2. **`@action` Authentication Wrapping**: The `@action` decorator wraps functions with `login_required`. In tests or direct view calls, `request.session` must contain `admin_id`, `admin_username`, and `login_time`, and `request.scope` must contain `session`.
3. **Hook Signatures**: `after_model_delete(self, model: Any, request: Request) -> None` returns `None`. Return types other than `None` fail mypy subtype compatibility checks.
4. **Prohibited Consumer Models & User Guardrails**: `Account`, `Transaction`, `TransactionImport`, `Balance`, `Conversation`, `Message`, `BorrowAssessment`, `RecurringCommitment`, etc. are strictly forbidden from the registry. The `User` model is permitted solely via read-only `UserAdmin` (`can_create=can_edit=can_delete=can_export=False`) with allowlisted columns only.
5. **Exact Search Override**: Default SQLAdmin search uses substring `LIKE %term%`. Override `search_query` on `UserAdmin` to enforce exact matching on `User.normalized_email` and UUID `User.id` only.
6. **User `last_login_at` Roadmap**: `last_login_at` is currently a non-persisted model property returning `None` that renders as `"Not tracked yet"` in `UserAdmin`. A future migration will add a nullable `last_login_at` column to `users`, updated on successful consumer login (throttled to at most one write per user per hour to prevent write amplification). Until that migration is approved, no database schema change is introduced and `alembic check` must stay clean.
