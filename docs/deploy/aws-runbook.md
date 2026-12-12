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

## 3. Server Provisioning (`ap-south-1`, Mumbai)
1. **Launch EC2**: Ubuntu 24.04 LTS, `t3.medium` (2 vCPU, 4 GB RAM), **30 GB gp3** EBS volume, attach an IAM instance profile with:
   - `AmazonSSMManagedInstanceCore` (for GitHub Actions SSM deploys without opening SSH)
   - Least-privilege S3 write-only/list access to `arn:aws:s3:::<backup-bucket>/postgres/*`
2. **Elastic IP & Security Group**: Allocate an Elastic IP in `ap-south-1` and associate it with the instance (note: unattached EIPs incur a nominal hourly fee). Security Group inbound rules: **`80/tcp` and `443/tcp` from `0.0.0.0/0`** only (keep `22/tcp` closed if using SSM, or restrict `22/tcp` to your own IP).
3. **Domain & DNS**: Create DNS `A` records pointing both `app.<your-domain>` and `api.<your-domain>` to the Elastic IP.
4. **S3 Backup Bucket**: Create a private S3 bucket in `ap-south-1` with **Block Public Access** enabled and a **14-day expiration lifecycle rule** on `postgres/` ([S3 Object Lifecycle](https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lifecycle-mgmt.html)).

## 4. First Deploy & Smoke Test
```bash
# On the EC2 instance (via AWS SSM Session Manager or SSH):
sudo mkdir -p /opt/float
git clone <your-repo-url> /opt/float/repo
cd /opt/float/repo
sudo bash scripts/server/bootstrap.sh

# Create root-owned /opt/float/.env from deploy/.env.production.example (chmod 600)
sudo cp deploy/.env.production.example /opt/float/.env
sudo chmod 600 /opt/float/.env
sudo nano /opt/float/.env   # Fill domains, DB password, JWT secret, Google client ID, S3 bucket

# Build images locally on first boot (or deploy SHA-tagged images from GHCR)
REGISTRY_PREFIX=ghcr.io/<owner> bash scripts/server/deploy.sh <git-sha>

# Smoke test
curl -fsS "https://api.<your-domain>/ready"
curl -fsS "https://api.<your-domain>/meta/client-config"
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
