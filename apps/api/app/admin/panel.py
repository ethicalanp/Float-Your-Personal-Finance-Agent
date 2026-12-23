import hmac
import time
import uuid
from collections import defaultdict
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from sqladmin import Admin
from sqladmin.authentication import login_required
from sqlalchemy import func, select
from starlette.requests import Request
from starlette.responses import JSONResponse, RedirectResponse, Response

from app.admin.audit import record_admin_action_audit
from app.admin.auth import AdminAuth
from app.admin.views import (
    ADMIN_ALLOWED_VIEWS,
    PROHIBITED_MODELS,
    USER_ALLOWED_COLUMNS,
    USER_SENSITIVE_FORBIDDEN_COLUMNS,
)
from app.core.config import Settings, get_settings
from app.db.session import get_async_session_factory
from app.models.admin import AdminUser
from app.models.enums import ConsentType
from app.models.knowledge import KnowledgeChunk, KnowledgeDocument
from app.models.protect import VerifiedContact
from app.models.user import Consent, User
from app.services.account_deletion_service import schedule_user_account_deletion
from app.services.billing_service import get_admin_subscription_counts
from app.services.session_service import revoke_all_user_sessions

_ADMIN_ACTION_TIMESTAMPS: dict[str, list[float]] = defaultdict(list)
_ADMIN_ACTION_WINDOW_SECONDS = 60.0
_ADMIN_ACTION_MAX_PER_WINDOW = 10


def _is_admin_action_rate_limited(admin_key: str) -> bool:
    now = time.time()
    recent = [t for t in _ADMIN_ACTION_TIMESTAMPS[admin_key] if now - t < _ADMIN_ACTION_WINDOW_SECONDS]
    _ADMIN_ACTION_TIMESTAMPS[admin_key] = recent
    if len(recent) >= _ADMIN_ACTION_MAX_PER_WINDOW:
        return True
    recent.append(now)
    return False


def _validate_admin_csrf(request: Request, submitted_token: str) -> bool:
    session_token = request.session.get("admin_csrf_token")
    if not session_token or not isinstance(session_token, str) or not submitted_token:
        return False
    return hmac.compare_digest(session_token, submitted_token)


def _admin_identity(request: Request) -> str:
    admin_id = str(request.session.get("admin_id", "unknown"))[:8]
    admin_username = str(request.session.get("admin_username", "admin"))
    return f"admin:{admin_username}:{admin_id}"


async def _check_protected_target(
    session: Any,
    target_user: User,
    acting_admin_id: str,
    acting_admin_username: str,
) -> str | None:
    """Return a non-PII refusal reason_code if target_user is self, another admin, or the last admin."""
    target_email = (target_user.normalized_email or "").strip().lower()
    acting_username_lower = acting_admin_username.strip().lower()

    # 1. Self check
    if str(target_user.id) == acting_admin_id or (target_email and target_email == acting_username_lower):
        return "self_action_forbidden"

    # 2. Target matches an AdminUser account (by id or username == normalized_email)
    matching_admin_stmt = select(AdminUser).where(AdminUser.id == target_user.id)
    if target_email:
        matching_admin_stmt = select(AdminUser).where(
            (AdminUser.id == target_user.id) | (func.lower(AdminUser.username) == target_email)
        )
    matching_admin = (await session.execute(matching_admin_stmt)).scalars().first()
    if matching_admin is not None:
        active_admin_count = (
            await session.execute(select(func.count(AdminUser.id)).where(AdminUser.is_active.is_(True)))
        ).scalar() or 0
        if active_admin_count <= 1:
            return "last_admin_forbidden"
        return "target_is_admin"

    return None


