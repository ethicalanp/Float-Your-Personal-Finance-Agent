# Protect & Recovery Report Pack Skill

## Non-Negotiable Rule
- **Float never sends reports or emails to authorities or banks on the user's behalf.** It prepares drafts and checklists; the user sends them with their own email app, phone, or the official portal (`1930` / `https://cybercrime.gov.in`).
- **Recipients come ONLY from the verified-contacts list.** If a bank is not in the verified directory, return the `"find your bank's official contact"` fallback plus `1930` and `https://cybercrime.gov.in`.
- **Drafts are deterministic templates built only from user-entered facts; no LLM writes them; missing fields are flagged, never invented.**
- Keep wording neutral (`"request investigation and reversal as per applicable RBI guidelines"`); make no legal claims and invent no deadlines.
- **Safety features are free (never gated by subscription tier).**

## Recovery Incident & Checklist
- Incident types: `phishing`, `upi_fraud`, `card_fraud`, `loan_app`, `other` (with backward-compatible alias mapping).
- Fields: type, amount, date/time, channel, transaction IDs / UTR, beneficiary VPA or account (masked), bank, notes (masked), and follow-up reminders toggle (`24h`, `3d`, `7d`).
- 5-step checklist with per-step status (`pending` / `completed`) and timestamps:
  1. `call_1930`: Call `1930` National Cybercrime Helpline
  2. `file_ncrp`: File on National Cybercrime Portal (`https://cybercrime.gov.in`) + store `ncrp_ack_number`
  3. `inform_bank`: Inform your bank + store `bank_complaint_ref`
  4. `block_channels`: Block cards, UPI, and compromised credentials
  5. `file_fir`: File police FIR if needed + store `fir_number`
- `next_step` is computed deterministically from the first incomplete step (or `null` when all steps are completed).
- Cross-user access returns `404`. All mutations are audited; incidents and reminders are included in DPDP data export and purged on account deletion.
