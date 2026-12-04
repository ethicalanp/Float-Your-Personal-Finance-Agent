# Model Card: Float Borrow Indicative Readiness (`v1.1.0`)

## Purpose
- Provides **indicative credit readiness** (`strong`, `good`, `fair`, `low`) and actionable cash-flow improvement steps for Indian personal finance users.
- Educational and illustrative only — never a credit score, bureau pull, or loan offer.

## Production Default (`rules-v1.0.0`)
- By default (`PFA_BORROW_MODEL_ENABLED=false`), Float serves a **transparent rules-based** scorecard over 5 cash-flow dimensions:
  1. **EMI-to-income (`debt_to_income_ratio`)**: `<= 0.15` (30 pts), `<= 0.35` (20 pts), `<= 0.50` (10 pts), `> 0.50` (0 pts).
  2. **Savings rate (`savings_rate_pct`)**: `>= 20%` (25 pts), `>= 10%` (16 pts), `>= 0%` (8 pts), `< 0%` (0 pts).
  3. **Income stability (`income_volatility_cov`)**: `<= 0.20` (15 pts), `<= 0.45` (9 pts), `> 0.45` (2 pts).
  4. **Recurring / fixed burden (`fixed_expense_ratio`)**: `<= 0.35` (15 pts), `<= 0.55` (8 pts), `> 0.55` (0 pts).
  5. **Buffer runway & history (`buffer_runway_months`, `months_of_history`)**: `>= 3.0m` & `>= 3m` (15 pts), partial (8 pts), minimal (0 pts).
- Bands: `>= 80` (`strong`), `>= 60` (`good`), `>= 40` (`fair`), `< 40` (`low`).

## Optional LightGBM + TreeSHAP Model (Shadow-Only by Default)
- **Inputs (`FEATURE_COLUMNS`, `v1.1.0`)**: 10 cash-flow-only features (`monthly_inflow_avg`, `income_volatility_cov`, `income_sources_count`, `debt_to_income_ratio`, `expense_to_income_ratio`, `fixed_expense_ratio`, `savings_rate_pct`, `buffer_runway_months`, `min_balance_ratio`, `negative_balance_events`).
- **Protected attributes excluded**: `age`, `gender`, `sex`, `education`, `religion`, `caste`, `marital_status`, `pin_code`, `name`, `email`, `phone` are strictly excluded and enforced by unit tests.
- **Data limits**: Trained on synthetic/proxy cash-flow cohorts (`n=400` in DVC shadow pipeline; Home Credit proxy data is non-Indian). Real Indian bank-statement cohort validation is not yet completed.
- **Fairness & shadow gate (`fairness_gate.json`)**: Latest DVC `borrow_train` run recorded synthetic `fairness_gap = 0.04` (`<= max_fairness_gap 0.10`, `approved_for_shadow = true`), logged to MLflow (`float-borrow-shadow`).
- **Why not enabled in production**: `PFA_BORROW_MODEL_ENABLED` remains `false` and `rules-v1.0.0` remains the production default until real Indian cohort calibration and independent fairness sign-off are completed. When enabled in dev/shadow (`mode="model_shadow"`), predictions are logged non-PII only and never returned as user-facing decisions.

## Limitations & Failure Behavior
- Missing artifact, SHA-256 mismatch, or `feature_version` mismatch falls back deterministically to `rules-v1.0.0` (never returns HTTP 500) and is reported by `GET /ready`.
