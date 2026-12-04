# Deployment & Hosting Runbook (Float)

> [!WARNING]
> **Dockerfiles and docker-compose.yml are written but not yet built or run; unverified until the verification checklist at the bottom is completed.**

See `feature/hosting-prep` for the multi-stage Dockerfiles (`apps/api/Dockerfile`, `apps/web/Dockerfile`), `docker-compose.yml`, `.env.example`, and `scripts/ci_local.sh`.

> [!NOTE]
> **Multi-replica scaling**: The in-memory `SlidingWindowRateLimiter` (`app/core/rate_limit.py`) is per-process; Redis or PostgreSQL-backed rate limiting is required before running more than one API replica.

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
