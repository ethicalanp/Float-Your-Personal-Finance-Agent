# Open Questions for Legal Counsel (Prioritized)

> [!CAUTION]
> **Draft for Review by a Qualified Lawyer — Not Legal Advice.** Resolve P0 items before closed-beta onboarding and P1/P2 items before public launch.

## P0 — Resolve Before Closed Beta / Play Store Submission
1. **On-Device SMS Reading & Structured Sync (DPDP Act 2023 & Google Play):**
   - Does our on-device filtering (dropping OTPs/PINs/promos locally and uploading only structured fields after explicit `sms_tracking` consent) satisfy DPDP Act 2023 purpose-limitation and data-minimization requirements, and is our `sms-consent.tsx` disclosure sufficient for Google Play's `READ_SMS`/`RECEIVE_SMS` declaration?
2. **Cross-Border Transfer of PII-Masked Prompts to External LLM (e.g., Groq):**
   - Even with `app/core/pii.py` masking PII before every external LLM call, does sending financial-question context to an LLM hosted outside India trigger DPDP Act 2023 cross-border transfer notices or restrictions?
3. **Financial-Data & Borrow Readiness Regulatory Boundary (RBI / FinTech):**
   - Confirm that Float's **Borrow** screen ("indicative readiness" via rules/synthetic model, no credit bureau pull, no loan origination or brokerage) and **Plan** features do not trigger RBI Account Aggregator, NBFC, Lending Service Provider (LSP), or SEBI investment-adviser licensing.

## P1 — Resolve Before Public Launch
4. **Minors & 18+ Verification (`age_18_plus` Consent):**
   - Is a self-declared 18+ checkbox (`ConsentType.AGE_18_PLUS`) sufficient under DPDP Act 2023, or is verifiable parental/age-gating required for personal finance apps in India?
5. **Data Retention, Grace Period & Audit Logs:**
   - Confirm whether our **14-day** deletion grace period, **14-day** S3 backup expiration, and anonymization of `AuthAuditLog` / `Consent` history comply with DPDP erasure rights vs statutory tax/anti-fraud/CERT-In log-retention mandates.
6. **Breach Notification Deadlines (CERT-In & DPDP Board):**
   - Confirm exact applicability and timelines (e.g., CERT-In 6-hour incident reporting, DPDP Data Protection Board & user notification triggers).
7. **Grievance Officer SLA & Registration:**
   - Confirm statutory acknowledgment/resolution SLAs and exact wording required in English, Malayalam, and Manglish notices.
