"""Provider-neutral Sentry-compatible error tracking wrapper (disabled by default)."""

from __future__ import annotations

import logging
from collections.abc import Callable
from typing import Any

from app.core.config import Settings, get_settings
from app.core.pii import redact_pii, redact_value

logger = logging.getLogger("float.error_tracking")

_initialized = False


def before_send_scrub(event: dict[str, Any], _hint: dict[str, Any] | None = None) -> dict[str, Any] | None:
    """Scrub PII and strip request bodies before sending an error event.

    Fail closed: if scrubbing raises for any reason, drop the event (return None).
    """
    try:
        cleaned: dict[str, Any] = dict(event)

        # Never transmit HTTP request bodies, cookies, or auth headers
        req = cleaned.get("request")
        if isinstance(req, dict):
            cleaned["request"] = {
                k: v
                for k, v in req.items()
                if k in {"method", "url"}
            }
            if isinstance(cleaned["request"].get("url"), str):
                cleaned["request"]["url"] = redact_pii(cleaned["request"]["url"])

        # Only opaque user id is allowed
        user_info = cleaned.get("user")
        if isinstance(user_info, dict):
            opaque_id = user_info.get("id")
            cleaned["user"] = {"id": str(opaque_id)} if opaque_id is not None else {}

        if isinstance(cleaned.get("message"), str):
            cleaned["message"] = redact_pii(cleaned["message"])

        if isinstance(cleaned.get("extra"), dict):
            cleaned["extra"] = redact_value(cleaned["extra"])

        if isinstance(cleaned.get("tags"), dict):
            cleaned["tags"] = redact_value(cleaned["tags"])

        exception_block = cleaned.get("exception")
        if isinstance(exception_block, dict) and isinstance(exception_block.get("values"), list):
            for exc_val in exception_block["values"]:
                if isinstance(exc_val, dict) and isinstance(exc_val.get("value"), str):
                    exc_val["value"] = redact_pii(exc_val["value"])

        if isinstance(cleaned.get("breadcrumbs"), dict) and isinstance(
            cleaned["breadcrumbs"].get("values"), list
        ):
            for crumb in cleaned["breadcrumbs"]["values"]:
                if isinstance(crumb, dict):
                    if isinstance(crumb.get("message"), str):
                        crumb["message"] = redact_pii(crumb["message"])
                    if isinstance(crumb.get("data"), dict):
                        crumb["data"] = redact_value(crumb["data"])

        return cleaned
    except Exception:
        return None


def init_error_tracking(settings: Settings | None = None) -> bool:
    """Initialize Sentry-compatible error tracking only when explicitly enabled with a DSN."""
    global _initialized
    cfg = settings or get_settings()
    dsn = cfg.sentry_dsn.get_secret_value().strip() if cfg.sentry_dsn else ""
    if not cfg.error_tracking_enabled or not dsn:
        _initialized = False
        return False

    try:
        import sentry_sdk  # type: ignore[import-not-found]
    except ImportError:
        logger.info("error_tracking_sdk_not_installed")
        _initialized = False
        return False

    sentry_sdk.init(
        dsn=dsn,
        environment=cfg.app_env,
        send_default_pii=False,
        max_request_body_size="never",
        traces_sample_rate=0.0,
        before_send=before_send_scrub,
    )
    _initialized = True
    return True


def capture_exception_safe(
    exc: BaseException,
    *,
    settings: Settings | None = None,
    user_id: str | None = None,
    extra: dict[str, Any] | None = None,
    sender: Callable[[dict[str, Any]], None] | None = None,
) -> bool:
    """Capture an exception through before_send_scrub when error tracking is enabled.

    Returns True only if an event was scrubbed and dispatched; returns False when
    disabled, missing DSN, or scrubbing fails.
    """
    cfg = settings or get_settings()
    dsn = cfg.sentry_dsn.get_secret_value().strip() if cfg.sentry_dsn else ""
    if not cfg.error_tracking_enabled or not dsn:
        return False

    raw_event: dict[str, Any] = {
        "level": "error",
        "message": str(exc),
        "exception": {"values": [{"type": type(exc).__name__, "value": str(exc)}]},
        "user": {"id": user_id} if user_id else {},
        "extra": extra or {},
    }
    scrubbed = before_send_scrub(raw_event)
    if scrubbed is None:
        return False

    if sender is not None:
        sender(scrubbed)
        return True

    try:
        import sentry_sdk

        with sentry_sdk.push_scope() as scope:
            if user_id:
                scope.set_user({"id": str(user_id)})
            sentry_sdk.capture_exception(exc)
        return True
    except ImportError:
        return False
