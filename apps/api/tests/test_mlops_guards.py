"""Tests for MLOps privacy guards, optional MLflow fallback, fairness gate, and run records."""

from __future__ import annotations

import builtins
import json
import sys
import types
from pathlib import Path
from typing import Any

import pytest
from sklearn.linear_model import LogisticRegression

from app.mlops.run_record import write_run_record
from app.mlops.tracing import (
    compare_langsmith_experiments,
    run_heldout_evaluators,
    sanitize_trace_payload,
    should_emit_langsmith_trace,
    trace_eval_call,
)
from app.mlops.tracking import log_mlops_run, register_borrow_shadow_model


def test_langsmith_guard_off_by_default_and_blocked_in_production(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("LANGSMITH_TRACING", raising=False)
    monkeypatch.setenv("PFA_APP_ENV", "development")
    assert should_emit_langsmith_trace() is False

    # Even with LANGSMITH_TRACING=true, production is hard-blocked by default
    monkeypatch.setenv("LANGSMITH_TRACING", "true")
    monkeypatch.setenv("PFA_APP_ENV", "production")
    monkeypatch.delenv("PFA_LANGSMITH_ALLOW_PROD", raising=False)
    assert should_emit_langsmith_trace() is False

    # Allowed only in dev/eval/test when explicitly enabled
    monkeypatch.setenv("PFA_APP_ENV", "development")
    assert should_emit_langsmith_trace() is True


def test_trace_eval_call_emits_no_trace_when_disabled_or_prod(monkeypatch: pytest.MonkeyPatch) -> None:
    called = {"traceable": 0}

    def fake_traceable(*_args: Any, **_kwargs: Any) -> Any:
        called["traceable"] += 1
        return lambda fn: fn

    fake_langsmith = types.ModuleType("langsmith")
    fake_langsmith.traceable = fake_traceable  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "langsmith", fake_langsmith)

    @trace_eval_call("test_op")
    def _fn(x: str) -> str:
        return f"ok:{x}"

    monkeypatch.setenv("LANGSMITH_TRACING", "false")
    monkeypatch.setenv("PFA_APP_ENV", "development")
    assert _fn("hello") == "ok:hello"
    assert called["traceable"] == 0

    monkeypatch.setenv("LANGSMITH_TRACING", "true")
    monkeypatch.setenv("PFA_APP_ENV", "production")
    assert _fn("hello") == "ok:hello"
    assert called["traceable"] == 0


def test_langsmith_payload_masks_pii_and_evaluators_run() -> None:
    masked = sanitize_trace_payload({"q": "My phone 9876543210 and email user@example.com, PAN ABCDE1234F"})
    assert "9876543210" not in masked["q"]
    assert "user@example.com" not in masked["q"]
    assert "ABCDE1234F" not in masked["q"]

    scores = run_heldout_evaluators(
        [
            {
                "prediction": {
                    "cited_ids": ["c1"],
                    "status": "success",
                    "tool": "get_spending_summary",
                    "language": "en",
                },
                "reference": {
                    "expected_evidence_ids": ["c1"],
                    "expected_abstain": False,
                    "expected_tool": "get_spending_summary",
                    "expected_language": "en",
                },
            }
        ]
    )
    assert scores == {"groundedness": 1.0, "abstention_correctness": 1.0, "tool_choice": 1.0, "language_match": 1.0}
    deltas = compare_langsmith_experiments({"groundedness": 0.8}, {"groundedness": 0.95})
    assert deltas["groundedness"] == 0.15


def test_mlflow_graceful_when_absent_and_fairness_gate_enforced(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    real_import = builtins.__import__

    def fake_import(name: str, *args: Any, **kwargs: Any) -> Any:
        if name == "mlflow" or name.startswith("mlflow."):
            raise ImportError("No module named mlflow")
        return real_import(name, *args, **kwargs)

    monkeypatch.setattr(builtins, "__import__", fake_import)
    res = log_mlops_run(
        experiment_name="test-exp",
        run_name="r1",
        params={"k": 5},
        metrics={"recall": 0.9},
    )
    assert res["status"] == "mlflow_absent"
    assert res["run_id"] is None

    # Fairness gate failure never grants approved_for_shadow
    model = LogisticRegression()
    reg = register_borrow_shadow_model(
        model=model,
        run_name="shadow-fail",
        params={"seed": 42},
        metrics={"accuracy": 0.8},
        fairness_gate_passed=False,
    )
    assert reg["registered"] is False
    assert reg["approved_for_shadow"] is False

    # Unified run record writes compact JSON
    rec_path = write_run_record(stage="test_stage", metrics={"accuracy": 0.9}, repo_root=tmp_path)
    data = json.loads(rec_path.read_text(encoding="utf-8"))
    assert data["stage"] == "test_stage"
    assert data["metrics"]["accuracy"] == 0.9
