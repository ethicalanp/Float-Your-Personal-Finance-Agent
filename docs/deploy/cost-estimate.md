# AWS Single-Server Monthly Cost Estimate (Closed Beta — Unverified)

> [!WARNING]
> **All estimates below are UNVERIFIED approximations** as of 2026-12-10. Confirm exact `ap-south-1` (Mumbai) rates with the [AWS Pricing Calculator](https://calculator.aws/), [Amazon EC2 On-Demand Pricing](https://aws.amazon.com/ec2/pricing/on-demand/), and [Amazon Lightsail Pricing](https://aws.amazon.com/lightsail/pricing/).
> **Free Plan Note**: New AWS Free Plan accounts include up to USD \$100 sign-up credits (+ up to USD \$100 activity credits) valid for 6 months, subject to AWS terms and service limits.

## Assumptions (Single-Server Beta, `ap-south-1`, ~20 Users)
- 1x EC2 `t3.medium` (2 vCPU, 4 GB RAM) running 24x7 with Caddy, FastAPI (`api`), Next.js (`web`), `worker`, and `postgres` (`pgvector/pgvector:pg17`).
- 30 GB gp3 EBS root volume + Elastic IP (attached to running instance).
- Private S3 bucket in `ap-south-1` storing 14 days of nightly `pg_dump -Fc` backups (~1–5 GB total).
- Custom domain registered externally or via Route 53.

| Line Item | Specification / Assumption | Estimated Monthly Cost (USD) | Status / Notes |
| :--- | :--- | :--- | :--- |
| **Compute (EC2)** | `t3.medium` (2 vCPU, 4 GB RAM, 730 hrs/mo, `ap-south-1`) | ~\$30 – \$35 | **Unverified** (alternative: Lightsail 4 GB bundle ~\$20–\$24/mo, no IAM instance roles) |
| **Block Storage (EBS)** | 30 GB `gp3` SSD + occasional EBS snapshots | ~\$3 – \$5 | **Unverified** |
| **Elastic IP** | 1x Elastic IPv4 attached to running instance | ~\$3.60 | **Unverified** (AWS charges for public IPv4 addresses) |
| **Backups (S3)** | Private S3 bucket, 14-day lifecycle (<5 GB) | <\$1 | **Unverified** |
| **Domain & DNS** | 1 domain (`.in` / `.com`, amortized annual fee) + DNS | ~\$1 – \$2 | **Unverified** (varies by registrar/TLD) |
| **Data Transfer** | Outbound internet egress (~20 beta users, <50 GB/mo) | ~\$0 – \$5 | **Unverified** (first 100 GB/mo internet egress free tier subject to AWS terms) |
| **Estimated Total** | **Single-server closed beta** | **~\$38 – \$51 / mo** | **Unverified** — verify in [AWS Pricing Calculator](https://calculator.aws/) |
