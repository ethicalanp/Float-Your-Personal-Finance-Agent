import uuid
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.admin import AdminAuditLog
from app.models.enums import AuditActor
from app.models.protect import AuditTrail


async def record_admin_action_audit(
    session: AsyncSession,
    *,
    admin_identity: str,
    action: str,
    result: str,
    target_user_id: uuid.UUID | None = None,
    reason_code: str | None = None,
    request_id: str | None = None,
    source_ip: str | None = None,
) -> AdminAuditLog:
    """Append an entry to the append-only admin_audit_log table (zero PII).

    Never pass emails, phone numbers, tokens, or message content.
    """
    entry = AdminAuditLog(
        id=uuid.uuid4(),
        admin_identity=admin_identity[:128],
        action=action[:64],
        target_user_id=target_user_id,
        result=result[:32],
        reason_code=reason_code[:64] if reason_code else None,
        request_id=request_id[:64] if request_id else None,
        source_ip=source_ip[:64] if source_ip else None,
    )
    session.add(entry)
    await session.flush()
    return entry


async def record_admin_audit(
    session: AsyncSession,
    admin_id: str | uuid.UUID | None,
    action: str,
    resource_type: str,
    resource_id: str | None = None,
    admin_username: str | None = None,
    user_id: uuid.UUID | None = None,
    metadata: dict[str, Any] | None = None,
) -> AuditTrail:
    """Record an administrative operation in the immutable AuditTrail table.

    Never stores raw user content or secret tokens.
    """
    safe_metadata = {
        "admin_id": str(admin_id) if admin_id else "unknown",
        "admin_username": admin_username or "admin",
        **(metadata or {}),
    }

    entry = AuditTrail(
        id=uuid.uuid4(),
        user_id=user_id,
        actor=AuditActor.SYSTEM,
        action=action,
        resource_type=resource_type,
        resource_id=resource_id,
        metadata_json=safe_metadata,
    )
    session.add(entry)
    await session.flush()
    return entry
