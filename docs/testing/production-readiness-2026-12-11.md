# Float Production Readiness & Evidence Audit — 2026-12-11

- **Branch**: `feature/readiness-audit` (from `origin/develop` `6782a8d`)
- **Audit Method**: Direct inspection of `origin/develop` code, tests, git history, and local tool runs (`venv\Scripts\python.exe -m` only; no Docker). Claims without direct repo/run evidence are marked **Unverified**.

---

## 1. Summary Counts (Per Gate & Status)

| Gate | Done | Partial | Not done | Unverified | Total |
|---|---:|---:|---:|---:|---:|
| **Closed beta** | 10 | 9 | 1 | 6 | **26** |
| **Public launch** | 0 | 5 | 1 | 0 | **6** |
| **Total** | **10** | **14** | **2** | **6** | **32** |

---

## 2. Top 10 Closed-Beta Blockers (Dependency Order)

1. **Provision AWS `ap-south-1` account, Budget alert, EC2/EIP, S3 backup bucket & DNS** (`M`) — external infra is `Unverified`/not provisioned.
2. **Fix `scripts/server/bootstrap.sh` OS package manager or standardize on Ubuntu 24.04** (`S`) — `bootstrap.sh` uses `apt-get`, not `dnf` (breaks on Amazon Linux 2023).
3. **Complete `deploy/.env.production.example` & verify `docker compose config` + `caddy validate` + `api`/`web` builds on host** (`M`) — `PFA_ERROR_TRACKING_ENABLED`, `PFA_SENTRY_DSN`, `PFA_BORROW_MODEL_ENABLED`, `PFA_ACCOUNT_DELETION_GRACE_DAYS` missing from example; Dockerfiles/compose unbuilt.
4. **Run full Postgres CI (`scripts\ci_local.cmd` + `alembic upgrade head` on empty DB)** (`S`) — local `pytest` deselected 4 Postgres/live tests and `ci_local` was not run without Docker.
5. **Merge open mobile branches (`feature/mobile-parity-core` `23b0a27`, `feature/mobile-audit-fixes` `e4addff`) into `develop`** (`S`) — `/verify-email`, `426` update screen, home insurance toggle, `consent.tsx` 2.0x fix, and `chat.tsx` drawer skeleton/refresh are not on `origin/develop`.
6. **Execute live `restore.sh` drill into throwaway DB on server** (`S`) — `backup.sh`/`restore.sh` exist but have never been run end-to-end.
7. **Verify live Groq LLM provider & Google OAuth exact origins (`https://app.<domain>`, `https://api.<domain>`)** (`S`) — tests use `FakeProvider`; live multi-user rate-limit/origins unverified.
8. **Update `.github/workflows/` (`deploy-vm.yml`, `dependabot.yml`) & remove stale `.github/workflows/terraform.yml`** (`S`) — proposals still sit in `docs/ci/`.
9. **Configure release Android signing keystore & run Maestro E2E on seeded backend** (`M`) — release APK lacks production signing; `maestro` CLI never executed.
10. **Verify `apps/web` `next build` on Node 22 & re-run `dvc repro`** (`S`) — local Node is `v26.13.1` (`.nvmrc` requires 22); `dvc status` shows 5 modified stages.

## 3. Top 10 Public-Launch Blockers (Dependency Order)

1. **Qualified Indian lawyer review & sign-off on `docs/legal/*`** (`M`) — all legal notices, cross-border LLM transfers, 18+ gate, and breach deadlines are unverified drafts.
2. **Replace Grievance Officer & legal entity `[INSERT ...]` placeholders** (`S`) — required before public Play Store / web launch.
3. **Google Play `READ_SMS`/`RECEIVE_SMS` declaration, merged-manifest check & demo video (or dual-APK decision)** (`M`) — `Not done` / `Unverified`.
4. **Integrate real Email & SMS OTP providers (`PFA_OTP_PROVIDER`/`PFA_EMAIL_PROVIDER`) + DLT/MSG91 registration** (`L`) — currently disabled/absent in `Settings`.
5. **Native speaker verification of all `ml` & `manglish` `needsReview: true` strings** (`M`) — web, mobile, and legal notices remain unverified.
6. **Merge `feature/apply-native-review` (`698b33d`), wire MLflow scam classifier into `protect.py` (or keep rule-only), & graduate Borrow out of `shadow_only`** (`L`) — `protect.py` has zero ML classifier wiring; Borrow is `shadow_only: true`.
7. **Replace per-process `SlidingWindowRateLimiter` with Redis/Postgres-backed limiter** (`M`) — required before scaling `api` > 1 replica.
8. **Enable & verify `app/core/error_tracking.py` (`PFA_ERROR_TRACKING_ENABLED=true`, `PFA_SENTRY_DSN`)** (`S`) — off by default, untested with live DSN.
9. **Provision external uptime monitoring, CloudWatch/SNS alarms & on-call escalation** (`S`) — no active alerting configured yet.
10. **Run full Playwright fullstack E2E on Node 22 against Postgres + Caddy TLS** (`M`) — not run in this environment.

