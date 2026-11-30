import asyncio
import json
from pathlib import Path
from typing import Any

from pydantic import ValidationError

from app.ai.agent.models import RouteClass
from app.ai.agent.planner import ALLOWED_TOOL_CATALOGUE, create_deterministic_plan
from app.ai.agent.router import IntentRouter

DEV_SET_PATH = Path(__file__).resolve().parent / "datasets" / "tool_selection_dev_v1.jsonl"


async def evaluate_tool_selection_dev(path: Path = DEV_SET_PATH) -> dict[str, Any]:
    """Evaluate deterministic routing + tool selection + Pydantic argument validation on the dev set."""
    rows = [
        json.loads(line)
        for line in path.read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]
    router = IntentRouter()

    total = len(rows)
    selection_correct = 0
    arg_valid = 0
    wrong_tool = 0
    no_tool_expected = 0
    no_tool_correct = 0
    failures: list[dict[str, Any]] = []

    for row in rows:
        query = row["query"]
        expected = row["expected_tool"]
        route_res = await router.route(query)
        if route_res.route in (RouteClass.UNCLEAR, RouteClass.OUT_OF_SCOPE):
            selected = None
            args: dict[str, Any] = {}
        else:
            plan = create_deterministic_plan(route_res.route, query)
            if plan.tool_calls:
                selected = plan.tool_calls[0].tool_name
                args = plan.tool_calls[0].arguments
            else:
                selected = None
                args = {}

        if expected is None:
            no_tool_expected += 1
            if selected is None:
                no_tool_correct += 1
                selection_correct += 1
                arg_valid += 1
            else:
                wrong_tool += 1
                failures.append({"id": row["id"], "expected": None, "got": selected})
        else:
            if selected == expected and selected is not None:
                selection_correct += 1
                try:
                    schema_cls: Any = ALLOWED_TOOL_CATALOGUE[selected]
                    schema_cls.model_validate(args)
                    arg_valid += 1
                except ValidationError as exc:
                    failures.append({"id": row["id"], "expected": expected, "got": selected, "arg_error": str(exc)})
            else:
                wrong_tool += 1
                failures.append(
                    {"id": row["id"], "expected": expected, "got": selected, "route": route_res.route.value}
                )

    return {
        "n": total,
        "selection_accuracy": {"k": selection_correct, "n": total},
        "argument_correctness": {"k": arg_valid, "n": total},
        "wrong_tool": {"k": wrong_tool, "n": total},
        "refusal_no_tool_accuracy": {"k": no_tool_correct, "n": no_tool_expected},
        "failures": failures,
    }


if __name__ == "__main__":
    print(json.dumps(asyncio.run(evaluate_tool_selection_dev()), indent=2))
