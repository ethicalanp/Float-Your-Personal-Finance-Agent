# AWS Single-Server Deployment Runbook (Float)

> [!IMPORTANT]
> **Precondition**: Complete account security (root MFA, non-root IAM admin, and an **AWS Budgets** alert) **FIRST** before launching any EC2 instance or S3 bucket.

## 1. AWS India Account Setup (Individual)
1. **Identity & KYC**: Ensure the account holder name matches your government-issued ID document (PAN / Aadhaar / Voter ID / Driving Licence) during AWS India verification.
2. **Plan & Payment**: Select the **Free Plan** ([AWS Free Tier](https://aws.amazon.com/free/) — up to USD \$100 sign-up credits + up to USD \$100 activity credits, valid 6 months). Add **UPI / UPI AutoPay** or a Visa/Mastercard/RuPay/AmEx card (AWS performs a temporary ₹2 authorization check, automatically refunded).
3. **Root MFA**: Immediately enable MFA on the root user in IAM → Security credentials; never use root for daily work.
4. **Budget Alert**: Create a monthly cost budget + email alert in Billing and Cost Management → Budgets ([AWS Budgets](https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-managing-costs.html)).
5. **Non-Root IAM Admin**: Create an IAM user (with MFA) for console/CLI administration, and configure local AWS CLI profiles for DVC (`s3://`).

## 2. EC2 vs Lightsail (Why EC2 is Preferred)
| Criteria | Amazon EC2 (`t3.medium`, `ap-south-1`) — **Recommended** | Amazon Lightsail (4 GB bundle) |
| :--- | :--- | :--- |
| **IAM Roles** | **Supported** via instance profile + IMDSv2 ([IAM Roles for EC2](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/iam-roles-for-amazon-ec2.html)) — zero long-lived AWS keys on disk | **Not supported** — requires storing a minimal-permission IAM user access key on the server for S3 backups |
| **Networking** | Full VPC Security Groups + Elastic IP ([EC2 Elastic IP](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/elastic-ip-addresses-eip.html)) | Simplified firewall + static IP (free while attached) |
| **CI/CD Deploy** | Works natively with AWS Systems Manager (`aws ssm send-command`) + GitHub OIDC | Typically requires SSH key / SSM hybrid activation |
| **Pricing Model** | Pay-as-you-go (On-Demand + EBS + egress) | Flat-rate monthly bundle with included data transfer |

## 3. Server Provisioning (`ap-south-1`, Mumbai — Exact Order)
1. **EBS Encryption by Default**: Enable account-level EBS encryption in `ap-south-1` **before** launching any instance (`EC2 -> Settings -> EBS encryption -> Always encrypt new EBS volumes`, or `aws ec2 enable-ebs-encryption-by-default --region ap-south-1`).
2. **Encrypted Relaunch (Ubuntu 24.04 LTS x86_64)**: Launch (or relaunch if previously unencrypted) an **Ubuntu 24.04 LTS x86_64** EC2 instance (`t3.medium`, 2 vCPU, 4 GB RAM for `compose.prod.yml`, or 2 GB RAM with `compose.lean.yml`) with an encrypted **30 GB gp3** EBS volume.
3. **IAM Instance Role**: Attach an IAM instance profile (`docs/deploy/oidc-setup.md`) with:
   - `AmazonSSMManagedInstanceCore` (for AWS SSM Session Manager without opening SSH)
   - ECR pull permissions (`ecr:GetAuthorizationToken` + read on `float-api` / `float-web`)
   - Least-privilege S3 write-only/list access to `arn:aws:s3:::<backup-bucket>/postgres/*`
4. **S3 Backup Bucket**: Create a private S3 bucket in `ap-south-1` with **Block Public Access** enabled, SSE-S3/KMS encryption, and a **14-day expiration lifecycle rule** on `postgres/` ([S3 Object Lifecycle](https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lifecycle-mgmt.html)).
5. **Elastic IP & Security Group**: Allocate an Elastic IP in `ap-south-1` and associate it with the instance. Security Group inbound rules: **`80/tcp` and `443/tcp` from `0.0.0.0/0`**, and **`22/tcp` restricted to your own IP `/32` only** (or omit `22/tcp` when using AWS SSM).
6. **Domain & DNS**: Create DNS `A` records pointing both `app.<your-domain>` and `api.<your-domain>` to the Elastic IP.

## 4. Bootstrap, Preflight, First Deploy, Restore Drill & Rollback
```bash
# 7. Bootstrap host (Ubuntu 24.04 LTS x86_64: Docker apt repo, 2 GB swap, unattended-upgrades, sshd hardening, UFW)
sudo mkdir -p /opt/float
git clone <your-repo-url> /opt/float/repo
cd /opt/float/repo
sudo bash scripts/server/bootstrap.sh

# Create root-owned /opt/float/.env from deploy/.env.production.example (chmod 600)
sudo cp deploy/.env.production.example /opt/float/.env
sudo chmod 600 /opt/float/.env
sudo nano /opt/float/.env   # Fill domains, DB password, JWT secret, ECR_REGISTRY, Google client ID, S3 bucket

# 8. Preflight host & env check (RAM, disk, swap, Docker, ports 80/443, IMDSv2 role, required .env keys)
sudo bash scripts/server/preflight.sh

# 9. First deploy (logs in to ECR via instance role, pulls SHA-tagged images, runs migrations, verifies /ready)
ECR_REGISTRY=<acct>.dkr.ecr.ap-south-1.amazonaws.com bash scripts/server/deploy.sh <git-sha>

# Smoke test
curl -fsS "https://api.<your-domain>/ready"
curl -fsS "https://api.<your-domain>/meta/client-config"

# 10. Restore drill (see Section 5 below)
# 11. Rollback to previous SHA if needed:
ECR_REGISTRY=<acct>.dkr.ecr.ap-south-1.amazonaws.com bash scripts/server/deploy.sh --rollback
```
- **Google OAuth Exact Origins**: In Google Cloud Console → APIs & Services → Credentials, add **exact** Authorized JavaScript Origins (`https://app.<your-domain>`, `https://api.<your-domain>`) and exact Redirect URIs (no wildcards `*`). Keep the Android OAuth client ID unchanged.
- **Minimum App Version Gate**: Control forced mobile upgrades via `PFA_MIN_SUPPORTED_APP_VERSION`, `PFA_LATEST_APP_VERSION`, and `PFA_APP_UPDATE_URL` in `/opt/float/.env`.
- **Android APK Distribution (Closed Beta via Caddy)**:
  1. Build a signed release APK locally using `scripts/build-release-apk.cmd` (or `.sh`), which outputs `dist/float-<version>-<code >.apk` and `dist/float-latest.json`.
  2. Publish to `/srv/downloads` on the server and verify its checksum:
     ```bash
     bash scripts/server/publish-apk.sh dist/float-0.1.0-1.apk dist/float-latest.json deploy@<server-ip>
     ```
  3. Caddy serves `/download/*` from `/srv/downloads` with `Content-Type: application/vnd.android.package-archive`, `Content-Disposition: attachment`, and directory listing disabled. Set `NEXT_PUBLIC_APK_URL`, `NEXT_PUBLIC_APK_VERSION`, `NEXT_PUBLIC_APK_SHA256`, and `NEXT_PUBLIC_APK_SIZE_MB` in web env.
  4. **Later Scale Option (S3 + CloudFront)**: For public launch, move APK artifacts to a private S3 bucket fronted by CloudFront OAC to offload bandwidth from the single EC2 host.

## 5. Nightly Backups & Restore Drill
- Add a root cron job (`crontab -e`) or systemd timer to run nightly at 02:30 UTC:
  ```cron
  30 2 * * * /opt/float/repo/scripts/server/backup.sh >> /var/log/float-backup.log 2>&1
  ```
- **Restore Drill (into throwaway DB `float_restore_drill`)**:
  ```bash
  sudo bash /opt/float/repo/scripts/server/restore.sh /var/backups/float/float_<timestamp>.dump
  ```
  Verify `table_count` and drop `float_restore_drill` as printed by the script.

## 6. When Free Plan Credits End (Upgrade Decision Date)
- Set a calendar reminder **14 days before the 6-month Free Plan credit expiry**.
- Review AWS Cost Explorer usage for `ap-south-1`: decide whether to upgrade to a paid plan (with UPI AutoPay / card), downsize/switch to a Lightsail bundle, or stop the instance. Confirm budget alerts remain active.

## 7. Server Verification Checklist
- [ ] `docker compose -f deploy/compose.prod.yml --env-file /opt/float/.env config` succeeds with no warnings
- [ ] `docker run --rm -v "$PWD/deploy/Caddyfile:/etc/caddy/Caddyfile:ro" caddy:2-alpine caddy validate --config /etc/caddy/Caddyfile` passes
- [ ] Build `api` (`apps/api/Dockerfile`) and `web` (`apps/web/Dockerfile`) images; record sizes
- [ ] `curl -fsS https://api.<domain>/ready` returns `200`
- [ ] `docker compose -f deploy/compose.prod.yml --env-file /opt/float/.env exec -T api python -m app.worker --once` logs job counts with zero PII
- [ ] Restore drill (`scripts/server/restore.sh`) succeeds on throwaway DB
- [ ] Non-root users verified: `id` returns `float` (`api`) and `nextjs` (`web`)
- [ ] No secrets baked into images (`docker history`, `env`)
- [ ] Offline embedder verified (`docker run --rm --network=none <api_img> python -c "from app.ai.rag.embedder.local import LocalEmbedder; print(len(LocalEmbedder().embed_query('test')))"`)

## 8. 2–4 GB Memory Plan, Resizing, RDS Migration & Monitoring
- **Memory Plan (2–4 GB VM)**:
  - **Swap**: 2 GB `/swapfile` created by `scripts/server/bootstrap.sh`.
  - **4 GB (`compose.prod.yml`)**: `api` `2048m`, `postgres` `768m`, `web` `512m`, `worker` `512m`, `caddy` `128m`.
  - **2 GB (`compose.lean.yml`)**: `api` `1536m` (`--workers 1`), `postgres` `384m` (`shared_buffers=128MB`, `max_connections=30`), `caddy` `128m`.
  - **Worker Schedule**: `worker` runs continuously (`PFA_WORKER_POLL_SECONDS=300`) with PostgreSQL advisory locks; nightly backup runs at `02:30 UTC` via cron or systemd timer.
- **Resize EC2 Instance**: Take an EBS snapshot first -> Stop instance (`Actions -> Instance state -> Stop`) -> `Change instance type` (e.g. `t3.small` -> `t3.medium` or `t3.large`) -> Start instance (Elastic IP stays attached).
- **Move to Amazon RDS Later**: Provision encrypted RDS PostgreSQL 17 (`pgvector`) in the same VPC -> take a final `pg_dump -Fc` -> `pg_restore` into RDS -> run `alembic current` -> update `PFA_DATABASE_URL` in `/opt/float/.env` and restart `api` + `worker` (remove `postgres` from compose or keep stopped).
- **Monitoring (`deploy/cloudwatch-agent-config.json`)**: Collects host CPU, memory, disk (`used_percent`), and Docker/Caddy logs with 14–30 day retention. Configure an external/Route 53 uptime check on `https://api.<DOMAIN>/ready` and CloudWatch alarms (CPU > 85%, disk > 80%, memory > 85%, `/ready` non-200). **Privacy rule**: Application and proxy logs must never log PII, raw SMS text, or amounts (`PIIRedactionFilter` enforced).
