# GCP Cloud Shell Deployment Runbook (Float)

> [!IMPORTANT]
> **Precondition**: Confirm the billing account is **reopened** and a **Cloud Billing budget alert** is created **FIRST** before enabling APIs or applying Terraform.

## 0. Cloud Shell Validate Loop (No Billing Required)
After any change in `infra/gcp/`, run this loop in Google Cloud Shell (Terraform v1.17.3); `terraform fmt -check -recursive` must print nothing:
```bash
git pull origin feature/gcp-deploy-prep
cd infra/gcp
terraform init -backend=false
terraform fmt -check -recursive
terraform validate
```

## 1. Exact Cloud Shell Command Order
```bash
# 1) Confirm project, active billing account, and create/verify budget alert FIRST
gcloud config set project float-personal-finance
gcloud billing projects describe float-personal-finance
# (If billing is closed, link an open billing account and set a monthly INR budget alert in Console -> Billing -> Budgets & alerts)

# 2) Enable required bootstrap APIs and create Terraform remote state bucket
gcloud services enable serviceusage.googleapis.com cloudresourcemanager.googleapis.com storage.googleapis.com artifactregistry.googleapis.com
gcloud storage buckets create gs://float-personal-finance-tfstate --location=asia-south1 --uniform-bucket-level-access --public-access-prevention=enforced
gcloud storage buckets update gs://float-personal-finance-tfstate --versioning

# 3) Clone repo in Cloud Shell and verify Docker images first (Section 5 below), then Terraform
cd infra/gcp
terraform init -backend-config="bucket=float-personal-finance-tfstate" -backend-config="prefix=float/staging"
terraform fmt -check -recursive
terraform validate
terraform plan -var-file=environments/staging.tfvars
terraform apply -var-file=environments/staging.tfvars

# 4) Set Cloud SQL password & populate Secret Manager (never store secrets in files/Terraform)
gcloud sql users set-password float --instance=float-staging-pg17 --password="<STRONG_GENERATED_PASSWORD>"
printf '%s' "postgresql+psycopg://float:<STRONG_GENERATED_PASSWORD>@<PRIVATE_IP>:5432/float" | gcloud secrets versions add pfa-database-url --data-file=-
python3 -c "import secrets; print(secrets.token_urlsafe(48), end='')" | gcloud secrets versions add pfa-jwt-secret-key --data-file=-
printf '%s' "<GROQ_KEY>" | gcloud secrets versions add pfa-groq-api-key --data-file=-

# 5) Run migrations, update exact run.app hosts/CORS/OAuth URIs, and smoke test
gcloud run jobs execute float-migrate-staging --region=asia-south1 --wait
gcloud run jobs execute float-worker-staging --region=asia-south1 --wait
curl -fsS "$(terraform output -raw api_url)/ready"
curl -fsS "$(terraform output -raw api_url)/meta/client-config"
```
- **Exact OAuth URIs**: Once `terraform apply` outputs `api_url` and `web_url` (`https://*.run.app`), register those **exact** URLs (no wildcards `*`) in Google Cloud Console → APIs & Services → Credentials, and set `allowed_hosts` / `cors_allowed_origins` in `staging.tfvars` accordingly.

## 2. Cloud Shell Docker Verification Checklist (Closed-Beta Staging)
Run in Google Cloud Shell before pushing to Artifact Registry:
- [ ] `docker compose build api` and `docker compose build web` succeed; record exact `api` and `web` image sizes (`docker images`)
- [ ] Confirm CPU-only PyTorch wheel (`torch` CPU index) is installed and no CUDA wheels are present
- [ ] Confirm non-root execution: `docker run --rm <api_img> id` (`uid=1001(float)`) and `docker run --rm <web_img> id` (`nextjs`)
- [ ] Confirm no secrets in image layers/env: `docker history --no-trunc <api_img>` and `docker run --rm <api_img> env`
- [ ] Confirm offline embedder: `docker run --rm --network=none <api_img> python -c "from app.ai.rag.embedder.local import LocalEmbedder; print(len(LocalEmbedder().embed_query('test')))"`
- [ ] Confirm `/ready` returns `200` and `python -m app.worker --once` logs job counts with zero PII

## 3. Restore Drill & Rollback
- **Restore Drill (into throwaway Cloud SQL instance/DB)**:
  1. List backups: `gcloud sql backups list --instance=float-staging-pg17`
  2. Clone or restore PITR to a throwaway instance `float-restore-drill` (`gcloud sql instances clone float-staging-pg17 float-restore-drill --point-in-time=<RFC3339_TIMESTAMP>`), verify `alembic current` and row counts, then delete `float-restore-drill`.
- **Rollback**:
  1. List revisions: `gcloud run revisions list --service=float-api-staging --region=asia-south1`
  2. Route 100% traffic back: `gcloud run services update-traffic float-api-staging --region=asia-south1 --to-revisions=<PREV_REV>=100`
  3. Migrations follow expand→migrate→contract so the previous revision stays compatible without downgrading.

## 4. What Costs Money (Even at Idle)
| Resource | Why It Bills at Idle | Closed-Beta Mitigation |
| :--- | :--- | :--- |
| **Cloud SQL (`db-custom-1-3840`, 20 GB SSD, 7 backups)** | Always-on VM + SSD storage + PITR logs (not Always Free) | Stop instance when not testing (`gcloud sql instances patch --activation-policy=NEVER`) |
| **Cloud Run `api` (`min_instance_count = 1`, `2Gi` / `2` vCPU)** | 1 warm instance billed for idle memory/CPU to avoid cold starts | Set `min_instance_count = 0` outside demo hours if cold start is acceptable |
| **Artifact Registry & GCS (`dvc`, `exports`, `tfstate`)** | Storage per GB-month beyond free quota | Lifecycle rules expire old exports (30d) and keep max 3 noncurrent versions |
| **Cloud Monitoring Uptime / Logs** | Log ingestion & custom metrics beyond free allotment | Keep `PFA_LOG_LEVEL=INFO` and structured JSON only |
| **Later Custom Domain (Post-Beta)** | Cloud Run domain mapping is unavailable in `asia-south1`; Global External Application Load Balancer incurs hourly forwarding-rule + data processing charges (monthly cost **unverified**) | Use default `run.app` URLs for closed beta; evaluate Firebase Hosting or Global External ALB later |
