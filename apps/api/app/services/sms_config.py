from __future__ import annotations

import re

SMS_PARSER_VERSION = "sms-parser-v1.0.0"

# Plain-data DLT header / sender allowlist for Indian banks, cards, and UPI apps.
SMS_SENDER_ALLOWLIST: list[str] = [
    "HDFCBK",
    "SBIINB",
    "SBIPSG",
    "SBIUPI",
    "ICICIB",
    "AXISBK",
    "KOTAKB",
    "FEDBNK",
    "SIBSMS",
    "INDUSB",
    "YESBNK",
    "IDFCFB",
    "PNBSMS",
    "BOIIND",
    "CANBNK",
    "UNIONB",
    "IABORB",
    "BOBSMS",
    "GPAY",
    "PHONEPE",
    "PAYTM",
    "BHIMUPI",
    "AMEXIN",
    "SBICRD",
    "HDFCCC",
]

_CTRL_RE = re.compile(r"[\x00-\x1f\x7f]")
_TAG_RE = re.compile(r"<[^>]+>")


def sanitize_counterparty(value: str | None, max_len: int = 80) -> str:
    """Sanitize untrusted SMS counterparty / merchant strings."""
    if not value:
        return "Unknown"
    cleaned = _TAG_RE.sub("", _CTRL_RE.sub(" ", value)).strip()
    cleaned = re.sub(r"\s+", " ", cleaned)
    return (cleaned or "Unknown")[:max_len]
