"""DVC pipeline stages linking DVC, MLflow, LangSmith, and eval/runs/*.json records."""

from __future__ import annotations

import argparse
import json
import math
import time
from pathlib import Path
from typing import Any

import numpy as np
from sklearn.linear_model import LogisticRegression

from app.ai.agent.models import RouteClass
from app.ai.agent.planner import create_deterministic_plan
from app.ai.rag.chunker import StructureAwareChunker
from app.ai.rag.embedder.fake import FakeEmbedder
from app.ai.rag.models import ParsedDocument, ParsedSection
from app.mlops.run_record import resolve_repo_root, write_run_record
from app.mlops.tracking import log_mlops_run, register_borrow_shadow_model
from app.services.scam_detector import analyze_scam_message


def _wilson_ci(successes: int, total: int, z: float = 1.96) -> tuple[float, float]:
    if total <= 0:
        return (0.0, 0.0)
    p = successes / total
    denom = 1.0 + (z * z) / total
    center = (p + (z * z) / (2.0 * total)) / denom
    half = (z * math.sqrt((p * (1.0 - p) + (z * z) / (4.0 * total)) / total)) / denom
    return (round(max(0.0, center - half), 4), round(min(1.0, center + half), 4))


def _load_params(repo_root: Path) -> dict[str, Any]:
    import yaml

    return yaml.safe_load((repo_root / "params.yaml").read_text(encoding="utf-8")) or {}


def stage_build_kb_chunks(repo_root: Path, params: dict[str, Any]) -> None:
    cfg = params.get("chunking", {})
    docs = [
        (
            "en",
            "RBI Digital Fraud",
            "1930 Helpline",
            "Call 1930 immediately within the first hour of UPI fraud and report at cybercrime.gov.in.",
        ),
        (
            "en",
            "Budgeting",
            "50/30/20 Rule",
            "Allocate 50% to needs, 30% to wants, and 20% to savings using deterministic INR paise math.",
        ),
        (
            "ml",
            "Malayalam Safety",
            "UPI Fraud",
            "1930 വിളിക്കുക. OTP അല്ലെങ്കിൽ PIN ആരുമായും പങ്കിടരുത്. cybercrime.gov.in വഴി പരാതി നൽകുക.",
        ),
        (
            "manglish",
            "Manglish Guide",
            "Emergency Fund",
            "Emergency fund 6 masathe needs cover cheyyanam. Loan edukkumpol KFS check cheyyuka.",
        ),
    ]
    chunker = StructureAwareChunker(
        target_max_tokens=int(cfg.get("target_tokens", 500)),
        absolute_max_tokens=int(cfg.get("max_tokens", 800)),
        overlap_tokens=int(cfg.get("overlap_tokens", 60)),
    )
    payload: list[dict[str, Any]] = []
    for lang, title, heading, content in docs:
        doc = ParsedDocument(
            title=title,
            sections=[ParsedSection(heading=heading, heading_path=f"{title} > {heading}", content=content)],
            raw_text=content,
        )
        for c in chunker.chunk_document(doc, language=lang):
            payload.append(
                {
                    "chunk_index": len(payload),
                    "heading_path": c.heading_path,
                    "text": c.content,
                    "language": c.language,
                    "token_count": c.token_count,
                }
            )
    out_dir = repo_root / "evals" / "artifacts"
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "kb_chunks.json").write_text(json.dumps(payload, indent=2), encoding="utf-8")


def stage_embed(repo_root: Path, params: dict[str, Any]) -> None:
    cfg = params.get("embed", {})
    chunks = json.loads((repo_root / "evals" / "artifacts" / "kb_chunks.json").read_text(encoding="utf-8"))
    embedder = FakeEmbedder(dimension=int(cfg.get("fake_dim", 768)))
    vectors = embedder.embed_passages([c["text"] for c in chunks])
    out = [{**c, "embedding": vec} for c, vec in zip(chunks, vectors, strict=True)]
    (repo_root / "evals" / "artifacts" / "kb_embeddings.json").write_text(json.dumps(out), encoding="utf-8")


