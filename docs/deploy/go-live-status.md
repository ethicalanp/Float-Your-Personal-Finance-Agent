# Go-Live Readiness Audit (`feature/go-live-prep`)

Audited against `origin/develop` (`57d54d0` / `eb0a3a0` / `4589f10`). Docker & AWS CLI calls are not runnable here and are marked `Unverified`.

| Item | Status | Evidence / Gap |
|---|---|---|
| Dockerfiles (`api` & `web`, CPU torch, offline model, non-root, `.dockerignore`) | Done (Build Unverified) | `apps/api/Dockerfile`, `apps/web/Dockerfile`, `.dockerignore`, `apps/api/.dockerignore` |
| `compose.prod.yml` & `compose.lean.yml` | Done (Runtime Unverified) | `deploy/compose.prod.yml`, `deploy/compose.lean.yml`, `tests/test_deploy_configs.py` |
| `deploy/Caddyfile` | **Partial** | Missing bare/`www` -> `app.<DOMAIN>` redirect, `request_body` limit, log rotation |
| `scripts/server/bootstrap.sh` (Ubuntu 24.04) & `preflight.sh` | Done | `scripts/server/bootstrap.sh`, `scripts/server/preflight.sh` |
| `scripts/server/deploy.sh` with rollback | **Partial** | Missing keeping last 3 tags / pruning old images |
| `.env.production.example` vs `Settings` | **Partial** | Missing `http://` CORS rejection in prod + `FLOAT_DOMAIN`/cookie/BFF/`NEXT_PUBLIC_APK_*` keys |
| `docs/ci/build-images.yml` with `AWS_ROLE_ARN` gate | Done | `docs/ci/build-images.yml` (`vars.AWS_ROLE_ARN != ''`, `id-token: write` on push job) |
| `docs/ci/deploy.yml` (SSM Run Command + manual prod approval) | **Missing** | To be added in Phase 2 |
| `scripts/aws/` & `infra-policies/` | Done | `scripts/aws/*.{sh,ps1}`, `infra-policies/*.json`, `tests/test_aws_iam_policies.py` |
| DVC S3 remote | Partial | `feature/dvc-s3-remote` paused at Step 1 waiting on `float-dvc` AWS credentials |
| APK release signing, build scripts, `/download` page | **Partial** | `withFloatReleaseSigning.js`, `build-release-apk.{cmd,sh}` (add HTTPS pre-check), `docs/release/android-checklist.md` missing |
| Min-app-version gate (`426 update_required`) | Done | `ClientVersionGateMiddleware`, `UpdateRequiredScreen.tsx`, `test_prod_gating_and_version_gate.py` |
| Production gating (`PFA_APP_ENV=production`) | **Partial** | Add explicit refusal of `http://` CORS origins in `Settings._validate_production_rules` |
| Backup & restore scripts | Done (Drill Unverified) | `scripts/server/backup.sh`, `scripts/server/restore.sh` |
| Offline embedder test | Done (Docker Unverified) | `scripts/verify_offline_embedder.sh` |
| `scripts/server/ship.{sh,cmd}`, `unpack.sh`, `make-env.sh`, `prelaunch_check.py`, `first_run.sh` | **Done (Server Unverified)** | Repo-free tarball delivery, secret generation (`umask 077`), stdlib prelaunch validator, idempotent DB + `create_admin` |
| `deploy/systemd/*` (`float.service`, `float-backup.timer`, journald, unattended-upgrades) | **Done (Host Unverified)** | Survives reboots, 02:30 UTC backup timer, 03:30 UTC security reboot window, `docs/deploy/aws-runbook.md` |
