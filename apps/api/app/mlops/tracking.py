"""Optional MLflow tracking and Borrow shadow Model Registry wrapper.

Tracking is completely optional: every helper returns cleanly when MLflow is not
installed or when tracking is disabled. Never stores real user data.
"""

from __future__ import annotations

import math
import os
from pathlib import Path
from typing import Any

from app.mlops.run_record import get_dvc_hashes, get_git_sha, resolve_repo_root


def _default_tracking_uri(repo_root: Path) -> str:
    env_uri = os.getenv("MLFLOW_TRACKING_URI", "").strip()
    if env_uri:
        return env_uri
    db_path = (repo_root / "mlflow.db").resolve().as_posix()
    return f"sqlite:///{db_path}"


def is_mlflow_available() -> bool:
    """Return True when the optional mlflow package is importable."""
    try:
        import mlflow  # noqa: F401

        return True
    except ImportError:
        return False


def log_mlops_run(
    *,
    experiment_name: str,
    run_name: str,
    params: dict[str, Any],
    metrics: dict[str, float],
    tags: dict[str, str] | None = None,
    artifacts: list[Path] | None = None,
    enabled: bool = True,
) -> dict[str, Any]:
    """Log params, finite metrics, git SHA, DVC hashes, and artifacts to MLflow if available."""
    if not enabled or os.getenv("PFA_MLFLOW_DISABLED", "").lower() == "true":
        return {"status": "disabled", "run_id": None}

    try:
        import mlflow
    except ImportError:
        return {"status": "mlflow_absent", "run_id": None}

    root = resolve_repo_root()
    tracking_uri = _default_tracking_uri(root)
    artifact_root = (root / "mlruns").resolve().as_uri()

    mlflow.set_tracking_uri(tracking_uri)
    if mlflow.get_experiment_by_name(experiment_name) is None:
        mlflow.create_experiment(experiment_name, artifact_location=artifact_root)
    mlflow.set_experiment(experiment_name)

    all_tags: dict[str, str] = {
        "git_sha": get_git_sha(root),
        "pfa_borrow_model_enabled": "false",
    }
    for stage, md5 in get_dvc_hashes(root).items():
        all_tags[f"dvc.{stage}"] = md5
    if tags:
        all_tags.update(tags)

    with mlflow.start_run(run_name=run_name) as run:
        mlflow.set_tags(all_tags)
        mlflow.log_params({k: str(v)[:250] for k, v in params.items()})
        clean_metrics = {
            k: float(v)
            for k, v in metrics.items()
            if isinstance(v, (int, float)) and math.isfinite(float(v))
        }
        if clean_metrics:
            mlflow.log_metrics(clean_metrics)
        for art in artifacts or []:
            if art.exists():
                mlflow.log_artifact(str(art))
        return {
            "status": "logged",
            "run_id": run.info.run_id,
            "tracking_uri": tracking_uri,
        }


