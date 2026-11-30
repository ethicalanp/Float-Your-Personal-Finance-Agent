# Runbook: Promoting the Borrow LightGBM Model

## Preconditions (Must All Pass Before Promotion)
1. **DVC & Integrity**: Model artifact (`model.txt`, `metadata.json`) is tracked via DVC, `model_sha256` matches `model.txt`, `model_format_version == 1`, and `feature_version == "v1.1.0"`.
2. **No Protected Attributes**: `assert_no_protected_attributes()` passes (`age`, `gender`, `education`, `religion`, `caste`, and proxies absent).
3. **Shadow Evaluation**: Run with `PFA_BORROW_MODEL_ENABLED=true` and no fairness gate (`mode="model_shadow"`). Inspect shadow logs (`rules_band` vs `shadow_band`, `delta_prob`) over at least 7 days with zero P0 regressions or latency spikes.
4. **Fairness Gate**: Generate audited `fairness_gate.json` containing `{"passed": true, "audited_at": "...", "cohort_metrics": {...}}` and configure `PFA_BORROW_FAIRNESS_GATE_PATH`.
5. **Readiness Check**: Verify `GET /ready` reports `checks.borrow_model.artifact_status == "verified"`, `fairness_gate_passed == true`, and `mode == "model"`.

## Rollback
- Set `PFA_BORROW_MODEL_ENABLED=false` (or remove `fairness_gate.json`) and restart/clear model cache; serving reverts immediately to `rules-v1.0.0`.