---

## 4. Git Reality: Branches, Done-Earlier-But-Undocumented & Stale Docs

### Feature Branches vs `origin/develop` (`6782a8d`)
- **Merged into `origin/develop`**: `origin/feature/switch-to-aws-hosting` (`10a2aab`), `origin/feature/compliance-pack` (`ccd1e6a`), `origin/feature/mobile-parity-audit` (`b910bb7`), `origin/feature/mobile-ux-polish` (`b3d521a`), `origin/feature/mobile-perf-baseline` (`bed5301`), `origin/feature/langsmith-verify` (`b05acdf`).
- **Unmerged on `origin/` (`ahead > 0`)**:
  - `origin/feature/mobile-parity-core` (`ahead 1 / behind 13`, `23b0a27`)
  - `origin/feature/mobile-audit-fixes` (`ahead 1 / behind 10`, `e4addff`)
  - `origin/feature/apply-native-review` (`ahead 1 / behind 18`, `698b33d`)
  - `origin/feature/mobile-m2-features` (`ahead 4 / behind 90`, `da12baf`, superseded)
  - `origin/feat/api-security-hardening` (`ahead 14 / behind 252`, `0fc4cf3`, stale)
- **Local-only unmerged**: `feature/admin-users-table` (`ahead 1 / behind 188`), `feature/borrow-emi-plan` (`ahead 1 / behind 167`), `feature/notifications-scheduler` (`ahead 1 / behind 167`), `feature/protect-upi-1930` (`ahead 1 / behind 167`).

### Done Earlier But Undocumented
- `.github/workflows/terraform.yml` (`d1b7b34`) was committed directly to `develop` without updating `docs/ci/` or removing it when GCP was replaced in `#88`.
- `apps/api/tests/test_mlops_guards.py` & `evals/metrics/*` (`75f5f42`, `f19db0d`) already cover LangSmith/MLflow fallbacks and `borrow_metrics.json` (`shadow_only: true`) beyond earlier baseline notes.

### Stale Docs Found (Not Edited Per Audit Rules)
- `.github/workflows/terraform.yml` — references removed `infra/gcp/` directory.
- `docs/testing/mobile-parity.md` — already lists `17`–`28` Full/Done items whose `verify-email.tsx`, `UpdateRequiredScreen.tsx`, `health-insurance-toggle`, and `consent`/`chat` fixes still sit on unmerged `feature/mobile-parity-core` (`23b0a27`) and `feature/mobile-audit-fixes` (`e4addff`).
- `docs/deploy/aws-runbook.md` — assumes `scripts/server/bootstrap.sh` (`apt-get` only) without noting Amazon Linux 2023 `dnf` incompatibility.

---

## 5. Production Readiness Evidence Table

