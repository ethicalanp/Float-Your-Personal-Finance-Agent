import json
import math
from pathlib import Path
from typing import Any

from app.services.scam_detector import RULES_VERSION, analyze_scam_message

CORPUS_PATH = Path(__file__).resolve().parent / "datasets" / "scam_eval_corpus_v1.jsonl"


def wilson_ci(k: int, n: int, z: float = 1.96) -> tuple[float, float]:
    """Return 95% Wilson score confidence interval (low, high) for k/n."""
    if n <= 0:
        return (0.0, 0.0)
    p = k / n
    denom = 1.0 + (z * z) / n
    center = (p + (z * z) / (2.0 * n)) / denom
    half = (z * math.sqrt((p * (1.0 - p) + (z * z) / (4.0 * n)) / n)) / denom
    return (round(max(0.0, center - half), 4), round(min(1.0, center + half), 4))


def _bucket_metrics(rows: list[dict[str, Any]]) -> dict[str, Any]:
    tp = fp = tn = fn = 0
    for row in rows:
        pred = bool(analyze_scam_message(row["text"])["is_scam"])
        actual = bool(row["is_scam"])
        if actual and pred:
            tp += 1
        elif not actual and pred:
            fp += 1
        elif not actual and not pred:
            tn += 1
        else:
            fn += 1

    n = len(rows)
    prec_n = tp + fp
    rec_n = tp + fn
    acc_k = tp + tn
    return {
        "n": n,
        "indicative": n < 30,
        "confusion_matrix": {"tp": tp, "fp": fp, "tn": tn, "fn": fn},
        "precision": {"k": tp, "n": prec_n, "wilson_95ci": wilson_ci(tp, prec_n)},
        "recall": {"k": tp, "n": rec_n, "wilson_95ci": wilson_ci(tp, rec_n)},
        "accuracy": {"k": acc_k, "n": n, "wilson_95ci": wilson_ci(acc_k, n)},
    }


def evaluate_scam_corpus(path: Path = CORPUS_PATH) -> dict[str, Any]:
    """Evaluate scam_detector against the labelled EN/ML/Manglish corpus."""
    rows = [
        json.loads(line)
        for line in path.read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]
    by_lang: dict[str, list[dict[str, Any]]] = {"en": [], "ml": [], "manglish": []}
    for row in rows:
        by_lang.setdefault(row["language"], []).append(row)

    return {
        "rules_version": RULES_VERSION,
        "corpus_size": len(rows),
        "human_review_needed_count": sum(1 for r in rows if r.get("human_review_needed")),
        "overall": _bucket_metrics(rows),
        "per_language": {lang: _bucket_metrics(items) for lang, items in by_lang.items()},
    }


if __name__ == "__main__":
    print(json.dumps(evaluate_scam_corpus(), indent=2))
