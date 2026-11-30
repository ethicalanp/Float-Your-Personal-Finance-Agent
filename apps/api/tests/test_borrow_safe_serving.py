import hashlib
import json
import time
from pathlib import Path

from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.models.enums import ReadinessBand
from app.services.borrow_features import FEATURE_COLUMNS, FEATURE_VERSION
from app.services.borrow_model import (
    FORBIDDEN_PROTECTED_ATTRIBUTES,
    RULES_MODEL_VERSION,
    assert_no_protected_attributes,
    clear_model_cache,
    evaluate_borrow_readiness,
    evaluate_rules_readiness,
    get_borrow_model_status,
)


def _sample_features(**overrides: float | int) -> dict[str, float | int | str]:
    base: dict[str, float | int | str] = {
        "feature_version": FEATURE_VERSION,
        "monthly_inflow_avg": 80000.0,
        "income_volatility_cov": 0.10,
        "income_sources_count": 1,
        "debt_to_income_ratio": 0.10,
        "expense_to_income_ratio": 0.50,
        "fixed_expense_ratio": 0.25,
        "savings_rate_pct": 25.0,
        "buffer_runway_months": 4.5,
        "months_of_history": 6,
        "min_balance_ratio": 0.20,
        "negative_balance_events": 0,
    }
    base.update(overrides)
    return base


def test_borrow_features_exclude_protected_attributes_and_proxies() -> None:
    assert_no_protected_attributes()
    lower_cols = {c.lower() for c in FEATURE_COLUMNS}
    assert FORBIDDEN_PROTECTED_ATTRIBUTES.isdisjoint(lower_cols)
    for forbidden in ("age", "gender", "education", "religion", "caste"):
        assert forbidden not in lower_cols


def test_rules_readiness_golden_cases() -> None:
    strong = evaluate_rules_readiness(_sample_features())
    assert strong["mode"] == "rules"
    assert strong["model_version"] == RULES_MODEL_VERSION
    assert strong["readiness_band"] == ReadinessBand.STRONG

    good = evaluate_rules_readiness(
        _sample_features(debt_to_income_ratio=0.30, savings_rate_pct=12.0, buffer_runway_months=1.5)
    )
    assert good["readiness_band"] == ReadinessBand.GOOD

    fair = evaluate_rules_readiness(
        _sample_features(
            debt_to_income_ratio=0.45,
            savings_rate_pct=5.0,
            income_volatility_cov=0.35,
            fixed_expense_ratio=0.48,
            buffer_runway_months=1.2,
        )
    )
    assert fair["readiness_band"] == ReadinessBand.FAIR

    low = evaluate_rules_readiness(
        _sample_features(
            debt_to_income_ratio=0.65,
            savings_rate_pct=-5.0,
            income_volatility_cov=0.70,
            fixed_expense_ratio=0.75,
            buffer_runway_months=0.2,
            months_of_history=1,
        )
    )
    assert low["readiness_band"] == ReadinessBand.LOW


def test_missing_hash_and_version_mismatch_fall_back_to_rules(tmp_path: Path, monkeypatch) -> None:
    clear_model_cache()
    settings = get_settings()
    monkeypatch.setattr(settings, "borrow_model_enabled", True)

    # 1. Missing artifact
    monkeypatch.setattr(settings, "borrow_model_path", str(tmp_path / "missing"))
    res_missing = evaluate_borrow_readiness(_sample_features())
    assert res_missing["mode"] == "rules"
    assert get_borrow_model_status()["artifact_status"].startswith("fallback_rules:")

    # 2. Hash mismatch
    bad_hash_dir = tmp_path / "bad_hash"
    bad_hash_dir.mkdir()
    (bad_hash_dir / "model.txt").write_text("not-a-model", encoding="utf-8")
    (bad_hash_dir / "metadata.json").write_text(
        json.dumps(
            {
                "model_format_version": 1,
                "feature_version": FEATURE_VERSION,
                "feature_columns": list(FEATURE_COLUMNS),
                "model_sha256": "0" * 64,
            }
        ),
        encoding="utf-8",
    )
    clear_model_cache()
    monkeypatch.setattr(settings, "borrow_model_path", str(bad_hash_dir))
    res_hash = evaluate_borrow_readiness(_sample_features())
    assert res_hash["mode"] == "rules"
    assert "ServiceUnavailableException" in get_borrow_model_status()["artifact_status"]

    # 3. Feature version mismatch
    bad_ver_dir = tmp_path / "bad_ver"
    bad_ver_dir.mkdir()
    model_bytes = b"dummy"
    (bad_ver_dir / "model.txt").write_bytes(model_bytes)
    (bad_ver_dir / "metadata.json").write_text(
        json.dumps(
            {
                "model_format_version": 1,
                "feature_version": "v0.0.0",
                "feature_columns": list(FEATURE_COLUMNS),
                "model_sha256": hashlib.sha256(model_bytes).hexdigest(),
            }
        ),
        encoding="utf-8",
    )
    clear_model_cache()
    monkeypatch.setattr(settings, "borrow_model_path", str(bad_ver_dir))
    res_ver = evaluate_borrow_readiness(_sample_features())
    assert res_ver["mode"] == "rules"
    clear_model_cache()


def test_shadow_mode_does_not_alter_rules_output(tmp_path: Path, monkeypatch) -> None:
    clear_model_cache()
    settings = get_settings()
    features = _sample_features()
    baseline = evaluate_rules_readiness(features)

    monkeypatch.setattr(settings, "borrow_model_enabled", True)
    monkeypatch.setattr(settings, "borrow_model_path", str(tmp_path))
    monkeypatch.setattr(settings, "borrow_fairness_gate_path", None)
    monkeypatch.setattr(
        "app.services.borrow_model._run_model_inference",
        lambda _f, _p: {
            "mode": "model",
            "model_version": "lgb-test",
            "feature_version": FEATURE_VERSION,
            "default_probability": 0.91,
            "readiness_band": ReadinessBand.LOW,
            "top_factors": [],
            "positive_factors": [],
            "negative_factors": [],
        },
    )

    shadow = evaluate_borrow_readiness(features)
    assert shadow["mode"] == "model_shadow"
    assert shadow["readiness_band"] == baseline["readiness_band"]
    assert shadow["default_probability"] == baseline["default_probability"]


def test_rules_latency_budget_and_ready_endpoint(client: TestClient) -> None:
    t0 = time.perf_counter()
    for _ in range(20):
        evaluate_rules_readiness(_sample_features())
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    assert elapsed_ms < 200.0

    resp = client.get("/ready")
    assert resp.status_code in (200, 503)
    body = resp.json()
    assert "borrow_model" in body["checks"]
    assert body["checks"]["borrow_model"]["mode"] == "rules"
