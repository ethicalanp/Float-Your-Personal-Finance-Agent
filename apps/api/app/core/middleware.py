import json
import logging
import re
import sys
import time
import uuid
from contextvars import ContextVar
from datetime import UTC, datetime
from typing import Any, cast

from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.requests import Request
from starlette.responses import JSONResponse, Response

from app.core.errors import format_error_response
from app.core.pii import PIIRedactionFilter, redact_pii, redact_value

# Context variable to make request_id accessible throughout the request lifecycle
request_id_ctx_var: ContextVar[str] = ContextVar("request_id", default="")
VALID_REQUEST_ID_REGEX = re.compile(r"^[a-zA-Z0-9_\-]{1,64}$")

MAX_STATEMENT_UPLOAD_SIZE = 10 * 1024 * 1024  # 10 MB
MAX_UPLOAD_ERROR_MESSAGE = "Statement content exceeds maximum allowed size of 10 MB."


class StatementUploadLimitMiddleware:
    """Enforces strict statement upload limits without buffering oversized bodies into memory:

    1. Early rejection if Content-Length header > 10 MB (413 PAYLOAD_TOO_LARGE).
    2. Capped streaming read aborting immediately once cumulative stream bytes exceed 10 MB (413 PAYLOAD_TOO_LARGE).
    """

    def __init__(self, app: Any, max_size: int = MAX_STATEMENT_UPLOAD_SIZE) -> None:
        self.app = app
        self.max_size = max_size

    async def __call__(self, scope: dict[str, Any], receive: Any, send: Any) -> None:
        if (
            scope["type"] == "http"
            and scope.get("path", "").endswith("/upload-statement")
            and scope.get("method") == "POST"
        ):
            # 1. Early Content-Length header enforcement
            headers = dict(scope.get("headers", []))
            cl_header = headers.get(b"content-length")
            if cl_header:
                try:
                    if int(cl_header.decode("latin1")) > self.max_size:
                        req_id = request_id_ctx_var.get("")
                        response = JSONResponse(
                            status_code=413,
                            content=format_error_response(
                                code="PAYLOAD_TOO_LARGE",
                                message=MAX_UPLOAD_ERROR_MESSAGE,
                                request_id=req_id,
                            ),
                        )
                        await response(scope, receive, send)
                        return
                except (ValueError, UnicodeDecodeError):
                    pass

            # 2. Capped streaming read enforcement
            total_bytes = 0
            limit_exceeded = False
            client_disconnected = False
            response_started = False

            async def capped_receive() -> dict[str, Any]:
                nonlocal total_bytes, limit_exceeded, client_disconnected
                message = await receive()
                msg_type = message.get("type")
                if msg_type == "http.disconnect":
                    client_disconnected = True
                    return cast(dict[str, Any], message)
                if msg_type == "http.request":
                    body_chunk = message.get("body", b"")
                    total_bytes += len(body_chunk)
                    if total_bytes > self.max_size:
                        from app.core.errors import PayloadTooLargeException

                        limit_exceeded = True
                        raise PayloadTooLargeException(MAX_UPLOAD_ERROR_MESSAGE)
                return cast(dict[str, Any], message)

            async def guarded_send(message: dict[str, Any]) -> None:
                nonlocal response_started
                # Suppress FastAPI's body-parse error response when our stream cap aborted the read.
                if limit_exceeded:
                    return
                if message.get("type") == "http.response.start":
                    response_started = True
                await send(message)

            try:
                await self.app(scope, capped_receive, guarded_send)
            except Exception as exc:
                from app.core.errors import PayloadTooLargeException

                if not isinstance(exc, PayloadTooLargeException) and not limit_exceeded:
                    raise

            if limit_exceeded and not response_started and not client_disconnected:
                req_id = request_id_ctx_var.get("")
                response = JSONResponse(
                    status_code=413,
                    content=format_error_response(
                        code="PAYLOAD_TOO_LARGE",
                        message=MAX_UPLOAD_ERROR_MESSAGE,
                        request_id=req_id,
                    ),
                )
                await response(scope, receive, send)
                return

            return

        await self.app(scope, receive, send)


class JsonFormatter(logging.Formatter):
    """Format log records as single-line JSON objects."""

    def format(self, record: logging.LogRecord) -> str:
        req_id = request_id_ctx_var.get("")
        log_payload: dict[str, Any] = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": redact_pii(record.getMessage()),
            "request_id": request_id_ctx_var.get(""),
        }

        # Include extra attributes if present
        if hasattr(record, "extra_data") and isinstance(record.extra_data, dict):
            log_payload.update(redact_value(record.extra_data))

        if record.exc_info:
            log_payload["exception"] = redact_pii(self.formatException(record.exc_info))

        return json.dumps(log_payload, ensure_ascii=False)