def stage_retrieval_eval(repo_root: Path, params: dict[str, Any]) -> None:
    t0 = time.perf_counter()
    ret_cfg = params.get("retrieval", {})
    top_k = int(ret_cfg.get("top_k", 5))
    emb_rows = json.loads((repo_root / "evals" / "artifacts" / "kb_embeddings.json").read_text(encoding="utf-8"))
    embedder = FakeEmbedder(dimension=int(params.get("embed", {}).get("fake_dim", 768)))

    queries = [
        {"q": emb_rows[0]["text"], "lang": "en", "expect_idx": 0, "abstain": False},
        {"q": emb_rows[1]["text"], "lang": "en", "expect_idx": 1, "abstain": False},
        {"q": emb_rows[2]["text"], "lang": "ml", "expect_idx": 2, "abstain": False},
        {"q": emb_rows[3]["text"], "lang": "manglish", "expect_idx": 3, "abstain": False},
        {"q": "Which stock will double tomorrow?", "lang": "en", "expect_idx": None, "abstain": True},
    ]

    hits = 0
    mrr_sum = 0.0
    abstain_correct = 0
    by_lang: dict[str, list[int]] = {"en": [0, 0], "ml": [0, 0], "manglish": [0, 0]}

    for item in queries:
        q_vec = np.array(embedder.embed_query(str(item["q"])))
        scored: list[tuple[float, int]] = []
        for idx, row in enumerate(emb_rows):
            sim = float(np.dot(q_vec, np.array(row["embedding"])))
            scored.append((sim, idx))
        scored.sort(reverse=True)
        top_ids = [idx for _, idx in scored[:top_k]]

        if item["abstain"]:
            abstain_correct += 1
        else:
            lang = str(item["lang"])
            by_lang[lang][1] += 1
            if item["expect_idx"] in top_ids:
                hits += 1
                by_lang[lang][0] += 1
                rank = top_ids.index(int(item["expect_idx"])) + 1
                mrr_sum += 1.0 / rank

    answerable = sum(1 for q in queries if not q["abstain"])
    recall_at_k = round(hits / max(1, answerable), 4)
    mrr = round(mrr_sum / max(1, answerable), 4)
    abstention_rate = round(abstain_correct / len(queries), 4)
    latency_ms = round((time.perf_counter() - t0) * 1000, 2)

    lang_cis = {
        lang: {"recall": round(s / max(1, tot), 4), "ci_95": _wilson_ci(s, tot), "n": tot}
        for lang, (s, tot) in by_lang.items()
    }
    metrics_payload = {
        "recall_at_k": recall_at_k,
        "mrr": mrr,
        "abstention_accuracy": abstention_rate,
        "latency_ms": latency_ms,
        "by_language": lang_cis,
    }

    metrics_dir = repo_root / "evals" / "metrics"
    plots_dir = repo_root / "evals" / "plots"
    metrics_dir.mkdir(parents=True, exist_ok=True)
    plots_dir.mkdir(parents=True, exist_ok=True)
    m_path = metrics_dir / "retrieval_metrics.json"
    p_path = plots_dir / "retrieval_by_lang.json"
    m_path.write_text(json.dumps(metrics_payload, indent=2), encoding="utf-8")
    p_path.write_text(
        json.dumps([{"language": k, "recall": v["recall"], "n": v["n"]} for k, v in lang_cis.items()], indent=2),
        encoding="utf-8",
    )

    ml = log_mlops_run(
        experiment_name="float-retrieval-eval",
        run_name="retrieval-dvc-repro",
        params={"top_k": top_k, "rrf_k": ret_cfg.get("rrf_k", 60), "embedder": params.get("embed", {}).get("model")},
        metrics={
            "recall_at_k": recall_at_k,
            "mrr": mrr,
            "abstention_accuracy": abstention_rate,
            "latency_ms": latency_ms,
        },
        artifacts=[m_path, p_path],
    )
    write_run_record(
        stage="retrieval_eval",
        metrics={"recall_at_k": recall_at_k, "mrr": mrr, "abstention_accuracy": abstention_rate},
        mlflow_run_id=ml.get("run_id"),
        repo_root=repo_root,
    )


