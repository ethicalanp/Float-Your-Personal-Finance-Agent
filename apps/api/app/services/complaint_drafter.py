from datetime import UTC, datetime
from typing import Any, Literal
from urllib.parse import quote

from app.services.data_sanitizer import mask_sensitive_data
from app.services.verified_contacts import VERIFIED_DIRECTORY, resolve_bank_contact

DraftKind = Literal["bank_email", "portal_sheet", "police_letter", "beneficiary_freeze"]
DraftLanguage = Literal["en", "ml", "manglish"]

MAX_INPUT_CHARS = 1500
MAX_MAILTO_BODY_CHARS = 1600

NEUTRAL_RBI_CLAUSE = (
    "I request investigation and reversal as per applicable RBI guidelines "
    "for unauthorized or fraudulent electronic banking transactions."
)

LANG_HEADERS: dict[str, dict[str, Any]] = {
    "en": {
        "needsReview": False,
        "notice": "Prepared by Float from user-entered facts only. Review and send yourself.",
    },
    "ml": {
        "needsReview": True,
        "notice": (
            "മുന്നറിയിപ്പ് (needsReview): ഉപയോക്താവ് നൽകിയ വിവരങ്ങളിൽ നിന്ന് തയ്യാറാക്കിയ ഡ്രാഫ്റ്റ്. "
            "അയയ്ക്കുന്നതിന് മുമ്പ് പരിശോധിച്ച് നിങ്ങളുടെ ഇമെയിൽ/പോർട്ടൽ വഴി അയയ്ക്കുക."
        ),
    },
    "manglish": {
        "needsReview": True,
        "notice": (
            "Note (needsReview): User kodutha details vachulla draft aanu. "
            "Ayakkunnathinu munpu check cheythu ningalude email/portal vazhi ayakkuka."
        ),
    },
}


def _clean_field(val: str | None, field_label: str, missing_fields: list[str]) -> str:
    cleaned = (val or "").strip()
    if not cleaned:
        missing_fields.append(field_label)
        return f"[MISSING: {field_label} — please fill before sending]"
    if len(cleaned) > MAX_INPUT_CHARS:
        cleaned = cleaned[:MAX_INPUT_CHARS] + " [truncated]"
    return mask_sensitive_data(cleaned)


