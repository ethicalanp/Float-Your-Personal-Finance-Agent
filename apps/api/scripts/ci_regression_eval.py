"""Fixed-set offline CI regression eval (runs without MLflow, LangSmith, Postgres, or network)."""

from __future__ import annotations

import json
import sys

from app.mlops.run_record import resolve_repo_root
from scripts.mlops_pipeline import (
    _load_params,
    stage_build_kb_chunks,
    stage_embed,
    stage_retrieval_eval,
    stage_scam_rules_eval,
    stage_tool_selection_eval,
)


def main() -> int:
    root = resolve_repo_root()
    params = _load_params(root)
    reg = params.get("ci_regression", {})
    tol = float(reg.get("max_drop_tolerance", 0.02))

    # Run deterministic offline stages with MLflow disabled
    import os

    os.environ["PFA_MLFLOW_DISABLED"] = "true"
    os.environ["LANGSMITH_TRACING"] = "false"

    stage_build_kb_chunks(root, params)
    stage_embed(root, params)
    stage_retrieval_eval(root, params)
    stage_scam_rules_eval(root, params)
    stage_tool_selection_eval(root, params)

    ret = json.loads((root / "evals" / "metrics" / "retrieval_metrics.json").read_text(encoding="utf-8"))
    scam = json.loads((root / "evals" / "metrics" / "scam_metrics.json").read_text(encoding="utf-8"))
    tool = json.loads((root / "evals" / "metrics" / "tool_metrics.json").read_text(encoding="utf-8"))

    checks = [
        ("recall_at_k", float(ret["recall_at_k"]), float(reg.get("min_recall_at_k", 0.80)) - tol),
        ("mrr", float(ret["mrr"]), float(reg.get("min_mrr", 0.70)) - tol),
        ("scam_precision", float(scam["precision"]), float(reg.get("min_scam_precision", 0.90)) - tol),
        ("tool_accuracy", float(tool["accuracy"]), float(reg.get("min_tool_accuracy", 0.85)) - tol),
    ]
    failed = [(name, val, thresh) for name, val, thresh in checks if val < thresh]
    for name, val, thresh in checks:
        print(f"[ci_regression] {name}={val:.4f} (min={thresh:.4f})")

    if failed:
        print(f"FAIL: regression threshold breached: {failed}", file=sys.stderr)
        return 1
    print("PASS: all CI fixed-set regression thresholds met.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
