# GCP Deployment & Architecture Decisions (Float)

> [!NOTE]
> **Status**: Billing account is currently closed; nothing is provisioned in GCP yet. All Terraform modules in `infra/gcp/` are written to be applied later from **Google Cloud Shell** (where Terraform v1.17.3 is pre-installed; `terraform` is not installed locally). Dockerfiles and `docker-compose.yml` remain unverified until built/run in Cloud Shell or locally (see [deploy.md](file:///d:/PersonalFinanceAgent/docs/skills/deploy.md)).

## Verified Google Cloud Facts (2026-12-05)
1. **PostgreSQL 17 & `pgvector` on Cloud SQL**:
   - Cloud SQL for PostgreSQL supports **PostgreSQL 17** (`POSTGRES_17`) and **`pgvector` (`vector` extension) `0.8.5`** on PostgreSQL 13+ (including PostgreSQL 17).
   - Reference: [Cloud SQL PostgreSQL Extensions](https://cloud.google.com/sql/docs/postgres/extensions) and [Cloud SQL Locations (`asia-south1` Mumbai)](https://cloud.google.com/sql/docs/postgres/locations).
2. **Cloud SQL Machine Presets (Staging)**:
   - Under **Cloud SQL Enterprise edition**, shared-core presets (`db-f1-micro` = 0.614 GB RAM; `db-g1-small` = 1.7 GB RAM) are available for dev/test without SLA, while dedicated-core custom types (`db-custom-{vCPU}-{MB}`, minimum 1 vCPU / 3.75 GB = `db-custom-1-3840`) provide SLA-backed staging/prod capacity.
   - Decision for staging (`float-personal-finance`): **`db-custom-1-3840`** (1 vCPU, 3.75 GB RAM, Cloud SQL Enterprise edition) with `availability_type = "ZONAL"`, private IP (Private Services Access), daily automated backups + PITR (7-day retention), `pgvector` (`CREATE EXTENSION vector`) + `pg_trgm`, and `deletion_protection = true` (variable-controlled).
   - Reference: [Cloud SQL Machine Series / Instance Settings](https://cloud.google.com/sql/docs/postgres/instance-settings).
3. **Cloud Run Custom Domains vs `run.app` (Closed Beta)**:
   - Verified on 2026-12-05: Cloud Run domain mapping is **not** available in `asia-south1` and is preview/not production-ready. The recommended custom-domain path is a **Global External Application Load Balancer** (or **Firebase Hosting** as a cheaper alternative under Firebase terms).
   - **Closed-beta decision**: Deploy `api` and `web` on their default `https://*.run.app` URLs with no custom domain. Later custom-domain path (Global External Application Load Balancer + Cloud Armor/managed SSL, monthly cost **unverified**) is documented in [gcp-runbook.md](file:///d:/PersonalFinanceAgent/docs/deploy/gcp-runbook.md).
   - Reference: [Cloud Run Custom Domains](https://cloud.google.com/run/docs/mapping-custom-domains).
4. **Google OAuth 2.0 Origins & Redirect URIs**:
   - `run.app` is on the **Public Suffix List (PSL)**, so Google OAuth accepts `https://<service>-<hash>-el.a.run.app` URLs.
   - **Wildcards (`*`) are strictly prohibited** in both Authorized JavaScript Origins and Authorized Redirect URIs; exact character-for-character service URLs must be registered in Google Cloud Console after the first `terraform apply` / `gcloud run deploy` outputs the exact `run.app` URLs.
   - Reference: [Google OAuth 2.0 Web Server Validation](https://developers.google.com/identity/protocols/oauth2/web-server).
5. **Cloud SQL Free Tier**:
   - Cloud SQL is **not** in the GCP Always Free tier.

## Core Architecture Decisions
- **Region & Project**: `asia-south1` (Mumbai), `project_id` parameterized (`default = "float-personal-finance"` for staging; separate prod project can be passed via `-var-file=prod.tfvars`).
- **Cloud Run Services & Jobs**:
  - `api`: `2Gi`–`4Gi` memory (sized for `intfloat/multilingual-e5-base` CPU PyTorch + FastAPI), `2` vCPU, `startup_cpu_boost = true`, `min_instance_count = 1`, `max_instance_count = 3`, `concurrency = 20` (deliberate cap for in-process embedder CPU/RAM), public ingress, `ProxyHeadersMiddleware` configured for Cloud Run proxy (`PFA_TRUSTED_PROXY_HOSTS`).
  - `web`: `512Mi` memory, `1` vCPU, `min_instance_count = 0`, `max_instance_count = 3`, public ingress.
  - `migrate` (Cloud Run Job): runs `python -m alembic upgrade head` before each API/worker rollout.
  - `worker` (Cloud Run Job): runs `python -m app.worker --once`, triggered by **Cloud Scheduler** (`*/15 * * * *`), protected by PostgreSQL advisory locks (`pg_try_advisory_lock`).
- **Least-Privilege IAM & Zero Keys**: Separate Service Accounts for `api`, `web`, `worker`, `migrate`, and `ci-deployer` (via **Workload Identity Federation**, no JSON keys).
- **Rate Limiter Scaling Note**: `SlidingWindowRateLimiter` (`app/core/rate_limit.py`) is **per-process** (`single-replica assumption` for closed beta). Before scaling `api` `max_instance_count > 1` in production, replace it with a PostgreSQL-backed (or Memorystore Redis) rate limiter.
- **Config & Security Gating**: `PFA_APP_ENV=staging|production` (note: update `config.py` `Literal["development", "test", "staging", "production"]` if `staging` is used, or keep staging gated identically to `production`!), `PFA_CORS_ALLOWED_ORIGINS` & `PFA_ALLOWED_HOSTS` from Secret Manager/env, `PFA_SMS_PROVIDER=fake` / email disabled by default, `PFA_ERROR_TRACKING_ENABLED=false` by default.
- **DVC Remote (`gs://`)**:
  ```bash
  # Configure GCS DVC remote locally without storing credentials in .dvc/config
  gcloud auth application-default login
  python -m dvc remote add -d --local gcs_remote gs://float-personal-finance-dvc-asia-south1
  ```