def build_recovery_report_pack(
    *,
    draft_kind: DraftKind,
    language: DraftLanguage = "en",
    victim_name: str | None = None,
    bank_name: str | None = None,
    account_number_mask: str | None = None,
    transaction_reference: str | None = None,
    beneficiary_masked: str | None = None,
    amount_lost: float = 0.0,
    incident_date: str | None = None,
    channel: str | None = None,
    scam_type: str = "other",
    incident_summary: str | None = None,
    ncrp_ack_number: str | None = None,
    bank_complaint_ref: str | None = None,
) -> dict[str, Any]:
    """Deterministically build a user-sent recovery draft from user-entered facts only (no LLM)."""
    missing_fields: list[str] = []
    v_name = _clean_field(victim_name, "Account Holder Name", missing_fields)
    b_name_raw = (bank_name or "").strip()
    b_label = _clean_field(bank_name, "Bank Name", missing_fields)
    acc_mask = _clean_field(account_number_mask, "Account / Card Mask", missing_fields)
    utr = _clean_field(transaction_reference, "Transaction ID / UTR", missing_fields)
    benef = _clean_field(beneficiary_masked, "Beneficiary VPA / Account", missing_fields)
    summary = _clean_field(incident_summary, "Incident Summary", missing_fields)
    if amount_lost <= 0:
        missing_fields.append("Disputed Amount")
        amt_str = "[MISSING: Disputed Amount — please fill before sending]"
    else:
        amt_str = f"INR {amount_lost:,.2f}"

    date_str = (incident_date or "").strip() or datetime.now(UTC).strftime("%Y-%m-%d %H:%M UTC")
    ch_str = (channel or "UPI").strip() or "UPI"
    ack_str = (ncrp_ack_number or "").strip() or "Not yet obtained"
    bank_ref_str = (bank_complaint_ref or "").strip() or "Not yet obtained"

    bank_contact, matched = resolve_bank_contact(b_name_raw or None)
    portal = VERIFIED_DIRECTORY[0]
    lang_meta = LANG_HEADERS.get(language, LANG_HEADERS["en"])

    if draft_kind == "bank_email":
        subject = f"Fraud / Unauthorized Transaction Report - Ref: {utr if 'MISSING' not in utr else 'Pending'}"
        body = (
            f"{lang_meta['notice']}\n\n"
            f"To: Nodal / Fraud Reporting Desk, {b_label}\n"
            f"Subject: {subject}\n\n"
            f"Dear Sir/Madam,\n\n"
            f"I am reporting a suspected {scam_type} incident via {ch_str} and {NEUTRAL_RBI_CLAUSE}\n\n"
            f"- Account Holder: {v_name}\n"
            f"- Account / Card: {acc_mask}\n"
            f"- Date & Time: {date_str}\n"
            f"- Amount: {amt_str}\n"
            f"- Transaction ID / UTR: {utr}\n"
            f"- Beneficiary VPA / Account: {benef}\n"
            f"- NCRP Acknowledgment No.: {ack_str}\n"
            f"- Summary: {summary}\n\n"
            f"Please share an official complaint reference number and guide me on next steps.\n\n"
            f"Sincerely,\n{v_name}"
        )
    elif draft_kind == "portal_sheet":
        subject = f"National Cybercrime Portal (cybercrime.gov.in) Details Sheet - {scam_type}"
        body = (
            f"{lang_meta['notice']}\n\n"
            f"Official Portal: {portal['website']} | Helpline: {portal['toll_free_number']}\n"
            f"1. Incident Category: {scam_type}\n"
            f"2. Channel / Platform: {ch_str}\n"
            f"3. Incident Date & Time: {date_str}\n"
            f"4. Amount Lost: {amt_str}\n"
            f"5. Bank Name: {b_label}\n"
            f"6. Victim Account / Card Mask: {acc_mask}\n"
            f"7. Transaction ID / UTR: {utr}\n"
            f"8. Beneficiary VPA / Account: {benef}\n"
            f"9. Bank Complaint Reference: {bank_ref_str}\n"
            f"10. Incident Description: {summary}\n"
            f"\nKeep screenshots, SMS alerts, UTR, and call logs safely on your device."
        )
    elif draft_kind == "police_letter":
        subject = f"Police / Cyber Cell Complaint Draft - {scam_type} ({amt_str})"
        body = (
            f"{lang_meta['notice']}\n\n"
            f"To:\nThe Station House Officer / Cyber Crime Police Station\n\n"
            f"Subject: Request to register complaint regarding suspected {scam_type} ({amt_str})\n\n"
            f"Respected Sir/Madam,\n\n"
            f"I, {v_name}, wish to report a suspected financial fraud incident for necessary investigation:\n"
            f"- Date & Time of Incident: {date_str}\n"
            f"- Channel: {ch_str}\n"
            f"- Amount Involved: {amt_str}\n"
            f"- My Bank & Account: {b_label} ({acc_mask})\n"
            f"- Transaction ID / UTR: {utr}\n"
            f"- Suspect Beneficiary VPA / Account: {benef}\n"
            f"- NCRP Acknowledgment No.: {ack_str}\n"
            f"- Bank Complaint Reference: {bank_ref_str}\n\n"
            f"Details:\n{summary}\n\n"
            f"{NEUTRAL_RBI_CLAUSE}\n"
            f"Kindly acknowledge receipt and provide the FIR / complaint reference number.\n\n"
            f"Yours faithfully,\n{v_name}"
        )
    else:  # beneficiary_freeze
        subject = f"Request for Lien / Beneficiary Hold Review - UTR {utr if 'MISSING' not in utr else 'Pending'}"
        body = (
            f"{lang_meta['notice']}\n\n"
            f"To: Fraud Monitoring / Nodal Desk, {b_label}\n"
            f"Subject: {subject}\n\n"
            f"Dear Sir/Madam,\n\n"
            f"Following my report on {portal['website']} (Helpline {portal['toll_free_number']}, "
            f"Ack No.: {ack_str}), {NEUTRAL_RBI_CLAUSE}\n\n"
            f"Transaction Details for Tracing:\n"
            f"- Victim Account: {acc_mask}\n"
            f"- Transaction ID / UTR: {utr}\n"
            f"- Amount: {amt_str}\n"
            f"- Date & Time: {date_str}\n"
            f"- Beneficiary VPA / Account: {benef}\n"
            f"- Bank Complaint Ref: {bank_ref_str}\n\n"
            f"Summary: {summary}\n\n"
            f"Sincerely,\n{v_name}"
        )

    recipient_email = bank_contact.get("fraud_reporting_email") if matched else None
    mailto_truncated = len(body) > MAX_MAILTO_BODY_CHARS
    mailto_body = (
        body[:MAX_MAILTO_BODY_CHARS] + "\n\n[Draft truncated for mailto — paste full copied text]"
        if mailto_truncated
        else body
    )
    mailto_url = (
        f"mailto:{recipient_email}?subject={quote(subject)}&body={quote(mailto_body)}"
        if recipient_email
        else f"mailto:?subject={quote(subject)}&body={quote(mailto_body)}"
    )

    return {
        "draft_kind": draft_kind,
        "language": language,
        "needs_review": lang_meta["needsReview"],
        "subject": subject,
        "body": body,
        "recipient_email": recipient_email,
        "verified_contact": bank_contact,
        "portal_url": portal["website"],
        "helpline": portal["toll_free_number"],
        "mailto_url": mailto_url,
        "mailto_truncated": mailto_truncated,
        "missing_fields": sorted(set(missing_fields)),
        "generated_at": datetime.now(UTC).isoformat(),
    }


