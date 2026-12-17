# Launch Hardening & Quality Audit (2026-12-16)

Target live beta: `https://app.floatfinance.website` and `https://api.floatfinance.website`.
Audit branch: `feature/launch-hardening-audit` (from `origin/develop` `f71745d`).

---

## 1. Security Audit

| Check | Status | Severity | Evidence | Fix / Action |
|---|---|---|---|---|
| Secret scan (`gitleaks` over full history) | **UNVERIFIED** | High | `gitleaks` not installed locally (`NOT_FOUND`). `.gitleaks.toml` exists and runs in `.github/workflows/security.yml`. | Run `gitleaks detect --config .gitleaks.toml --source .` in CI or install locally. |
| Ignore rules (`.gitignore` & `.dockerignore`) | **Pass** (fixed) | High | `.gitignore` was missing `*.pem`, `*.tfstate`, `*.tfstate.*`, `.aws/`; `.dockerignore` was missing `*.tfstate*`, `.aws/`. | Added missing patterns to `.gitignore` and `.dockerignore` in this branch. |
| No secrets baked into Docker images | **Pass** | High | `apps/api/Dockerfile` has no secret `ARG`/`ENV`; `apps/web/Dockerfile` only uses `NEXT_PUBLIC_*` build args. | Keep all runtime secrets in `/opt/float/.env` (`chmod 600`). |
| Prod gating (`PFA_APP_ENV=production`) | **Pass** | High | `apps/api/app/core/config.py` refuses default/weak `JWT_SECRET_KEY`, `DEBUG=true`, wildcard CORS, and LangSmith tracing in prod; `health.py` returns 503 for `PFA_SMS_PROVIDER=fake` in non-dev. Live `smoke_prod.sh` verified `/docs`, `/redoc`, `/openapi.json` return `404`. | Keep `PFA_SMS_PROVIDER=aws_sns` (or configured `msg91`). |
| CORS, cookies, CSP & security headers | **Pass** | Medium | Live `smoke_prod.sh` (15/15) passed: CORS allows `https://app.floatfinance.website` and denies unknown origins; `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy` present; `apps/web/middleware.ts` sets strict CSP (`frame-ancestors 'none'`). Note: Caddy HSTS uses `max-age=31536000; includeSubDomains; preload` (long max-age, already active on live domain). | If shorter HSTS max-age is desired during beta, reduce `max-age` in `deploy/Caddyfile`. |
| Compose hardening (`compose.prod.yml`, `compose.lean.yml`) | **Pass** | High | Only Caddy publishes `80`/`443`; Postgres & API are internal (`float_net`); `api` (`USER float`) & `web` (`USER nextjs`) are non-root; `restart: unless-stopped`; `mem_limit` totals ~3.4 GB on 4 GB host; healthchecks & `json-file` log rotation (`10m` x 5); single API replica matches in-process `SlidingWindowRateLimiter` (documented in `docs/skills/hosting-aws.md`). | Migrate rate limiter to Redis/Postgres before scaling `api` > 1 replica. |
| Caddy `/download/` & admin routes | **Pass** | Medium | `deploy/Caddyfile` serves `/download/*` via `file_server` without `browse` (no directory listing), sets `Content-Type: application/vnd.android.package-archive`, caps `request_body` at `15MB`. Live `smoke_prod.sh` confirmed `/admin` returns `404` externally; admin sits behind `AdminIPAllowlist` + `PFA_ADMIN_ENABLED=false`. | None required for beta. |
| Server scripts (`shellcheck`) | **UNVERIFIED** | Medium | `shellcheck` not installed locally (`NOT_FOUND`). Manual review of `make-env.sh` & `backup.sh`: `umask 077`, `read -r -s` hidden input, `chmod 600` `.env`, no secret logging. | Fixed `backup.sh` to pass `--sse AES256` explicitly and default `REPO_DIR=/opt/float/current`; fixed `make-env.sh` to include `,api` in `PFA_ALLOWED_HOSTS`. Run `shellcheck scripts/server/*.sh` in CI/Linux. |
| IAM policy JSONs (`infra-policies/*.json`) | **Pass** | High | Least privilege: `Resource: "*"` only on `ecr:GetAuthorizationToken`; `ec2-runtime-policy.json` has `s3:ListBucket`/`GetObject`/`PutObject` on `BACKUP_BUCKET_NAME/postgres/*` with **no** `s3:Delete*`; `github-ecr-push-trust.json` restricts `sub` to this repo on `main` and `develop`. | None. |
| Python dependencies (`pip-audit`) | **UNVERIFIED** | High | `pip_audit` not installed in local `venv`. | Run `pip-audit` in `.github/workflows/security.yml` or install in CI. |
| Node dependencies (`npm audit --audit-level=high --omit=dev`) | **Pass** | High | `apps/web`: **0 vulnerabilities**. `apps/mobile`: **0 HIGH/CRITICAL** (6 moderate in transitive `css-what`/`minimatch`). | Re-check on next Expo SDK upgrade. |
| Container image Trivy scan | **UNVERIFIED** | High | `trivy` not installed locally (`NOT_FOUND`). Trivy runs in `.github/workflows/build-images.yml` on every push/PR. | Verify latest GitHub Actions `build-images.yml` run for `f71745d`. |
| Mobile release config | **Pass** | High | `apps/mobile/plugins/withFloatReleaseSigning.js` enforces env-only release signing (`FLOAT_KEYSTORE_*`), fails loudly on missing vars or non-`https://` `EXPO_PUBLIC_API_URL`, no debug keystore in release; `android:allowBackup="false"` documented in `lib/cache.ts`; no secrets in `EXPO_PUBLIC_*`. | Verify `usesCleartextTraffic=false` and `allowBackup=false` in merged `AndroidManifest.xml` during release build (`docs/release/android-checklist.md`). |

