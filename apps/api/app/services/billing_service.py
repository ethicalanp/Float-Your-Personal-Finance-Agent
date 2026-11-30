from __future__ import annotations

import hashlib
import hmac
import json
import logging
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any, Protocol

import httpx
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import BadRequestException, NotFoundException, ServiceUnavailableException
from app.models.billing import BillingNotification, PaymentEvent, Plan, Subscription
from app.models.enums import AuditActor
from app.models.protect import AuditTrail
from app.models.user import User
from app.services.entitlements_service import IST

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class ProviderOrder:
    order_id: str
    amount_paise: int
    currency: str
    checkout_payload: dict[str, Any]


class PaymentProvider(Protocol):
    name: str

    async def create_order(
        self,
        *,
        amount_paise: int,
        currency: str,
        receipt: str,
        notes: dict[str, str],
    ) -> ProviderOrder: ...

    def verify_webhook_signature(self, raw_body: bytes, signature: str | None) -> bool: ...


class FakePaymentProvider:
    """Local/test-only instant payment provider. Never allowed in production."""

    name = "fake"

    async def create_order(
        self,
        *,
        amount_paise: int,
        currency: str,
        receipt: str,
        notes: dict[str, str],
    ) -> ProviderOrder:
        order_id = f"fake_order_{uuid.uuid4().hex[:16]}"
        return ProviderOrder(
            order_id=order_id,
            amount_paise=amount_paise,
            currency=currency,
            checkout_payload={
                "provider": "fake",
                "order_id": order_id,
                "amount_paise": amount_paise,
                "currency": currency,
                "receipt": receipt,
            },
        )

    def verify_webhook_signature(self, raw_body: bytes, signature: str | None) -> bool:
        if not signature or not signature.strip():
            return False
        expected = hmac.new(b"fake_webhook_secret", raw_body, hashlib.sha256).hexdigest()
        return hmac.compare_digest(expected, signature.strip())


