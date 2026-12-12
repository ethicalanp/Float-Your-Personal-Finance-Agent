"""Verify retrieval.top_k parameter directly affects stage_retrieval_eval metrics."""

from __future__ import annotations

import json
from pathlib import Path

from app.ai.rag.embedder.fake import FakeEmbedder
from scripts.mlops_pipeline import stage_retrieval_eval


def test_retrieval_top_k_reaches_eval(tmp_path: Path, monkeypatch: object) -> None:
    monkeypatch.setenv("PFA_MLFLOW_DISABLED", "true")  # type: ignore[attr-defined]

    embedder = FakeEmbedder(dimension=768)
    chunks = [
        {
            "chunk_index": 0,
            "doc_id": "doc-distractor",
            "heading_path": "General",
            "text": "upi fraud helpline 1930 cybercrime portal report",
            "language": "en",
        },
        {
            "chunk_index": 1,
            "doc_id": "doc-target",
            "heading_path": "Target",
            "text": "upi fraud helpline",
            "language": "en",
        },
        {
            "chunk_index": 2,
            "doc_id": "doc-other",
            "heading_path": "Other",
            "text": "budgeting savings rule",
            "language": "en",
        },
    ]
    vecs = embedder.embed_passages([c["text"] for c in chunks])
    emb_rows = [{**c, "embedding": v} for c, v in zip(chunks, vecs, strict=True)]

    art_dir = tmp_path / "evals" / "artifacts"
    art_dir.mkdir(parents=True, exist_ok=True)
    (art_dir / "kb_embeddings.json").write_text(json.dumps(emb_rows), encoding="utf-8")

    ds_dir = tmp_path / "data" / "evals" / "datasets"
    ds_dir.mkdir(parents=True, exist_ok=True)
    (ds_dir / "rag_dev.jsonl").write_text(
        json.dumps(
            {
                "id": "q-1",
                "question": "upi fraud helpline 1930 cybercrime portal report",
                "language": "en",
                "type": "answerable",
                "expected_document_ids": ["doc-target"],
            }
        )
        + "\n",
        encoding="utf-8",
    )

    base_params = {
        "embed": {"fake_dim": 768, "model": "intfloat/multilingual-e5-base"},
        "chunking": {"target_tokens": 500, "overlap_tokens": 60},
        "retrieval": {
            "top_k": 1,
            "rrf_k": 60,
            "ml_query_normalize": False,
            "abstention_threshold": 0.01,
            "abstention_thresholds": {"en": 0.01},
            "eval_split": "dev",
        },
    }

    stage_retrieval_eval(tmp_path, base_params)
    m_k1 = json.loads((tmp_path / "evals" / "metrics" / "retrieval_metrics.json").read_text(encoding="utf-8"))

    params_k3 = json.loads(json.dumps(base_params))
    params_k3["retrieval"]["top_k"] = 3
    stage_retrieval_eval(tmp_path, params_k3)
    m_k3 = json.loads((tmp_path / "evals" / "metrics" / "retrieval_metrics.json").read_text(encoding="utf-8"))

    assert m_k1["recall_at_k"] == 0.0
    assert m_k3["recall_at_k"] == 1.0
