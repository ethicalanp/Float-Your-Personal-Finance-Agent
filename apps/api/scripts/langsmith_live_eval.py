"""Live LangSmith dataset upload and 2-version experiment comparison (dev only, never PII)."""

from __future__ import annotations

import json
import os
from typing import Any

from langsmith import Client, evaluate

from app.ai.gateway.config import _read_env_file_key
from app.mlops.run_record import resolve_repo_root
from app.mlops.tracing import (
    eval_abstention_correctness,
    eval_groundedness,
    eval_language_match,
    eval_tool_choice,
    should_emit_langsmith_trace,
)
from scripts.mlops_pipeline import _normalize_query, _tokenize, stage_build_kb_chunks, stage_embed


def _build_predictor(
    emb_rows: list[dict[str, Any]],
    *,
    top_k: int,
    ml_norm: bool,
    thresh_en: float,
    thresh_ml: float,
) -> Any:
    chunk_tokens = [_tokenize(f"{r.get('heading_path', '')} {r['text']}") for r in emb_rows]

    def _predict(inputs: dict[str, Any]) -> dict[str, Any]:
        q_raw = str(inputs.get("question", ""))
        lang = str(inputs.get("language", "en"))
        q_norm = _normalize_query(q_raw, lang, ml_norm)
        q_tok = _tokenize(q_norm)
        thresh = thresh_en if lang == "en" else thresh_ml

        scored = sorted(
            ((len(q_tok & ct) / max(1, len(q_tok)), idx) for idx, ct in enumerate(chunk_tokens)),
            reverse=True,
        )[:top_k]
        max_score = scored[0][0] if scored else 0.0
        abstained = max_score < thresh
        cited = [] if abstained else [str(emb_rows[idx].get("doc_id", "")) for _, idx in scored]
        tool = "none" if abstained else "search_knowledge_base"
        return {
            "status": "insufficient_evidence" if abstained else "success",
            "cited_ids": cited,
            "tool": tool,
            "language": lang,
        }

    return _predict


def main() -> int:
    root = resolve_repo_root()
    api_key = os.environ.get("LANGSMITH_API_KEY") or _read_env_file_key("LANGSMITH_API_KEY")
    if not api_key:
        print("LANGSMITH_API_KEY missing; skipping live LangSmith evaluation.")
        return 0
    os.environ["LANGSMITH_API_KEY"] = api_key

    # Verify production guard stays closed even when key is present
    old_env = os.environ.get("PFA_APP_ENV")
    old_trace = os.environ.get("LANGSMITH_TRACING")
    os.environ["PFA_APP_ENV"] = "production"
    os.environ["LANGSMITH_TRACING"] = "true"
    assert should_emit_langsmith_trace() is False, "Production guard failed!"
    os.environ["LANGSMITH_TRACING"] = "false"
    assert should_emit_langsmith_trace() is False, "Default off guard failed!"
    if old_env is not None:
        os.environ["PFA_APP_ENV"] = old_env
    else:
        os.environ.pop("PFA_APP_ENV", None)
    if old_trace is not None:
        os.environ["LANGSMITH_TRACING"] = old_trace
    else:
        os.environ.pop("LANGSMITH_TRACING", None)

    # Ensure KB chunks exist
    import yaml

    params = yaml.safe_load((root / "params.yaml").read_text(encoding="utf-8"))
    stage_build_kb_chunks(root, params)
    stage_embed(root, params)
    emb_rows = json.loads((root / "evals" / "artifacts" / "kb_embeddings.json").read_text(encoding="utf-8"))

    dev_path = root / "data" / "evals" / "datasets" / "rag_dev.jsonl"
    dev_items = [json.loads(line) for line in dev_path.read_text(encoding="utf-8").splitlines() if line.strip()]

    client = Client(api_key=api_key)
    dataset_name = "float-rag-dev-v1"
    existing = list(client.list_datasets(dataset_name=dataset_name))
    if existing:
        dataset = existing[0]
    else:
        dataset = client.create_dataset(
            dataset_name=dataset_name,
            description="Synthetic dev RAG evaluation set (EN/ML/Manglish, zero PII)",
        )
        client.create_examples(
            inputs=[{"question": it["question"], "language": it["language"]} for it in dev_items],
            outputs=[
                {
                    "expected_evidence_ids": it.get("expected_document_ids", []),
                    "expected_abstain": it.get("type") in ("insufficient_evidence", "refusal_expected"),
                    "expected_tool": "none"
                    if it.get("type") in ("insufficient_evidence", "refusal_expected")
                    else "search_knowledge_base",
                    "expected_language": it["language"],
                }
                for it in dev_items
            ],
            dataset_id=dataset.id,
        )

    def _ev_grounded(run: Any, example: Any) -> dict[str, Any]:
        return eval_groundedness(run.outputs or {}, example.outputs or {})

    def _ev_abstain(run: Any, example: Any) -> dict[str, Any]:
        return eval_abstention_correctness(run.outputs or {}, example.outputs or {})

    def _ev_tool(run: Any, example: Any) -> dict[str, Any]:
        return eval_tool_choice(run.outputs or {}, example.outputs or {})

    def _ev_lang(run: Any, example: Any) -> dict[str, Any]:
        return eval_language_match(run.outputs or {}, example.outputs or {})

    res_v1 = evaluate(
        _build_predictor(emb_rows, top_k=5, ml_norm=False, thresh_en=0.12, thresh_ml=0.08),
        data=dataset_name,
        evaluators=[_ev_grounded, _ev_abstain, _ev_tool, _ev_lang],
        experiment_prefix="float-rag-v1-baseline",
        client=client,
    )
    res_v2 = evaluate(
        _build_predictor(emb_rows, top_k=8, ml_norm=True, thresh_en=0.12, thresh_ml=0.04),
        data=dataset_name,
        evaluators=[_ev_grounded, _ev_abstain, _ev_tool, _ev_lang],
        experiment_prefix="float-rag-v2-mlnorm",
        client=client,
    )

    out = {
        "dataset": dataset_name,
        "examples_count": len(dev_items),
        "production_guard_verified": True,
        "experiment_v1": getattr(res_v1, "experiment_name", "float-rag-v1-baseline"),
        "experiment_v2": getattr(res_v2, "experiment_name", "float-rag-v2-mlnorm"),
    }
    out_path = root / "evals" / "metrics" / "langsmith_experiments.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(out, indent=2), encoding="utf-8")
    print(json.dumps(out, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
