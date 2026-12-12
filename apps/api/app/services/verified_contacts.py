from typing import Any

VERIFIED_DIRECTORY: list[dict[str, Any]] = [
    {
        "institution": "National Cyber Crime Reporting Portal",
        "contact_type": "government",
        "country_code": "IN",
        "toll_free_number": "1930",
        "fraud_reporting_email": "complaint-mgr@cybercrime.gov.in",
        "website": "https://cybercrime.gov.in",
        "source_url": "https://cybercrime.gov.in",
        "last_verified_at": "2026-12-01",
        "reporting_channel": "Citizen Financial Cyber Fraud Reporting and Management System (CFCFRMS)",
        "priority_notice": (
            "Call 1930 within the golden first hour to trigger immediate inter-bank freeze of stolen funds."
        ),
    },
    {
        "institution": "State Bank of India (SBI)",
        "contact_type": "bank",
        "country_code": "IN",
        "toll_free_number": "1800 1234 / 1800 2100",
        "fraud_reporting_email": "report.phishing@sbi.co.in",
        "website": "https://bank.sbi",
        "source_url": "https://sbi.co.in/web/customer-care/contact-us",
        "last_verified_at": "2026-12-01",
        "sms_block_code": "SMS 'BLOCK <last 4 digits of card>' to 567676",
        "priority_notice": "Call customer support to block netbanking & debit cards immediately.",
    },
    {
        "institution": "HDFC Bank",
        "contact_type": "bank",
        "country_code": "IN",
        "toll_free_number": "1800 1600 / 1800 2600",
        "fraud_reporting_email": "report.phishing@hdfcbank.com",
        "website": "https://www.hdfcbank.com",
        "source_url": "https://www.hdfcbank.com/personal/need-help/contact-us",
        "last_verified_at": "2026-12-01",
        "sms_block_code": "SMS 'BLOCK <card last 4>' to 5676712",
        "source_url": "https://www.hdfcbank.com/personal/useful-links/security",
        "last_verified_at": "2026-01-10",
        "is_verified": True,
        "notes": "HDFC Bank 24/7 dedicated fraud reporting desk.",
    },
    {
        "institution": "ICICI Bank",
        "contact_type": "bank",
        "country_code": "IN",
        "toll_free_number": "1800 1080",
        "fraud_reporting_email": "antiphishing@icicibank.com",
        "website": "https://www.icicibank.com",
        "source_url": "https://www.icicibank.com/personal-banking/insta-banking/internet-banking/report-fraud",
        "last_verified_at": "2026-12-01",
        "sms_block_code": "SMS 'BLOCK <last 4 digits>' to 5676766",
        "source_url": "https://www.icicibank.com/safe-banking",
        "last_verified_at": "2026-01-10",
        "is_verified": True,
        "notes": "ICICI Bank anti-phishing cell.",
    },
    {
        "institution": "Axis Bank",
        "contact_type": "bank",
        "country_code": "IN",
        "toll_free_number": "1860 419 5555 / 1860 500 5555",
        "fraud_reporting_email": "suspicious.email@axisbank.com",
        "website": "https://www.axisbank.com",
        "source_url": "https://www.axisbank.com/contact-us",
        "last_verified_at": "2026-12-01",
        "sms_block_code": "SMS 'BLOCKCARD' to 5676782",
        "source_url": "https://www.axisbank.com/support/report-suspicious-activity",
        "last_verified_at": "2026-01-10",
        "is_verified": True,
        "notes": "Axis Bank emergency emergency assistance.",
    },
    {
        "institution": "Kotak Mahindra Bank",
        "contact_type": "bank",
        "country_code": "IN",
        "toll_free_number": "1860 266 2666",
        "fraud_reporting_email": "phishing@kotak.com",
        "website": "https://www.kotak.com",
        "source_url": "https://www.kotak.com/en/customer-service/contact-us.html",
        "last_verified_at": "2026-12-01",
        "sms_block_code": "SMS 'DCBLOCK <last 4 digits>' to 9971056767",
        "source_url": "https://www.kotak.com/en/fraud-awareness.html",
        "last_verified_at": "2026-01-10",
        "is_verified": True,
        "notes": "Kotak Bank dedicated security center.",
    },
    {
        "institution": "Punjab National Bank (PNB)",
        "contact_type": "bank",
        "country_code": "IN",
        "toll_free_number": "1800 180 2222 / 1800 103 2222",
        "fraud_reporting_email": "care@pnb.co.in",
        "website": "https://pnbindia.in",
        "source_url": "https://www.pnbindia.in/contact-us.html",
        "last_verified_at": "2026-12-01",
        "sms_block_code": "SMS 'HOT <Card No>' to 5607040",
        "source_url": "https://pnbindia.in/cyber-security.html",
        "last_verified_at": "2026-01-10",
        "is_verified": True,
        "notes": "PNB customer care helpline.",
    },
    {
        "institution": "Federal Bank",
        "category": "Private Sector Bank",
        "toll_free_number": "1800 425 1199 / 1800 420 1199",
        "fraud_reporting_email": "contact@federalbank.co.in",
        "website": "https://www.federalbank.co.in",
        "source_url": "https://www.federalbank.co.in/contact-us",
        "last_verified_at": "2026-12-01",
        "sms_block_code": "Use FedMobile app > Debit Card > Block",
        "priority_notice": "Call 24x7 toll-free support to freeze UPI/card channels immediately.",
    },
    {
        "institution": "South Indian Bank (SIB)",
        "category": "Private Sector Bank",
        "toll_free_number": "1800 425 1809 / 1800 102 9408",
        "fraud_reporting_email": "customercare@sib.co.in",
        "website": "https://www.southindianbank.com",
        "source_url": "https://www.southindianbank.com/content/contact-us/14",
        "last_verified_at": "2026-12-01",
        "sms_block_code": "Use SIB Mirror+ app > Card Controls to freeze",
        "priority_notice": "Call 24x7 customer care immediately to block unauthorized debits.",
    },
]


