"""Category taxonomy, custom category bucket resolution, and deterministic merchant rules."""

from __future__ import annotations

import uuid
from typing import Any, Literal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.budget import DEFAULT_CATEGORY_MAPPINGS

BucketType = Literal["needs", "wants", "savings", "income"]

DEFAULT_CATEGORIES: list[dict[str, str]] = [
    # Needs
    {"name": "Rent", "bucket": "needs"},
    {"name": "Groceries", "bucket": "needs"},
    {"name": "Utilities", "bucket": "needs"},
    {"name": "Transport", "bucket": "needs"},
    {"name": "Insurance", "bucket": "needs"},
    {"name": "EMI", "bucket": "needs"},
    {"name": "Health", "bucket": "needs"},
    {"name": "Education", "bucket": "needs"},
    # Wants
    {"name": "Dining", "bucket": "wants"},
    {"name": "Shopping", "bucket": "wants"},
    {"name": "Entertainment", "bucket": "wants"},
    {"name": "Subscriptions", "bucket": "wants"},
    {"name": "Travel", "bucket": "wants"},
    # Savings
    {"name": "SIP", "bucket": "savings"},
    {"name": "Savings", "bucket": "savings"},
    {"name": "Emergency Fund", "bucket": "savings"},
    {"name": "Investments", "bucket": "savings"},
    # Income
    {"name": "Salary", "bucket": "income"},
    {"name": "Other Income", "bucket": "income"},
]

# Legacy / alias mappings so statement categorizer labels resolve cleanly to buckets
LEGACY_CATEGORY_BUCKET_ALIASES: dict[str, str] = {
    "rent & housing": "needs",
    "healthcare": "needs",
    "food & dining": "wants",
    "other": "wants",
    "income": "income",
}


def build_default_bucket_map() -> dict[str, str]:
    """Return case-insensitive mapping of category name (lowercase) -> bucket."""
    out: dict[str, str] = {}
    for k, v in DEFAULT_CATEGORY_MAPPINGS.items():
        out[k.strip().lower()] = v
    for k, v in LEGACY_CATEGORY_BUCKET_ALIASES.items():
        out[k] = v
    for item in DEFAULT_CATEGORIES:
        out[item["name"].strip().lower()] = item["bucket"]
    return out


DEFAULT_BUCKET_MAP: dict[str, str] = build_default_bucket_map()


def normalize_merchant_key(raw: str | None) -> str:
    """Normalize merchant or note text into a deterministic lookup key."""
    if not raw:
        return ""
    cleaned = " ".join(raw.strip().lower().split())
    return cleaned[:128]


def resolve_category_bucket(
    category: str | None,
    custom_mappings: dict[str, str] | None = None,
) -> str:
    """Resolve a category name to 'needs', 'wants', 'savings', or 'income'."""
    if not category:
        return "wants"
    key = category.strip().lower()
    if custom_mappings:
        for k, v in custom_mappings.items():
            if k.strip().lower() == key and v in {"needs", "wants", "savings", "income"}:
                return v
    return DEFAULT_BUCKET_MAP.get(key, "wants")


def build_bucket_map(
    user_categories: list[Any] | None = None,
    plan_mappings: dict[str, str] | None = None,
) -> dict[str, str]:
    """Build combined bucket mapping from defaults, optional BudgetPlan mappings, and UserCategory rows."""
    merged: dict[str, str] = dict(DEFAULT_BUCKET_MAP)
    if plan_mappings:
        for k, v in plan_mappings.items():
            if v in {"needs", "wants", "savings", "income"}:
                merged[k.strip().lower()] = v
    if user_categories:
        for uc in user_categories:
            merged[uc.name.strip().lower()] = uc.bucket
    return merged


async def get_user_bucket_map(
    db: AsyncSession,
    user_id: uuid.UUID,
    plan_mappings: dict[str, str] | None = None,
) -> dict[str, str]:
    """Build combined bucket mapping for a user (defaults + BudgetPlan + custom UserCategory)."""
    from app.models.plan import UserCategory

    res = await db.execute(select(UserCategory).where(UserCategory.user_id == user_id))
    return build_bucket_map(list(res.scalars().all()), plan_mappings=plan_mappings)
