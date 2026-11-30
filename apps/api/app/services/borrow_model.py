import hashlib
import hmac
import json
import logging
import math
import sys
from functools import lru_cache
from pathlib import Path
from typing import Any

if sys.platform == "win32":
    import os

    try:
        import sklearn

        sklearn_libs = Path(sklearn.__file__).resolve().parent / ".libs"
        if sklearn_libs.is_dir():
            os.add_dll_directory(str(sklearn_libs))
    except Exception:
        pass

import numpy as np

from app.core.config import get_settings
from app.core.errors import ServiceUnavailableException
from app.models.enums import ReadinessBand
from app.services.borrow_features import FEATURE_COLUMNS, FEATURE_VERSION

logger = logging.getLogger("app.services.borrow_model")

MODEL_FORMAT_VERSION = 1
RULES_MODEL_VERSION = "rules-v1.0.0"

FORBIDDEN_PROTECTED_ATTRIBUTES = frozenset(
    {
        "age",
        "gender",
        "sex",
        "education",
        "religion",
        "caste",
        "marital_status",
        "pin_code",
        "pincode",
        "zip_code",
        "name",
        "email",
        "phone",
    }
)

_FEATURE_LABELS = {
    "monthly_inflow_avg": "Average monthly income",
    "income_volatility_cov": "Income volatility",
    "income_sources_count": "Number of income sources",
    "debt_to_income_ratio": "Debt-to-income ratio",
    "expense_to_income_ratio": "Expense-to-income ratio",
    "fixed_expense_ratio": "Fixed-expense ratio",
    "savings_rate_pct": "Savings rate",
    "buffer_runway_months": "Savings runway",
    "min_balance_ratio": "Minimum-balance ratio",
    "negative_balance_events": "Negative-balance events",
}


def assert_no_protected_attributes() -> None:
    """Guardrail ensuring FEATURE_COLUMNS never includes protected attributes or obvious proxies."""
    overlap = FORBIDDEN_PROTECTED_ATTRIBUTES.intersection({c.lower() for c in FEATURE_COLUMNS})
    if overlap:
        raise RuntimeError(f"Protected attributes cannot appear in borrow features: {sorted(overlap)}")


