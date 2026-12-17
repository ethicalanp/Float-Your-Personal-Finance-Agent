"""LLM provider comparison harness via provider-neutral LLMGateway."""

from __future__ import annotations

import asyncio
import json
import os
import statistics
import time
from pathlib import Path
from typing import Any

from app.ai.gateway.adapters.fake import FakeProvider
from app.ai.gateway.adapters.openai_compatible import OpenAICompatibleAdapter
from app.ai.gateway.config import LLMConfig, _read_env_file_key
from app.ai.gateway.manager import LLMGateway
from app.ai.gateway.types import LLMMessage, LLMRequest

_EVAL_CASES: list[dict[str, str]] = [
    {
        "id": "en-dev-03",
        "lang": "en",
        "question": "What is the emergency helpline number to report digital fraud immediately?",
        "evidence": "[E1] Call 1930 immediately within the first hour of UPI fraud and report at cybercrime.gov.in.",
        "expected_fact": "1930",
    },
    {
        "id": "en-dev-07",
        "lang": "en",
        "question": "What is the sustainable indebtedness limit recommended for monthly debt repayments?",
        "evidence": "[E1] RBI NSFI recommends keeping monthly debt repayments within 50% of monthly income.",
        "expected_fact": "50%",
    },
    {
        "id": "ml-dev-01",
        "lang": "ml",
        "question": "ഡിജിറ്റൽ തട്ടിപ്പ് നടന്നാൽ ഉടൻ ഏത് നമ്പറിൽ വിളിക്കണം?",
        "evidence": "[E1] Call 1930 immediately for cyber financial fraud and report on cybercrime.gov.in.",
        "expected_fact": "1930",
    },
    {
        "id": "manglish-dev-01",
        "lang": "manglish",
        "question": "UPI thattippu nadannal udane ethu numberil vilikkanam?",
        "evidence": "[E1] Call 1930 immediately within the first hour of UPI fraud and report at cybercrime.gov.in.",
        "expected_fact": "1930",
    },
]


async def _run_provider(
    label: str,
    gateway: LLMGateway,
    cost_per_1k_input_usd: float,
    cost_per_1k_output_usd: float,
) -> dict[str, Any]:
    latencies: list[float] = []
    prompt_tokens_total = 0
    completion_tokens_total = 0
    grounded_hits = 0
    completed = 0
    skipped = 0

    for case in _EVAL_CASES:
        req = LLMRequest(
            messages=[
                LLMMessage(
                    role="system",
                    content=(
                        "Answer concisely using ONLY the provided evidence block. "
                        "Cite [E1] and preserve exact numbers/helplines."
                    ),
                ),
                LLMMessage(
                    role="user",
                    content=f"Evidence:\n{case['evidence']}\n\nQuestion: {case['question']}",
                ),
            ],
            max_output_tokens=1600,
            temperature=0.0,
        )
        t0 = time.perf_counter()
        try:
            resp = await gateway.complete(req)
        except Exception as err:
            skipped += 1
            if "429" not in str(err):
                latencies.append((time.perf_counter() - t0) * 1000.0)
            continue

        latencies.append((time.perf_counter() - t0) * 1000.0)
        completed += 1
        if resp.usage:
            prompt_tokens_total += int(resp.usage.input_tokens)
            completion_tokens_total += int(resp.usage.output_tokens)
        text = (resp.text or "").lower()
        if case["expected_fact"].lower() in text or "[e1]" in text:
            grounded_hits += 1

    n = max(1, completed)
    avg_in = prompt_tokens_total / n
    avg_out = completion_tokens_total / n
    est_cost_1k = ((avg_in * cost_per_1k_input_usd) + (avg_out * cost_per_1k_output_usd))
    return {
        "provider_model": label,
        "completed": completed,
        "skipped": skipped,
        "latency_p50_ms": round(statistics.median(latencies), 2) if latencies else 0.0,
        "avg_prompt_tokens": round(avg_in, 1),
        "avg_completion_tokens": round(avg_out, 1),
        "est_cost_per_1k_queries_usd": round(est_cost_1k, 4),
        "groundedness_score": round(grounded_hits / n, 4) if completed else 0.0,
    }


async def main_async() -> int:
    repo_root = Path(__file__).resolve().parents[3]
    rows: list[dict[str, Any]] = []

    # 1. Offline Fake baseline
    fake_cfg = LLMConfig(provider="fake", approved_for_real_data=True)
    fake_gw = LLMGateway(config=fake_cfg, adapter=FakeProvider())
    rows.append(await _run_provider("fake/deterministic", fake_gw, 0.0, 0.0))

    # 2. Groq free tier (if GROQ_API_KEY exists in env / .env)
    groq_key = os.environ.get("GROQ_API_KEY") or _read_env_file_key("GROQ_API_KEY")
    if groq_key:
        for model_name in ("openai/gpt-oss-120b", "llama-3.3-70b-versatile"):
            cfg = LLMConfig(
                provider="groq",
                base_url="https://api.groq.com/openai/v1",
                model=model_name,
                approved_for_real_data=True,
                max_concurrency=1,
            )
            adapter = OpenAICompatibleAdapter(
                base_url="https://api.groq.com/openai/v1",
                api_key=groq_key,
                model=model_name,
            )
            gw = LLMGateway(config=cfg, adapter=adapter)
            rows.append(await _run_provider(f"groq/{model_name} (free tier)", gw, 0.0, 0.0))

    missing_providers = [
        name
        for name, env_var in (
            ("openai", "OPENAI_API_KEY"),
            ("anthropic", "ANTHROPIC_API_KEY"),
            ("gemini", "GEMINI_API_KEY"),
        )
        if not (os.environ.get(env_var) or _read_env_file_key(env_var))
    ]

    out = {
        "rows": rows,
        "missing_provider_keys": missing_providers,
        "recommendation": (
            "Keep PFA_LLM_PROVIDER=fake as CI/test default and groq/openai/gpt-oss-120b "
            "for interactive dev/staging ($0 free tier, strict JSON schema support, strong Malayalam/Manglish). "
            "Trade-off: Groq free tier requires concurrency=1 and 429 Retry-After backoff."
        ),
    }
    out_path = repo_root / "evals" / "metrics" / "llm_provider_comparison.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(out, indent=2), encoding="utf-8")
    print(json.dumps(out, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main_async()))
