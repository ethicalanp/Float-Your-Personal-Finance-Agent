"""Tests proving Float.ai never leaks raw tool/status codes, field names, or tracebacks."""

from __future__ import annotations

import re

from app.ai.agent.composer import build_structured_fallback
from app.ai.agent.models import RouteClass
from app.ai.rag.validator import AnswerValidator
from app.ai.tools.base import Fact

RAW_LEAK_RE = re.compile(
    r"\b(?:not_configured|no_data|insufficient_data|tool_error|degraded_fallback)\b"
    r"|Fact\[|status\s*=|Traceback \(most recent call last\)",
    re.IGNORECASE,
)


def test_structured_fallback_never_leaks_status_codes() -> None:
    for status_val in ("not_configured", "no_data", "insufficient_data", "unavailable", "forbidden", "error"):
        fact = Fact(
            id="budget_plan_status",
            label="Budget Plan Status",
            value=status_val,
            unit="status",
            period="2026-12",
        )
        for lang in ("en", "ml", "manglish"):
            ans = build_structured_fallback(
                route=RouteClass.PERSONAL_FINANCE,
                facts=[fact],
                evidence_chunks=[],
                language=lang,
            )
            assert not RAW_LEAK_RE.search(ans), f"Leaked raw status {status_val} in lang={lang}: {ans}"
            assert len(ans.strip()) > 0


def test_answer_validator_rejects_raw_status_codes_and_tracebacks() -> None:
    validator = AnswerValidator()
    bad_replies = [
        "Your budget plan is currently not_configured (status = not_configured for the period ending 2026-12).",
        "Tool returned no_data for Fact[budget_plan_status].",
        "Traceback (most recent call last): ValueError: bad input",
    ]
    for reply in bad_replies:
        violations = [reason for pat, reason in validator.POLICY_VIOLATION_PATTERNS if pat.search(reply)]
        assert violations, f"Expected policy violation for: {reply}"
