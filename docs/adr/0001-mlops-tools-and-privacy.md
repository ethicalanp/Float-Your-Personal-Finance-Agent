# ADR 0001: MLOps Tool Roles and DPDP Privacy Guardrails

## Status
Accepted (2026-12-02)

## Context
Float requires reproducible RAG/scam/tool-selection evaluations, experiment tracking for shadow ML models (Borrow), and LLM trace/prompt evaluation without ever leaking real user PII or financial data into Git, MLflow, or external tracing SaaS.

## Decision
1. **One tool per job, linked by `eval/runs/*.json`:**
   - **DVC** versions datasets, KB chunks, embeddings, pipeline stages (`dvc.yaml`), and params (`params.yaml`).
   - **MLflow** tracks aggregate metrics, params, git SHAs, DVC hashes, artifacts, and the Borrow shadow Model Registry (gated by `fairness_gate.json`; `PFA_BORROW_MODEL_ENABLED=false` remains default). Tracking is optional and degrades cleanly if `mlflow` is absent.
   - **LangSmith** (`langsmith` SDK `@traceable`, without LangChain) handles dev/eval LLM traces, held-out dataset evaluators, and prompt comparisons.
2. **Hard Privacy & DPDP Controls:**
   - **Zero real user data** in DVC, MLflow, `eval/runs/*.json`, or LangSmith dev/eval runs.
   - `LANGSMITH_TRACING` defaults to `false`; API key lives only in local `.env`.
   - `should_emit_langsmith_trace()` **hard-blocks production** (`PFA_APP_ENV=production`) unless `PFA_LANGSMITH_ALLOW_PROD=true` AND a valid `PFA_LANGSMITH_SAMPLE_RATE` (`(0, 1]`) are explicitly set.
   - **DPDP Cross-Border Note:** Before enabling sampled production tracing in LangSmith (US/EU SaaS), legal/DPDP review must verify data-residency/DPA terms, enforce `hide_inputs=True`, and run `mask_pii()` on all payloads before egress.

## Consequences
- CI runs `scripts/ci_regression_eval.py` offline with zero external keys, MLflow, or LangSmith.
- Every DVC eval stage records its `git_sha`, `dvc_hashes`, and `mlflow_run_id` into `eval/runs/<stage>_latest.json`.
