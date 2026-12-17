"""Background worker entrypoint (`python -m app.worker`)."""

from __future__ import annotations

import argparse
import asyncio
import logging
import os
import signal
from collections.abc import Sequence

from app.core.config import get_settings
from app.core.middleware import setup_json_logging
from app.db.session import get_async_session_factory
from app.services.job_runner import run_all_jobs

logger = logging.getLogger("float.worker")


async def run_worker_cycle() -> dict[str, object]:
    """Execute one locked maintenance cycle using a fresh DB session."""
    session_factory = get_async_session_factory()
    async with session_factory() as db:
        return await run_all_jobs(db)


async def worker_loop(poll_seconds: int = 300, once: bool = False) -> None:
    """Run worker cycles on an interval until interrupted (or once if --once)."""
    stop_event = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, stop_event.set)
        except NotImplementedError:
            # Windows Proactor/Selector loops do not support add_signal_handler for SIGTERM
            pass

    logger.info("worker_started", extra={"poll_seconds": poll_seconds, "once": once})
    while not stop_event.is_set():
        try:
            summary = await run_worker_cycle()
            logger.info("worker_cycle_finished", extra={"summary": summary})
        except Exception:
            logger.exception("worker_cycle_failed")
            if once:
                raise

        if once:
            break

        try:
            await asyncio.wait_for(stop_event.wait(), timeout=poll_seconds)
        except TimeoutError:
            continue

    logger.info("worker_stopped")


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Float background maintenance worker")
    parser.add_argument("--once", action="store_true", help="Run one cycle and exit")
    args = parser.parse_args(argv)

    settings = get_settings()
    setup_json_logging(settings.log_level)
    poll_seconds = max(10, int(os.getenv("PFA_WORKER_POLL_SECONDS", "300")))

    asyncio.run(worker_loop(poll_seconds=poll_seconds, once=args.once))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
