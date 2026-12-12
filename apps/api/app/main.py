import os
import traceback
import zlib
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import OperationalError
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.middleware.trustedhost import TrustedHostMiddleware
from starlette.types import ASGIApp
from uvicorn.middleware.proxy_headers import ProxyHeadersMiddleware

from app import __version__
from app.api.v1.router import api_router
from app.core.config import Settings, get_settings
from app.core.errors import AppException, PlanLimitException, format_error_response
from app.core.middleware import (
    ClientVersionGateMiddleware,
    RequestContextMiddleware,
    StatementUploadLimitMiddleware,
    setup_json_logging,
)


def sanitize_validation_errors(errors: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Strip raw user inputs from validation error details to prevent echoing passwords/secrets."""
    sanitized: list[dict[str, Any]] = []
    for err in errors:
        clean_err = dict(err)
        clean_err.pop("input", None)
        if "ctx" in clean_err and isinstance(clean_err["ctx"], dict):
            clean_ctx = dict(clean_err["ctx"])
            clean_ctx.pop("input", None)
            clean_err["ctx"] = clean_ctx
        sanitized.append(clean_err)
    return sanitized


@asynccontextmanager
async def app_lifespan(app_instance: FastAPI) -> AsyncGenerator[None, None]:
    """Lifespan handler: auto-initializes local SQLite tables in development."""
    settings_obj: Settings = app_instance.state.settings
    db_url = settings_obj.database_url
    if "sqlite" in db_url and settings_obj.app_env == "development":
        import app.models  # noqa: F401
        from app.db.session import Base, get_async_engine
        from app.models.knowledge import KnowledgeChunk
        from app.models.recurring import (  # noqa: F401
            RecurringCommitment,
            RecurringNotification,
            RecurringOccurrence,
        )

        engine = get_async_engine()
        async with engine.begin() as conn:
            sqlite_tables = [table for table in Base.metadata.sorted_tables if table is not KnowledgeChunk.__table__]
            await conn.run_sync(lambda sync_conn: Base.metadata.create_all(sync_conn, tables=sqlite_tables))
    yield


class GzipRequestMiddleware:
    """Safely decompress Content-Encoding: gzip request bodies (capped at 2 MB)."""

    def __init__(self, app: ASGIApp, max_decompressed_bytes: int = 2 * 1024 * 1024) -> None:
        self.app = app
        self.max_decompressed_bytes = max_decompressed_bytes

    async def __call__(self, scope: dict, receive: object, send: object) -> None:  # type: ignore[type-arg]
        if scope.get("type") != "http":
            await self.app(scope, receive, send)  # type: ignore[arg-type]
            return
        headers = {k.lower(): v for k, v in scope.get("headers", [])}
        if headers.get(b"content-encoding", b"").lower() != b"gzip":
            await self.app(scope, receive, send)  # type: ignore[arg-type]
            return

        chunks: list[bytes] = []
        more_body = True
        while more_body:
            msg = await receive()  # type: ignore[operator]
            chunks.append(msg.get("body", b""))
            more_body = bool(msg.get("more_body", False))

        raw = b"".join(chunks)
        try:
            decomp_obj = zlib.decompressobj(16 + zlib.MAX_WBITS)
            decomp = decomp_obj.decompress(raw, self.max_decompressed_bytes)
            if decomp_obj.unconsumed_tail:
                resp = JSONResponse(
                    status_code=413,
                    content={"detail": "Decompressed payload exceeds 2 MB limit."},
                )
                await resp(scope, receive, send)  # type: ignore[arg-type]
                return
            decomp += decomp_obj.flush()
        except zlib.error:
            resp = JSONResponse(status_code=400, content={"detail": "Invalid gzip payload."})
            await resp(scope, receive, send)  # type: ignore[arg-type]
            return

        if len(decomp) > self.max_decompressed_bytes:
            resp = JSONResponse(status_code=413, content={"detail": "Decompressed payload exceeds 2 MB limit."})
            await resp(scope, receive, send)  # type: ignore[arg-type]
            return

        new_headers = [
            (k, v) for k, v in scope.get("headers", []) if k.lower() not in (b"content-encoding", b"content-length")
        ]
        new_headers.append((b"content-length", str(len(decomp)).encode("ascii")))
        scope["headers"] = new_headers
        sent = False

        async def _receive() -> dict[str, object]:
            nonlocal sent
            if not sent:
                sent = True
                return {"type": "http.request", "body": decomp, "more_body": False}
            return {"type": "http.disconnect"}

        await self.app(scope, _receive, send)  # type: ignore[arg-type]


def create_app(settings: Settings | None = None) -> FastAPI:
    """Build the application. Tests pass their own settings; production uses the environment."""
    settings = settings or get_settings()

    # Configure structured JSON logging
    setup_json_logging(settings.log_level)

    # Debug tracebacks are strictly disabled unless ENV=local
    env_str = os.environ.get("ENV", settings.app_env).lower()
    is_local_env = env_str in ("local", "loc")
    effective_debug = settings.debug and is_local_env

    application = FastAPI(
        title=settings.app_name,
        version=__version__,
        debug=effective_debug,
        docs_url="/docs" if settings.docs_enabled else None,
        redoc_url=None,
        openapi_url="/openapi.json" if settings.docs_enabled else None,
        lifespan=app_lifespan,
    )
    application.state.settings = settings

    # Mount Gzip Request, Statement Upload Limit, Request Context, CORS, TrustedHost, and ProxyHeaders Middlewares
    application.add_middleware(GzipRequestMiddleware)
    application.add_middleware(StatementUploadLimitMiddleware)
    application.add_middleware(ClientVersionGateMiddleware)
    application.add_middleware(RequestContextMiddleware)
    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_allowed_origins_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=[
            "Authorization",
            "Content-Type",
            "Content-Encoding",
            "X-Request-ID",
            "X-Float-App-Version",
        ],
    )
    application.add_middleware(
        TrustedHostMiddleware,
        allowed_hosts=settings.allowed_hosts_list or ["localhost", "127.0.0.1"],
    )

    # Global Exception Handlers for Unified Error Format
    @application.exception_handler(AppException)
    async def app_exception_handler(request: Request, exc: AppException) -> JSONResponse:
        req_id = getattr(request.state, "request_id", None)
        payload = format_error_response(
            code=exc.code,
            message=exc.message,
            details=exc.details,
            request_id=req_id,
        )
        if isinstance(exc, PlanLimitException):
            payload["error"]["feature"] = exc.feature
            payload["error"]["limit"] = exc.limit
            payload["error"]["usage"] = exc.usage
            payload["error"]["resets_at"] = exc.resets_at
        return JSONResponse(status_code=exc.status_code, content=payload)

    @application.exception_handler(RequestValidationError)
    async def validation_exception_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
        req_id = getattr(request.state, "request_id", None)
        return JSONResponse(
            status_code=422,
            content=format_error_response(
                code="VALIDATION_ERROR",
                message="Request payload validation failed",
                details=sanitize_validation_errors(list(exc.errors())),
                request_id=req_id,
            ),
        )

    @application.exception_handler(StarletteHTTPException)
    async def http_exception_handler(request: Request, exc: StarletteHTTPException) -> JSONResponse:
        req_id = getattr(request.state, "request_id", None)
        code = "NOT_FOUND" if exc.status_code == 404 else "HTTP_ERROR"
        return JSONResponse(
            status_code=exc.status_code,
            content=format_error_response(
                code=code,
                message=str(exc.detail),
                request_id=req_id,
            ),
        )

    @application.exception_handler(OperationalError)
    async def db_operational_error_handler(request: Request, _exc: OperationalError) -> JSONResponse:
        req_id = getattr(request.state, "request_id", None)
        return JSONResponse(
            status_code=503,
            content=format_error_response(
                code="DATABASE_UNAVAILABLE",
                message="Database is temporarily unavailable. Please retry shortly.",
                request_id=req_id,
            ),
        )

    @application.exception_handler(Exception)
    async def generic_exception_handler(request: Request, exc: Exception) -> JSONResponse:
        req_id = getattr(request.state, "request_id", None)
        details: list[dict[str, str]] = []
        if is_local_env and settings.debug:
            details = [{"traceback": traceback.format_exc()}]
        return JSONResponse(
            status_code=500,
            content=format_error_response(
                code="INTERNAL_SERVER_ERROR",
                message="An unexpected server error occurred.",
                details=details,
                request_id=req_id,
            ),
        )

    application.include_router(api_router, prefix=settings.api_v1_prefix)

    if settings.is_local_or_test:
        from app.api.v1.billing import SubscriptionResponse, fake_complete_checkout_endpoint

        application.add_api_route(
            f"{settings.api_v1_prefix}/billing/fake/complete",
            fake_complete_checkout_endpoint,
            methods=["POST"],
            response_model=SubscriptionResponse,
            status_code=200,
            tags=["Billing & Entitlements"],
        )

    from app.api.v1.auth import get_auth_capabilities
    from app.api.v1.health import readiness_check
    from app.api.v1.meta import ClientConfigResponse, get_client_config

    application.add_api_route("/ready", readiness_check, methods=["GET"], tags=["Health"])
    application.add_api_route(
        "/meta/client-config",
        get_client_config,
        methods=["GET"],
        response_model=ClientConfigResponse,
        tags=["Meta"],
    )
    application.add_api_route(
        "/auth/capabilities",
        get_auth_capabilities,
        methods=["GET"],
        tags=["Authentication & Consent"],
    )

    # Mount static assets (logos, branding)
    from pathlib import Path

    from starlette.staticfiles import StaticFiles

    static_dir = Path(__file__).parent / "static"
    if static_dir.exists():
        application.mount("/static", StaticFiles(directory=str(static_dir)), name="static")

    # Conditionally mount SQLAdmin internal administration panel and IP allowlist middleware
    if settings.admin_enabled:
        from app.admin.middleware import AdminIPAllowlistMiddleware
        from app.admin.panel import setup_admin_panel

        application.add_middleware(
            AdminIPAllowlistMiddleware,
            allowed_ips=settings.admin_allowed_ips,
        )
        setup_admin_panel(application, settings)

    # Mount ProxyHeadersMiddleware last so it runs outermost (before TrustedHost & AdminIPAllowlist)
    application.add_middleware(
        ProxyHeadersMiddleware,
        trusted_hosts=settings.trusted_proxy_hosts_list or ["127.0.0.1"],
    )

    return application


app = create_app()
