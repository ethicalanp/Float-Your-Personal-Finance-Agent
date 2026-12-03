# Dependency Audit Exceptions

Use this file to document any temporary high/critical vulnerability exception from `pip-audit` or `npm audit --omit=dev --audit-level=high` that cannot be upgraded immediately. Every exception **must** include an expiry date and a concrete mitigation/reason; expired entries must be re-triaged or resolved.

## Active Exceptions

| Package | Ecosystem | Advisory / CVE | Severity | Why it does not apply / Mitigation | Owner | Expiry (YYYY-MM-DD) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `cross-spawn` (`7.0.0–7.0.6`) | `npm` (`apps/mobile`) | `GHSA-ghv9-86vm-4v8m` | Critical | Windows-only batch-file command injection in build/CLI tooling (`node_modules/cross-spawn`); not executed in mobile runtime. Upgrade via `npm audit fix` in `apps/mobile`. | @ethicalanp | 2026-12-31 |