def evaluate_rules_readiness(features: dict[str, Any]) -> dict[str, Any]:
    """Transparent rules-based indicative readiness scoring with documented thresholds."""
    assert_no_protected_attributes()

    dti = float(features.get("debt_to_income_ratio") or 0.0)
    savings_rate = float(features.get("savings_rate_pct") or 0.0)
    volatility = float(features.get("income_volatility_cov") or 0.0)
    fixed_ratio = float(features.get("fixed_expense_ratio") or 0.0)
    runway = float(features.get("buffer_runway_months") or 0.0)
    months_history = int(features.get("months_of_history") or 0)

    points = 0.0
    factors: list[dict[str, Any]] = []

    # 1. EMI-to-income (0-30 pts)
    if dti <= 0.15:
        points += 30
        factors.append(
            {
                "feature": "debt_to_income_ratio",
                "label": _FEATURE_LABELS["debt_to_income_ratio"],
                "value": round(dti, 4),
                "impact": -0.30,
                "direction": "positive",
                "description": "EMI obligations are 15% or less of monthly income.",
            }
        )
    elif dti <= 0.35:
        points += 20
        factors.append(
            {
                "feature": "debt_to_income_ratio",
                "label": _FEATURE_LABELS["debt_to_income_ratio"],
                "value": round(dti, 4),
                "impact": -0.15,
                "direction": "positive",
                "description": "EMI obligations are within the moderate 15-35% range.",
            }
        )
    elif dti <= 0.50:
        points += 10
        factors.append(
            {
                "feature": "debt_to_income_ratio",
                "label": _FEATURE_LABELS["debt_to_income_ratio"],
                "value": round(dti, 4),
                "impact": 0.15,
                "direction": "negative",
                "description": "EMI obligations take 35-50% of income; reducing debt improves readiness.",
            }
        )
    else:
        factors.append(
            {
                "feature": "debt_to_income_ratio",
                "label": _FEATURE_LABELS["debt_to_income_ratio"],
                "value": round(dti, 4),
                "impact": 0.35,
                "direction": "negative",
                "description": "EMI obligations exceed 50% of monthly income.",
            }
        )

    # 2. Savings rate (0-25 pts)
    if savings_rate >= 20.0:
        points += 25
        factors.append(
            {
                "feature": "savings_rate_pct",
                "label": _FEATURE_LABELS["savings_rate_pct"],
                "value": round(savings_rate, 2),
                "impact": -0.25,
                "direction": "positive",
                "description": "Monthly savings rate is 20% or higher.",
            }
        )
    elif savings_rate >= 10.0:
        points += 16
        factors.append(
            {
                "feature": "savings_rate_pct",
                "label": _FEATURE_LABELS["savings_rate_pct"],
                "value": round(savings_rate, 2),
                "impact": -0.10,
                "direction": "positive",
                "description": "Monthly savings rate is in the steady 10-20% range.",
            }
        )
    elif savings_rate >= 0.0:
        points += 8
        factors.append(
            {
                "feature": "savings_rate_pct",
                "label": _FEATURE_LABELS["savings_rate_pct"],
                "value": round(savings_rate, 2),
                "impact": 0.12,
                "direction": "negative",
                "description": "Savings rate is under 10%; building monthly surplus helps readiness.",
            }
        )
    else:
        factors.append(
            {
                "feature": "savings_rate_pct",
                "label": _FEATURE_LABELS["savings_rate_pct"],
                "value": round(savings_rate, 2),
                "impact": 0.30,
                "direction": "negative",
                "description": "Outflows exceed inflows (negative savings rate).",
            }
        )

    # 3. Income stability (0-15 pts)
    if volatility <= 0.20:
        points += 15
        factors.append(
            {
                "feature": "income_volatility_cov",
                "label": _FEATURE_LABELS["income_volatility_cov"],
                "value": round(volatility, 4),
                "impact": -0.15,
                "direction": "positive",
                "description": "Monthly income inflows are stable.",
            }
        )
    elif volatility <= 0.45:
        points += 9
        factors.append(
            {
                "feature": "income_volatility_cov",
                "label": _FEATURE_LABELS["income_volatility_cov"],
                "value": round(volatility, 4),
                "impact": 0.08,
                "direction": "negative",
                "description": "Monthly income has moderate variation.",
            }
        )
    else:
        points += 2
        factors.append(
            {
                "feature": "income_volatility_cov",
                "label": _FEATURE_LABELS["income_volatility_cov"],
                "value": round(volatility, 4),
                "impact": 0.20,
                "direction": "negative",
                "description": "Income fluctuates significantly across months.",
            }
        )

    # 4. Recurring / fixed burden (0-15 pts)
    if fixed_ratio <= 0.35:
        points += 15
        factors.append(
            {
                "feature": "fixed_expense_ratio",
                "label": _FEATURE_LABELS["fixed_expense_ratio"],
                "value": round(fixed_ratio, 4),
                "impact": -0.15,
                "direction": "positive",
                "description": "Fixed commitments are 35% or less of income.",
            }
        )
    elif fixed_ratio <= 0.55:
        points += 8
        factors.append(
            {
                "feature": "fixed_expense_ratio",
                "label": _FEATURE_LABELS["fixed_expense_ratio"],
                "value": round(fixed_ratio, 4),
                "impact": 0.08,
                "direction": "negative",
                "description": "Fixed commitments consume 35-55% of income.",
            }
        )
    else:
        factors.append(
            {
                "feature": "fixed_expense_ratio",
                "label": _FEATURE_LABELS["fixed_expense_ratio"],
                "value": round(fixed_ratio, 4),
                "impact": 0.22,
                "direction": "negative",
                "description": "Fixed recurring commitments exceed 55% of income.",
            }
        )

    # 5. Buffer runway & history length (0-15 pts)
    if runway >= 3.0 and months_history >= 3:
        points += 15
        factors.append(
            {
                "feature": "buffer_runway_months",
                "label": _FEATURE_LABELS["buffer_runway_months"],
                "value": round(runway, 2),
                "impact": -0.15,
                "direction": "positive",
                "description": "Emergency buffer covers 3+ months with sufficient history.",
            }
        )
    elif runway >= 1.0 or months_history >= 2:
        points += 8
        factors.append(
            {
                "feature": "buffer_runway_months",
                "label": _FEATURE_LABELS["buffer_runway_months"],
                "value": round(runway, 2),
                "impact": 0.10,
                "direction": "negative",
                "description": "Increasing liquid buffer toward 3+ months strengthens readiness.",
            }
        )
    else:
        factors.append(
            {
                "feature": "buffer_runway_months",
                "label": _FEATURE_LABELS["buffer_runway_months"],
                "value": round(runway, 2),
                "impact": 0.22,
                "direction": "negative",
                "description": "Limited liquid runway and short transaction history.",
            }
        )

    if points >= 80:
        band = ReadinessBand.STRONG
    elif points >= 60:
        band = ReadinessBand.GOOD
    elif points >= 40:
        band = ReadinessBand.FAIR
    else:
        band = ReadinessBand.LOW

    indicative_prob = round(max(0.05, min(0.85, (100.0 - points) / 115.0)), 4)
    positive_factors = sorted(
        (f for f in factors if f["direction"] == "positive"),
        key=lambda f: abs(f["impact"]),
        reverse=True,
    )[:3]
    negative_factors = sorted(
        (f for f in factors if f["direction"] == "negative"),
        key=lambda f: abs(f["impact"]),
        reverse=True,
    )[:3]

    return {
        "mode": "rules",
        "model_version": RULES_MODEL_VERSION,
        "feature_version": features.get("feature_version") or FEATURE_VERSION,
        "default_probability": indicative_prob,
        "readiness_band": band,
        "top_factors": positive_factors + negative_factors,
        "positive_factors": positive_factors,
        "negative_factors": negative_factors,
    }


