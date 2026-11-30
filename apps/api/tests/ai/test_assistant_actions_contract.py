from __future__ import annotations

from typing import Any

from app.ai.agent.actions import build_safe_actions, validate_and_sanitize_actions
from app.ai.agent.models import AssistantChatResponse, DraftCardAction, OpenScreenAction, RouteClass
from app.main import app


def test_validate_and_sanitize_actions_drops_unknown_and_strips_html() -> None:
    raw: list[dict[str, Any]] = [
        {"type": "unknown_future_action", "foo": "bar"},
        {"type": "open_screen", "route_key": "invalid_route", "label": "Nope"},
        {"type": "open_screen", "route_key": "goals", "label": "<b>Open</b>\x00 Goals"},
        {
            "type": "draft_card",
            "draft_kind": "goal",
            "title": "<script>alert(1)</script>New Goal",
            "summary": "Save ₹50,000",
            "payload": {"name": "Emergency<img src=x>", "target_amount_paise": 5000000, "evil_key": "drop"},
        },
    ]
    cleaned = validate_and_sanitize_actions(raw)
    assert len(cleaned) == 2
    assert isinstance(cleaned[0], OpenScreenAction)
    assert cleaned[0].route_key == "goals"
    assert cleaned[0].label == "Open Goals"
    assert isinstance(cleaned[1], DraftCardAction)
    assert cleaned[1].title == "alert(1)New Goal"
    assert "evil_key" not in cleaned[1].payload
    assert cleaned[1].payload["name"] == "Emergency"


def test_build_safe_actions_generates_non_mutating_drafts() -> None:
    actions = build_safe_actions(
        route=RouteClass.PERSONAL_FINANCE,
        question="Create a new goal for 25000",
        language="en",
        tools_called=["get_goals"],
    )
    assert any(isinstance(a, OpenScreenAction) and a.route_key == "goals" for a in actions)
    drafts = [a for a in actions if isinstance(a, DraftCardAction)]
    assert len(drafts) == 1
    assert drafts[0].draft_kind == "goal"
    assert drafts[0].payload["target_amount_paise"] == 2_500_000


def test_openapi_schema_includes_typed_assistant_actions_contract() -> None:
    schema = app.openapi()
    components = schema["components"]["schemas"]
    chat_resp = components["AssistantChatResponse"]
    assert "actions" in chat_resp["properties"]
    assert "OpenScreenAction" in components
    assert "DraftCardAction" in components
    open_screen_props = components["OpenScreenAction"]["properties"]
    assert "route_key" in open_screen_props
    draft_card_props = components["DraftCardAction"]["properties"]
    assert "draft_kind" in draft_card_props
    assert "payload" in draft_card_props

    # Confirm AssistantChatResponse validates empty and populated actions
    resp = AssistantChatResponse(
        status="success",
        answer="Ok",
        language="en",
        route=RouteClass.PERSONAL_FINANCE,
        confidence="high",
        trace_id="t1",
        prompt_version="v1",
        actions=[OpenScreenAction(route_key="plan", label="Open Plan")],
    )
    assert len(resp.actions) == 1


def test_ts_api_client_declares_assistant_actions_types() -> None:
    from pathlib import Path

    types_path = Path(__file__).resolve().parents[4] / "packages" / "api-client" / "src" / "types.ts"
    content = types_path.read_text(encoding="utf-8")
    assert "export interface OpenScreenAction" in content
    assert "export interface DraftCardAction" in content
    assert "actions?: AssistantAction[]" in content
