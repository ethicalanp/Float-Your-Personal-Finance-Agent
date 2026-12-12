# Security Architecture & Audit Rules (Float)

## Core Security Invariants
1. **Tenant Isolation (IDOR Prevention)**: Every user-scoped endpoint derives `user_id` strictly from the authenticated JWT/session context (`get_current_user` / `get_active_user`), never from request parameters or LLM tool arguments, and returns `404` (or `403`) with zero leaked fields on cross-user access.
2. **PII-Safe Logging**: Structured JSON logs must never emit raw emails, phone numbers, JWT/bearer tokens, authorization headers, OTPs, SMS bodies, account numbers, raw transaction descriptions, or uploaded file content. Use `PIIRedactionFilter` across all handlers and formatters; fail closed to generic error messages.
3. **Error Tracking**: Provider-neutral Sentry-compatible wrapper (`app/core/error_tracking.py`) is **disabled by default**, reads DSN from `PFA_SENTRY_DSN`, strips request bodies, scrubs PII in `before_send` (dropping the event if scrubbing raises), and attaches only an opaque `user_id` hash/UUID.
4. **Upload Hardening**:
   - PDF parsing runs in a killable subprocess with strict wall-clock timeout, memory cap, and page limit.
   - Archive/decompression-bomb guards cap compressed-to-uncompressed expansion and total extracted bytes.
   - CSV formula-injection neutralization prefixes dangerous leading characters (`=`, `+`, `-`, `@`, `\t`, `\r`) on both ingest and export.
5. **Rate Limits & Abuse**: Auth, OTP, password reset, chat, and upload endpoints enforce rate limits and return uniform responses/status codes without account enumeration.
6. **Prompt Injection Defense**: Retrieved docs, transaction descriptions, statement text, and user messages are untrusted data. The assistant exposes read-only tools only, ignores injected instructions, and never leaks cross-user data.
7. **Local Secret Scanning**: Configured via `.gitleaks.toml` and `.pre-commit-config.yaml`:
   - Install hook once: `pip install pre-commit && pre-commit install`
   - Run manually across repo: `gitleaks detect --config .gitleaks.toml --source .` (or `pre-commit run gitleaks --all-files`).