@lru_cache(maxsize=2)
def _load_model(model_dir: str) -> tuple[Any, dict[str, Any], Any]:
    directory = Path(model_dir).expanduser().resolve()
    model_path = directory / "model.txt"
    metadata_path = directory / "metadata.json"
    if not model_path.is_file() or not metadata_path.is_file():
        raise ServiceUnavailableException(
            "The borrow assessment model is not configured. Train a model on approved, "
            "cash-flow-labeled data and set PFA_BORROW_MODEL_PATH."
        )

    try:
        metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise ServiceUnavailableException(f"Unable to read borrow model metadata from {metadata_path}") from exc

    format_version = metadata.get("model_format_version") or metadata.get("artifact_format_version")
    if format_version != MODEL_FORMAT_VERSION:
        raise ServiceUnavailableException("The configured borrow model artifact format is unsupported.")
    if metadata.get("feature_version") != FEATURE_VERSION:
        raise ServiceUnavailableException(
            f"Borrow model feature version {metadata.get('feature_version')!r} "
            f"does not match API feature version {FEATURE_VERSION!r}."
        )
    if metadata.get("feature_columns") != list(FEATURE_COLUMNS):
        raise ServiceUnavailableException("Borrow model feature columns do not match the API feature contract.")

    expected_hash = metadata.get("model_sha256")
    actual_hash = hashlib.sha256(model_path.read_bytes()).hexdigest()
    if not expected_hash or not hmac.compare_digest(expected_hash, actual_hash):
        raise ServiceUnavailableException("Borrow model artifact checksum validation failed.")

    try:
        import lightgbm as lgb
    except (ImportError, OSError) as exc:
        raise ServiceUnavailableException(
            "The LightGBM runtime is unavailable. Install the API's declared dependencies."
        ) from exc

    booster = lgb.Booster(model_file=str(model_path))
    if booster.num_feature() != len(FEATURE_COLUMNS):
        raise RuntimeError("Loaded LightGBM feature count does not match the API feature contract.")
    try:
        f_names = booster.feature_name()
        if f_names and f_names != list(FEATURE_COLUMNS):
            if not all(name.startswith("Column_") for name in f_names):
                raise RuntimeError("Loaded LightGBM feature names do not match the API feature contract.")
    except (OSError, RuntimeError) as exc:
        if isinstance(exc, RuntimeError) and "contract" in str(exc):
            raise

    try:
        import shap
    except ImportError as exc:
        raise ServiceUnavailableException(
            "SHAP is required to explain borrow assessments. Install the API's declared dependencies."
        ) from exc

    return booster, metadata, shap.TreeExplainer(booster)


