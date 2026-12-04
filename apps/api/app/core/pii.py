"""Central PII redaction helpers and logging filter."""

from __future__ import annotations

import logging
import re
from collections.abc import Mapping
from typing import Any

_EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
_JWT_RE = re.compile(r"eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}")
_AUTH_KV_RE = re.compile(
    r"(?i)\b(authorization|bearer|basic|token|access_token|refresh_token|api[_-]?key|secret|password)\s*[:=]\s*([^\s,;\"']+)"
)
_BEARER_RE = re.compile(r"(?i)\bBearer\s+[A-Za-z0-9._~+/=-]{8,}")
_PHONE_RE = re.compile(r"(?<!\d)(?:\+?91[\s-]?)?[6-9]\d{9}(?!\d)")
_PAN_RE = re.compile(r"\b[A-Z]{5}\d{4}[A-Z]\b")
_AADHAAR_RE = re.compile(r"\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b")
_ACCOUNT_RE = re.compile(r"\b\d{9,18}\b")
_OTP_RE = re.compile(r"(?i)\b(otp|passcode|verification\s*code)\s*(?:is|:|=)\s*\d{4,8}\b")

SENSITIVE_LOG_KEYS = frozenset(
    {
        "authorization",
        "cookie",
        "set-cookie",
        "x-api-key",
        "token",
        "access_token",
        "refresh_token",
        "id_token",
        "password",
        "hashed_password",
        "secret",
        "email",
        "normalized_email",
        "phone",
        "phone_number",
        "sms_body",
        "sms_text",
        "raw_text",
        "description",
        "merchant",
        "content",
        "file_content",
        "statement_text",
        "account_number",
        "pan",
        "aadhaar",
        "otp",
        "body",
        "request_body",
    }
)


def redact_pii(text: str) -> str:
    """Scrub emails, phones, tokens, PAN/Aadhaar, account numbers, and OTPs from text."""
    if not text:
        return text
    scrubbed = _JWT_RE.sub("[REDACTED_JWT]", text)
    scrubbed = _BEARER_RE.sub("Bearer [REDACTED_TOKEN]", scrubbed)
    scrubbed = _AUTH_KV_RE.sub(r"\1=[REDACTED]", scrubbed)
    scrubbed = _EMAIL_RE.sub("[REDACTED_EMAIL]", scrubbed)
    scrubbed = _PAN_RE.sub("[REDACTED_PAN]", scrubbed)
    scrubbed = _AADHAAR_RE.sub("[REDACTED_AADHAAR]", scrubbed)
    scrubbed = _PHONE_RE.sub("[REDACTED_PHONE]", scrubbed)
    scrubbed = _ACCOUNT_RE.sub("[REDACTED_ACCOUNT]", scrubbed)
    scrubbed = _OTP_RE.sub(r"\1=[REDACTED_OTP]", scrubbed)
    return scrubbed


def redact_value(value: Any, *, key: str | None = None) -> Any:
    """Recursively redact sensitive keys and PII strings inside structured data."""
    if key is not None and key.strip().lower() in SENSITIVE_LOG_KEYS:
        return "[REDACTED]"
    if isinstance(value, str):
        return redact_pii(value)
    if isinstance(value, Mapping):
        return {str(k): redact_value(v, key=str(k)) for k, v in value.items()}
    if isinstance(value, list):
        return [redact_value(item) for item in value]
    if isinstance(value, tuple):
        return tuple(redact_value(item) for item in value)
    return value


class PIIRedactionFilter(logging.Filter):
    """Logging filter that scrubs PII from message, args, and extra_data."""

    def filter(self, record: logging.LogRecord) -> bool:
        try:
            rendered = record.getMessage()
            record.msg = redact_pii(rendered)
            record.args = ()
        except Exception:
            record.msg = "[REDACTED_LOG_MESSAGE]"
            record.args = ()

        if hasattr(record, "extra_data") and isinstance(record.extra_data, Mapping):
            record.extra_data = redact_value(record.extra_data)

        return True