class FloatAdmin(Admin):
    """Customized SQLAdmin class with operational dashboard metrics and controlled user actions."""

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)
        self.admin.add_route(
            "/user/actions/toggle-active",
            self.post_toggle_user_active,
            methods=["POST"],
            name="user_toggle_active",
        )
        self.admin.add_route(
            "/user/actions/delete-user",
            self.post_delete_user,
            methods=["POST"],
            name="user_delete",
        )

    @login_required
    async def index(self, request: Request) -> Response:
        session_factory = get_async_session_factory()
        doc_status_counts: dict[str, int] = {}
        published_chunk_count: int = 0
        last_ingestion_time: str | None = None
        verified_contacts_count: int = 0
        now = datetime.now(UTC)
        cutoff_7d = now - timedelta(days=7)
        cutoff_30d = now - timedelta(days=30)

        async with session_factory() as session:
            # 1. Documents by lifecycle status
            stmt_status = select(
                KnowledgeDocument.status,
                func.count(KnowledgeDocument.id),
            ).group_by(KnowledgeDocument.status)
            res_status = await session.execute(stmt_status)
            for status, count in res_status.all():
                doc_status_counts[status] = count

            # 2. Published chunks count
            stmt_chunks = (
                select(func.count(KnowledgeChunk.id))
                .join(KnowledgeDocument, KnowledgeChunk.document_id == KnowledgeDocument.id)
                .where(KnowledgeDocument.status == "published")
            )
            res_chunks = await session.execute(stmt_chunks)
            published_chunk_count = res_chunks.scalar() or 0

            # 3. Last ingestion time
            stmt_last_ingest = select(func.max(KnowledgeDocument.created_at))
            res_last_ingest = await session.execute(stmt_last_ingest)
            last_dt = res_last_ingest.scalar()
            if last_dt:
                last_ingestion_time = last_dt.strftime("%Y-%m-%d %H:%M:%S UTC")

            # 4. Verified contacts count
            stmt_contacts = select(func.count(VerifiedContact.id))
            res_contacts = await session.execute(stmt_contacts)
            verified_contacts_count = res_contacts.scalar() or 0

            # 5. User counts (strictly counts only, zero financial or conversation data)
            total_users = (await session.execute(select(func.count(User.id)))).scalar() or 0
            users_7d = (
                await session.execute(select(func.count(User.id)).where(User.created_at >= cutoff_7d))
            ).scalar() or 0
            users_30d = (
                await session.execute(select(func.count(User.id)).where(User.created_at >= cutoff_30d))
            ).scalar() or 0
            active_users = (
                await session.execute(select(func.count(User.id)).where(User.is_active.is_(True)))
            ).scalar() or 0
            disabled_users = (
                await session.execute(select(func.count(User.id)).where(User.is_active.is_(False)))
            ).scalar() or 0
            ai_consented_users = (
                await session.execute(
                    select(func.count(func.distinct(Consent.user_id))).where(
                        Consent.consent_type == ConsentType.AI_DATA_PROCESSING,
                        Consent.revoked_at.is_(None),
                    )
                )
            ).scalar() or 0

        user_metrics = {
            "total_users": total_users,
            "new_7d": users_7d,
            "new_30d": users_30d,
            "active": active_users,
            "disabled": disabled_users,
            "ai_consented": ai_consented_users,
        }

        context = {
            "request": request,
            "title": self.title,
            "doc_status_counts": doc_status_counts,
            "published_chunk_count": published_chunk_count,
            "last_ingestion_time": last_ingestion_time,
            "verified_contacts_count": verified_contacts_count,
            "user_metrics": user_metrics,
            "subscription_counts": await get_admin_subscription_counts(session),
        }
        return await self.templates.TemplateResponse(request, "sqladmin/index.html", context)

    @login_required
    async def post_toggle_user_active(self, request: Request) -> Response:
        form = await request.form()
        csrf_token = str(form.get("csrf_token", ""))
        raw_user_id = str(form.get("user_id", "")).strip()
        target_state = str(form.get("target_state", "")).strip().lower()

        admin_id = str(request.session.get("admin_id", ""))
        admin_username = str(request.session.get("admin_username", "admin"))
        identity = _admin_identity(request)
        source_ip = request.client.host if request.client else None
        request_id = getattr(request.state, "request_id", None)
        session_factory = get_async_session_factory()

        target_uuid: uuid.UUID | None = None
        try:
            target_uuid = uuid.UUID(raw_user_id)
        except ValueError:
            target_uuid = None

        action_name = "user_disable" if target_state == "disable" else "user_enable"

        if not _validate_admin_csrf(request, csrf_token):
            async with session_factory() as session:
                await record_admin_action_audit(
                    session,
                    admin_identity=identity,
                    action=action_name,
                    target_user_id=target_uuid,
                    result="refused",
                    reason_code="csrf_invalid",
                    request_id=request_id,
                    source_ip=source_ip,
                )
                await session.commit()
            return JSONResponse({"error": {"code": "CSRF_INVALID", "message": "Invalid CSRF token."}}, status_code=403)

        if _is_admin_action_rate_limited(admin_id or identity):
            async with session_factory() as session:
                await record_admin_action_audit(
                    session,
                    admin_identity=identity,
                    action=action_name,
                    target_user_id=target_uuid,
                    result="refused",
                    reason_code="rate_limited",
                    request_id=request_id,
                    source_ip=source_ip,
                )
                await session.commit()
            return JSONResponse(
                {"error": {"code": "RATE_LIMITED", "message": "Too many admin actions. Try again shortly."}},
                status_code=429,
            )

        if target_uuid is None:
            return JSONResponse({"error": {"code": "INVALID_USER_ID", "message": "Invalid user ID."}}, status_code=400)

        async with session_factory() as session:
            user = await session.get(User, target_uuid)
            if not user:
                await record_admin_action_audit(
                    session,
                    admin_identity=identity,
                    action=action_name,
                    target_user_id=target_uuid,
                    result="failed",
                    reason_code="user_not_found",
                    request_id=request_id,
                    source_ip=source_ip,
                )
                await session.commit()
                return JSONResponse({"error": {"code": "NOT_FOUND", "message": "User not found."}}, status_code=404)

            refusal = await _check_protected_target(session, user, admin_id, admin_username)
            if refusal is not None:
                await record_admin_action_audit(
                    session,
                    admin_identity=identity,
                    action=action_name,
                    target_user_id=user.id,
                    result="refused",
                    reason_code=refusal,
                    request_id=request_id,
                    source_ip=source_ip,
                )
                await session.commit()
                return JSONResponse(
                    {"error": {"code": refusal.upper(), "message": "Action refused by admin safety policy."}},
                    status_code=400,
                )

            new_active = target_state == "enable"
            user.is_active = new_active
            if not new_active:
                await revoke_all_user_sessions(session, user.id)

            await record_admin_action_audit(
                session,
                admin_identity=identity,
                action="user_enable" if new_active else "user_disable",
                target_user_id=user.id,
                result="success",
                request_id=request_id,
                source_ip=source_ip,
            )
            await session.commit()

        return RedirectResponse(f"/admin/user/details/{target_uuid}", status_code=303)

    @login_required
    async def post_delete_user(self, request: Request) -> Response:
        form = await request.form()
        csrf_token = str(form.get("csrf_token", ""))
        raw_user_id = str(form.get("user_id", "")).strip()
        confirm_user_id = str(form.get("confirm_user_id", "")).strip()
        confirm_step = str(form.get("confirm_permanent_step", "")).strip().lower()

        admin_id = str(request.session.get("admin_id", ""))
        admin_username = str(request.session.get("admin_username", "admin"))
        identity = _admin_identity(request)
        source_ip = request.client.host if request.client else None
        request_id = getattr(request.state, "request_id", None)
        session_factory = get_async_session_factory()

        target_uuid: uuid.UUID | None = None
        try:
            target_uuid = uuid.UUID(raw_user_id)
        except ValueError:
            target_uuid = None

        if not _validate_admin_csrf(request, csrf_token):
            async with session_factory() as session:
                await record_admin_action_audit(
                    session,
                    admin_identity=identity,
                    action="user_delete",
                    target_user_id=target_uuid,
                    result="refused",
                    reason_code="csrf_invalid",
                    request_id=request_id,
                    source_ip=source_ip,
                )
                await session.commit()
            return JSONResponse({"error": {"code": "CSRF_INVALID", "message": "Invalid CSRF token."}}, status_code=403)

        if _is_admin_action_rate_limited(admin_id or identity):
            async with session_factory() as session:
                await record_admin_action_audit(
                    session,
                    admin_identity=identity,
                    action="user_delete",
                    target_user_id=target_uuid,
                    result="refused",
                    reason_code="rate_limited",
                    request_id=request_id,
                    source_ip=source_ip,
                )
                await session.commit()
            return JSONResponse(
                {"error": {"code": "RATE_LIMITED", "message": "Too many admin actions. Try again shortly."}},
                status_code=429,
            )

        if target_uuid is None:
            return JSONResponse({"error": {"code": "INVALID_USER_ID", "message": "Invalid user ID."}}, status_code=400)

        if confirm_user_id != str(target_uuid) or confirm_step != "yes":
            async with session_factory() as session:
                await record_admin_action_audit(
                    session,
                    admin_identity=identity,
                    action="user_delete",
                    target_user_id=target_uuid,
                    result="refused",
                    reason_code="confirmation_mismatch",
                    request_id=request_id,
                    source_ip=source_ip,
                )
                await session.commit()
            return JSONResponse(
                {
                    "error": {
                        "code": "CONFIRMATION_REQUIRED",
                        "message": "Typed user ID and second confirmation step are required.",
                    }
                },
                status_code=400,
            )

        settings = get_settings()
        async with session_factory() as session:
            user = await session.get(User, target_uuid)
            if not user:
                await record_admin_action_audit(
                    session,
                    admin_identity=identity,
                    action="user_delete",
                    target_user_id=target_uuid,
                    result="failed",
                    reason_code="user_not_found",
                    request_id=request_id,
                    source_ip=source_ip,
                )
                await session.commit()
                return JSONResponse({"error": {"code": "NOT_FOUND", "message": "User not found."}}, status_code=404)

            refusal = await _check_protected_target(session, user, admin_id, admin_username)
            if refusal is not None:
                await record_admin_action_audit(
                    session,
                    admin_identity=identity,
                    action="user_delete",
                    target_user_id=user.id,
                    result="refused",
                    reason_code=refusal,
                    request_id=request_id,
                    source_ip=source_ip,
                )
                await session.commit()
                return JSONResponse(
                    {"error": {"code": refusal.upper(), "message": "Action refused by admin safety policy."}},
                    status_code=400,
                )

            await schedule_user_account_deletion(
                db=session,
                user=user,
                grace_days=settings.account_deletion_grace_days,
                client_ip=source_ip,
                reason="admin_dpdp_account_deletion",
            )
            await record_admin_action_audit(
                session,
                admin_identity=identity,
                action="user_delete",
                target_user_id=user.id,
                result="success",
                request_id=request_id,
                source_ip=source_ip,
            )
            await session.commit()

        return RedirectResponse(f"/admin/user/details/{target_uuid}", status_code=303)


