"""Unified run record writer linking Git SHA, DVC hashes, MLflow run ID, and LangSmith experiment."""

from __future__ import annotations

import json
import subprocess
from datetime import UTC, datetime
from pathlib import Path
from typing import Any


def resolve_repo_root() -> Path:
    """Return repository root containing dvc.yaml or .git."""
    here = Path(__file__).resolve()
    for parent in here.parents:
        if (parent / "params.yaml").exists() or (parent / ".git").exists():
            return parent
    return here.parents[3]


def get_git_sha(repo_root: Path | None = None) -> str:
    """Return current HEAD short SHA or 'unknown' outside git."""
    root = repo_root or resolve_repo_root()
    try:
        res = subprocess.run(
            ["git", "rev-parse", "--short", "HEAD"],
            cwd=str(root),
            capture_output=True,
            text=True,
            check=True,
        )
        return res.stdout.strip() or "unknown"
    except Exception:
        return "unknown"


def get_dvc_hashes(repo_root: Path | None = None) -> dict[str, str]:
    """Read stage output MD5/hashes from dvc.lock when present (no data contents)."""
    root = repo_root or resolve_repo_root()
    lock_path = root / "dvc.lock"
    if not lock_path.exists():
        return {}
    hashes: dict[str, str] = {}
    current_stage = ""
    for line in lock_path.read_text(encoding="utf-8").splitlines():
        stripped = line.strip()
        if not line.startswith(" ") and stripped.endswith(":") and stripped != "stages:":
            current_stage = stripped[:-1]
        elif stripped.startswith("md5:"):
            val = stripped.split(":", 1)[1].strip()
            if current_stage:
                hashes[current_stage] = val
    return hashes


def write_run_record(
    *,
    stage: str,
    metrics: dict[str, Any],
    mlflow_run_id: str | None = None,
    langsmith_experiment: str | None = None,
    extra: dict[str, Any] | None = None,
    repo_root: Path | None = None,
) -> Path:
    """Write a compact, committed run record to eval/runs/<stage>_latest.json (no user data)."""
    root = repo_root or resolve_repo_root()
    runs_dir = root / "eval" / "runs"
    runs_dir.mkdir(parents=True, exist_ok=True)
    record: dict[str, Any] = {
        "stage": stage,
        "timestamp_utc": datetime.now(UTC).isoformat(),
        "git_sha": get_git_sha(root),
        "dvc_hashes": get_dvc_hashes(root),
        "mlflow_run_id": mlflow_run_id,
        "langsmith_experiment": langsmith_experiment,
        "metrics": metrics,
    }
    if extra:
        record["extra"] = extra
    out_path = runs_dir / f"{stage}_latest.json"
    out_path.write_text(json.dumps(record, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return out_path
