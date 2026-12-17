"""Idempotent background job runner with PostgreSQL advisory locking."""

from __future__ import annotations

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, date, datetime
from typing import Any

from sqlalchemy import delete, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.recurring import RecurringCommitment
from app.models.user import AuthToken, User, UserSession
from app.services.notifications import (
    NotificationPayload,
    NotificationProvider,
    get_notification_provider,
)
from app.services.recurring_service import generate_due_notifications

logger = logging.getLogger("float.worker.jobs")

# Stable 64-bit signed integer key for the single-runner worker cycle lock.
WORKER_ADVISORY_LOCK_KEY = 847_291_001


@asynccontextmanager
async def advisory_lock(db: AsyncSession, lock_key: int = WORKER_ADVISORY_LOCK_KEY) -> AsyncIterator[bool]:
    """Acquire a Postgres session-level advisory lock, yielding True if acquired.

    On non-PostgreSQL dialects (such as SQLite in unit tests), yields True
    so job logic can be tested without Postgres.
    """
    dialect_name = db.bind.dialect.name if db.bind is not None else ""
    if dialect_name != "postgresql":
        yield True
        return

    res = await db.execute(text("SELECT pg_try_advisory_lock(:key)"), {"key": lock_key})
    acquired = bool(res.scalar())
    try:
        yield acquired
    finally:
        if acquired:
            await db.execute(text("SELECT pg_advisory_unlock(:key)"), {"key": lock_key})


async def purge_deleted_users(db: AsyncSession, now: datetime | None = None) -> int:
    """Hard-delete users whose scheduled deletion grace period has elapsed."""
    cutoff = now or datetime.now(UTC)
    stmt = (
        delete(User)
        .where(
            User.deletion_scheduled_for.is_not(None),
            User.deletion_scheduled_for <= cutoff,
        )
        .returning(User.id)
    )
    result = await db.execute(stmt)
    deleted_ids = result.scalars().all()
    count = len(deleted_ids)
    if count:
        logger.info("job_purge_deleted_users_completed", extra={"purged_count": count})
    return count


async def cleanup_expired_auth_records(db: AsyncSession, now: datetime | None = None) -> dict[str, int]:
    """Remove expired OTP/auth tokens and expired user sessions."""
    cutoff = now or datetime.now(UTC)

    token_res = await db.execute(
        delete(AuthToken).where(AuthToken.expires_at <= cutoff).returning(AuthToken.id)
    )
    tokens_deleted = len(token_res.scalars().all())

    session_res = await db.execute(
        delete(UserSession).where(UserSession.expires_at <= cutoff).returning(UserSession.id)
    )
    sessions_deleted = len(session_res.scalars().all())

    if tokens_deleted or sessions_deleted:
        logger.info(
            "job_cleanup_expired_auth_completed",
            extra={
                "tokens_deleted": tokens_deleted,
                "sessions_deleted": sessions_deleted,
            },
        )
    return {"tokens_deleted": tokens_deleted, "sessions_deleted": sessions_deleted}


async def dispatch_bill_reminders(
    db: AsyncSession,
    provider: NotificationProvider | None = None,
    as_of: date | None = None,
) -> int:
    """Generate due recurring bill notifications and dispatch them via the provider."""
    notif_provider = provider or get_notification_provider()
    today = as_of or datetime.now(UTC).date()

    user_stmt = (
        select(User.id, User.notification_preferences)
        .join(RecurringCommitment, RecurringCommitment.user_id == User.id)
        .where(
            User.is_active.is_(True),
            RecurringCommitment.is_active.is_(True),
        )
    )
    rows = (await db.execute(user_stmt)).all()

    seen_users: set[object] = set()
    dispatched = 0
    for user_id, prefs in rows:
        if user_id in seen_users:
            continue
        seen_users.add(user_id)
        if isinstance(prefs, dict) and prefs.get("recurring_reminders") is False:
            continue

        new_notifs = await generate_due_notifications(db, user_id=user_id, as_of=today)
        if new_notifs:
            await db.flush()
        for notif in new_notifs:
            sent = await notif_provider.send_bill_reminder(
                NotificationPayload(
                    user_id=notif.user_id,
                    occurrence_id=notif.occurrence_id,
                    notification_type=notif.notification_type,
                    title=notif.title,
                    message_masked=notif.message_masked,
                )
            )
            if sent:
                dispatched += 1

    if dispatched:
        logger.info("job_dispatch_bill_reminders_completed", extra={"dispatched_count": dispatched})
    return dispatched


async def run_all_jobs(
    db: AsyncSession,
    provider: NotificationProvider | None = None,
    now: datetime | None = None,
) -> dict[str, Any]:
    """Run all periodic maintenance jobs under a single-runner advisory lock."""
    async with advisory_lock(db, WORKER_ADVISORY_LOCK_KEY) as acquired:
        if not acquired:
            logger.info("worker_cycle_skipped_lock_held")
            return {"skipped": True}

        ref_time = now or datetime.now(UTC)
        purged_users = await purge_deleted_users(db, now=ref_time)
        auth_cleanup = await cleanup_expired_auth_records(db, now=ref_time)
        reminders_sent = await dispatch_bill_reminders(db, provider=provider, as_of=ref_time.date())
        await db.commit()
        return {
            "skipped": False,
            "purged_users": purged_users,
            "tokens_deleted": auth_cleanup["tokens_deleted"],
            "sessions_deleted": auth_cleanup["sessions_deleted"],
            "reminders_dispatched": reminders_sent,
        }
