"""Run retrieval parameter experiments via dvc repro and log all runs to MLflow."""

from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path
from typing import Any

import yaml


def _run_dvc_repro(repo_root: Path) -> dict[str, Any]:
    env = dict(os.environ)
    venv_scripts = str(Path(sys.executable).parent)
    env["PATH"] = f"{venv_scripts}{os.pathsep}{env.get('PATH', '')}"
    env.setdefault("HF_HOME", r"D:\hf_cache")
    subprocess.run(
        [sys.executable, "-m", "dvc", "repro", "retrieval_eval"],
        cwd=str(repo_root),
        env=env,
        check=True,
    )
    return json.loads((repo_root / "evals" / "metrics" / "retrieval_metrics.json").read_text(encoding="utf-8"))


def main() -> int:
    repo_root = Path(__file__).resolve().parents[3]
    params_path = repo_root / "params.yaml"
    original_text = params_path.read_text(encoding="utf-8")

    experiments: list[tuple[str, dict[str, Any]]] = [
        ("baseline", {}),
        ("top_k=8", {"retrieval": {"top_k": 8}}),
        ("chunk_300_80", {"chunking": {"target_tokens": 300, "overlap_tokens": 80}}),
        ("ml_norm=true", {"retrieval": {"ml_query_normalize": True}}),
        (
            "ml_norm+top_k=8+thresh=0.04",
            {
                "retrieval": {
                    "top_k": 8,
                    "ml_query_normalize": True,
                    "abstention_thresholds": {"en": 0.12, "ml": 0.04, "manglish": 0.04},
                }
            },
        ),
    ]

    results: list[dict[str, Any]] = []
    try:
        for name, overrides in experiments:
            cfg = yaml.safe_load(original_text)
            for section, values in overrides.items():
                cfg[section].update(values)
            params_path.write_text(yaml.safe_dump(cfg, sort_keys=False), encoding="utf-8")
            metrics = _run_dvc_repro(repo_root)
            results.append({"name": name, "metrics": metrics})
            print(
                f"[DEV] {name}: recall={metrics['recall_at_k']} "
                f"mrr={metrics['mrr']} false_abstain={metrics['false_abstain_rate']}"
            )

        # Pick best dev config (highest recall_at_k, then mrr, then lowest false_abstain_rate)
        best = max(
            results,
            key=lambda r: (
                r["metrics"]["recall_at_k"],
                r["metrics"]["mrr"],
                -r["metrics"]["false_abstain_rate"],
            ),
        )
        best_name = best["name"]
        best_overrides = dict(experiments)[best_name]

        # Evaluate held-out ONCE on the adopted config
        adopted_cfg = yaml.safe_load(original_text)
        for section, values in best_overrides.items():
            adopted_cfg[section].update(values)
        heldout_cfg = yaml.safe_load(yaml.safe_dump(adopted_cfg))
        heldout_cfg["retrieval"]["eval_split"] = "heldout"
        params_path.write_text(yaml.safe_dump(heldout_cfg, sort_keys=False), encoding="utf-8")
        heldout_metrics = _run_dvc_repro(repo_root)
        print(
            f"[HELDOUT] {best_name}: recall={heldout_metrics['recall_at_k']} "
            f"mrr={heldout_metrics['mrr']} false_abstain={heldout_metrics['false_abstain_rate']}"
        )

        # Save final adopted dev config into params.yaml (eval_split=dev)
        params_path.write_text(yaml.safe_dump(adopted_cfg, sort_keys=False), encoding="utf-8")
        _run_dvc_repro(repo_root)

        summary = {
            "dev_experiments": results,
            "adopted": best_name,
            "heldout_once": heldout_metrics,
        }
        out_path = repo_root / "evals" / "metrics" / "experiment_comparison.json"
        out_path.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    except Exception:
        params_path.write_text(original_text, encoding="utf-8")
        raise

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