---

## 2. Quality Verification

| Area | Command | Result | Notes |
|---|---|---|---|
| API Lint | `python -m ruff check .` | **Pass** (`0` issues) | Clean. |
| API Types | `python -m mypy app --ignore-missing-imports` | **Pass** (`0` issues, 183 files) | Clean. |
| Alembic | `python -m alembic heads` | **Pass** (single head `f6ded8a39889`) | `alembic check` requires live local Postgres; verified clean on production DB during `first_run.sh` (`No new upgrade operations detected`). |
| API Tests | `python -m pytest -q --tb=short` | **Timed out** at ~55% | `tests/test_borrow.py::test_training_and_tree_shap_inference_round_trip` hit the 30s `pytest-timeout` during `lgb.train()` while web+mobile suites ran concurrently on CPU; 1 test skipped (`s`) before timeout. Re-run in isolation or via `scripts\ci_local.cmd`. |
| Web Types | `npx tsc --noEmit` | **Pass** (`0` errors) | Clean. |
| Web Lint | `npm run lint` | **Pass** (`0` errors) | React compiler warnings in `app/chat/page.tsx`, `app/home/page.tsx`, etc. |
| Web Unit Tests | `npm test` | **Pass** (`96 passed, 0 failed, 0 skipped`) | Clean. |
| Mobile Types | `npx tsc --noEmit` | **Pass** (`0` errors) | Clean. |
| Mobile Lint | `npm run lint` | **Pass** (`0` errors, 12 warnings) | `import/first` and `no-require-imports` warnings in two test files. |
| Mobile Jest | `npm test` | **Pass** (`21 suites, 70 tests passed, 0 failed, 0 skipped`) | Clean. |

---

## 3. APK Pipeline Audit

- **`scripts/build-release-apk.cmd`**: Verified env-only `FLOAT_KEYSTORE_*` checks, `https://` `EXPO_PUBLIC_API_URL` enforcement, SHA-256 + signing cert SHA-1 output. **Fixed**: now defaults `GRADLE_USER_HOME=D:\.gradle` when unset.
- **`scripts/server/publish-apk.sh`**: **Fixed**: now copies atomically (temp file + `mv`) to `/srv/downloads/float-latest.apk`, sets `0644`, and writes `/srv/downloads/float-latest.apk.sha256` with checksum verification.
- **Web APK display**: Verified `apps/web/lib/apk.ts`, `apps/web/components/GetAppPrompt.tsx`, and `apps/web/Dockerfile` read `NEXT_PUBLIC_APK_URL`, `NEXT_PUBLIC_APK_VERSION`, `NEXT_PUBLIC_APK_SHA256`, and `NEXT_PUBLIC_APK_SIZE_MB`.
- **Owner runbook**: Written to `docs/release/android-checklist.md`.

---

## 4. Repo Cleanup (Report Only — Nothing Deleted)

### (a) Local branches fully merged into `origin/develop` (safe to delete with `-d`)
*(Excludes `main`, `develop`, and current `feature/launch-hardening-audit`.)*