def setup_admin_panel(app: Any, settings: Settings, engine: Any = None) -> FloatAdmin | None:
    """Mount SQLAdmin internal panel to FastAPI application if enabled."""
    if not settings.admin_enabled:
        return None

    secret_key = (
        settings.admin_session_secret_key.get_secret_value()
        if settings.admin_session_secret_key
        else settings.jwt_secret_key
    )

    auth_backend = AdminAuth(
        secret_key=secret_key,
        session_expire_seconds=settings.admin_session_expire_seconds,
    )

    if engine is None:
        from sqlalchemy.ext.asyncio import create_async_engine

        engine = create_async_engine(settings.database_url, pool_pre_ping=True)

    templates_dir = str(Path(__file__).parent.parent / "templates")

    admin = FloatAdmin(
        app=app,
        engine=engine,
        base_url="/admin",
        title="Float Admin",
        logo_url="/static/admin/logo.svg",
        templates_dir=templates_dir,
        authentication_backend=auth_backend,
    )

    # Register only permitted operational models with strict safety check
    for view_cls in ADMIN_ALLOWED_VIEWS:
        model_name = getattr(view_cls.model, "__name__", "")
        if model_name in PROHIBITED_MODELS:
            raise RuntimeError(
                f"Security violation: model '{model_name}' is sensitive consumer financial data and "
                "is strictly prohibited from registration in the admin panel."
            )

        # Enforce strict allowlist and read-only invariants for User view
        if model_name == "User":
            if getattr(view_cls, "can_create", True) or getattr(view_cls, "can_edit", True) or \
               getattr(view_cls, "can_delete", True) or getattr(view_cls, "can_export", True):
                raise RuntimeError("Security violation: UserAdmin must be strictly read-only with export disabled.")

            for attr in ("column_list", "column_details_list"):
                raw_cols = getattr(view_cls, attr, [])
                for col in raw_cols:
                    col_name = getattr(col, "name", str(col))
                    if col_name in USER_SENSITIVE_FORBIDDEN_COLUMNS:
                        raise RuntimeError(
                            f"Security violation: Sensitive User column '{col_name}' rendered in {attr}."
                        )
                    if col_name not in USER_ALLOWED_COLUMNS:
                        raise RuntimeError(
                            f"Security violation: User column '{col_name}' in {attr} is not allowlisted."
                        )

        admin.add_model_view(view_cls)

    return admin
