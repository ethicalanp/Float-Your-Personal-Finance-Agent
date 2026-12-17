"""Reusable sliding-window rate limiter for auth, chat, and upload endpoints."""

from __future__ import annotations

import time
from collections import defaultdict

from app.core.errors import AppException


class SlidingWindowRateLimiter:
    """In-memory per-key sliding-window rate limiter."""

    def __init__(self) -> None:
        self._hits: dict[str, list[float]] = defaultdict(list)

    def reset(self) -> None:
        """Clear all recorded hits (intended for test isolation)."""
        self._hits.clear()

    def check_and_record(
        self,
        bucket: str,
        key: str,
        *,
        limit: int,
        window_seconds: float,
        message: str = "Too many requests. Please try again later.",
    ) -> None:
        """Raise 429 RATE_LIMIT_EXCEEDED if key exceeds limit within window_seconds."""
        now = time.monotonic()
        compound = f"{bucket}:{key}"
        recent = [ts for ts in self._hits[compound] if now - ts < window_seconds]
        if len(recent) >= limit:
            self._hits[compound] = recent
            raise AppException(
                message=message,
                code="RATE_LIMIT_EXCEEDED",
                status_code=429,
            )
        recent.append(now)
        self._hits[compound] = recent


rate_limiter = SlidingWindowRateLimiter()
