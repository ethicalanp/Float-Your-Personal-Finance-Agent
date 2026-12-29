import uuid
from decimal import ROUND_HALF_UP, Decimal
from typing import Any, Literal

from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Session

from app.models.borrow import BorrowAssessment
from app.models.recurring import RecurringCommitment
from app.services.borrow_recommender import LEGAL_DISCLAIMER

EDUCATIONAL_BANDS = [
    {"band": "comfortable", "max_pct": 30, "note": "Up to 30% of income: leaves room for essentials and savings."},
    {
        "band": "stretched",
        "max_pct": 45,
        "note": "30%–45% of income: tighter cash flow; consider lower amount or longer tenure.",
    },
    {
        "band": "high_burden",
        "max_pct": 100,
        "note": "Above 45% of income: high debt-service burden relative to income.",
    },
]


class EmiAffordabilityResponse(BaseModel):
    principal_paise: int
    annual_rate_pct: Decimal
    tenure_months: int
    monthly_income_paise: int
    existing_emi_paise: int
    recurring_emi_paise: int
    new_emi_paise: int
    total_monthly_emi_paise: int
    total_payment_paise: int
    total_interest_paise: int
    emi_to_income_pct: Decimal
    affordability_band: Literal["comfortable", "stretched", "high_burden"]
    band_explanation: str
    thresholds: list[dict[str, Any]]
    disclaimer: str


class ImprovementStepOut(BaseModel):
    reason_key: str
    category: str
    title: str
    action: str


class WhatIfComparisonOut(BaseModel):
    baseline_dti_pct: Decimal | None
    adjusted_dti_pct: Decimal | None
    baseline_runway_months: Decimal | None
    adjusted_runway_months: Decimal | None
    emi_reduction_paise: int
    extra_monthly_savings_paise: int
    summary: str


class ImprovementPlanResponse(BaseModel):
    has_assessment: bool
    readiness_band: str | None
    steps: list[ImprovementStepOut] = Field(default_factory=list)
    what_if: WhatIfComparisonOut
    disclaimer: str


async def _exec(session: AsyncSession | Session, stmt: Any) -> Any:
    if isinstance(session, AsyncSession):
        return await session.execute(stmt)
    return session.execute(stmt)


async def get_recurring_emi_paise(session: AsyncSession | Session, user_id: uuid.UUID) -> int:
    res = await _exec(
        session,
        select(RecurringCommitment).where(
            RecurringCommitment.user_id == user_id,
            RecurringCommitment.is_active.is_(True),
        ),
    )
    total = 0
    for c in res.scalars().all():
        cat = (c.category or "").lower()
        name = (c.name or "").lower()
        if "emi" in cat or "loan" in cat or "emi" in name or "loan" in name:
            amt = int(round(float(c.expected_amount or 0) * 100))
            if c.frequency == "weekly":
                amt = int(round(amt * 52 / 12))
            elif c.frequency == "quarterly":
                amt = int(round(amt / 3))
            elif c.frequency == "yearly":
                amt = int(round(amt / 12))
            total += amt
    return total


def calculate_emi_paise(principal_paise: int, annual_rate_pct: Decimal, tenure_months: int) -> int:
    """Deterministic EMI calculation in paise using Decimal (handles 0% interest cleanly)."""
    if principal_paise <= 0 or tenure_months <= 0:
        return 0
    if annual_rate_pct == Decimal("0"):
        return int((Decimal(principal_paise) / Decimal(tenure_months)).quantize(Decimal("1"), rounding=ROUND_HALF_UP))

    r = (annual_rate_pct / Decimal("100")) / Decimal("12")
    one_plus_r_n = (Decimal("1") + r) ** tenure_months
    emi = Decimal(principal_paise) * r * one_plus_r_n / (one_plus_r_n - Decimal("1"))
    return int(emi.quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def compute_emi_affordability(
    principal_paise: int,
    annual_rate_pct: Decimal,
    tenure_months: int,
    monthly_income_paise: int,
    existing_emi_paise: int = 0,
    recurring_emi_paise: int = 0,
) -> EmiAffordabilityResponse:
    """Evaluate EMI affordability against documented educational thresholds (never a lender rule)."""
    new_emi = calculate_emi_paise(principal_paise, annual_rate_pct, tenure_months)
    total_payment = new_emi * tenure_months
    total_interest = max(0, total_payment - principal_paise)
    combined_existing = max(0, existing_emi_paise) + max(0, recurring_emi_paise)
    total_monthly_emi = combined_existing + new_emi

    dti_pct = (
        (Decimal(total_monthly_emi) * Decimal("100")) / Decimal(monthly_income_paise)
    ).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)

    if dti_pct <= Decimal("30"):
        band: Literal["comfortable", "stretched", "high_burden"] = "comfortable"
        explanation = EDUCATIONAL_BANDS[0]["note"]
    elif dti_pct <= Decimal("45"):
        band = "stretched"
        explanation = EDUCATIONAL_BANDS[1]["note"]
    else:
        band = "high_burden"
        explanation = EDUCATIONAL_BANDS[2]["note"]

    return EmiAffordabilityResponse(
        principal_paise=principal_paise,
        annual_rate_pct=annual_rate_pct,
        tenure_months=tenure_months,
        monthly_income_paise=monthly_income_paise,
        existing_emi_paise=existing_emi_paise,
        recurring_emi_paise=recurring_emi_paise,
        new_emi_paise=new_emi,
        total_monthly_emi_paise=total_monthly_emi,
        total_payment_paise=total_payment,
        total_interest_paise=total_interest,
        emi_to_income_pct=dti_pct,
        affordability_band=band,
        band_explanation=str(explanation),
        thresholds=EDUCATIONAL_BANDS,
        disclaimer=(
            "Indicative educational affordability check only — not a credit score, loan approval, "
            "or lender underwriting rule."
        ),
    )