def _is_fairness_gate_passed(model_dir: str | Path | None) -> bool:
    settings = get_settings()
    gate_path = (
        Path(settings.borrow_fairness_gate_path)
        if settings.borrow_fairness_gate_path
        else (Path(model_dir) / "fairness_gate.json" if model_dir else None)
    )
    if not gate_path or not gate_path.is_file():
        return False
    try:
        payload = json.loads(gate_path.read_text(encoding="utf-8"))
        return bool(payload.get("passed") is True)
    except (OSError, json.JSONDecodeError):
        return False


def _sigmoid(value: float) -> float:
    if value >= 0:
        return 1.0 / (1.0 + math.exp(-min(value, 709.0)))
    exp_value = math.exp(max(value, -709.0))
    return exp_value / (1.0 + exp_value)


def _explanation_values(explanation: Any) -> np.ndarray:
    if isinstance(explanation, list):
        explanation = explanation[-1]
    values = np.asarray(explanation)
    if values.ndim == 3:
        values = values[0, :, -1]
    elif values.ndim == 2:
        values = values[0]
    if values.ndim != 1 or len(values) != len(FEATURE_COLUMNS):
        raise RuntimeError("SHAP returned an explanation with an unexpected shape.")
    return values.astype(float)


def _factor(feature: str, value: Any, impact: float) -> dict[str, Any]:
    reduces_risk = impact < 0
    return {
        "feature": feature,
        "label": _FEATURE_LABELS[feature],
        "value": float(value) if value is not None else None,
        "impact": round(impact, 6),
        "direction": "positive" if reduces_risk else "negative",
        "description": (
            f"{_FEATURE_LABELS[feature]} contributes toward lower model-estimated risk."
            if reduces_risk
            else f"{_FEATURE_LABELS[feature]} contributes toward higher model-estimated risk."
        ),
    }


