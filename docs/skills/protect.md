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

---

## UPI/Link Checker & Guided 1930 Recovery

## Security & Privacy Rules
- **Never fetch user-supplied URLs server-side (no SSRF)** and make **no external reputation API calls**.
- **No guarantees**: Risk levels (`low`, `medium`, `high`, `critical`) are deterministic heuristic assessments with explicit reasons and next steps — never claim a link or UPI ID is "100% safe".
- **Mask PII** before logging or persisting (`mask_sensitive_data`). Never log raw UPI IDs, account numbers, or phone numbers.
- **Verified contacts only**: All helpline numbers and reporting URLs (`1930`, `112`, `https://cybercrime.gov.in`, bank fraud portals) must come strictly from `VERIFIED_DIRECTORY`.

## Deterministic UPI / Link / QR Checks
- **Input bounds**: Enforce max length (`<= 4096` chars) and parse safely (`urllib.parse.urlparse`) so malformed or oversized inputs never hang or 500.
- **URL & Domain checks**:
  - Detect `http://` (cleartext), raw IP hosts, and `@` userinfo authority spoofing.
  - Detect URL shorteners (`bit.ly`, `tinyurl.com`, `t.co`, `rb.gy`, `cutt.ly`, `is.gd`, etc.) and high-risk TLDs (`.xyz`, `.top`, `.click`, `.tk`, `.zip`, etc.).
  - Detect Punycode (`xn--`), mixed-script / homoglyph confusables (e.g. Cyrillic `а`/`о`/`е`), and lookalike domains within edit distance `<= 2` of verified Indian bank/regulator domains (`VERIFIED_DIRECTORY`).
- **UPI & QR checks**:
  - Parse `upi://pay?...` URIs and `handle@psp` IDs.
  - Flag social-engineering collect-vs-pay patterns ("enter PIN to receive money", "approve collect request to claim refund/prize", suspicious handles like `refund@`, `kyc@`, `helpline@`).

## Guided 1930 Golden-Hour Flow
- Emphasize the **golden first hour** (`1930` / `https://cybercrime.gov.in`) to trigger inter-bank lien/freeze.
- Provide an evidence checklist (UTR/RRN, exact or approximate amount with "unsure" option, multiple-transaction support, screenshots, caller/UPI details).
- Generate a **copyable summary draft** for the user to read out on `1930` or paste into `cybercrime.gov.in` — **never auto-submit**.
- Degrade gracefully offline using the built-in verified helpline fallback.
