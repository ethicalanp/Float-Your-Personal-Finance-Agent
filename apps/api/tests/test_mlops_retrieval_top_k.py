"""Verify retrieval.top_k parameter directly affects stage_retrieval_eval metrics."""

from __future__ import annotations

import json
from pathlib import Path

from app.mlops.run_record import resolve_repo_root
from scripts.mlops_pipeline import _load_params, stage_build_kb_chunks, stage_embed, stage_retrieval_eval


def test_retrieval_top_k_reaches_eval(tmp_path: Path, monkeypatch: object) -> None:
    root = resolve_repo_root()
    params = _load_params(root)
    monkeypatch.setenv("PFA_MLFLOW_DISABLED", "true")  # type: ignore[attr-defined]

    stage_build_kb_chunks(root, params)
    stage_embed(root, params)

    params_k1 = json.loads(json.dumps(params))
    params_k1["retrieval"]["top_k"] = 1
    params_k1["retrieval"]["ml_query_normalize"] = True
    stage_retrieval_eval(root, params_k1)
    m_k1 = json.loads((root / "evals" / "metrics" / "retrieval_metrics.json").read_text(encoding="utf-8"))

    params_k8 = json.loads(json.dumps(params))
    params_k8["retrieval"]["top_k"] = 8
    params_k8["retrieval"]["ml_query_normalize"] = True
    stage_retrieval_eval(root, params_k8)
    m_k8 = json.loads((root / "evals" / "metrics" / "retrieval_metrics.json").read_text(encoding="utf-8"))

    assert m_k8["recall_at_k"] > m_k1["recall_at_k"]
