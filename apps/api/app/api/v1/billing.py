from __future__ import annotations

import uuid
from typing import Any

from fastapi import APIRouter, Depends, Header, Request
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.dependencies import get_current_active_user
from app.db.session import get_db
from app.models.billing import BillingNotification
from app.models.user import User
from app.services.billing_service import (
    cancel_user_subscription,
    complete_fake_checkout,
    create_checkout,
    get_user_subscription,
    list_user_invoices,
    process_webhook,
)
from app.services.entitlements_service import IST, get_entitlements_summary

router = APIRouter(tags=["Billing & Entitlements"])


def get_app_settings(request: Request) -> Settings:
    return getattr(request.app.state, "settings", None) or get_settings()


class EntitlementsResponse(BaseModel):
    plan: str
    plan_version: int
    limits: dict[str, Any]
    usage: dict[str, int]
    resets_at: dict[str, str]
    renews_at: str | None = None
    cancel_at_period_end: bool = False


class CheckoutRequest(BaseModel):
    plan_id: str = Field(default="premium_annual", min_length=1, max_length=64)


class CheckoutResponse(BaseModel):
    subscription_id: str
    plan_id: str
    provider: str
    amount_paise: int
    currency: str
    tax_inclusive: bool
    checkout_payload: dict[str, Any]


class FakeCompleteRequest(BaseModel):
    subscription_id: uuid.UUID


class SubscriptionResponse(BaseModel):
    id: str | None = None
    plan_id: str
    status: str
    provider: str | None = None
    period_start: str | None = None
    period_end: str | None = None
    price_paid_paise: int = 0
    cancel_at_period_end: bool = False
    cancelled_at: str | None = None


class InvoiceItemResponse(BaseModel):
    invoice_number: str
    subscription_id: str
    plan_id: str
    amount_paise: int
    currency: str
    tax_inclusive: bool
    status: str
    issued_at: str


@router.get("/me/entitlements", response_model=EntitlementsResponse)
async def get_my_entitlements(
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
) -> EntitlementsResponse:
    summary = await get_entitlements_summary(db, current_user.id)
    return EntitlementsResponse(**summary)


@router.post("/billing/checkout", response_model=CheckoutResponse, status_code=201)
async def create_billing_checkout(
    req: CheckoutRequest,
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> CheckoutResponse:
    result = await create_checkout(db, current_user, req.plan_id, settings)
    return CheckoutResponse(**result)


@router.get("/billing/subscription", response_model=SubscriptionResponse)
async def get_billing_subscription(
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
) -> SubscriptionResponse:
    sub = await get_user_subscription(db, current_user.id)
    if sub is None:
        return SubscriptionResponse(plan_id="free", status="free")
    return SubscriptionResponse(
        id=str(sub.id),
        plan_id=sub.plan_id,
        status=sub.status,
        provider=sub.provider,
        period_start=sub.period_start.astimezone(IST).isoformat() if sub.period_start else None,
        period_end=sub.period_end.astimezone(IST).isoformat() if sub.period_end else None,
        price_paid_paise=sub.price_paid_paise,
        cancel_at_period_end=sub.cancel_at_period_end,
        cancelled_at=sub.cancelled_at.astimezone(IST).isoformat() if sub.cancelled_at else None,
    )


@router.post("/billing/cancel", response_model=SubscriptionResponse)
async def cancel_billing_subscription(
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
) -> SubscriptionResponse:
    sub = await cancel_user_subscription(db, current_user.id)
    return SubscriptionResponse(
        id=str(sub.id),
        plan_id=sub.plan_id,
        status=sub.status,
        provider=sub.provider,
        period_start=sub.period_start.astimezone(IST).isoformat() if sub.period_start else None,
        period_end=sub.period_end.astimezone(IST).isoformat() if sub.period_end else None,
        price_paid_paise=sub.price_paid_paise,
        cancel_at_period_end=sub.cancel_at_period_end,
        cancelled_at=sub.cancelled_at.astimezone(IST).isoformat() if sub.cancelled_at else None,
    )


@router.get("/billing/invoices", response_model=list[InvoiceItemResponse])
async def list_billing_invoices(
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
) -> list[InvoiceItemResponse]:
    items = await list_user_invoices(db, current_user.id)
    return [InvoiceItemResponse(**item) for item in items]


@router.get("/billing/notifications")
async def list_billing_notifications(
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    rows = (
        await db.execute(
            select(BillingNotification)
            .where(BillingNotification.user_id == current_user.id)
            .order_by(BillingNotification.sent_at.desc())
        )
    ).scalars().all()
    return [
        {
            "id": str(n.id),
            "subscription_id": str(n.subscription_id),
            "notification_type": n.notification_type,
            "channel": n.channel,
            "title": n.title,
            "message": n.message_masked,
            "is_read": n.is_read,
            "sent_at": n.sent_at.isoformat(),
        }
        for n in rows
    ]


@router.post("/billing/webhooks/{provider}")
async def billing_webhook(
    provider: str,
    request: Request,
    x_razorpay_signature: str | None = Header(default=None, alias="X-Razorpay-Signature"),
    x_webhook_signature: str | None = Header(default=None, alias="X-Webhook-Signature"),
    x_razorpay_event_id: str | None = Header(default=None, alias="X-Razorpay-Event-Id"),
    x_event_id: str | None = Header(default=None, alias="X-Event-Id"),
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, str]:
    raw_body = await request.body()
    signature = x_razorpay_signature or x_webhook_signature
    event_id_header = x_razorpay_event_id or x_event_id
    return await process_webhook(
        db,
        provider_name=provider,
        raw_body=raw_body,
        signature=signature,
        event_id_header=event_id_header,
        settings=settings,
    )


async def fake_complete_checkout_endpoint(
    req: FakeCompleteRequest,
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> SubscriptionResponse:
    sub = await complete_fake_checkout(db, current_user, req.subscription_id, settings)
    return SubscriptionResponse(
        id=str(sub.id),
        plan_id=sub.plan_id,
        status=sub.status,
        provider=sub.provider,
        period_start=sub.period_start.astimezone(IST).isoformat() if sub.period_start else None,
        period_end=sub.period_end.astimezone(IST).isoformat() if sub.period_end else None,
        price_paid_paise=sub.price_paid_paise,
        cancel_at_period_end=sub.cancel_at_period_end,
        cancelled_at=sub.cancelled_at.astimezone(IST).isoformat() if sub.cancelled_at else None,
    )
