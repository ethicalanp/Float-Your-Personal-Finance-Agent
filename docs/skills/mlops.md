# MLOps Skill (DVC + MLflow + LangSmith)

Float separates MLOps into three focused tools linked by `eval/runs/<stage>_latest.json`:
- **DVC** (`dvc.yaml`, `params.yaml`): data & pipeline versions, reproducible metrics/plots.
- **MLflow** (`app/mlops/tracking.py`, `scripts/start_mlflow.cmd`): experiment tracking (SQLite `mlflow.db` + `./mlruns`) and Borrow shadow Model Registry (`approved_for_shadow` requires `fairness_gate.json` pass; `PFA_BORROW_MODEL_ENABLED` stays `false` in production).
- **LangSmith** (`app/mlops/tracing.py`): SDK `@traceable` (no LangChain), off by default (`LANGSMITH_TRACING=false`), blocked in production by default, PII-masked with `hide_inputs=True`.

## Local DVC Remote & Commands
```bash
# Configure local-folder remote outside repo (gitignored in .dvc/config.local)
python -m dvc remote add -d --local local_storage D:\float-dvc-remote
# Reproduce full pipeline
python -m dvc repro
# Run parameter experiment without editing git history
python -m dvc exp run -S retrieval.top_k=8
# Push/pull data & artifacts
python -m dvc push
python -m dvc pull
```
To swap to S3/object storage later, update `.dvc/config.local` with one line: `python -m dvc remote add -d --local s3_storage s3://your-bucket/float-dvc`.

## Windows Python Rule
Always run Python, MLOps, and CI tools through the repo venv interpreter (`venv\Scripts\python.exe -m <tool>` — e.g. `ruff`, `mypy`, `alembic`, `pytest`, `pip`, `dvc`, `mlflow`) rather than bare `.exe` launchers.

## Local MLflow UI
```bash
scripts\start_mlflow.cmd   # Windows -> http://127.0.0.1:5000 (sqlite:///mlflow.db)
```

## Common Workflows
1. **Change chunking**: Edit `chunking` in `params.yaml`, run `python -m dvc repro`.
2. **Change embedder**: Edit `embed` in `params.yaml`, run `python -m dvc repro embed retrieval_eval`.
3. **Add KB/eval data**: Place raw data in DVC-tracked folders (`data/knowledge`), `python -m dvc add data/knowledge`, `python -m dvc repro`, commit only `.dvc` + `dvc.lock` + `eval/runs/*.json`.
4. **Train Borrow (shadow)**: Edit `borrow_train` in `params.yaml`, run `python -m dvc repro borrow_train`. Only runs passing `max_fairness_gap` get the `approved_for_shadow=true` registry tag.
5. **Compare prompts in LangSmith**: Set `LANGSMITH_TRACING=true` + `LANGSMITH_API_KEY` in local `.env` (dev/eval only), run held-out evaluators via `app.mlops.tracing.run_heldout_evaluators` and `compare_langsmith_experiments`.

## LangSmith Dev Verification & Privacy Guard
- **How to enable in dev (`.env`, never commit)**:
  ```env
  LANGSMITH_TRACING=true
  LANGSMITH_PROJECT=float-dev
  LANGSMITH_API_KEY=<your-local-dev-key>
  ```
  Run `venv\Scripts\python.exe scripts/langsmith_smoke.py` (prints only `run_id` and `project`).
- **What is traced**: Synthetic/eval Float.ai runs in `development`/`eval`/`test` environments, with `sanitize_trace_payload` masking phones, emails, PAN, Aadhaar, UPI IDs, account numbers, and currency amounts (`₹`/`Rs.`/`INR`).
- **What is NEVER traced**: `production` and `staging` user traffic (`should_emit_langsmith_trace()` returns `False`), raw unmasked PII, and raw inputs when `PFA_LANGSMITH_HIDE_INPUTS=true` (default).
- **LangSmith UI Verification Checklist**:
  - [ ] Project (`float-dev` / `LANGSMITH_PROJECT`) exists in LangSmith.
  - [ ] One smoke trace appears matching the printed `run_id` with expected spans (`float_ai_smoke_turn`).
  - [ ] Zero raw PII (phone numbers, emails, account numbers, amounts) or API keys appear in inputs/outputs.
