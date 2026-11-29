from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from typing import Any
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import PlanLimitException
from app.models.billing import SavedSipScenario, Subscription, UsageCounter
from app.models.goals import Goal
from app.models.recurring import RecurringCommitment

IST = ZoneInfo("Asia/Kolkata")
PLAN_LIMITS_VERSION = 1

PLAN_LIMITS: dict[str, dict[str, Any]] = {
    "free": {
        "uploads_per_month": 3,
        "chat_per_day": 20,
        "history_months": 3,
        "goals": 3,
        "recurring": 10,
        "saved_sip_scenarios": 3,
        "pdf_reports": False,
        "leak_alerts": False,
        "email_reminders": False,
    },
    "premium_annual": {
        "uploads_per_month": 30,
        "chat_per_day": 200,
        "history_months": 24,
        "goals": 50,
        "recurring": 100,
        "saved_sip_scenarios": 50,
        "pdf_reports": True,
        "leak_alerts": True,
        "email_reminders": True,
    },
}


def get_ist_now(now: datetime | None = None) -> datetime:
    base = now or datetime.now(timezone.utc)
    if base.tzinfo is None:
        base = base.replace(tzinfo=timezone.utc)
    return base.astimezone(IST)


def get_monthly_period_key(now_ist: datetime) -> str:
    return now_ist.strftime("%Y-%m")


def get_daily_period_key(now_ist: datetime) -> str:
    return now_ist.strftime("%Y-%m-%d")


def get_monthly_resets_at(now_ist: datetime) -> datetime:
    if now_ist.month == 12:
        return datetime(now_ist.year + 1, 1, 1, 0, 0, 0, tzinfo=IST)
    return datetime(now_ist.year, now_ist.month + 1, 1, 0, 0, 0, tzinfo=IST)


def get_daily_resets_at(now_ist: datetime) -> datetime:
    next_day = (now_ist + timedelta(days=1)).date()
    return datetime(next_day.year, next_day.month, next_day.day, 0, 0, 0, tzinfo=IST)


async def get_effective_subscription(
    db: AsyncSession,
    user_id: uuid.UUID,
    now: datetime | None = None,
) -> tuple[str, Subscription | None]:
    """Return effective plan id ('free' or 'premium_annual') and active subscription if valid in IST."""
    now_utc = (now or datetime.now(timezone.utc))
    if now_utc.tzinfo is None:
        now_utc = now_utc.replace(tzinfo=timezone.utc)

    res = await db.execute(
        select(Subscription)
        .where(
            Subscription.user_id == user_id,
            Subscription.status == "active",
            Subscription.period_end > now_utc,
        )
        .order_by(Subscription.period_end.desc())
        .limit(1)
    )
    sub = res.scalar_one_or_none()
    if sub is None:
        return "free", None
    plan_id = sub.plan_id if sub.plan_id in PLAN_LIMITS else "premium_annual"
    return plan_id, sub


async def get_entitlements_summary(
    db: AsyncSession,
    user_id: uuid.UUID,
    now: datetime | None = None,
) -> dict[str, Any]:
    now_ist = get_ist_now(now)
    plan_id, active_sub = await get_effective_subscription(db, user_id, now=now_ist)
    limits = dict(PLAN_LIMITS[plan_id])

    month_key = get_monthly_period_key(now_ist)
    day_key = get_daily_period_key(now_ist)

    counters_res = await db.execute(
        select(UsageCounter).where(
            UsageCounter.user_id == user_id,
            UsageCounter.period_key.in_([month_key, day_key]),
        )
    )
    counter_map = {c.feature_key: int(c.count) for c in counters_res.scalars().all()}

    goals_count = int(
        (await db.execute(select(func.count(Goal.id)).where(Goal.user_id == user_id))).scalar() or 0
    )
    recurring_count = int(
        (
            await db.execute(
                select(func.count(RecurringCommitment.id)).where(
                    RecurringCommitment.user_id == user_id,
                    RecurringCommitment.is_active.is_(True),
                )
            )
        ).scalar()
        or 0
    )
    scenarios_count = int(
        (
            await db.execute(
                select(func.count(SavedSipScenario.id)).where(SavedSipScenario.user_id == user_id)
            )
        ).scalar()
        or 0
    )

    renews_at: str | None = None
    if active_sub and active_sub.period_end:
        renews_at = active_sub.period_end.astimezone(IST).isoformat()

    return {
        "plan": plan_id,
        "plan_version": PLAN_LIMITS_VERSION,
        "limits": limits,
        "usage": {
            "uploads_per_month": counter_map.get("uploads_per_month", 0),
            "chat_per_day": counter_map.get("chat_per_day", 0),
            "goals": goals_count,
            "recurring": recurring_count,
            "saved_sip_scenarios": scenarios_count,
        },
        "resets_at": {
            "uploads_per_month": get_monthly_resets_at(now_ist).isoformat(),
            "chat_per_day": get_daily_resets_at(now_ist).isoformat(),
        },
        "renews_at": renews_at,
        "cancel_at_period_end": bool(active_sub.cancel_at_period_end) if active_sub else False,
    }


