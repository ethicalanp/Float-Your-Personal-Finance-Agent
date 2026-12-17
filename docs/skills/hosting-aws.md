# AWS Single-Server Hosting & Architecture Decisions (Float)

> [!NOTE]
> **Hosting Decision**: Moved from GCP (Cloud Run / Cloud SQL) to a **single-server Docker Compose** deployment on **AWS `ap-south-1` (Mumbai)** for the ~20-user closed beta. Old GCP setup remains in git history only.

## Architecture Decisions
- **Region & Account**: AWS `ap-south-1` (Mumbai), AWS India individual account.
- **Compute**: Single Linux VM (**EC2 `t3.medium`**, 2 vCPU, 4 GB RAM, 30 GB gp3 EBS + Elastic IP) running `deploy/compose.prod.yml`.
  - **Why EC2 over Lightsail**: EC2 supports attaching an **IAM instance profile/role** so backups and SSM commands use temporary IMDSv2 credentials with **no long-lived IAM user keys** stored on disk. Lightsail does not support attaching custom IAM instance roles to instances (requiring static IAM user access keys instead).
- **Reverse Proxy & TLS**: **Caddy 2** (`caddy:2-alpine`) in `deploy/compose.prod.yml` terminates TLS automatically (Let's Encrypt) for the web domain and API subdomain, exposes only ports `80` and `443`, enforces HSTS and security headers, and acts as the **sole trusted proxy** (`PFA_TRUSTED_PROXY_HOSTS=caddy` / Docker bridge gateway).
- **Database**: `pgvector/pgvector:pg17` in Docker with a named volume (`postgres_data`), **not published** to the host network (internal `float_net` only).
- **API & Web**:
  - `api`: FastAPI + Uvicorn (`python -m uvicorn app.main:app --host 0.0.0.0 --port 8000`), `mem_limit: 2048m` (sized for `intfloat/multilingual-e5-base` CPU PyTorch with `HF_HUB_OFFLINE=1` and `TRANSFORMERS_OFFLINE=1`), healthcheck on `/ready`.
  - `web`: Next.js standalone (`node apps/web/server.js`), `mem_limit: 512m`.
- **Worker**: `python -m app.worker` runs continuously in a dedicated container (`PFA_WORKER_POLL_SECONDS=300`), executing idempotent jobs guarded by PostgreSQL advisory locks (`pg_try_advisory_lock`).
- **Secrets & Environment**: Stored in a root-owned `.env` outside the repository (e.g. `/opt/float/.env`, `chmod 600`), never baked into images.
- **Backups**: Nightly `pg_dump -Fc` via `scripts/server/backup.sh` (systemd timer or cron), uploaded to a private S3 bucket with a **14-day lifecycle expiration rule** (using EC2 instance role credentials).
- **CI/CD (`docs/ci/deploy-vm.yml`)**: GitHub Actions Buildx builds `api` and `web` tagged with `git SHA`, pushes to GHCR/ECR, authenticates to AWS via **GitHub OIDC** (no stored AWS keys), runs one-off `docker compose run --rm api python -m alembic upgrade head` before switching, and supports rollback by previous SHA via `scripts/server/deploy.sh`.
- **DVC Remote (`s3://`)**:
  ```bash
  # Local credentials via `aws configure` / AWS profile only (never commit credentials in .dvc/config)
  python -m dvc remote add -d --local s3_remote s3://<your-float-dvc-bucket>-ap-south-1
  ```
- **Multi-Replica Note**: `SlidingWindowRateLimiter` (`app/core/rate_limit.py`) is in-memory per-process; acceptable for single-server beta, requires Redis/Postgres-backed rate limiting before scaling `api` > 1 replica.

## Verified AWS References
- [AWS Free Tier / Free Plan](https://aws.amazon.com/free/)
- [IAM Roles for Amazon EC2](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/iam-roles-for-amazon-ec2.html)
- [Elastic IP Addresses (EC2)](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/elastic-ip-addresses-eip.html)
- [Configuring OpenID Connect in Amazon Web Services (GitHub Docs)](https://docs.github.com/en/actions/security-for-github-actions/security-hardening-your-deployments/configuring-openid-connect-in-amazon-web-services)
- [AWS Budgets](https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-managing-costs.html)
- [Amazon S3 Object Lifecycle Management](https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lifecycle-mgmt.html)
