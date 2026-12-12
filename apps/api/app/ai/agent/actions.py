from __future__ import annotations

import re
from collections.abc import Sequence
from datetime import date, timedelta
from typing import Any

from pydantic import ValidationError

from app.ai.agent.models import (
    AssistantAction,
    DraftCardAction,
    OpenScreenAction,
    RouteClass,
    ScreenRouteKey,
)

_CTRL_RE = re.compile(r"[\x00-\x1f\x7f]")
_TAG_RE = re.compile(r"<[^>]+>")
_AMOUNT_INR_RE = re.compile(r"(?:rs\.?|inr|₹)?\s*(\d[\d,]{1,9})(?:\s*(?:k|thousand|lakh|lakhs))?", re.IGNORECASE)

_ALLOWED_DRAFT_FIELDS: dict[str, set[str]] = {
    "goal": {"name", "target_amount_paise", "saved_paise", "target_date", "priority"},
    "budget": {"monthly_income_paise", "extra_income_paise", "needs_pct", "wants_pct", "savings_pct"},
    "recurring": {"name", "category", "amount_type", "expected_amount", "frequency", "due_rule_day"},
}


def sanitize_action_text(value: str, max_len: int = 80) -> str:
    """Strip HTML tags and control characters from action display strings."""
    cleaned = _TAG_RE.sub("", _CTRL_RE.sub(" ", value or "")).strip()
    cleaned = re.sub(r"\s+", " ", cleaned)
    return cleaned[:max_len]


def _extract_amount_inr(question: str, default_inr: int) -> int:
    match = _AMOUNT_INR_RE.search(question)
    if not match:
        return default_inr
    raw_num = int(match.group(1).replace(",", ""))
    full = match.group(0).lower()
    if "lakh" in full:
        raw_num *= 100_000
    elif full.endswith("k") or "thousand" in full:
        raw_num *= 1_000
    return max(100, min(raw_num, 100_000_000))


def _sanitize_draft_payload(draft_kind: str, payload: dict[str, Any]) -> dict[str, Any]:
    allowed = _ALLOWED_DRAFT_FIELDS.get(draft_kind, set())
    sanitized: dict[str, Any] = {}
    for key, val in payload.items():
        if key not in allowed:
            continue
        if isinstance(val, str):
            sanitized[key] = sanitize_action_text(val, max_len=80)
        elif isinstance(val, (int, float, bool)):
            sanitized[key] = val
    return sanitized


def validate_and_sanitize_actions(raw_actions: Sequence[dict[str, Any] | AssistantAction]) -> list[AssistantAction]:
    """Validate actions and drop unknown or malformed entries instead of failing the response."""
    result: list[AssistantAction] = []
    for item in raw_actions:
        try:
            if isinstance(item, OpenScreenAction):
                result.append(
                    OpenScreenAction(
                        route_key=item.route_key,
                        label=sanitize_action_text(item.label, max_len=60) or "Open",
                    )
                )
            elif isinstance(item, DraftCardAction):
                result.append(
                    DraftCardAction(
                        draft_kind=item.draft_kind,
                        title=sanitize_action_text(item.title, max_len=80) or "Draft",
                        summary=sanitize_action_text(item.summary, max_len=240) or "Review and confirm.",
                        payload=_sanitize_draft_payload(item.draft_kind, item.payload),
                    )
                )
            elif isinstance(item, dict):
                kind = item.get("type")
                if kind == "open_screen":
                    result.append(
                        OpenScreenAction(
                            route_key=item["route_key"],
                            label=sanitize_action_text(str(item.get("label", "Open")), max_len=60) or "Open",
                        )
                    )
                elif kind == "draft_card":
                    dk = str(item.get("draft_kind", ""))
                    result.append(
                        DraftCardAction(
                            draft_kind=dk,  # type: ignore[arg-type]
                            title=sanitize_action_text(str(item.get("title", "Draft")), max_len=80) or "Draft",
                            summary=sanitize_action_text(str(item.get("summary", "Review and confirm.")), max_len=240),
                            payload=_sanitize_draft_payload(dk, dict(item.get("payload") or {})),
                        )
                    )
        except (ValidationError, KeyError, TypeError, ValueError):
            continue
    return result


def build_safe_actions(
    *,
    route: RouteClass,
    question: str,
    language: str,
    tools_called: list[str],
) -> list[AssistantAction]:
    """Build deterministic, non-mutating UI actions (open_screen + draft_card) for the assistant reply."""
    q_lower = (question or "").lower()
    actions: list[AssistantAction] = []

    if route == RouteClass.CREDIT_READINESS:
        actions.append(OpenScreenAction(route_key="borrow", label="Open Borrow Readiness"))
    elif route == RouteClass.PROTECT:
        actions.append(OpenScreenAction(route_key="protect", label="Open Protect & Helplines"))
    elif route in (RouteClass.PERSONAL_FINANCE, RouteClass.COMBINED):
        route_key: ScreenRouteKey = "plan"
        label = "Open Plan"
        if "goal" in q_lower or "get_goals" in tools_called:
            route_key, label = "goals", "Open Goals"
        elif (
            any(w in q_lower for w in ("recurring", "subscription", "bill"))
            or "list_recurring_payments" in tools_called
        ):
            route_key, label = "recurring", "Open Recurring"
        elif "budget" in q_lower or "get_budget_plan" in tools_called:
            route_key, label = "budget", "Open Budget"
        actions.append(OpenScreenAction(route_key=route_key, label=label))

    # Draft cards are NEVER auto-written; clients render a Confirm button targeting the normal REST endpoint.
    wants_create = any(w in q_lower for w in ("create", "add", "set", "start", "new", "draft", "plan"))
    if wants_create:
        if "goal" in q_lower:
            amt_inr = _extract_amount_inr(question, 50_000)
            actions.append(
                DraftCardAction(
                    draft_kind="goal",
                    title="Draft Savings Goal",
                    summary=f"Target ₹{amt_inr:,} — confirm to save to your Goals.",
                    payload={
                        "name": "Savings Goal",
                        "target_amount_paise": amt_inr * 100,
                        "saved_paise": 0,
                        "target_date": (date.today() + timedelta(days=365)).isoformat(),
                        "priority": 1,
                    },
                )
            )
        elif "budget" in q_lower:
            income_inr = _extract_amount_inr(question, 60_000)
            actions.append(
                DraftCardAction(
                    draft_kind="budget",
                    title="Draft Monthly Budget (50/30/20)",
                    summary=f"Monthly income ₹{income_inr:,} (50% Needs / 30% Wants / 20% Savings).",
                    payload={
                        "monthly_income_paise": income_inr * 100,
                        "extra_income_paise": 0,
                        "needs_pct": 50,
                        "wants_pct": 30,
                        "savings_pct": 20,
                    },
                )
            )
        elif any(w in q_lower for w in ("recurring", "subscription", "bill", "emi")):
            amt_inr = _extract_amount_inr(question, 1_000)
            actions.append(
                DraftCardAction(
                    draft_kind="recurring",
                    title="Draft Recurring Commitment",
                    summary=f"Monthly item for ₹{amt_inr:,} — confirm to add to Recurring.",
                    payload={
                        "name": "Monthly Commitment",
                        "category": "Subscriptions",
                        "amount_type": "fixed",
                        "expected_amount": amt_inr,
                        "frequency": "monthly",
                        "due_rule_day": 1,
                    },
                )
            )

    return validate_and_sanitize_actions(actions)