```bash
git branch -d \
  chore/apply-workflows \
  chore/debug-oidc \
  chore/remove-oidc-debug \
  feat/api-security-hardening \
  feature/aws-setup \
  feature/containers-beta \
  feature/dvc-s3-remote \
  feature/go-live-prep \
  feature/lf-shell-scripts \
  feature/mobile-m2-features \
  feature/pin-actions \
  feature/server-delivery \
  feature/workflows-prep
```

### (b) Remote branches fully merged into `origin/develop`

```bash
git push origin --delete \
  chore/apply-workflows \
  chore/debug-oidc \
  chore/remove-oidc-debug \
  feat/api-security-hardening \
  feature/aws-setup \
  feature/containers-beta \
  feature/go-live-prep \
  feature/lf-shell-scripts \
  feature/mobile-m2-features \
  feature/pin-actions \
  feature/server-delivery \
  feature/workflows-prep
```

### (c) Unmerged local branches — Review First
All 5 are local-only (no remote) from Nov 2026 (`ahead=1` each); likely superseded by later squashed/rebased merges on `develop`, so inspect `git show <branch>` before deleting:

| Branch | Ahead of `origin/develop` | Last Commit | Reason to Review |
|---|---|---|---|
| `feature/admin-users-table` | 1 | `2026-11-26` `fix(admin): repair Users view filters...` | Check if already superseded on `develop`. |
| `feature/borrow-emi-plan` | 1 | `2026-11-27` `feat(borrow): add EMI affordability checker...` | Check if already superseded on `develop`. |
| `feature/notifications-scheduler` | 1 | `2026-11-27` `feat(ops): add Postgres job runner, worker...` | Check if already superseded on `develop`. |
| `feature/protect-upi-1930` | 1 | `2026-11-27` `feat(protect): add deterministic UPI/link checker...` | Check if already superseded on `develop`. |
| `fix/ci-two-failures` | 1 | `2026-11-26` `fix(api): hermetic test settings and 413...` | Check if already superseded on `develop`. |

### (d) Stray untracked files at repo root
- `tatus --short` (untracked accidental file from typo) — safe to delete locally.
- `home_light.png` (untracked screenshot) — added to `.gitignore`, safe to delete locally.
- `docs/testing/screenshots/` (untracked local screenshots) — added to `.gitignore`.
- `apps/mobile/AGENTS.md` (untracked) — review or delete locally.
- No tracked junk files were found at the repo root.

---

## 5. `main` Readiness (`origin/main..origin/develop`)

- **Commits**: `419` commits ahead of `origin/main` (`866 files changed, 157,863 insertions(+)`).
- **Migrations**: `19` Alembic migration files (`4f3fa7945abe` through `f6ded8a39889`, single head).
- **New env vars**: All production env vars are documented in `deploy/.env.production.example` (including `PFA_API_URL`, `API_BASE_URL`, `PFA_SMS_PROVIDER`, `PFA_GOOGLE_CLIENT_ID(S)`, `NEXT_PUBLIC_APK_*`, `ACME_EMAIL`, `BACKUP_S3_BUCKET`).
- **Workflows triggered on `main`**:
  - `.github/workflows/ci.yml` (push & PR)
  - `.github/workflows/web.yml` (push & PR)
  - `.github/workflows/mobile.yml` (push & PR)
  - `.github/workflows/security.yml` (push & PR)
  - `.github/workflows/build-images.yml` (push & PR — builds, Trivy-scans, and **pushes to ECR** on push to `main`; **does NOT auto-deploy to EC2**).

### GO / NO-GO Table for Merging `develop` → `main`

| Gate | Status | Notes |
|---|---|---|
| Live beta smoke (`scripts/smoke_prod.sh`) | **GO** | 15/15 passed on `floatfinance.website`. |
| Single Alembic head + zero drift | **GO** | `f6ded8a39889`, verified on prod DB. |
| API lint & types (`ruff`, `mypy`) | **GO** | 0 errors. |
| Web & Mobile (`tsc`, `eslint`, unit/Jest tests) | **GO** | 96 web tests + 70 mobile tests passed. |
| No auto-deploy risk on `main` push | **GO** | `build-images.yml` only pushes to ECR; EC2 deploy is manual via `deploy.sh`. |
| Full `pytest` green in isolation | **NO-GO (verify first)** | `test_borrow.py` timed out under parallel CPU load; confirm green in CI on `develop` before merging to `main`. |
| `gitleaks` / `pip-audit` / Trivy green in CI | **NO-GO (verify first)** | Not runnable locally; confirm latest `.github/workflows/security.yml` and `build-images.yml` runs are green on `develop`. |
