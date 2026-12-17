"""Dev-only LangSmith smoke script using the fake LLM provider and zero PII.

Prints ONLY the trace run_id and project name; never prints or logs API keys.
"""

from __future__ import annotations

import asyncio
import os
import sys
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
API_DIR = ROOT / "apps" / "api"
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))


def _load_local_env() -> None:
    for candidate in (ROOT / ".env", API_DIR / ".env"):
        if not candidate.exists():
            continue
        for raw in candidate.read_text(encoding="utf-8").splitlines():
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            key = k.strip()
            val = v.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = val


def main() -> int:
    _load_local_env()
    os.environ["PFA_APP_ENV"] = "development"
    os.environ["PFA_LLM_PROVIDER"] = "fake"
    os.environ["LANGSMITH_TRACING"] = "true"
    project = os.environ.get("LANGSMITH_PROJECT", "float-dev")
    os.environ["LANGSMITH_PROJECT"] = project

    from app.ai.gateway.adapters.fake import FakeProvider
    from app.ai.gateway.capabilities import ModelCapabilities
    from app.ai.gateway.types import LLMMessage, LLMRequest
    from app.mlops.tracing import should_emit_langsmith_trace, trace_eval_call

    if not should_emit_langsmith_trace():
        print("LangSmith tracing blocked by privacy guard.", file=sys.stderr)
        return 1

    run_id_holder: dict[str, str] = {"run_id": str(uuid.uuid4())}

    @trace_eval_call("float_ai_smoke_turn", run_type="chain")
    def run_synthetic_turn(question: str) -> dict[str, str]:
        try:
            from langsmith.run_helpers import get_current_run_tree

            rt = get_current_run_tree()
            if rt is not None and getattr(rt, "id", None):
                run_id_holder["run_id"] = str(rt.id)
        except Exception:
            pass

        provider = FakeProvider()
        req = LLMRequest(
            messages=[
                LLMMessage(role="system", content="You are Float.ai. Synthetic dev smoke test."),
                LLMMessage(role="user", content=question),
            ],
            model="fake",
        )
        caps = ModelCapabilities(provider="fake", model="fake")
        resp = asyncio.run(provider.complete(req, caps))
        return {"status": "ok", "reply": resp.text}

    run_synthetic_turn("How does the 50/30/20 rule work for a monthly salary budget?")
    print(f"run_id={run_id_holder['run_id']} project={project}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
