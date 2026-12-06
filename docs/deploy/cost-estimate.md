# GCP Monthly Cost Estimate (Closed Beta — Unverified)

> [!WARNING]
> **All estimates below are UNVERIFIED approximations** as of 2026-12-05. Confirm exact `asia-south1` (Mumbai) SKU rates in the [Google Cloud Pricing Calculator](https://cloud.google.com/products/calculator) before reopening billing.
> **Trial Credit Note**: GCP Free Trial credits may or may not apply to your billing account, and **cannot be used to pay for Gemini / Vertex AI services** (Float uses Groq free tier or fake provider by default, with local CPU `multilingual-e5-base` embeddings inside the API container).

## Assumptions (Closed Beta Staging: `float-personal-finance`, `asia-south1`)
- Single-region (`asia-south1`), single-replica `api` (`min=1, max=3, 2Gi RAM, 2 vCPU, startup CPU boost`), `web` (`min=0, max=3, 512Mi, 1 vCPU`).
- Cloud SQL Enterprise PostgreSQL 17 (`db-custom-1-3840`: 1 vCPU, 3.75 GB RAM, 20 GB PD-SSD, Zonal, 7 daily backups + PITR).
- Low beta traffic (~10k requests/month, < 5 GB egress, < 10 GB Artifact Registry + GCS).

| Line Item | Configuration / Assumption | Est. Monthly Cost (USD, **Unverified**) | Notes |
| :--- | :--- | :--- | :--- |
| **Cloud SQL PostgreSQL 17** | `db-custom-1-3840` (24x7) + 20 GB SSD + PITR/backups | ~\$55 – \$70 | Not in Always Free tier; stopping instance when idle cuts compute |
| **Cloud Run `api`** | `min=1`, `2Gi` / `2` vCPU, low CPU utilization when idle | ~\$25 – \$45 | Setting `min=0` reduces idle cost near \$0 at the expense of cold starts |
| **Cloud Run `web`** | `min=0`, `512Mi` / `1` vCPU, scale-to-zero | ~\$0 – \$5 | Covered largely by Cloud Run free tier at low traffic |
| **Cloud Run Jobs (`migrate`, `worker`) + Scheduler** | `worker` every 15m (~2,880 runs/mo, ~5s each) + 1 scheduler job | ~\$0 – \$2 | Within or near free tier |
| **Artifact Registry + GCS (`dvc`, `exports`, `tfstate`)** | ~4–6 GB images + datasets + state | ~\$0.50 – \$2 | Lifecycle rules limit old versions |
| **Cloud Monitoring / Logging** | 1 uptime check (`/ready`) + basic alert policies + JSON logs | ~\$0 – \$3 | Uptime checks & 50 GB logs/mo have free tier |
| **Custom Domain (Post-Beta Only)** | Global External Application Load Balancer (not used in closed beta) | **Unverified** | Closed beta uses free `*.run.app` URLs; Firebase Hosting is a cheaper alternative |
| **Estimated Closed-Beta Total** | Running 24x7 with `api min=1` + `db-custom-1-3840` | **~\$80 – \$127 / mo** | Confirm in [Pricing Calculator](https://cloud.google.com/products/calculator) |