def register_borrow_shadow_model(
    *,
    model: Any,
    run_name: str,
    params: dict[str, Any],
    metrics: dict[str, float],
    fairness_gate_passed: bool,
    artifacts: list[Path] | None = None,
    model_name: str = "float-borrow-shadow",
) -> dict[str, Any]:
    """Register Borrow research model in MLflow Model Registry (shadow only, never production).

    The 'approved_for_shadow=true' tag is applied ONLY when fairness_gate_passed is True.
    PFA_BORROW_MODEL_ENABLED always remains false in production.
    """
    if not fairness_gate_passed:
        res = log_mlops_run(
            experiment_name="float-borrow-shadow",
            run_name=run_name,
            params=params,
            metrics=metrics,
            tags={"approved_for_shadow": "false", "deployment_mode": "shadow_rejected"},
            artifacts=artifacts,
        )
        return {**res, "registered": False, "approved_for_shadow": False}

    try:
        import mlflow
        import mlflow.sklearn
    except ImportError:
        return {"status": "mlflow_absent", "run_id": None, "registered": False, "approved_for_shadow": False}

    root = resolve_repo_root()
    tracking_uri = _default_tracking_uri(root)
    artifact_root = (root / "mlruns").resolve().as_uri()
    mlflow.set_tracking_uri(tracking_uri)
    if mlflow.get_experiment_by_name("float-borrow-shadow") is None:
        mlflow.create_experiment("float-borrow-shadow", artifact_location=artifact_root)
    mlflow.set_experiment("float-borrow-shadow")

    with mlflow.start_run(run_name=run_name) as run:
        mlflow.set_tags(
            {
                "git_sha": get_git_sha(root),
                "approved_for_shadow": "true",
                "deployment_mode": "shadow_only",
                "pfa_borrow_model_enabled": "false",
            }
        )
        mlflow.log_params({k: str(v)[:250] for k, v in params.items()})
        mlflow.log_metrics({k: float(v) for k, v in metrics.items() if math.isfinite(float(v))})
        for art in artifacts or []:
            if art.exists():
                mlflow.log_artifact(str(art))
        info = mlflow.sklearn.log_model(
            sk_model=model,
            artifact_path="model",
            registered_model_name=model_name,
            serialization_format=mlflow.sklearn.SERIALIZATION_FORMAT_CLOUDPICKLE,
        )
        version = getattr(info, "registered_model_version", None)
        if version is not None:
            client = mlflow.MlflowClient(tracking_uri=tracking_uri)
            client.set_model_version_tag(model_name, str(version), "approved_for_shadow", "true")
            client.set_model_version_tag(model_name, str(version), "production_enabled", "false")
        return {
            "status": "registered",
            "run_id": run.info.run_id,
            "model_version": version,
            "registered": True,
            "approved_for_shadow": True,
        }


def register_scam_classifier_model(
    *,
    pipeline: Any,
    run_name: str,
    params: dict[str, Any],
    metrics: dict[str, float],
    artifacts: list[Path] | None = None,
    model_name: str = "float-scam-classifier",
) -> dict[str, Any]:
    """Log TF-IDF + classical scam classifier to MLflow and register in Model Registry."""
    if os.getenv("PFA_MLFLOW_DISABLED", "false").strip().lower() == "true":
        return {"status": "disabled", "run_id": None, "registered": False}

    try:
        import mlflow
        import mlflow.sklearn
    except ImportError:
        return {"status": "mlflow_absent", "run_id": None, "registered": False}

    root = resolve_repo_root()
    tracking_uri = _default_tracking_uri(root)
    artifact_root = (root / "mlruns").resolve().as_uri()
    mlflow.set_tracking_uri(tracking_uri)
    if mlflow.get_experiment_by_name("float-scam-classifier") is None:
        mlflow.create_experiment("float-scam-classifier", artifact_location=artifact_root)
    mlflow.set_experiment("float-scam-classifier")

    with mlflow.start_run(run_name=run_name) as run:
        mlflow.set_tags(
            {
                "git_sha": get_git_sha(root),
                "model_family": "tfidf_logistic_regression",
                "languages": "en,ml,manglish",
            }
        )
        mlflow.log_params({k: str(v)[:250] for k, v in params.items()})
        mlflow.log_metrics({k: float(v) for k, v in metrics.items() if math.isfinite(float(v))})
        for art in artifacts or []:
            if art.exists():
                mlflow.log_artifact(str(art))
        info = mlflow.sklearn.log_model(
            sk_model=pipeline,
            artifact_path="model",
            registered_model_name=model_name,
            serialization_format=mlflow.sklearn.SERIALIZATION_FORMAT_CLOUDPICKLE,
        )
        version = getattr(info, "registered_model_version", None)
        return {
            "status": "registered",
            "run_id": run.info.run_id,
            "model_version": version,
            "registered": True,
        }