async def compute_improvement_plan(
    session: AsyncSession | Session,
    user_id: uuid.UUID,
    what_if_emi_reduction_paise: int = 0,
    what_if_extra_monthly_savings_paise: int = 0,
) -> ImprovementPlanResponse:
    """Map latest indicative readiness reasons to deterministic steps + what-if recalculation."""
    res = await _exec(
        session,
        select(BorrowAssessment)
        .where(BorrowAssessment.user_id == user_id)
        .order_by(BorrowAssessment.created_at.desc())
        .limit(1),
    )
    latest = res.scalar_one_or_none()
    recurring_emi = await get_recurring_emi_paise(session, user_id)

    steps: list[ImprovementStepOut] = []
    if latest is None:
        steps = [
            ImprovementStepOut(
                reason_key="no_assessment",
                category="Baseline data",
                title="Import statement history and run indicative readiness",
                action="Upload at least 30 days of bank statements so Float can compute cash-flow stability.",
            ),
            ImprovementStepOut(
                reason_key="emergency_buffer",
                category="Liquidity",
                title="Target 3–6 months of essential expenses",
                action="Building an emergency reserve reduces reliance on high-cost credit during income dips.",
            ),
        ]
        return ImprovementPlanResponse(
            has_assessment=False,
            readiness_band=None,
            steps=steps,
            what_if=WhatIfComparisonOut(
                baseline_dti_pct=None,
                adjusted_dti_pct=None,
                baseline_runway_months=None,
                adjusted_runway_months=None,
                emi_reduction_paise=what_if_emi_reduction_paise,
                extra_monthly_savings_paise=what_if_extra_monthly_savings_paise,
                summary=(
                    f"Simulated ₹{what_if_emi_reduction_paise / 100:,.0f}/mo lower EMI and "
                    f"₹{what_if_extra_monthly_savings_paise / 100:,.0f}/mo extra savings. "
                    "Run an indicative readiness check first for personalized baseline metrics."
                ),
            ),
            disclaimer=LEGAL_DISCLAIMER,
        )

    features: dict[str, Any] = latest.input_features or {}
    for rec in latest.recommendations or []:
        steps.append(
            ImprovementStepOut(
                reason_key=str(rec.get("category", "general")).lower().replace(" ", "_"),
                category=str(rec.get("category", "General")),
                title=str(rec.get("title", "Improve cash-flow habit")),
                action=str(rec.get("action", "")),
            )
        )
    if not steps:
        steps.append(
            ImprovementStepOut(
                reason_key="maintain_habits",
                category="Consistency",
                title="Maintain on-time commitments and cash buffer",
                action="Keep recurring payments punctual and maintain a positive monthly buffer.",
            )
        )

    avg_income_inr = Decimal(str(features.get("avg_monthly_inflow") or 0))
    avg_expense_inr = Decimal(str(features.get("avg_monthly_outflow") or 1)) or Decimal("1")
    base_dti = features.get("debt_to_income_ratio")
    base_dti_pct = (Decimal(str(base_dti)) * Decimal("100")).quantize(Decimal("0.01")) if base_dti is not None else None
    base_runway = features.get("buffer_runway_months")
    base_runway_dec = Decimal(str(base_runway)).quantize(Decimal("0.01")) if base_runway is not None else None

    emi_red_inr = Decimal(what_if_emi_reduction_paise) / Decimal("100")
    extra_sav_inr = Decimal(what_if_extra_monthly_savings_paise) / Decimal("100")

    adj_dti_pct = base_dti_pct
    if avg_income_inr > 0:
        baseline_emi_inr = (
            (avg_income_inr * (base_dti_pct / Decimal("100")))
            if base_dti_pct is not None
            else (Decimal(recurring_emi) / Decimal("100"))
        )
        new_emi_inr = max(Decimal("0"), baseline_emi_inr - emi_red_inr)
        adj_dti_pct = ((new_emi_inr / avg_income_inr) * Decimal("100")).quantize(
            Decimal("0.01"), rounding=ROUND_HALF_UP
        )

    adj_runway = base_runway_dec
    if base_runway_dec is not None and avg_expense_inr > 0:
        added_months = ((extra_sav_inr + emi_red_inr) * Decimal("6")) / avg_expense_inr
        adj_runway = (base_runway_dec + added_months).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)

    return ImprovementPlanResponse(
        has_assessment=True,
        readiness_band=latest.readiness_band.value,
        steps=steps,
        what_if=WhatIfComparisonOut(
            baseline_dti_pct=base_dti_pct,
            adjusted_dti_pct=adj_dti_pct,
            baseline_runway_months=base_runway_dec,
            adjusted_runway_months=adj_runway,
            emi_reduction_paise=what_if_emi_reduction_paise,
            extra_monthly_savings_paise=what_if_extra_monthly_savings_paise,
            summary=(
                f"Over 6 months, reducing EMIs by ₹{emi_red_inr:,.0f}/mo and saving ₹{extra_sav_inr:,.0f}/mo "
                "updates your indicative debt-to-income and runway estimates."
            ),
        ),
        disclaimer=LEGAL_DISCLAIMER,
    )
