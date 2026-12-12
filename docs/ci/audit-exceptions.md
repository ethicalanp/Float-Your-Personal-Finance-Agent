# Dependency Audit Exceptions

Use this file to document any temporary high/critical vulnerability exception from `pip-audit` or `npm audit --omit=dev --audit-level=high` that cannot be upgraded immediately. Every exception **must** include an expiry date and a concrete mitigation/reason; expired entries must be re-triaged or resolved.

## Active Exceptions

_None currently active._ (`cross-spawn` `GHSA-ghv9-86vm-4v8m` in `apps/mobile` was resolved via `overrides` pinning `cross-spawn >= 7.1.0`.)