def setup_json_logging(log_level: str = "INFO") -> logging.Logger:
    """Configure root logger to emit structured JSON to stdout."""
    root_logger = logging.getLogger()
    root_logger.setLevel(log_level.upper())
    pii_filter = PIIRedactionFilter()

    # Replace existing handlers with JSON formatter
    if not root_logger.handlers:
        handler = logging.StreamHandler(sys.stdout)
        handler.setFormatter(JsonFormatter())
        handler.addFilter(pii_filter)
        root_logger.addHandler(handler)
    else:
        for existing_handler in root_logger.handlers:
            existing_handler.setFormatter(JsonFormatter())
            if not any(isinstance(f, PIIRedactionFilter) for f in existing_handler.filters):
                existing_handler.addFilter(pii_filter)

    return logging.getLogger("pfa.api")


logger = logging.getLogger("pfa.api")


class RequestContextMiddleware(BaseHTTPMiddleware):
    """Middleware to assign sanitized request_id and emit structured access logs with tracebacks."""

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        # Validate and bound incoming X-Request-ID to prevent memory exhaustion or header injection
        incoming_id = request.headers.get("X-Request-ID", "").strip()
        if incoming_id and VALID_REQUEST_ID_REGEX.match(incoming_id):
            req_id = incoming_id
        else:
            req_id = str(uuid.uuid4())

        token = request_id_ctx_var.set(req_id)
        request.state.request_id = req_id

        start_time = time.perf_counter()

        try:
            response = await call_next(request)
            latency_ms = round((time.perf_counter() - start_time) * 1000, 2)
            response.headers["X-Request-ID"] = req_id

            log_data = {
                "method": request.method,
                "path": request.url.path,
                "status_code": response.status_code,
                "latency_ms": latency_ms,
                "client_ip": request.client.host if request.client else None,
            }
            logger.info(
                f"{request.method} {request.url.path} {response.status_code}",
                extra={"extra_data": log_data},
            )
            return response

        except Exception as exc:
            latency_ms = round((time.perf_counter() - start_time) * 1000, 2)
            log_data = {
                "method": request.method,
                "path": request.url.path,
                "status_code": 500,
                "latency_ms": latency_ms,
                "client_ip": request.client.host if request.client else None,
            }
            # Always log complete traceback for unhandled exceptions
            logger.error(
                f"Unhandled exception during {request.method} {request.url.path}: {exc}",
                exc_info=True,
                extra={"extra_data": log_data},
            )
            raise
        finally:
            # Reset context variable only after logging is complete
            request_id_ctx_var.reset(token)

        latency_ms = round((time.perf_counter() - start_time) * 1000, 2)
        response.headers["X-Request-ID"] = req_id
        app_settings = getattr(request.app.state, "settings", None)
        if app_settings is not None and getattr(app_settings, "app_env", None) in ("staging", "production"):
            response.headers.setdefault(
                "Strict-Transport-Security", "max-age=31536000; includeSubDomains"
            )
            response.headers.setdefault("X-Content-Type-Options", "nosniff")

        log_data = {
            "method": request.method,
            "path": request.url.path,
            "status_code": response.status_code,
            "latency_ms": latency_ms,
            "client_ip": request.client.host if request.client else None,
        }
        logger.info(f"{request.method} {request.url.path} {response.status_code}", extra={"extra_data": log_data})

        return response


def _parse_semver(version: str) -> tuple[int, int, int] | None:
    """Parse a semantic version string (e.g. '1.2.3' or '1.2.3-beta.1') into a 3-tuple."""
    core = version.strip().lstrip("vV").split("-", 1)[0].split("+", 1)[0]
    if not core:
        return None
    parts = core.split(".")
    if len(parts) > 3:
        parts = parts[:3]
    try:
        nums = [int(p) for p in parts]
    except ValueError:
        return None
    while len(nums) < 3:
        nums.append(0)
    return (nums[0], nums[1], nums[2])


_VERSION_GATE_EXEMPT_PATHS = frozenset(
    {
        "/ready",
        "/health",
        "/api/v1/health",
        "/meta/client-config",
        "/api/v1/meta/client-config",
    }
)


class ClientVersionGateMiddleware(BaseHTTPMiddleware):
    """Reject mobile clients below min_supported_app_version with HTTP 426 update_required.

    Web and unversioned clients (missing X-Float-App-Version header) are exempt.
    """

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        if request.url.path in _VERSION_GATE_EXEMPT_PATHS:
            return await call_next(request)

        raw_version = (request.headers.get("X-Float-App-Version") or "").strip()
        if not raw_version:
            return await call_next(request)

        app_settings = getattr(request.app.state, "settings", None)
        if app_settings is None:
            return await call_next(request)

        min_version_str = getattr(app_settings, "min_supported_app_version", "1.0.0")
        client_ver = _parse_semver(raw_version)
        min_ver = _parse_semver(min_version_str)
        if client_ver is not None and min_ver is not None and client_ver < min_ver:
            req_id = getattr(request.state, "request_id", None)
            return JSONResponse(
                status_code=426,
                content=format_error_response(
                    code="update_required",
                    message=(
                        f"App version {raw_version} is no longer supported. "
                        f"Please update to {min_version_str} or newer."
                    ),
                    details=[
                        {
                            "min_supported_version": min_version_str,
                            "latest_version": getattr(app_settings, "latest_app_version", min_version_str),
                            "update_url": getattr(app_settings, "app_update_url", ""),
                        }
                    ],
                    request_id=req_id,
                ),
            )

        return await call_next(request)
