"""Tests for the background worker, advisory locking, and idempotent jobs."""

from __future__ import annotations

import logging
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from unittest.mock import patch

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_async_session_factory
from app.models.enums import AuthTokenType
from app.models.recurring import RecurringCommitment, RecurringNotification, RecurringOccurrence
from app.models.user import AuthToken, User, UserSession
from app.services.job_runner import (
    cleanup_expired_auth_records,
    dispatch_bill_reminders,
    purge_deleted_users,
    run_all_jobs,
)
from app.services.notifications import NotificationPayload


@pytest.fixture
async def db_session() -> AsyncIterator[AsyncSession]:
    factory = get_async_session_factory()
    async with factory() as session:
        yield session
        await session.rollback()


class _FakeNotificationProvider:
    def __init__(self) -> None:
        self.sent: list[NotificationPayload] = []

    async def send_bill_reminder(self, payload: NotificationPayload) -> bool:
        self.sent.append(payload)
        return True


@pytest.mark.asyncio
async def test_purge_deleted_users_is_idempotent(db_session: AsyncSession) -> None:
    now = datetime(2026, 12, 4, 10, 0, tzinfo=UTC)
    due_user = User(
        id=uuid.uuid4(),
        email="due@example.com",
        normalized_email="due@example.com",
        full_name="Due Purge",
        deletion_requested_at=now - timedelta(days=31),
        deletion_scheduled_for=now - timedelta(hours=1),
    )
    grace_user = User(
        id=uuid.uuid4(),
        email="grace@example.com",
        normalized_email="grace@example.com",
        full_name="Grace Active",
        deletion_requested_at=now - timedelta(days=5),
        deletion_scheduled_for=now + timedelta(days=25),
    )
    active_user = User(
        id=uuid.uuid4(),
        email="active@example.com",
        normalized_email="active@example.com",
        full_name="Normal Active",
    )
    db_session.add_all([due_user, grace_user, active_user])
    await db_session.flush()

    purged_first = await purge_deleted_users(db_session, now=now)
    purged_second = await purge_deleted_users(db_session, now=now)
    await db_session.flush()

    assert purged_first == 1
    assert purged_second == 0

    remaining_ids = set((await db_session.execute(select(User.id))).scalars().all())
    assert due_user.id not in remaining_ids
    assert grace_user.id in remaining_ids
    assert active_user.id in remaining_ids


@pytest.mark.asyncio
async def test_cleanup_expired_auth_records_is_idempotent(db_session: AsyncSession) -> None:
    now = datetime(2026, 12, 4, 10, 0, tzinfo=UTC)
    user = User(
        id=uuid.uuid4(),
        email="authclean@example.com",
        normalized_email="authclean@example.com",
        full_name="Auth Clean",
    )
    db_session.add(user)
    await db_session.flush()

    expired_token = AuthToken(
        identifier_hash="a" * 64,
        token_hash="b" * 64,
        token_type=AuthTokenType.OTP,
        expires_at=now - timedelta(minutes=1),
    )
    valid_token = AuthToken(
        identifier_hash="c" * 64,
        token_hash="d" * 64,
        token_type=AuthTokenType.OTP,
        expires_at=now + timedelta(minutes=10),
    )
    expired_session = UserSession(
        user_id=user.id,
        refresh_token_hash="e" * 64,
        expires_at=now - timedelta(days=1),
    )
    valid_session = UserSession(
        user_id=user.id,
        refresh_token_hash="f" * 64,
        expires_at=now + timedelta(days=7),
    )
    db_session.add_all([expired_token, valid_token, expired_session, valid_session])
    await db_session.flush()

    first = await cleanup_expired_auth_records(db_session, now=now)
    second = await cleanup_expired_auth_records(db_session, now=now)

    assert first == {"tokens_deleted": 1, "sessions_deleted": 1}
    assert second == {"tokens_deleted": 0, "sessions_deleted": 0}


@pytest.mark.asyncio
async def test_dispatch_bill_reminders_idempotent_and_no_pii_in_logs(
    db_session: AsyncSession, caplog: pytest.LogCaptureFixture
) -> None:
    today = date(2099, 6, 1)
    user = User(
        id=uuid.uuid4(),
        email="secret-bill@example.com",
        normalized_email="secret-bill@example.com",
        full_name="Sensitive Bill User",
        phone_number="+919876543210",
    )
    db_session.add(user)
    await db_session.flush()

    commitment = RecurringCommitment(
        user_id=user.id,
        name="Secret Rent",
        category="housing",
        expected_amount=Decimal("24500.00"),
        frequency="monthly",
        due_rule_day=(today + timedelta(days=1)).day,
        is_active=True,
    )
    db_session.add(commitment)
    await db_session.flush()

    occurrence = RecurringOccurrence(
        commitment_id=commitment.id,
        user_id=user.id,
        due_date=today + timedelta(days=1),
        expected_amount=Decimal("24500.00"),
        status="upcoming",
    )
    db_session.add(occurrence)
    await db_session.flush()

    provider = _FakeNotificationProvider()
    with caplog.at_level(logging.INFO):
        sent_first = await dispatch_bill_reminders(db_session, provider=provider, as_of=today)
        sent_second = await dispatch_bill_reminders(db_session, provider=provider, as_of=today)

    assert sent_first == 1
    assert sent_second == 0
    assert len(provider.sent) == 1

    notifs = (
        await db_session.execute(
            select(RecurringNotification).where(RecurringNotification.user_id == user.id)
        )
    ).scalars().all()
    assert len(notifs) == 1

    log_blob = " ".join(
        f"{rec.getMessage()} {getattr(rec, '__dict__', {})}" for rec in caplog.records
    )
    assert "secret-bill@example.com" not in log_blob
    assert "+919876543210" not in log_blob
    assert "Sensitive Bill User" not in log_blob
    assert "24500" not in log_blob
    assert "Secret Rent" not in log_blob


@pytest.mark.asyncio
async def test_run_all_jobs_skips_when_advisory_lock_held(db_session: AsyncSession) -> None:
    @asynccontextmanager
    async def _busy_lock(*_args, **_kwargs):
        yield False

    with patch("app.services.job_runner.advisory_lock", _busy_lock):
        result = await run_all_jobs(db_session)

    assert result == {"skipped": True}