async def consume_metered_quota(
    db: AsyncSession,
    user_id: uuid.UUID,
    feature_key: str,
    now: datetime | None = None,
) -> int:
    """Atomically increment a metered quota counter if below plan limit; raise 403 PlanLimitException if reached."""
    now_ist = get_ist_now(now)
    plan_id, _ = await get_effective_subscription(db, user_id, now=now_ist)
    limit = int(PLAN_LIMITS[plan_id][feature_key])

    if feature_key == "uploads_per_month":
        period_key = get_monthly_period_key(now_ist)
        resets_at = get_monthly_resets_at(now_ist).isoformat()
    elif feature_key == "chat_per_day":
        period_key = get_daily_period_key(now_ist)
        resets_at = get_daily_resets_at(now_ist).isoformat()
    else:
        raise ValueError(f"Unsupported metered feature_key: {feature_key}")

    insert_fn = sqlite_insert if (db.bind is not None and db.bind.dialect.name == "sqlite") else pg_insert
    stmt = (
        insert_fn(UsageCounter)
        .values(
            user_id=user_id,
            feature_key=feature_key,
            period_key=period_key,
            count=1,
            updated_at=now_ist.astimezone(timezone.utc),
        )
        .on_conflict_do_update(
            index_elements=["user_id", "feature_key", "period_key"],
            set_={
                "count": UsageCounter.count + 1,
                "updated_at": now_ist.astimezone(timezone.utc),
            },
            where=UsageCounter.count < limit,
        )
        .returning(UsageCounter.count)
    )
    res = await db.execute(stmt)
    new_count = res.scalar_one_or_none()
    if new_count is None:
        current_res = await db.execute(
            select(UsageCounter.count).where(
                UsageCounter.user_id == user_id,
                UsageCounter.feature_key == feature_key,
                UsageCounter.period_key == period_key,
            )
        )
        current_usage = int(current_res.scalar() or limit)
        raise PlanLimitException(
            code="plan_limit_reached",
            message=f"Plan limit reached for {feature_key.replace('_', ' ')} ({current_usage}/{limit}).",
            feature=feature_key,
            limit=limit,
            usage=current_usage,
            resets_at=resets_at,
        )
    return int(new_count)


async def enforce_entity_limit(
    db: AsyncSession,
    user_id: uuid.UUID,
    feature_key: str,
    current_count: int,
    now: datetime | None = None,
) -> None:
    """Block creating new items when current_count >= plan limit (existing items remain readable)."""
    now_ist = get_ist_now(now)
    plan_id, _ = await get_effective_subscription(db, user_id, now=now_ist)
    limit = int(PLAN_LIMITS[plan_id][feature_key])
    if current_count >= limit:
        raise PlanLimitException(
            code="plan_limit_reached",
            message=f"Plan limit reached for {feature_key.replace('_', ' ')} ({current_count}/{limit}).",
            feature=feature_key,
            limit=limit,
            usage=current_count,
            resets_at=None,
        )


async def require_premium_feature(
    db: AsyncSession,
    user_id: uuid.UUID,
    feature_key: str,
    now: datetime | None = None,
) -> None:
    """Require a boolean premium feature (pdf_reports, leak_alerts, email_reminders)."""
    now_ist = get_ist_now(now)
    plan_id, _ = await get_effective_subscription(db, user_id, now=now_ist)
    allowed = bool(PLAN_LIMITS[plan_id].get(feature_key, False))
    if not allowed:
        raise PlanLimitException(
            code="premium_required",
            message=f"Float Premium is required for {feature_key.replace('_', ' ')}.",
            feature=feature_key,
            limit=False,
            usage=False,
            resets_at=None,
        )