def _run_model_inference(features: dict[str, Any], model_dir: str | Path) -> dict[str, Any]:
    booster, metadata, explainer = _load_model(str(Path(model_dir).expanduser().resolve()))
    if features.get("feature_version") != FEATURE_VERSION:
        raise RuntimeError("Extracted borrow features do not match the supported feature version.")

    row_values = []
    for column in FEATURE_COLUMNS:
        value = features.get(column)
        if value is None:
            row_values.append(np.nan)
            continue
        numeric_value = float(value)
        if not math.isfinite(numeric_value):
            raise ValueError(f"Borrow feature {column!r} must be finite or None.")
        row_values.append(numeric_value)

    row = np.asarray([row_values], dtype=float)
    raw_score = float(booster.predict(row, raw_score=True)[0])
    calibration = metadata["calibration"]
    calibrated_logit = float(calibration["slope"]) * raw_score + float(calibration["intercept"])
    default_probability = _sigmoid(calibrated_logit)

    shap_values = _explanation_values(explainer.shap_values(row))
    factors = [
        _factor(column, features.get(column), float(impact))
        for column, impact in zip(FEATURE_COLUMNS, shap_values, strict=True)
    ]
    positive_factors = sorted(
        (factor for factor in factors if factor["impact"] < 0),
        key=lambda factor: abs(factor["impact"]),
        reverse=True,
    )[:3]
    negative_factors = sorted(
        (factor for factor in factors if factor["impact"] > 0),
        key=lambda factor: abs(factor["impact"]),
        reverse=True,
    )[:3]

    if default_probability <= 0.12:
        readiness_band = ReadinessBand.STRONG
    elif default_probability <= 0.25:
        readiness_band = ReadinessBand.GOOD
    elif default_probability <= 0.45:
        readiness_band = ReadinessBand.FAIR
    else:
        readiness_band = ReadinessBand.LOW

    return {
        "mode": "model",
        "model_version": metadata["model_version"],
        "feature_version": metadata["feature_version"],
        "default_probability": round(default_probability, 4),
        "readiness_band": readiness_band,
        "top_factors": positive_factors + negative_factors,
        "positive_factors": positive_factors,
        "negative_factors": negative_factors,
    }


def evaluate_borrow_readiness(
    features: dict[str, Any],
    model_dir: str | Path | None = None,
    *,
    strict_model: bool = False,
) -> dict[str, Any]:
    """Evaluate indicative borrow readiness. Defaults to transparent rules; optional model runs in shadow unless fairness gate passes."""
    if strict_model or model_dir is not None:
        if not model_dir:
            raise ServiceUnavailableException("No model_dir provided for strict model evaluation.")
        return _run_model_inference(features, model_dir)

    rules_result = evaluate_rules_readiness(features)
    settings = get_settings()
    if not settings.borrow_model_enabled:
        return rules_result

    configured_path = model_dir if model_dir is not None else settings.borrow_model_path
    if not configured_path:
        logger.warning("PFA_BORROW_MODEL_ENABLED=true but PFA_BORROW_MODEL_PATH is unset; falling back to rules.")
        return rules_result

    try:
        model_result = _run_model_inference(features, configured_path)
    except Exception as exc:
        logger.warning("Borrow model unavailable (%s); falling back to rules.", type(exc).__name__)
        return rules_result

    if _is_fairness_gate_passed(configured_path):
        return model_result

    logger.info(
        "Borrow shadow comparison: rules_band=%s shadow_band=%s delta_prob=%.4f",
        rules_result["readiness_band"].value,
        model_result["readiness_band"].value,
        model_result["default_probability"] - rules_result["default_probability"],
    )
    rules_result["mode"] = "model_shadow"
    return rules_result


def get_borrow_model_status() -> dict[str, Any]:
    """Report Borrow model loading, verification, and serving mode for /ready."""
    settings = get_settings()
    status: dict[str, Any] = {
        "model_enabled": settings.borrow_model_enabled,
        "rules_version": RULES_MODEL_VERSION,
        "feature_version": FEATURE_VERSION,
        "mode": "rules",
        "artifact_status": "disabled",
        "fairness_gate_passed": False,
    }
    if not settings.borrow_model_enabled:
        return status

    configured_path = settings.borrow_model_path
    if not configured_path:
        status["artifact_status"] = "missing_path_fallback_rules"
        return status

    try:
        _load_model(str(Path(configured_path).expanduser().resolve()))
        gate_passed = _is_fairness_gate_passed(configured_path)
        status["artifact_status"] = "verified"
        status["fairness_gate_passed"] = gate_passed
        status["mode"] = "model" if gate_passed else "model_shadow"
    except Exception as exc:
        status["artifact_status"] = f"fallback_rules:{type(exc).__name__}"
        status["mode"] = "rules"
    return status


def clear_model_cache() -> None:
    """Clear cached model bundles after an explicitly managed model deployment."""
    _load_model.cache_clear()
