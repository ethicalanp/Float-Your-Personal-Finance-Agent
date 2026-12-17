# Deployment & Hosting Runbook (Float)

> [!WARNING]
> **Dockerfiles and docker-compose.yml are written but not yet built or run; unverified until the verification checklist at the bottom is completed.**

> [!NOTE]
> **Multi-replica scaling**: The in-memory `SlidingWindowRateLimiter` (`app/core/rate_limit.py`) is per-process; Redis or PostgreSQL-backed rate limiting is required before running more than one API replica.

## Architecture Decisions
- **Multi-stage containers**:
  - `apps/api/Dockerfile`: `python:3.13-slim`, non-root user (`float`), `/ready` healthcheck, `sentence-transformers` embedding model pre-downloaded at build time into `/opt/hf_cache` with `HF_HUB_OFFLINE=1` and `TRANSFORMERS_OFFLINE=1` at runtime so cold starts never hit the network.
  - `apps/web/Dockerfile`: `node:22-alpine` multi-stage with Next.js `output: "standalone"`, non-root `nextjs` user, `NEXT_PUBLIC_*` build args only (no runtime secrets baked into images).
- **Background Worker (`python -m app.worker`)**: Reuses the API image and `app.services.job_runner`, guarded by PostgreSQL session/transaction advisory locks (`pg_try_advisory_lock`) so only one runner executes each job at a time. Jobs are idempotent and log counts/IDs without PII.
- **Production Hardening (`PFA_APP_ENV=production`)**: Startup fails closed on default/missing `PFA_JWT_SECRET_KEY`, `PFA_ADMIN_SESSION_SECRET_KEY` (when admin enabled), `sqlite` DB URLs, `debug=True`, wildcard CORS (`*`), missing/wildcard `PFA_ALLOWED_HOSTS`, `PFA_PAYMENT_PROVIDER=fake`, or missing `PFA_ADMIN_ALLOWED_IPS` (when admin enabled). `/docs`, `/redoc`, and `/openapi.json` are disabled in production; HSTS and `Secure` cookies are enforced; proxy headers are trusted only from configured `PFA_FORWARDED_ALLOW_IPS`.
- **Minimum App Version Gate**: `GET /api/v1/meta/client-config` (and `/meta/client-config`) returns `{min_supported_version, latest_version, update_url}`. Clients sending `X-Float-App-Version` below `min_supported_version` receive `426 Upgrade Required` (`code: "update_required"`); web and unversioned clients are exempt.
  - **Mobile Follow-up** (do not edit `apps/mobile` on this branch): In `apps/mobile`, send `X-Float-App-Version` from `expo-constants` on `FloatApiClient` requests and handle `426 update_required` by showing a blocking update modal linking to `update_url` from `/meta/client-config`.
- **GitHub Actions Supply-Chain Rule (`docs/ci/*.yml`)**: Pin every non-official third-party action (`uses:` outside `actions/`, `docker/`, `aws-actions/`, `github/`) to a full 40-character commit SHA with a version comment (never a mutable tag such as `@0.28.0` or `@v0.x`; `aquasecurity/trivy-action` is pinned to `57a97c7e7821a5776cebc9bb87c984fa69cba8f1 # v0.35.0`). Enforced by `apps/api/tests/test_deploy_configs.py`.

## Pre-Rollout Migration Rule
1. Always run migrations as a **one-off job** before rolling out new API/worker replicas:
   ```bash
   docker compose run --rm api python -m alembic upgrade head
   ```
2. **Backward-compatible migrations only (expand -> migrate -> contract)**:
   - Never drop or rename columns/tables in the same release as code changes.
   - Phase 1: add nullable column / new table, deploy code that writes both or tolerates nulls.
   - Phase 2: backfill data, deploy code reading the new column.
   - Phase 3: drop old column in a later release.

## Rollback Steps
1. Scale down or roll back API & worker image tags to the previous known-good SHA.
2. If a migration was forward-only additive (per the rule above), the previous app version remains compatible without `alembic downgrade`.
3. Only if a bad migration must be reverted before traffic resumes: `docker compose run --rm api python -m alembic downgrade -1`.

## Backup & Restore Drill (Documented — Not Run in CI)
1. **Backup**:
   ```bash
   docker compose exec -T postgres pg_dump -U float -Fc float > float_backup_$(date +%Y%m%d_%H%M%S).dump
   ```
2. **Restore into throwaway DB to verify**:
   ```bash
   createdb -h localhost -U float float_restore_drill
   pg_restore -h localhost -U float -d float_restore_drill --no-owner float_backup_*.dump
   ```
3. Verify row counts and `alembic current` against `float_restore_drill`, then drop the throwaway DB.

## Environment Variable Reference
| Variable | Required in Prod | Default (Dev) | Purpose |
| :--- | :--- | :--- | :--- |
| `PFA_APP_ENV` | Yes (`production`) | `development` | Environment mode (`development`/`test`/`production`) |
| `PFA_DATABASE_URL` | Yes (`postgresql+psycopg://...`) | `sqlite+aiosqlite:///dev.db` | PostgreSQL + pgvector connection string |
| `PFA_JWT_SECRET_KEY` | Yes (min 32 chars, non-default) | dev insecure default | JWT signing secret |
| `PFA_ALLOWED_HOSTS` | Yes (no `*`) | `localhost,127.0.0.1,testserver` | TrustedHostMiddleware allowlist |
| `PFA_CORS_ALLOWED_ORIGINS` | Yes (no `*`) | `http://localhost:3000` | Strict CORS origins |
| `PFA_FORWARDED_ALLOW_IPS` | Yes (configured proxy IP/CIDR) | `127.0.0.1` | Trusted reverse-proxy IPs for `ProxyHeadersMiddleware` |
| `PFA_ADMIN_ENABLED` | Optional (`false`) | `false` | Enables SQLAdmin panel |
| `PFA_ADMIN_SESSION_SECRET_KEY` | Yes if admin enabled | None | Session secret for SQLAdmin |
| `PFA_ADMIN_ALLOWED_IPS` | Yes if admin enabled | `127.0.0.1/32,::1/128` | IP allowlist for `/admin` |
| `PFA_MIN_SUPPORTED_APP_VERSION` | Optional | `0.0.0` | Minimum `X-Float-App-Version` before HTTP `426` |
| `PFA_LATEST_APP_VERSION` | Optional | `0.1.0` | Latest mobile app version returned by `/meta/client-config` |
| `PFA_APP_UPDATE_URL` | Optional | `https://float.internal/download` | Store/download URL returned on `update_required` |
| `HF_HUB_OFFLINE` | Yes (`1` in image) | `0` | Forces offline HuggingFace cache at runtime |
| `TRANSFORMERS_OFFLINE` | Yes (`1` in image) | `0` | Forces offline Transformers cache at runtime |

## Verification Checklist
- [ ] Build `api` and `web` images (`docker compose build api`, `docker compose build web`)
- [ ] Start stack (`docker compose up -d`)
- [ ] Verify `/ready` (and `/meta/client-config`) on `api`
- [ ] Run `worker` (`python -m app.worker --once`) and verify PII-free logs
- [ ] Run Linux CI `test` profile (`docker compose --profile test run --rm test`)
- [ ] Record final `api` and `web` image sizes
- [ ] Verify containers run as non-root users (`float`, `nextjs`)
- [ ] Verify no secrets in image layers/history (`docker history`, `env`)
- [ ] Verify offline embedder (`HF_HUB_OFFLINE=1` with network disabled)
- [ ] Verify CPU-only PyTorch wheel is pinned and installed in `api` image
