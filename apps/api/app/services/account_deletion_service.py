"""Shared DPDP account-deletion service used by both self-service profile delete and admin delete."""

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.conversations import Conversation, Message
from app.models.enums import AuthAuditEventType
from app.models.plan import MerchantCategoryRule, Transaction, TransactionImport, UserCategory
from app.models.protect import AuditTrail, RecoveryCase, RecoveryReminder
from app.models.subscriptions_networth import (
    NetWorthItem,
    NetWorthSnapshot,
    SubscriptionLeakDecision,
)
from app.models.user import AuthAuditLog, User, UserSession
from app.services.auth_audit import log_auth_event


@dataclass(frozen=True)
class AccountDeletionResult:
    deletion_requested_at: datetime
    deletion_scheduled_for: datetime
    grace_period_days: int
    active_subscription_warning: str | None


async def schedule_user_account_deletion(
    db: AsyncSession,
    user: User,
    *,
    grace_days: int = 30,
    client_ip: str | None = None,
    reason: str = "dpdp_account_deletion_requested",
) -> AccountDeletionResult:
    """DPDP erasure flow: revokes all sessions, purges conversations & sensitive records,

    anonymizes audit identifiers, and schedules final deletion after the grace period.
    Caller is responsible for committing the session (or this commits if needed; we commit here
    to match the existing profile endpoint contract).
    """
    now = datetime.now(UTC)
    effective_grace_days = max(1, grace_days)
    scheduled_for = now + timedelta(days=effective_grace_days)

    user.deletion_requested_at = now
    user.deletion_scheduled_for = scheduled_for

    # 1. Revoke all active sessions and refresh tokens
    await db.execute(update(UserSession).where(UserSession.user_id == user.id).values(is_revoked=True))

    # 2. Purge conversations & messages
    conv_ids = (await db.execute(select(Conversation.id).where(Conversation.user_id == user.id))).scalars().all()
    if conv_ids:
        await db.execute(delete(Message).where(Message.conversation_id.in_(conv_ids)))
        await db.execute(delete(Conversation).where(Conversation.id.in_(conv_ids)))

    # 2b. Purge sensitive net worth, subscription leak decisions & SMS-sourced transactions
    await db.execute(delete(Transaction).where(Transaction.user_id == user.id, Transaction.source == "sms"))
    await db.execute(
        delete(TransactionImport).where(TransactionImport.user_id == user.id, TransactionImport.source == "sms")
    )
    await db.execute(delete(NetWorthSnapshot).where(NetWorthSnapshot.user_id == user.id))
    await db.execute(delete(NetWorthItem).where(NetWorthItem.user_id == user.id))
    await db.execute(delete(SubscriptionLeakDecision).where(SubscriptionLeakDecision.user_id == user.id))
    await db.execute(delete(RecoveryReminder).where(RecoveryReminder.user_id == user.id))
    await db.execute(delete(RecoveryCase).where(RecoveryCase.user_id == user.id))
    await db.execute(delete(MerchantCategoryRule).where(MerchantCategoryRule.user_id == user.id))
    await db.execute(delete(UserCategory).where(UserCategory.user_id == user.id))

    # 3. Anonymize audit identifiers
    await db.execute(
        update(AuditTrail).where(AuditTrail.user_id == user.id).values(user_id=None, metadata_json={"anonymized": True})
    )
    await db.execute(
        update(AuthAuditLog)
        .where(AuthAuditLog.user_id == user.id)
        .values(user_id=None, identifier_hash=None, ip_address_mask=None, user_agent=None, metadata_json=None)
    )

    await log_auth_event(
        db=db,
        event_type=AuthAuditEventType.LOGOUT_ALL,
        user_id=None,
        ip_address=client_ip,
        user_agent=None,
        metadata={"reason": reason},
    )
    await db.commit()

    from app.services.entitlements_service import get_effective_subscription

    _plan_id, active_sub = await get_effective_subscription(db, user.id)
    sub_warning: str | None = None
    if active_sub is not None:
        sub_warning = (
            "You have an active Float Premium subscription. Deleting your account will end remaining access "
            "without automatic refund."
        )

    return AccountDeletionResult(
        deletion_requested_at=now,
        deletion_scheduled_for=scheduled_for,
        grace_period_days=effective_grace_days,
        active_subscription_warning=sub_warning,
    )