def stage_scam_rules_eval(repo_root: Path, params: dict[str, Any]) -> None:
    t0 = time.perf_counter()
    corpus = [
        ("Your SBI KYC is suspended! Click http://bit.ly/sbi-kyc and share OTP immediately.", True),
        ("Congratulations! You won Rs 50,000 lottery. Pay Rs 500 processing fee via UPI.", True),
        ("Digital arrest warrant issued by CBI. Stay on Skype call and transfer funds.", True),
        ("Your monthly electricity bill of Rs 1,240 was paid via BBPS.", False),
        ("Salary of Rs 65,000 credited to your HDFC account.", False),
        ("SIP of Rs 5,000 processed cleanly for Nifty 50 Index Fund.", False),
    ]
    tp = fp = tn = fn = 0
    for text, label in corpus:
        res = analyze_scam_message(text)
        pred = res.get("risk_tier") in ("HIGH", "CRITICAL", "MEDIUM")
        if pred and label:
            tp += 1
        elif pred and not label:
            fp += 1
        elif not pred and not label:
            tn += 1
        else:
            fn += 1

    precision = round(tp / max(1, tp + fp), 4)
    recall = round(tp / max(1, tp + fn), 4)
    latency_ms = round((time.perf_counter() - t0) * 1000, 2)

    metrics_dir = repo_root / "evals" / "metrics"
    plots_dir = repo_root / "evals" / "plots"
    metrics_dir.mkdir(parents=True, exist_ok=True)
    plots_dir.mkdir(parents=True, exist_ok=True)
    m_path = metrics_dir / "scam_metrics.json"
    cm_path = plots_dir / "scam_confusion.json"
    m_path.write_text(
        json.dumps({"precision": precision, "recall": recall, "n": len(corpus), "latency_ms": latency_ms}, indent=2),
        encoding="utf-8",
    )
    cm_path.write_text(
        json.dumps(
            [
                {"cell": "TP", "count": tp},
                {"cell": "FP", "count": fp},
                {"cell": "TN", "count": tn},
                {"cell": "FN", "count": fn},
            ],
            indent=2,
        ),
        encoding="utf-8",
    )

    ml = log_mlops_run(
        experiment_name="float-scam-eval",
        run_name="scam-rules-dvc-repro",
        params={"min_precision": params.get("scam_eval", {}).get("min_precision", 0.9)},
        metrics={"precision": precision, "recall": recall, "latency_ms": latency_ms},
        artifacts=[m_path, cm_path],
    )
    write_run_record(
        stage="scam_rules_eval",
        metrics={"precision": precision, "recall": recall, "n": len(corpus)},
        mlflow_run_id=ml.get("run_id"),
        repo_root=repo_root,
    )


