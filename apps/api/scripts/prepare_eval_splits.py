"""Split rag_v1.jsonl into dev and held-out sets with manifest and provisional ml/manglish CSV."""

from __future__ import annotations

import csv
import hashlib
import json
from collections import Counter
from pathlib import Path


def _sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> int:
    repo_root = Path(__file__).resolve().parents[3]
    ds_dir = repo_root / "data" / "evals" / "datasets"
    src_path = ds_dir / "rag_v1.jsonl"
    rows = [
        json.loads(line)
        for line in src_path.read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]

    dev_rows: list[dict[str, object]] = []
    heldout_rows: list[dict[str, object]] = []
    review_rows: list[dict[str, object]] = []

    for row in rows:
        item = dict(row)
        lang = str(item.get("language", "en"))
        is_provisional = lang in ("ml", "manglish")
        if is_provisional:
            item["label_status"] = "provisional"
            item["needs_native_review"] = True
        else:
            item["label_status"] = "verified"
            item["needs_native_review"] = False

        split = str(item.get("split", "dev"))
        if split == "dev":
            dev_rows.append(item)
        else:
            item["split"] = "heldout"
            heldout_rows.append(item)

        if is_provisional:
            review_rows.append(
                {
                    "id": item["id"],
                    "split": item["split"],
                    "language": lang,
                    "question": item["question"],
                    "expected_document_ids": ",".join(item.get("expected_document_ids", [])),
                    "notes": item.get("notes", ""),
                    "label_status": item["label_status"],
                    "native_reviewer_decision": "",
                    "native_reviewer_notes": "",
                }
            )

    dev_path = ds_dir / "rag_dev.jsonl"
    heldout_path = ds_dir / "rag_heldout.jsonl"
    dev_path.write_text(
        "\n".join(json.dumps(r, ensure_ascii=False) for r in dev_rows) + "\n",
        encoding="utf-8",
    )
    heldout_path.write_text(
        "\n".join(json.dumps(r, ensure_ascii=False) for r in heldout_rows) + "\n",
        encoding="utf-8",
    )

    manifest = {
        "dataset_version": "rag_v1",
        "heldout_policy": "evaluate_once_per_release",
        "ml_manglish_label_status": "provisional_pending_native_review",
        "splits": {
            "dev": {
                "file": "rag_dev.jsonl",
                "count": len(dev_rows),
                "sha256": _sha256(dev_path),
                "by_language": dict(Counter(r["language"] for r in dev_rows)),
            },
            "heldout": {
                "file": "rag_heldout.jsonl",
                "count": len(heldout_rows),
                "sha256": _sha256(heldout_path),
                "by_language": dict(Counter(r["language"] for r in heldout_rows)),
            },
        },
    }
    (ds_dir / "manifest.json").write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    review_csv = repo_root / "docs" / "i18n" / "rag_eval_native_review_2026-12-04.csv"
    review_csv.parent.mkdir(parents=True, exist_ok=True)
    with review_csv.open("w", encoding="utf-8", newline="") as fh:
        writer = csv.DictWriter(
            fh,
            fieldnames=[
                "id",
                "split",
                "language",
                "question",
                "expected_document_ids",
                "notes",
                "label_status",
                "native_reviewer_decision",
                "native_reviewer_notes",
            ],
        )
        writer.writeheader()
        writer.writerows(review_rows)

    print(
        f"Prepared dev={len(dev_rows)}, heldout={len(heldout_rows)}, "
        f"provisional_review_csv={len(review_rows)} -> {review_csv.name}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