def get_all_verified_contacts() -> list[dict[str, Any]]:
    """Return the complete directory of financial helplines and cyber cells."""
    return VERIFIED_DIRECTORY


def find_bank_contact(bank_name: str) -> dict[str, Any] | None:
    """Find a specific bank in the directory, strictly returning bank entities (not law enforcement)."""
    if not bank_name:
        return None
    name_lower = bank_name.strip().lower()
    for entry in VERIFIED_DIRECTORY:
        if entry["contact_type"] == "bank" and (
            name_lower in entry["institution"].lower()
            or entry["institution"].lower() in name_lower
        ):
            return entry
    return None


def search_verified_contacts(query: str) -> list[dict[str, Any]]:
    """Filter contacts by institution name or keyword. Returns empty list if no match found."""
    if not query or not query.strip():
        return VERIFIED_DIRECTORY

    q = query.strip().lower()
    return [
        entry
        for entry in VERIFIED_DIRECTORY
        if q in entry["institution"].lower()
        or q in entry.get("category", "").lower()
        or q in entry.get("toll_free_number", "").lower()
        or q in entry.get("website", "").lower()
    ]


def resolve_bank_contact(bank_name: str | None) -> tuple[dict[str, Any], bool]:
    """Resolve a verified bank fraud contact, or return a safe official-channel fallback."""
    if bank_name and bank_name.strip():
        matches = search_verified_contacts(bank_name.strip())
        bank_matches = [m for m in matches if m.get("category") != "Government & Law Enforcement"]
        if bank_matches:
            return ({**bank_matches[0], "matched": True}, True)

    portal = VERIFIED_DIRECTORY[0]
    fallback = {
        "institution": (bank_name or "Your Bank").strip() or "Your Bank",
        "category": "Unlisted Bank Fallback",
        "toll_free_number": portal["toll_free_number"],
        "fraud_reporting_email": None,
        "website": portal["website"],
        "source_url": portal["source_url"],
        "last_verified_at": portal["last_verified_at"],
        "fallback_notice": (
            "Find your bank's official fraud/nodal contact on your bank's official website or passbook. "
            "You can also call 1930 and file on https://cybercrime.gov.in immediately."
        ),
        "matched": False,
    }
    return (fallback, False)