class RazorpayAdapter:
    """Razorpay hosted checkout + HMAC webhook adapter (no card data on our servers)."""

    name = "razorpay"

    def __init__(self, key_id: str, key_secret: str, webhook_secret: str) -> None:
        self.key_id = key_id
        self.key_secret = key_secret
        self.webhook_secret = webhook_secret

    async def create_order(
        self,
        *,
        amount_paise: int,
        currency: str,
        receipt: str,
        notes: dict[str, str],
    ) -> ProviderOrder:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(
                "https://api.razorpay.com/v1/orders",
                auth=(self.key_id, self.key_secret),
                json={
                    "amount": amount_paise,
                    "currency": currency,
                    "receipt": receipt[:40],
                    "notes": notes,
                },
            )
        if resp.status_code >= 400:
            raise ServiceUnavailableException(
                "Payment provider order creation failed.",
                code="PAYMENT_PROVIDER_ERROR",
            )
        data = resp.json()
        order_id = str(data.get("id", ""))
        if not order_id:
            raise ServiceUnavailableException(
                "Payment provider returned invalid order response.",
                code="PAYMENT_PROVIDER_ERROR",
            )
        return ProviderOrder(
            order_id=order_id,
            amount_paise=amount_paise,
            currency=currency,
            checkout_payload={
                "provider": "razorpay",
                "key_id": self.key_id,
                "order_id": order_id,
                "amount_paise": amount_paise,
                "currency": currency,
                "name": "Float Personal Finance",
                "description": "Float Premium Annual",
            },
        )

    def verify_webhook_signature(self, raw_body: bytes, signature: str | None) -> bool:
        if not signature or not self.webhook_secret:
            return False
        expected = hmac.new(self.webhook_secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
        return hmac.compare_digest(expected, signature.strip())


def get_payment_provider(settings: Settings) -> PaymentProvider:
    if settings.payment_provider == "disabled":
        raise ServiceUnavailableException(
            "Payment gateway is currently disabled.",
            code="PAYMENT_GATEWAY_DISABLED",
        )
    if settings.payment_provider == "fake":
        if not settings.is_local_or_test:
            raise ServiceUnavailableException(
                "Fake payment provider is restricted to local/test environments.",
                code="PAYMENT_GATEWAY_DISABLED",
            )
        return FakePaymentProvider()
    if settings.payment_provider == "razorpay":
        key_id = (settings.razorpay_key_id or "").strip()
        key_secret = settings.razorpay_key_secret.get_secret_value().strip() if settings.razorpay_key_secret else ""
        wh_secret = (
            settings.razorpay_webhook_secret.get_secret_value().strip() if settings.razorpay_webhook_secret else ""
        )
        if not key_id or not key_secret or not wh_secret:
            raise ServiceUnavailableException(
                "Razorpay credentials are not configured.",
                code="PAYMENT_GATEWAY_DISABLED",
            )
        return RazorpayAdapter(key_id=key_id, key_secret=key_secret, webhook_secret=wh_secret)
    raise ServiceUnavailableException("Unsupported payment provider.", code="PAYMENT_GATEWAY_DISABLED")


def _insert_for_db(db: AsyncSession, model: Any) -> Any:
    if db.bind is not None and db.bind.dialect.name == "sqlite":
        return sqlite_insert(model)
    return pg_insert(model)


async def _record_billing_audit(
    db: AsyncSession,
    *,
    user_id: uuid.UUID | None,
    action: str,
    resource_id: str | None = None,
    metadata: dict[str, Any],
) -> None:
    db.add(
        AuditTrail(
            user_id=user_id,
            actor=AuditActor.USER if user_id else AuditActor.SYSTEM,
            action=action,
            resource_type="subscription",
            resource_id=resource_id,
            metadata_json=metadata,
        )
    )


async def create_checkout(
    db: AsyncSession,
    user: User,
    plan_id: str,
    settings: Settings,
) -> dict[str, Any]:
    provider = get_payment_provider(settings)
    plan = (await db.execute(select(Plan).where(Plan.id == plan_id, Plan.is_active.is_(True)))).scalar_one_or_none()
    if plan is None or plan.price_paise <= 0:
        raise BadRequestException("Requested billing plan is invalid or unavailable.")

    now_utc = datetime.now(timezone.utc)
    subscription = Subscription(
        user_id=user.id,
        plan_id=plan.id,
        status="pending",
        provider=provider.name,
        price_paid_paise=plan.price_paise,
        cancel_at_period_end=False,
        created_at=now_utc,
        updated_at=now_utc,
    )
    db.add(subscription)
    await db.flush()

    order = await provider.create_order(
        amount_paise=plan.price_paise,
        currency=plan.currency,
        receipt=f"sub_{subscription.id.hex[:24]}",
        notes={"plan_id": plan.id, "subscription_id": str(subscription.id)},
    )
    subscription.provider_order_id = order.order_id
    subscription.updated_at = datetime.now(timezone.utc)

    await _record_billing_audit(
        db,
        user_id=user.id,
        action="billing_checkout_created",
        metadata={"subscription_id": str(subscription.id), "plan_id": plan.id, "provider": provider.name},
    )
    await db.commit()
    await db.refresh(subscription)

    return {
        "subscription_id": str(subscription.id),
        "plan_id": plan.id,
        "provider": provider.name,
        "amount_paise": plan.price_paise,
        "currency": plan.currency,
        "tax_inclusive": plan.tax_inclusive,
        "checkout_payload": order.checkout_payload,
    }


async def _activate_subscription(
    db: AsyncSession,
    subscription: Subscription,
    *,
    payment_id: str | None,
    now_utc: datetime,
) -> None:
    if subscription.status == "refunded":
        return
    plan = (await db.execute(select(Plan).where(Plan.id == subscription.plan_id))).scalar_one()
    duration_days = max(1, int(plan.duration_days or 365))
    subscription.status = "active"
    if subscription.period_start is None:
        subscription.period_start = now_utc
    subscription.period_end = now_utc + timedelta(days=duration_days)
    if payment_id:
        subscription.provider_payment_id = payment_id
    subscription.updated_at = now_utc


async def complete_fake_checkout(
    db: AsyncSession,
    user: User,
    subscription_id: uuid.UUID,
    settings: Settings,
) -> Subscription:
    if not settings.is_local_or_test or settings.payment_provider != "fake":
        raise ServiceUnavailableException("Fake checkout is not enabled.", code="PAYMENT_GATEWAY_DISABLED")

    sub = (
        await db.execute(
            select(Subscription).where(Subscription.id == subscription_id, Subscription.user_id == user.id)
        )
    ).scalar_one_or_none()
    if sub is None:
        raise NotFoundException("Subscription not found")
    if sub.provider != "fake":
        raise BadRequestException("Subscription does not use fake provider")

    now_utc = datetime.now(timezone.utc)
    if sub.status != "active":
        payment_id = f"fake_pay_{uuid.uuid4().hex[:16]}"
        await _activate_subscription(db, sub, payment_id=payment_id, now_utc=now_utc)
        stmt = (
            _insert_for_db(db, PaymentEvent)
            .values(
                provider="fake",
                provider_event_id=f"fake_evt_{sub.id}",
                event_type="payment.captured",
                payload_hash=hashlib.sha256(str(sub.id).encode("utf-8")).hexdigest(),
                subscription_id=sub.id,
                processed_at=now_utc,
            )
            .on_conflict_do_nothing(index_elements=["provider_event_id"])
        )
        await db.execute(stmt)
        await _record_billing_audit(
            db,
            user_id=user.id,
            action="billing_subscription_activated",
            metadata={"subscription_id": str(sub.id), "plan_id": sub.plan_id, "provider": "fake"},
        )
        await db.commit()
        await db.refresh(sub)
    return sub


async def process_webhook(
    db: AsyncSession,
    *,
    provider_name: str,
    raw_body: bytes,
    signature: str | None,
    event_id_header: str | None,
    settings: Settings,
) -> dict[str, str]:
    if provider_name != settings.payment_provider:
        raise BadRequestException("Webhook provider mismatch")
    provider = get_payment_provider(settings)
    if not provider.verify_webhook_signature(raw_body, signature):
        logger.warning("Rejected billing webhook due to invalid signature (provider=%s)", provider_name)
        raise BadRequestException("Invalid webhook signature")

    try:
        payload = json.loads(raw_body.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise BadRequestException("Malformed webhook JSON") from exc

    payload_hash = hashlib.sha256(raw_body).hexdigest()
    event_type = str(payload.get("event") or payload.get("event_type") or "")
    provider_event_id = str(
        event_id_header
        or payload.get("id")
        or payload.get("event_id")
        or f"{provider_name}:{event_type}:{payload_hash[:24]}"
    )

    # Extract order_id / payment_id across Razorpay or simplified webhook envelope
    payment_entity = ((payload.get("payload") or {}).get("payment") or {}).get("entity") or {}
    order_entity = ((payload.get("payload") or {}).get("order") or {}).get("entity") or {}
    order_id = str(
        payment_entity.get("order_id") or order_entity.get("id") or payload.get("order_id") or ""
    )
    payment_id = str(payment_entity.get("id") or payload.get("payment_id") or "")

    sub: Subscription | None = None
    if order_id:
        sub = (
            await db.execute(select(Subscription).where(Subscription.provider_order_id == order_id).limit(1))
        ).scalar_one_or_none()

    now_utc = datetime.now(timezone.utc)
    insert_evt = (
        _insert_for_db(db, PaymentEvent)
        .values(
            provider=provider_name,
            provider_event_id=provider_event_id,
            event_type=event_type or "unknown",
            payload_hash=payload_hash,
            subscription_id=sub.id if sub else None,
            processed_at=now_utc,
        )
        .on_conflict_do_nothing(index_elements=["provider_event_id"])
        .returning(PaymentEvent.id)
    )
    evt_id = (await db.execute(insert_evt)).scalar_one_or_none()
    if evt_id is None:
        return {"status": "already_processed"}

    if sub is not None:
        if event_type in ("payment.captured", "order.paid"):
            # Out-of-order tolerant: never overwrite a refunded subscription
            if sub.status in ("pending", "expired"):
                await _activate_subscription(db, sub, payment_id=payment_id or None, now_utc=now_utc)
                await _record_billing_audit(
                    db,
                    user_id=sub.user_id,
                    action="billing_subscription_activated",
                    metadata={"subscription_id": str(sub.id), "provider": provider_name, "event_type": event_type},
                )
        elif event_type in ("payment.refunded", "refund.processed"):
            sub.status = "refunded"
            sub.cancel_at_period_end = True
            sub.updated_at = now_utc
            await _record_billing_audit(
                db,
                user_id=sub.user_id,
                action="billing_subscription_refunded",
                metadata={"subscription_id": str(sub.id), "provider": provider_name, "event_type": event_type},
            )

    await db.commit()
    return {"status": "processed"}


async def get_user_subscription(db: AsyncSession, user_id: uuid.UUID) -> Subscription | None:
    res = await db.execute(
        select(Subscription)
        .where(Subscription.user_id == user_id)
        .order_by(Subscription.created_at.desc())
        .limit(1)
    )
    return res.scalar_one_or_none()


async def cancel_user_subscription(db: AsyncSession, user_id: uuid.UUID) -> Subscription:
    now_utc = datetime.now(timezone.utc)
    sub = (
        await db.execute(
            select(Subscription)
            .where(
                Subscription.user_id == user_id,
                Subscription.status == "active",
                Subscription.period_end > now_utc,
            )
            .order_by(Subscription.period_end.desc())
            .limit(1)
        )
    ).scalar_one_or_none()
    if sub is None:
        raise NotFoundException("Active subscription not found")

    sub.cancel_at_period_end = True
    sub.cancelled_at = now_utc
    sub.updated_at = now_utc
    await _record_billing_audit(
        db,
        user_id=user_id,
        action="billing_subscription_cancelled",
        metadata={"subscription_id": str(sub.id)},
    )
    await db.commit()
    await db.refresh(sub)
    return sub


async def list_user_invoices(db: AsyncSession, user_id: uuid.UUID) -> list[dict[str, Any]]:
    res = await db.execute(
        select(Subscription)
        .where(
            Subscription.user_id == user_id,
            Subscription.status.in_(["active", "expired", "cancelled", "refunded"]),
        )
        .order_by(Subscription.created_at.desc())
        .limit(24)
    )
    subs = res.scalars().all()
    invoices: list[dict[str, Any]] = []
    for s in subs:
        invoices.append(
            {
                "invoice_number": f"FLT-{s.created_at.strftime('%Y%m')}-{s.id.hex[:6].upper()}",
                "subscription_id": str(s.id),
                "plan_id": s.plan_id,
                "amount_paise": s.price_paid_paise,
                "currency": "INR",
                "tax_inclusive": True,
                "status": "refunded" if s.status == "refunded" else "paid",
                "issued_at": (s.period_start or s.created_at).astimezone(IST).isoformat(),
            }
        )
    return invoices


async def run_subscription_lifecycle_job(db: AsyncSession, now: datetime | None = None) -> dict[str, int]:
    """Expire elapsed subscriptions and emit 14d/7d/1d renewal reminders in IST."""
    now_utc = now or datetime.now(timezone.utc)
    if now_utc.tzinfo is None:
        now_utc = now_utc.replace(tzinfo=timezone.utc)
    now_ist = now_utc.astimezone(IST)

    # 1. Expire elapsed active subscriptions
    expired_subs = (
        await db.execute(
            select(Subscription).where(Subscription.status == "active", Subscription.period_end <= now_utc)
        )
    ).scalars().all()
    expired_count = 0
    for sub in expired_subs:
        sub.status = "expired"
        sub.updated_at = now_utc
        await db.execute(
            _insert_for_db(db, BillingNotification)
            .values(
                user_id=sub.user_id,
                subscription_id=sub.id,
                notification_type="subscription_expired",
                channel="in_app",
                title="Float Premium expired",
                message_masked=(
                    "Your Float Premium plan has ended. Your existing data remains safe and readable."
                ),
                is_read=False,
                sent_at=now_utc,
            )
            .on_conflict_do_nothing(index_elements=["subscription_id", "notification_type", "channel"])
        )
        await _record_billing_audit(
            db,
            user_id=sub.user_id,
            action="billing_subscription_expired",
            metadata={"subscription_id": str(sub.id)},
        )
        expired_count += 1

    # 2. Renewal reminders at 14, 7, 1 days before period_end
    active_subs = (
        await db.execute(
            select(Subscription).where(Subscription.status == "active", Subscription.period_end > now_utc)
        )
    ).scalars().all()
    reminders_sent = 0
    for sub in active_subs:
        if not sub.period_end:
            continue
        days_left = (sub.period_end.astimezone(IST).date() - now_ist.date()).days
        for threshold in (14, 7, 1):
            if days_left <= threshold:
                notif_type = f"renewal_reminder_{threshold}d"
                res = await db.execute(
                    _insert_for_db(db, BillingNotification)
                    .values(
                        user_id=sub.user_id,
                        subscription_id=sub.id,
                        notification_type=notif_type,
                        channel="in_app",
                        title=f"Float Premium expires in {days_left} day(s)",
                        message_masked=(
                            f"Your annual Float Premium access ends on "
                            f"{sub.period_end.astimezone(IST).strftime('%d %b %Y')}."
                        ),
                        is_read=False,
                        sent_at=now_utc,
                    )
                    .on_conflict_do_nothing(index_elements=["subscription_id", "notification_type", "channel"])
                    .returning(BillingNotification.id)
                )
                if res.scalar_one_or_none() is not None:
                    reminders_sent += 1
                break

    await db.commit()
    return {"expired": expired_count, "reminders_sent": reminders_sent}


async def get_admin_subscription_counts(db: AsyncSession) -> dict[str, int]:
    rows = (
        await db.execute(select(Subscription.status, func.count(Subscription.id)).group_by(Subscription.status))
    ).all()
    return {str(status): int(cnt) for status, cnt in rows}