| Requirement | Gate | Status | Evidence | What Is Left |
|---|---|---|---|---|
| **Backend Lint (`ruff`)** | Closed beta | Done | `venv\Scripts\python.exe -m ruff check .` -> `All checks passed!` (`RUFF_EXIT=0`) | — |
| **Backend Typecheck (`mypy`)** | Closed beta | Done | `venv\Scripts\python.exe -m mypy app --ignore-missing-imports` -> `Success: no issues found in 183 source files` | — |
| **Backend Tests (`pytest`, SQLite/fake)** | Closed beta | Done | `venv\Scripts\python.exe -m pytest -q --tb=short` -> `483 passed, 4 deselected, 4 warnings in 318.40s` | Run deselected Postgres/live tests in CI |
| **Backend Postgres CI (`ci_local.cmd`)** | Closed beta | Unverified | Not run locally (Docker excluded per audit rules) | Run `scripts\ci_local.cmd` against Postgres 17 + pgvector |
| **Alembic Single Head & Drift Check** | Closed beta | Done | `alembic heads` -> `f6ded8a39889 (head)`; `alembic check` -> `No new upgrade operations detected.` | Test `alembic upgrade head` on empty Postgres DB |
| **Mobile `tsc`, `eslint`, `jest`** | Closed beta | Done | `tsc --noEmit` (`0`), `eslint .` (`0` errors, 5 warnings), `jest` (`18/18` suites, `58/58` tests in `28.25s`) | — |
| **Web `tsc`, `eslint`, `npm test` & Node 22 build** | Closed beta | Partial | `tsc` (`0`), `lint` (`0` errors, 45 warnings), `npm test` (`92/92` passed) on Node `v26.13.1` | Verify `npm run build` & Playwright on Node 22 (`.nvmrc`) |
| **DVC Pipeline Status** | Closed beta | Done | `venv\Scripts\python.exe -m dvc repro` checked out cached outputs -> `Data and pipelines are up to date.` | Push to `s3://` remote once AWS bucket is provisioned |
| **CI Regression Eval** | Closed beta | Done | `python -m scripts.ci_regression_eval` -> `PASS` (`recall_at_k=0.9000`, `mrr=0.5464`, `scam_precision=1.0000`, `tool_accuracy=1.0000`) | — |
| **(a) Dockerfiles (`api` & `web`)** | Closed beta | Unverified | `apps/api/Dockerfile` (`python:3.13-slim`, `USER float`, CPU torch, `HF_HUB_OFFLINE=1`, `/ready`); `apps/web/Dockerfile` (`node:22-alpine`, `USER nextjs`); `scripts/verify_offline_embedder.sh` added | Build both images, check sizes, `/ready`, offline embedder on host |
| **(a) `compose.prod.yml`, `compose.lean.yml` & `Caddyfile`** | Closed beta | Unverified | `deploy/compose.prod.yml`, `deploy/compose.lean.yml`, domain-aware `deploy/Caddyfile` (`www`/bare redirect, `max_size 15MB`, log rotation), `docs/deploy/dns.md`, `scripts/smoke_prod.{sh,cmd}`, `tests/test_deploy_configs.py` | Run `docker compose config`, `caddy validate`, and `smoke_prod.sh` on host |
| **(a) `scripts/server/bootstrap.sh` & `preflight.sh`** | Closed beta | Done | `scripts/server/bootstrap.sh` targets Ubuntu 24.04 LTS x86_64 (`sshd` hardening, swap, UFW, Docker apt repo, AL2023 adaptation notes); `scripts/server/preflight.sh` added | Execute on target EC2 host |
| **(a) `.env.production.example` vs `Settings`** | Closed beta | Done | `deploy/.env.production.example` covers all `Settings` keys; `apps/api/tests/test_prod_env_example.py` enforces required keys & placeholder-only secrets | — |
| **(b) Production Gating, `426`, Proxy & Admin Allowlist** | Closed beta | Done | `apps/api/app/core/config.py`, `apps/api/app/main.py` (`ProxyHeadersMiddleware` outermost), `apps/api/app/admin/middleware.py`, `test_prod_gating_and_version_gate.py` | — |
| **(b) Per-Process Rate Limiter** | Public launch | Partial | `SlidingWindowRateLimiter` (`app/core/rate_limit.py`) is in-memory per-process | Swap to Redis/Postgres-backed limiter before >1 API replica |
| **(c) Security Controls & Secret Scan** | Closed beta | Done | 16 IDOR/404, 9 prompt-injection, enumeration, `PIIRedactionFilter`, `.gitleaks.toml`; `git log -p -n 100` secret scan = `0` hits | — |
| **(c) Error Tracking Wrapper** | Public launch | Partial | `apps/api/app/core/error_tracking.py` scrubs PII & stays disabled by default (`PFA_ERROR_TRACKING_ENABLED=false`) | Configure `PFA_SENTRY_DSN` & test live error scrubbing |
| **(d) Backups & Restore Drill** | Closed beta | Unverified | `scripts/server/backup.sh` & `scripts/server/restore.sh` exist; restore drill never executed | Provision S3 bucket (14d lifecycle) & run restore drill |
| **(d) DPDP Export, Deletion Grace & Worker Purge** | Closed beta | Done | `apps/api/app/api/v1/profile.py` (14d grace, export), `apps/api/app/services/job_runner.py` (`purge_deleted_users` + advisory lock) | — |
| **(e) Google Sign-In OAuth & Mobile Auth** | Closed beta | Partial | Web `GoogleSignInButton` tested; mobile `verify-email.tsx`, Google/Phone OTP sit on unmerged `feature/mobile-parity-core` (`23b0a27`) | Merge `feature/mobile-parity-core`; register exact OAuth origins |
| **(e) Real Email / SMS OTP Providers** | Public launch | Not done | `PFA_OTP_PROVIDER` / `PFA_EMAIL_PROVIDER` absent in `apps/api/app/core/config.py` | Integrate SES/MSG91 + DLT templates & add config/tests |
| **(f) AI Guardrails, Grounded Evals & LangSmith Guard** | Closed beta | Done | `tests/test_mlops_guards.py`, `scripts/langsmith_smoke.py` (`run_id=01a263b3-...`), `evals/metrics/retrieval_metrics.json` (`recall@k=0.9`) | — |
| **(f) Native Review, Scam Classifier & Borrow Shadow** | Public launch | Partial | `feature/apply-native-review` (`698b33d`) unmerged; `protect.py` has no ML classifier wiring; `borrow_metrics.json` `shadow_only: true` | Merge native review; decide ML scam wiring & Borrow graduation |
| **(f) Live Paid LLM Provider (Groq/Bedrock)** | Closed beta | Unverified | Tests run `FakeProvider`; `evals/metrics/llm_provider_comparison.json` exists | Verify live Groq API key, billing & 429 behavior in staging |
| **(g) Mobile Parity Core Flows** | Closed beta | Partial | `feature/mobile-parity-core` (`23b0a27`, `ahead 1`) unmerged | Merge `feature/mobile-parity-core` into `develop` |
| **(g) Mobile UX Audit Fixes** | Closed beta | Partial | `feature/mobile-audit-fixes` (`e4addff`, `ahead 1`) unmerged | Merge `feature/mobile-audit-fixes` into `develop` |
| **(g) Mobile Maestro E2E & Release Signing** | Closed beta | Not done | `maestro/*.yaml` exist but `maestro` CLI never executed; release APK uses debug keystore | Generate upload/release keystore & run Maestro on seeded API |
| **(h) Web CSP, i18n, `/download` & Legal Pages** | Public launch | Partial | `apps/web/middleware.ts`, `GetAppPrompt`, `/privacy`, `/terms`, `/security`, `/download` covered by unit tests | Native review of `ml`/`manglish` (`needsReview: true`); Node 22 build |
| **(i) CI Workflows (`.github/workflows` vs `docs/ci`)** | Closed beta | Partial | `docs/ci/APPLY.md`, `docs/ci/build-images.yml` (`vars.AWS_ROLE_ARN` guard + `id-token: write` on `push_ecr` only), and `scripts/apply-workflows.{cmd,sh}` ready | Owner runs `scripts/apply-workflows.cmd` (or `.sh`) to sync `.github/` & remove `terraform.yml` |
| **(j) Observability, Alarms & On-Call** | Closed beta | Partial | Structured JSON logging + `/ready` + `deploy/cloudwatch-agent-config.json` + `docs/deploy/aws-runbook.md` + `docs/legal/breach-response-runbook.md` | Apply CloudWatch agent config & SNS/Route 53 `/ready` uptime alarms on host |
| **(k) Compliance Pack, Grievance, Play SMS & DLT** | Public launch | Partial | `docs/legal/*` merged (`#90`) with `[INSERT ...]` placeholders; zero lawyer sign-off; DLT/MSG91 & Play SMS video not done | Complete lawyer review, fill placeholders, record Play SMS demo |
| **(l) AWS Account, Budget Alert, Domain & DNS** | Closed beta | Unverified | No AWS account/EC2/EIP/DNS state verifiable from repo | Complete India AWS KYC, root MFA, Budgets alert & provision VM |
