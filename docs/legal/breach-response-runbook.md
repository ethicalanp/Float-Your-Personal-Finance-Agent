# Float Security Incident & Data Breach Response Runbook (Draft)

> [!CAUTION]
> **Draft for Review by a Qualified Lawyer — Not Legal Advice.** Statutory notification deadlines (DPDP Board / affected Data Principals / CERT-In 6-hour rule) are **unverified** and left for counsel to confirm.

## 1. Roles & Ownership
- **Incident Commander (IC):** Founder / Primary Backend Maintainer (`[INSERT NAME & PHONE]`)
- **Technical Containment Lead:** Infrastructure / DevOps Maintainer (`[INSERT NAME]`)
- **Legal & Regulatory Liaison:** Qualified Indian Legal Counsel / Grievance Officer (`[INSERT LAWYER / OFFICER]`)

## 2. Detection
Signals that trigger triage:
- Unexpected spikes in 401/403/5xx or `/admin` access attempts in structured JSON logs (`stdout` / Docker logs).
- Unauthorized SSH/SSM or AWS IAM activity (CloudTrail / EC2 alerts).
- Anomaly in S3 backup bucket access or database dump exports.
- User or researcher report to `[INSERT SECURITY EMAIL]`.

## 3. Triage & Severity Classification (Target: Within 1 Hour — Internal Operational Goal)
- **SEV-1 (Confirmed/Suspected Personal Data Exposure):** Unauthorized access to PostgreSQL, S3 backups, JWT/session secrets, or cross-user data leak.
- **SEV-2 (Security Control Failure, No Confirmed Exposure):** Exposed port, leaked non-prod key, or misconfigured CORS/proxy header.

## 4. Containment & Eradication
1. **Isolate:** Restrict EC2 Security Group / stop compromised container (`docker compose -f deploy/compose.prod.yml stop <service>`).
2. **Preserve Evidence:** Snapshot EBS volume and preserve container logs (`docker compose logs`) before rotating or wiping.
3. **Rotate Credentials:**
   - Rotate `PFA_JWT_SECRET_KEY` and `PFA_ADMIN_SESSION_SECRET_KEY` in `/opt/float/.env` (invalidates all active JWTs/sessions).
   - Rotate PostgreSQL password, `PFA_GROQ_API_KEY`, AWS IAM roles/keys, and GitHub OIDC trust if impacted.
   - Restart stack (`scripts/server/deploy.sh <known-good-sha>`).

## 5. Regulatory & User Notification (`[UNVERIFIED — LAWYER REVIEW REQUIRED]`)
- **CERT-In Notification:** `[LAWYER TO CONFIRM: Applicability and exact 6-hour reporting window under CERT-In Directions 2022]`.
- **DPDP Act 2023 Notification:** `[LAWYER TO CONFIRM: Trigger threshold, form, and timeline for notifying the Data Protection Board of India and affected users]`.
- **User Notice Content:** Plain-English (+ Malayalam/Manglish) summary of what happened, what data was affected, steps taken, and protective actions (e.g., password/session reset, watch for phishing/1930 helpline).