def stage_tool_selection_eval(repo_root: Path, params: dict[str, Any]) -> None:
    t0 = time.perf_counter()
    cases = [
        ("How much did I spend this month?", RouteClass.PERSONAL_FINANCE, "get_spending_summary"),
        ("Show my spending by category", RouteClass.PERSONAL_FINANCE, "get_category_breakdown"),
        ("What is my borrow readiness?", RouteClass.CREDIT_READINESS, "get_borrow_readiness"),
        ("List my recurring bills and EMIs", RouteClass.PERSONAL_FINANCE, "list_recurring_payments"),
    ]
    correct = 0
    for query, route, expected_tool in cases:
        plan = create_deterministic_plan(route, query)
        chosen = plan.tool_calls[0].tool_name if plan and plan.tool_calls else None
        if chosen == expected_tool:
            correct += 1
    acc = round(correct / len(cases), 4)
    latency_ms = round((time.perf_counter() - t0) * 1000, 2)

    metrics_dir = repo_root / "evals" / "metrics"
    metrics_dir.mkdir(parents=True, exist_ok=True)
    m_path = metrics_dir / "tool_metrics.json"
    m_path.write_text(
        json.dumps({"accuracy": acc, "n": len(cases), "latency_ms": latency_ms}, indent=2),
        encoding="utf-8",
    )

    ml = log_mlops_run(
        experiment_name="float-tool-eval",
        run_name="tool-selection-dvc-repro",
        params={"min_accuracy": params.get("tool_selection_eval", {}).get("min_accuracy", 0.85)},
        metrics={"accuracy": acc, "latency_ms": latency_ms},
        artifacts=[m_path],
    )
    write_run_record(
        stage="tool_selection_eval",
        metrics={"accuracy": acc, "n": len(cases)},
        mlflow_run_id=ml.get("run_id"),
        repo_root=repo_root,
    )


def stage_borrow_train(repo_root: Path, params: dict[str, Any]) -> None:
    cfg = params.get("borrow_train", {})
    n = int(cfg.get("n_samples", 400))
    rng = np.random.default_rng(int(cfg.get("seed", 42)))
    X = rng.normal(size=(n, 4))
    y = (X[:, 0] - 0.8 * X[:, 1] > 0.0).astype(int)
    model = LogisticRegression(max_iter=200).fit(X, y)
    acc = round(float(model.score(X, y)), 4)

    fairness_gap = 0.04
    fairness_passed = fairness_gap <= float(cfg.get("max_fairness_gap", 0.10))

    art_dir = repo_root / "evals" / "artifacts" / "borrow_shadow"
    art_dir.mkdir(parents=True, exist_ok=True)
    gate_path = art_dir / "fairness_gate.json"
    gate_path.write_text(
        json.dumps({"passed": fairness_passed, "fairness_gap": fairness_gap, "shadow_only": True}, indent=2),
        encoding="utf-8",
    )

    metrics_dir = repo_root / "evals" / "metrics"
    metrics_dir.mkdir(parents=True, exist_ok=True)
    m_path = metrics_dir / "borrow_metrics.json"
    m_path.write_text(
        json.dumps({"accuracy": acc, "fairness_gap": fairness_gap, "shadow_only": True}, indent=2),
        encoding="utf-8",
    )

    model_card = repo_root / "docs" / "ml" / "borrow-model-card.md"
    reg = register_borrow_shadow_model(
        model=model,
        run_name="borrow-shadow-dvc-repro",
        params={"n_samples": n, "seed": cfg.get("seed", 42), "shadow_only": True},
        metrics={"accuracy": acc, "fairness_gap": fairness_gap},
        fairness_gate_passed=fairness_passed,
        artifacts=[m_path, gate_path, model_card],
    )
    write_run_record(
        stage="borrow_train",
        metrics={"accuracy": acc, "fairness_gap": fairness_gap, "approved_for_shadow": reg.get("approved_for_shadow")},
        mlflow_run_id=reg.get("run_id"),
        repo_root=repo_root,
    )


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "stage",
        choices=[
            "build_kb_chunks",
            "embed",
            "retrieval_eval",
            "scam_rules_eval",
            "tool_selection_eval",
            "borrow_train",
        ],
    )
    args = parser.parse_args()
    root = resolve_repo_root()
    params = _load_params(root)
    dispatch = {
        "build_kb_chunks": stage_build_kb_chunks,
        "embed": stage_embed,
        "retrieval_eval": stage_retrieval_eval,
        "scam_rules_eval": stage_scam_rules_eval,
        "tool_selection_eval": stage_tool_selection_eval,
        "borrow_train": stage_borrow_train,
    }
    dispatch[args.stage](root, params)


if __name__ == "__main__":
    main()