def draft_fraud_complaint(
    victim_name: str,
    bank_name: str,
    account_number_mask: str,
    transaction_reference: str,
    transaction_amount: float,
    incident_date: str | None = None,
    scam_type: str = "Unauthorized Electronic Transaction / Fraud",
    description: str = "",
) -> dict[str, Any]:
    """Backward-compatible wrapper returning structured bank email, cybercell summary, and verified contacts."""
    bank_pack = build_recovery_report_pack(
        draft_kind="bank_email",
        language="en",
        victim_name=victim_name,
        bank_name=bank_name,
        account_number_mask=account_number_mask,
        transaction_reference=transaction_reference,
        amount_lost=transaction_amount,
        incident_date=incident_date,
        scam_type=scam_type,
        incident_summary=description,
    )
    portal_pack = build_recovery_report_pack(
        draft_kind="portal_sheet",
        language="en",
        victim_name=victim_name,
        bank_name=bank_name,
        account_number_mask=account_number_mask,
        transaction_reference=transaction_reference,
        amount_lost=transaction_amount,
        incident_date=incident_date,
        scam_type=scam_type,
        incident_summary=description,
    )
    return {
        "bank_email": {
            "to_institution": bank_pack["verified_contact"]["institution"],
            "to_email": bank_pack["recipient_email"],
            "toll_free_helpline": bank_pack["verified_contact"].get("toll_free_number"),
            "sms_block_code": bank_pack["verified_contact"].get("sms_block_code"),
            "subject": bank_pack["subject"],
            "body": bank_pack["body"],
            "mailto_url": bank_pack["mailto_url"],
            "missing_fields": bank_pack["missing_fields"],
        },
        "bank_email_draft": {
            "to_institution": bank_pack["verified_contact"]["institution"],
            "to_email": bank_pack["recipient_email"],
            "subject": bank_pack["subject"],
            "body": bank_pack["body"],
        },
        "cybercell_report_summary": {
            "portal_url": portal_pack["portal_url"],
            "helpline": portal_pack["helpline"],
            "notice": portal_pack["body"],
        },
        "safety_disclaimer": (
            "Float prepares drafts and checklists only. You send reports yourself via 1930, "
            "https://cybercrime.gov.in, or your own email app."
        ),
        "verified_contact": bank_pack["verified_contact"],
        "generated_at": bank_pack["generated_at"],
    }
