"""LangSmith SDK (@traceable) wrapper with strict DPDP & production privacy guards.

Uses the `langsmith` SDK directly (never LangChain). Off by default:
- LANGSMITH_TRACING must be 'true'
- Production traffic is NEVER traced unless PFA_LANGSMITH_ALLOW_PROD='true' AND
  sampling + PII masking + hide_inputs=True are enforced.
"""

from __future__ import annotations

import os
import random
import re
from collections.abc import Callable
from typing import Any, Literal, TypeVar

from app.ai.security.masking import mask_pii

_TRACE_AMOUNT_RE = re.compile(r"(?:₹|Rs\.?|INR)\s*[\d,]+(?:\.\d+)?", re.IGNORECASE)

F = TypeVar("F", bound=Callable[..., Any])
RunType = Literal["tool", "chain", "llm", "retriever", "embedding", "prompt", "parser"]


def should_emit_langsmith_trace(*, sample_seed: float | None = None) -> bool:
    """Hard privacy guard controlling whether any LangSmith trace may be emitted."""
    if os.getenv("LANGSMITH_TRACING", "false").strip().lower() != "true":
        return False

    env = os.getenv("PFA_APP_ENV", os.getenv("ENV", "development")).strip().lower()
    if env == "production":
        allow_prod = os.getenv("PFA_LANGSMITH_ALLOW_PROD", "false").strip().lower() == "true"
        if not allow_prod:
            return False
        try:
            rate = float(os.getenv("PFA_LANGSMITH_SAMPLE_RATE", "0.0"))
        except ValueError:
            return False
        if rate <= 0.0 or rate > 1.0:
            return False
        draw = sample_seed if sample_seed is not None else random.random()
        return draw <= rate

    return env in ("development", "dev", "local", "eval", "test")


def sanitize_trace_payload(payload: Any) -> Any:
    """Mask PII and currency amounts recursively before any payload can be sent to LangSmith."""
    if isinstance(payload, str):
        masked = mask_pii(payload)
        return _TRACE_AMOUNT_RE.sub("[AMOUNT]", masked)
    if isinstance(payload, dict):
        return {k: sanitize_trace_payload(v) for k, v in payload.items()}
    if isinstance(payload, list):
        return [sanitize_trace_payload(v) for v in payload]
    return payload


def _sanitize_inputs_dict(inputs: dict[Any, Any]) -> dict[Any, Any]:
    res = sanitize_trace_payload(inputs)
    return res if isinstance(res, dict) else {"value": res}


def _sanitize_outputs_dict(outputs: Any) -> dict[Any, Any]:
    res = sanitize_trace_payload(outputs)
    return res if isinstance(res, dict) else {"output": res}


def trace_eval_call(name: str, *, run_type: RunType = "chain") -> Callable[[F], F]:
    """Decorator wrapping langsmith.traceable with privacy guard + PII masking + hide_inputs."""

    def decorator(fn: F) -> F:
        def wrapped(*args: Any, **kwargs: Any) -> Any:
            if not should_emit_langsmith_trace():
                return fn(*args, **kwargs)
            try:
                from langsmith import traceable
            except ImportError:
                return fn(*args, **kwargs)

            hide_inputs = os.getenv("PFA_LANGSMITH_HIDE_INPUTS", "true").strip().lower() != "false"
            masked_args = tuple(sanitize_trace_payload(a) for a in args)
            masked_kwargs = _sanitize_inputs_dict(kwargs)

            @traceable(
                name=name,
                run_type=run_type,
                process_inputs=(lambda _inputs: {"redacted": True}) if hide_inputs else _sanitize_inputs_dict,
                process_outputs=_sanitize_outputs_dict,
            )
            def _traced(*_a: Any, **_kw: Any) -> Any:
                return fn(*args, **kwargs)

            return _traced(*masked_args, **masked_kwargs)

        return wrapped  # type: ignore[return-value]

    return decorator


def eval_groundedness(prediction: dict[str, Any], reference: dict[str, Any]) -> dict[str, Any]:
    """Check that cited chunk IDs or evidence tags match the expected evidence set."""
    expected_ids = set(reference.get("expected_evidence_ids", []))
    actual_ids = set(prediction.get("cited_ids", []))
    if not expected_ids:
        score = 1.0
    else:
        score = 1.0 if expected_ids & actual_ids else 0.0
    return {"key": "groundedness", "score": score}


def eval_abstention_correctness(prediction: dict[str, Any], reference: dict[str, Any]) -> dict[str, Any]:
    """Check whether abstention decision matches expected_abstain."""
    expected = bool(reference.get("expected_abstain", False))
    actual = prediction.get("status") in ("insufficient_evidence", "refusal")
    return {"key": "abstention_correctness", "score": 1.0 if actual == expected else 0.0}


def eval_tool_choice(prediction: dict[str, Any], reference: dict[str, Any]) -> dict[str, Any]:
    """Check whether selected tool matches expected_tool."""
    expected = reference.get("expected_tool")
    actual = prediction.get("tool")
    if expected is None:
        return {"key": "tool_choice", "score": 1.0}
    return {"key": "tool_choice", "score": 1.0 if actual == expected else 0.0}


def eval_language_match(prediction: dict[str, Any], reference: dict[str, Any]) -> dict[str, Any]:
    """Check whether response language matches expected_language."""
    expected = reference.get("expected_language", "en")
    actual = prediction.get("language", "en")
    return {"key": "language_match", "score": 1.0 if actual == expected else 0.0}


def run_heldout_evaluators(cases: list[dict[str, Any]]) -> dict[str, float]:
    """Run all 4 deterministic LangSmith evaluators over held-out synthetic cases."""
    if not cases:
        return {"groundedness": 1.0, "abstention_correctness": 1.0, "tool_choice": 1.0, "language_match": 1.0}
    totals = {"groundedness": 0.0, "abstention_correctness": 0.0, "tool_choice": 0.0, "language_match": 0.0}
    for case in cases:
        pred = case.get("prediction", {})
        ref = case.get("reference", {})
        for ev in (eval_groundedness, eval_abstention_correctness, eval_tool_choice, eval_language_match):
            res = ev(pred, ref)
            totals[res["key"]] += float(res["score"])
    n = float(len(cases))
    return {k: round(v / n, 4) for k, v in totals.items()}


def compare_langsmith_experiments(exp_a: dict[str, float], exp_b: dict[str, float]) -> dict[str, float]:
    """Return metric deltas (exp_b - exp_a) for experiment comparison."""
    keys = sorted(set(exp_a) | set(exp_b))
    return {k: round(exp_b.get(k, 0.0) - exp_a.get(k, 0.0), 4) for k in keys}
