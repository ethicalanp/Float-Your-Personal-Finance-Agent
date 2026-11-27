import re
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
from functools import lru_cache
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Session

from app.ai.tools.base import (
    Fact,
    Tool,
    ToolContext,
    ToolResult,
    calculate_percentage_change,
    quantize_currency,
    quantize_percent,
)
from app.ai.tools.registry import default_registry
from app.models.borrow import BorrowAssessment
from app.models.budget import BudgetPlan
from app.models.enums import TransactionType
from app.models.plan import Transaction
from app.models.recurring import RecurringCommitment, RecurringOccurrence
from app.services.budget_service import get_ist_month, paise_to_rupees
from app.services.recurring_service import get_ist_today


async def _execute(session: AsyncSession | Session, query: Any) -> Any:
    """Execute SQLAlchemy query supporting both AsyncSession and sync Session."""
    if isinstance(session, AsyncSession):
        return await session.execute(query)
    return session.execute(query)


def _to_utc_range(start_date: date, end_date: date) -> tuple[datetime, datetime]:
    start_dt = datetime.combine(start_date, time.min).replace(tzinfo=timezone.utc)
    end_dt = datetime.combine(end_date, time.max).replace(tzinfo=timezone.utc)
    return start_dt, end_dt


# ============================================================================
# 1. get_spending_summary
# ============================================================================


class SpendingSummaryInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    start_date: date = Field(description="Start date (inclusive) in YYYY-MM-DD format")
    end_date: date = Field(description="End date (inclusive) in YYYY-MM-DD format")


class SpendingSummaryData(BaseModel):
    start_date: date
    end_date: date
    total_spent: Decimal
    total_income: Decimal
    net_cash_flow: Decimal
    transaction_count: int
    unclassified_count: int
    unclassified_percentage: Decimal
    categories_count: int


async def handle_spending_summary(ctx: ToolContext, args: SpendingSummaryInput) -> ToolResult:
    start_dt, end_dt = _to_utc_range(args.start_date, args.end_date)
    period_str = f"{args.start_date} to {args.end_date}"

    query = select(Transaction).where(
        Transaction.user_id == ctx.user_id,
        Transaction.transaction_date >= start_dt,
        Transaction.transaction_date <= end_dt,
    )
    result = await _execute(ctx.session, query)
    txns: list[Transaction] = list(result.scalars().all())

    total_spent = Decimal("0.00")
    total_income = Decimal("0.00")
    unclassified_count = 0
    categories: set[str] = set()

    for t in txns:
        if t.category == "Transfers":
            continue

        categories.add(t.category)
        if t.category in ("Other", "Uncategorized", "uncategorized", "unknown"):
            unclassified_count += 1

        amt = Decimal(str(t.amount))
        if t.transaction_type == TransactionType.DEBIT:
            total_spent += amt
        elif t.transaction_type == TransactionType.CREDIT:
            total_income += amt

    total_spent = quantize_currency(total_spent)
    total_income = quantize_currency(total_income)
    net_cash_flow = quantize_currency(total_income - total_spent)
    txn_count = len(txns)

    unclassified_pct = (
        quantize_percent((Decimal(unclassified_count) / Decimal(txn_count)) * Decimal("100"))
        if txn_count > 0
        else Decimal("0.00")
    )

    data = SpendingSummaryData(
        start_date=args.start_date,
        end_date=args.end_date,
        total_spent=total_spent,
        total_income=total_income,
        net_cash_flow=net_cash_flow,
        transaction_count=txn_count,
        unclassified_count=unclassified_count,
        unclassified_percentage=unclassified_pct,
        categories_count=len(categories),
    )

    facts = [
        Fact(id="total_spent", label="Total Spending", value=str(total_spent), unit="INR", period=period_str),
        Fact(id="total_income", label="Total Income", value=str(total_income), unit="INR", period=period_str),
        Fact(id="net_cash_flow", label="Net Cash Flow", value=str(net_cash_flow), unit="INR", period=period_str),
        Fact(id="transaction_count", label="Transaction Count", value=str(txn_count), unit="count", period=period_str),
    ]

    warnings = []
    if unclassified_pct > Decimal("20.00"):
        warnings.append(f"{unclassified_pct}% of transactions are uncategorized, which may affect accuracy.")

    return ToolResult(
        ok=True,
        tool="get_spending_summary",
        data=data.model_dump(),
        facts=facts,
        period=period_str,
        row_count=txn_count,
        warnings=warnings,
        data_quality={"unclassified_percentage": str(unclassified_pct)},
    )


# ============================================================================
# 2. get_category_breakdown
# ============================================================================


class CategoryBreakdownInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    start_date: date = Field(description="Start date (inclusive) in YYYY-MM-DD format")
    end_date: date = Field(description="End date (inclusive) in YYYY-MM-DD format")
    top_n: int = Field(default=5, ge=1, le=20, description="Number of top spending categories to return (1-20)")


class CategoryItem(BaseModel):
    category: str
    total_amount: Decimal
    percentage_of_total: Decimal
    transaction_count: int


class CategoryBreakdownData(BaseModel):
    start_date: date
    end_date: date
    total_spending: Decimal
    top_n: int
    categories: list[CategoryItem]
    other_amount: Decimal
    other_percentage: Decimal
    bucket_totals: dict[str, Decimal] = Field(default_factory=dict)


async def handle_category_breakdown(ctx: ToolContext, args: CategoryBreakdownInput) -> ToolResult:
    from app.models.plan import UserCategory
    from app.services.category_service import build_bucket_map

    start_dt, end_dt = _to_utc_range(args.start_date, args.end_date)
    period_str = f"{args.start_date} to {args.end_date}"

    query = select(Transaction).where(
        Transaction.user_id == ctx.user_id,
        Transaction.transaction_date >= start_dt,
        Transaction.transaction_date <= end_dt,
        Transaction.transaction_type == TransactionType.DEBIT,
    )
    result = await _execute(ctx.session, query)
    txns: list[Transaction] = list(result.scalars().all())
    try:
        uc_res = await _execute(ctx.session, select(UserCategory).where(UserCategory.user_id == ctx.user_id))
        uc_rows = list(uc_res.scalars().all())
    except Exception:
        uc_rows = []
    bucket_map = build_bucket_map(uc_rows)

    cat_totals: dict[str, Decimal] = {}
    cat_counts: dict[str, int] = {}
    bucket_totals: dict[str, Decimal] = {
        "needs": Decimal("0.00"),
        "wants": Decimal("0.00"),
        "savings": Decimal("0.00"),
        "income": Decimal("0.00"),
    }
    overall_spending = Decimal("0.00")

    for t in txns:
        if t.category == "Transfers":
            continue
        amt = Decimal(str(t.amount))
        cat = t.category or "Other"
        cat_totals[cat] = cat_totals.get(cat, Decimal("0.00")) + amt
        cat_counts[cat] = cat_counts.get(cat, 0) + 1
        b = bucket_map.get(cat.strip().lower(), "wants")
        bucket_totals[b] = bucket_totals.get(b, Decimal("0.00")) + amt
        overall_spending += amt

    overall_spending = quantize_currency(overall_spending)

    # Sort categories by total spending descending
    sorted_cats = sorted(cat_totals.items(), key=lambda kv: kv[1], reverse=True)
    top_items = sorted_cats[: args.top_n]
    remaining_items = sorted_cats[args.top_n :]

    categories_list: list[CategoryItem] = []
    facts: list[Fact] = [
        Fact(id="total_spending", label="Total Spending", value=str(overall_spending), unit="INR", period=period_str)
    ]

    for cat_name, cat_total in top_items:
        c_amt = quantize_currency(cat_total)
        pct = (
            quantize_percent((c_amt / overall_spending) * Decimal("100"))
            if overall_spending > Decimal("0.00")
            else Decimal("0.00")
        )
        categories_list.append(
            CategoryItem(
                category=cat_name,
                total_amount=c_amt,
                percentage_of_total=pct,
                transaction_count=cat_counts[cat_name],
            )
        )
        safe_id = cat_name.lower().replace(" ", "_")
        facts.append(
            Fact(
                id=f"spending_category_{safe_id}",
                label=f"Spending on {cat_name}",
                value=str(c_amt),
                unit="INR",
                period=period_str,
            )
        )
        facts.append(
            Fact(
                id=f"spending_share_{safe_id}",
                label=f"Spending share for {cat_name}",
                value=str(pct),
                unit="%",
                period=period_str,
            )
        )

    other_amount = quantize_currency(sum((kv[1] for kv in remaining_items), Decimal("0.00")))
    other_pct = (
        quantize_percent((other_amount / overall_spending) * Decimal("100"))
        if overall_spending > Decimal("0.00")
        else Decimal("0.00")
    )

    quantized_buckets = {k: quantize_currency(v) for k, v in bucket_totals.items()}
    for b_name, b_amt in quantized_buckets.items():
        if b_amt > Decimal("0.00"):
            facts.append(
                Fact(
                    id=f"spending_bucket_{b_name}",
                    label=f"Spending in {b_name} bucket",
                    value=str(b_amt),
                    unit="INR",
                    period=period_str,
                )
            )

    data = CategoryBreakdownData(
        start_date=args.start_date,
        end_date=args.end_date,
        total_spending=overall_spending,
        top_n=args.top_n,
        categories=categories_list,
        other_amount=other_amount,
        other_percentage=other_pct,
        bucket_totals=quantized_buckets,
    )

    return ToolResult(
        ok=True,
        tool="get_category_breakdown",
        data=data.model_dump(),
        facts=facts,
        period=period_str,
        row_count=len(categories_list),
    )


# ============================================================================
# 3. compare_periods
# ============================================================================


class ComparePeriodsInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    period_a_start: date = Field(description="Baseline period start date (YYYY-MM-DD)")
    period_a_end: date = Field(description="Baseline period end date (YYYY-MM-DD)")
    period_b_start: date = Field(description="Comparison period start date (YYYY-MM-DD)")
    period_b_end: date = Field(description="Comparison period end date (YYYY-MM-DD)")


class PeriodSummary(BaseModel):
    start_date: date
    end_date: date
    duration_days: int
    total_spent: Decimal
    total_income: Decimal
    net_cash_flow: Decimal
    transaction_count: int


class ComparePeriodsData(BaseModel):
    period_a: PeriodSummary
    period_b: PeriodSummary
    spending_difference: Decimal
    spending_percentage_change: Decimal | None
    income_difference: Decimal
    income_percentage_change: Decimal | None
    net_difference: Decimal
    duration_mismatch_warning: str | None = None


async def _summarize_period(
    ctx: ToolContext,
    start_date: date,
    end_date: date,
) -> tuple[PeriodSummary, list[Transaction]]:
    start_dt, end_dt = _to_utc_range(start_date, end_date)
    duration_days = (end_date - start_date).days + 1

    query = select(Transaction).where(
        Transaction.user_id == ctx.user_id,
        Transaction.transaction_date >= start_dt,
        Transaction.transaction_date <= end_dt,
    )
    result = await _execute(ctx.session, query)
    txns: list[Transaction] = list(result.scalars().all())

    spent = Decimal("0.00")
    income = Decimal("0.00")
    for t in txns:
        if t.category == "Transfers":
            continue
        amt = Decimal(str(t.amount))
        if t.transaction_type == TransactionType.DEBIT:
            spent += amt
        elif t.transaction_type == TransactionType.CREDIT:
            income += amt

    spent = quantize_currency(spent)
    income = quantize_currency(income)
    net = quantize_currency(income - spent)

    summary = PeriodSummary(
        start_date=start_date,
        end_date=end_date,
        duration_days=duration_days,
        total_spent=spent,
        total_income=income,
        net_cash_flow=net,
        transaction_count=len(txns),
    )
    return summary, txns


async def handle_compare_periods(ctx: ToolContext, args: ComparePeriodsInput) -> ToolResult:
    sum_a, _ = await _summarize_period(ctx, args.period_a_start, args.period_a_end)
    sum_b, _ = await _summarize_period(ctx, args.period_b_start, args.period_b_end)

    spending_diff = quantize_currency(sum_b.total_spent - sum_a.total_spent)
    spending_pct, spending_warn = calculate_percentage_change(sum_a.total_spent, sum_b.total_spent)

    income_diff = quantize_currency(sum_b.total_income - sum_a.total_income)
    income_pct, income_warn = calculate_percentage_change(sum_a.total_income, sum_b.total_income)

    net_diff = quantize_currency(sum_b.net_cash_flow - sum_a.net_cash_flow)

    warnings: list[str] = []
    duration_mismatch = None
    if abs(sum_a.duration_days - sum_b.duration_days) > 1:
        duration_mismatch = (
            f"Comparing periods of different durations ({sum_a.duration_days} days vs {sum_b.duration_days} days). "
            "Differences may be skewed."
        )
        warnings.append(duration_mismatch)

    if spending_warn:
        warnings.append(f"Spending comparison: {spending_warn}")
    if income_warn:
        warnings.append(f"Income comparison: {income_warn}")

    data = ComparePeriodsData(
        period_a=sum_a,
        period_b=sum_b,
        spending_difference=spending_diff,
        spending_percentage_change=spending_pct,
        income_difference=income_diff,
        income_percentage_change=income_pct,
        net_difference=net_diff,
        duration_mismatch_warning=duration_mismatch,
    )

    facts = [
        Fact(id="period_a_spent", label="Period A Spending", value=str(sum_a.total_spent), unit="INR"),
        Fact(id="period_b_spent", label="Period B Spending", value=str(sum_b.total_spent), unit="INR"),
        Fact(id="spending_difference", label="Spending Difference (B - A)", value=str(spending_diff), unit="INR"),
        Fact(id="period_a_income", label="Period A Income", value=str(sum_a.total_income), unit="INR"),
        Fact(id="period_b_income", label="Period B Income", value=str(sum_b.total_income), unit="INR"),
        Fact(id="income_difference", label="Income Difference (B - A)", value=str(income_diff), unit="INR"),
        Fact(id="net_difference", label="Net Cash Flow Difference (B - A)", value=str(net_diff), unit="INR"),
    ]
    if spending_pct is not None:
        facts.append(
            Fact(id="spending_pct_change", label="Spending Percentage Change", value=str(spending_pct), unit="%")
        )
    if income_pct is not None:
        facts.append(Fact(id="income_pct_change", label="Income Percentage Change", value=str(income_pct), unit="%"))

    return ToolResult(
        ok=True,
        tool="compare_periods",
        data=data.model_dump(),
        facts=facts,
        row_count=2,
        warnings=warnings,
    )


# ============================================================================
# 4. get_cash_flow
# ============================================================================


class CashFlowInput(BaseModel):
    model_config = ConfigDict(extra="ignore")
    start_date: date = Field(description="Start date (inclusive) in YYYY-MM-DD format")
    end_date: date = Field(description="End date (inclusive) in YYYY-MM-DD format")
    granularity: Literal["daily", "weekly", "monthly"] = Field(
        default="monthly", description="Aggregation bucket granularity"
    )
    bucket: Literal["daily", "weekly", "monthly"] | None = Field(
        default=None, description="Alias for granularity"
    )


class CashFlowBucket(BaseModel):
    period_label: str
    inflow: Decimal
    outflow: Decimal
    net: Decimal
    transaction_count: int


class CashFlowData(BaseModel):
    start_date: date
    end_date: date
    granularity: str
    buckets: list[CashFlowBucket]
    total_inflow: Decimal
    total_outflow: Decimal
    average_net_per_period: Decimal


async def handle_cash_flow(ctx: ToolContext, args: CashFlowInput) -> ToolResult:
    start_dt, end_dt = _to_utc_range(args.start_date, args.end_date)
    period_str = f"{args.start_date} to {args.end_date}"

    query = select(Transaction).where(
        Transaction.user_id == ctx.user_id,
        Transaction.transaction_date >= start_dt,
        Transaction.transaction_date <= end_dt,
    ).order_by(Transaction.transaction_date.asc())
    result = await _execute(ctx.session, query)
    txns: list[Transaction] = list(result.scalars().all())

    # Bucket key generator
    def bucket_key(dt: datetime) -> str:
        if args.granularity == "daily":
            return dt.strftime("%Y-%m-%d")
        if args.granularity == "weekly":
            return f"{dt.year}-W{dt.isocalendar().week:02d}"
        return dt.strftime("%Y-%m")

    buckets_inflow: dict[str, Decimal] = {}
    buckets_outflow: dict[str, Decimal] = {}
    buckets_count: dict[str, int] = {}

    for t in txns:
        if t.category == "Transfers":
            continue
        k = bucket_key(t.transaction_date)
        amt = Decimal(str(t.amount))
        buckets_count[k] = buckets_count.get(k, 0) + 1

        if t.transaction_type == TransactionType.CREDIT:
            buckets_inflow[k] = buckets_inflow.get(k, Decimal("0.00")) + amt
        elif t.transaction_type == TransactionType.DEBIT:
            buckets_outflow[k] = buckets_outflow.get(k, Decimal("0.00")) + amt

    all_keys = sorted(set(buckets_inflow.keys()) | set(buckets_outflow.keys()) | set(buckets_count.keys()))

    bucket_list: list[CashFlowBucket] = []
    total_inflow = Decimal("0.00")
    total_outflow = Decimal("0.00")

    for k in all_keys:
        inflow = quantize_currency(buckets_inflow.get(k, Decimal("0.00")))
        outflow = quantize_currency(buckets_outflow.get(k, Decimal("0.00")))
        net = quantize_currency(inflow - outflow)
        cnt = buckets_count.get(k, 0)

        total_inflow += inflow
        total_outflow += outflow

        bucket_list.append(
            CashFlowBucket(
                period_label=k,
                inflow=inflow,
                outflow=outflow,
                net=net,
                transaction_count=cnt,
            )
        )

    total_inflow = quantize_currency(total_inflow)
    total_outflow = quantize_currency(total_outflow)
    num_buckets = len(bucket_list)
    avg_net = (
        quantize_currency((total_inflow - total_outflow) / Decimal(num_buckets))
        if num_buckets > 0
        else Decimal("0.00")
    )

    data = CashFlowData(
        start_date=args.start_date,
        end_date=args.end_date,
        granularity=args.granularity,
        buckets=bucket_list,
        total_inflow=total_inflow,
        total_outflow=total_outflow,
        average_net_per_period=avg_net,
    )

    facts = [
        Fact(id="total_inflow", label="Total Cash Inflow", value=str(total_inflow), unit="INR", period=period_str),
        Fact(id="total_outflow", label="Total Cash Outflow", value=str(total_outflow), unit="INR", period=period_str),
        Fact(
            id="average_net_per_period",
            label="Average Net per Period",
            value=str(avg_net),
            unit="INR",
            period=period_str,
        ),
    ]

    if bucket_list:
        highest_bucket = max(bucket_list, key=lambda b: b.net)
        lowest_bucket = min(bucket_list, key=lambda b: b.net)
        facts.append(
            Fact(
                id="highest_net_period",
                label="Highest Net Period",
                value=f"{highest_bucket.period_label}: {highest_bucket.net}",
                unit="INR",
            )
        )
        facts.append(
            Fact(
                id="lowest_net_period",
                label="Lowest Net Period",
                value=f"{lowest_bucket.period_label}: {lowest_bucket.net}",
                unit="INR",
            )
        )

    return ToolResult(
        ok=True,
        tool="get_cash_flow",
        data=data.model_dump(),
        facts=facts,
        period=period_str,
        row_count=len(bucket_list),
    )


# ============================================================================
# 5. list_recurring_payments
# ============================================================================


class ListRecurringPaymentsInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    is_active: bool = Field(default=True, description="Filter active recurring commitments")


class RecurringCommitmentItem(BaseModel):
    name: str
    category: str
    amount_type: str
    expected_amount: Decimal
    frequency: str
    due_rule_day: int
    merchant: str | None
    monthly_equivalent: Decimal


class ListRecurringPaymentsData(BaseModel):
    total_monthly_committed: Decimal
    active_count: int
    commitments: list[RecurringCommitmentItem]


async def handle_list_recurring(ctx: ToolContext, args: ListRecurringPaymentsInput) -> ToolResult:
    query = select(RecurringCommitment).where(
        RecurringCommitment.user_id == ctx.user_id,
        RecurringCommitment.is_active == args.is_active,
    ).order_by(RecurringCommitment.due_rule_day.asc())

    result = await _execute(ctx.session, query)
    commitments: list[RecurringCommitment] = list(result.scalars().all())

    items: list[RecurringCommitmentItem] = []
    total_monthly = Decimal("0.00")

    for c in commitments:
        exp_amt = quantize_currency(Decimal(str(c.expected_amount)))
        freq = (c.frequency or "monthly").lower()

        if freq == "monthly":
            monthly_equiv = exp_amt
        elif freq == "quarterly":
            monthly_equiv = quantize_currency(exp_amt / Decimal("3"))
        elif freq == "yearly":
            monthly_equiv = quantize_currency(exp_amt / Decimal("12"))
        else:
            monthly_equiv = exp_amt

        total_monthly += monthly_equiv
        items.append(
            RecurringCommitmentItem(
                name=c.name,
                category=c.category,
                amount_type=c.amount_type,
                expected_amount=exp_amt,
                frequency=c.frequency,
                due_rule_day=c.due_rule_day,
                merchant=c.merchant,
                monthly_equivalent=monthly_equiv,
            )
        )

    total_monthly = quantize_currency(total_monthly)

    data = ListRecurringPaymentsData(
        total_monthly_committed=total_monthly,
        active_count=len(items),
        commitments=items,
    )

    facts = [
        Fact(id="active_recurring_count", label="Active Recurring Count", value=str(len(items)), unit="count"),
        Fact(id="total_monthly_committed", label="Total Monthly Committed", value=str(total_monthly), unit="INR"),
    ]
    for idx, item in enumerate(items, 1):
        safe_name = item.name.lower().replace(" ", "_")
        facts.append(
            Fact(
                id=f"recurring_{idx}_{safe_name}",
                label=f"Recurring: {item.name}",
                value=str(item.expected_amount),
                unit="INR",
            )
        )

    return ToolResult(
        ok=True,
        tool="list_recurring_payments",
        data=data.model_dump(),
        facts=facts,
        row_count=len(items),
    )


# ============================================================================
# 6. get_borrow_readiness
# ============================================================================


class BorrowReadinessInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    refresh: bool = Field(default=False, description="Flag indicating whether to request a refresh")


class BorrowReadinessData(BaseModel):
    status: Literal["available", "insufficient_data", "unavailable"]
    readiness_band: str | None = None
    top_factors: list[dict[str, Any]] = Field(default_factory=list)
    recommendations: list[Any] = Field(default_factory=list)
    explanation: str
    model_version: str | None = None


async def handle_borrow_readiness(ctx: ToolContext, args: BorrowReadinessInput) -> ToolResult:
    query = (
        select(BorrowAssessment)
        .where(BorrowAssessment.user_id == ctx.user_id)
        .order_by(BorrowAssessment.created_at.desc())
        .limit(1)
    )
    result = await _execute(ctx.session, query)
    assessment: BorrowAssessment | None = result.scalars().first()

    if assessment is None:
        data = BorrowReadinessData(
            status="insufficient_data",
            readiness_band=None,
            top_factors=[],
            recommendations=[],
            explanation=(
                "No borrow readiness assessment has been computed yet for this account. "
                "Borrow readiness answers are indicative only."
            ),
            model_version=None,
        )
        return ToolResult(
            ok=True,
            tool="get_borrow_readiness",
            data=data.model_dump(),
            facts=[],
            row_count=0,
            warnings=["No borrow readiness model assessment on file."],
        )

    band_val = (
        assessment.readiness_band.value
        if hasattr(assessment.readiness_band, "value")
        else str(assessment.readiness_band)
    )

    data = BorrowReadinessData(
        status="available",
        readiness_band=band_val,
        top_factors=assessment.top_factors or [],
        recommendations=assessment.recommendations or [],
        explanation=f"Indicative borrow readiness is assessed as '{band_val}'.",
        model_version=assessment.model_version,
    )

    facts = [
        Fact(id="readiness_band", label="Indicative Readiness Band", value=band_val, unit="band"),
    ]

    return ToolResult(
        ok=True,
        tool="get_borrow_readiness",
        data=data.model_dump(),
        facts=facts,
        row_count=1,
    )


class BudgetPlanInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    month: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}$", description="Optional IST month YYYY-MM")


class BudgetPlanData(BaseModel):
    month: str
    has_plan: bool
    needs_pct: Decimal
    wants_pct: Decimal
    savings_pct: Decimal
    needs_inr: Decimal
    wants_inr: Decimal
    savings_inr: Decimal


async def handle_get_budget_plan(ctx: ToolContext, args: BudgetPlanInput) -> ToolResult:
    target_month = args.month or get_ist_month()
    query = select(BudgetPlan).where(
        BudgetPlan.user_id == ctx.user_id,
        BudgetPlan.month == target_month,
        BudgetPlan.is_current.is_(True),
    )
    res = await _execute(ctx.session, query)
    plan: BudgetPlan | None = res.scalar_one_or_none()

    if plan is None:
        return ToolResult(
            ok=True,
            tool="get_budget_plan",
            data=BudgetPlanData(
                month=target_month,
                has_plan=False,
                needs_pct=Decimal("50.00"),
                wants_pct=Decimal("30.00"),
                savings_pct=Decimal("20.00"),
                needs_inr=Decimal("0.00"),
                wants_inr=Decimal("0.00"),
                savings_inr=Decimal("0.00"),
            ).model_dump(),
            facts=[
                Fact(
                    id="budget_plan_status",
                    label="Budget Plan Status",
                    value="not_configured",
                    unit="status",
                    period=target_month,
                )
            ],
        )

    needs_inr = paise_to_rupees(plan.needs_paise)
    wants_inr = paise_to_rupees(plan.wants_paise)
    savings_inr = paise_to_rupees(plan.savings_paise)
    return ToolResult(
        ok=True,
        tool="get_budget_plan",
        data=BudgetPlanData(
            month=target_month,
            has_plan=True,
            needs_pct=plan.needs_pct,
            wants_pct=plan.wants_pct,
            savings_pct=plan.savings_pct,
            needs_inr=needs_inr,
            wants_inr=wants_inr,
            savings_inr=savings_inr,
        ).model_dump(),
        facts=[
            Fact(id="budget_needs_inr", label="Planned Needs", value=str(needs_inr), unit="INR", period=target_month),
            Fact(id="budget_wants_inr", label="Planned Wants", value=str(wants_inr), unit="INR", period=target_month),
            Fact(
                id="budget_savings_inr",
                label="Planned Savings",
                value=str(savings_inr),
                unit="INR",
                period=target_month,
            ),
        ],
    )


class UpcomingBillsInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    days_ahead: int = Field(default=7, ge=1, le=30, description="Lookahead window in days")


class UpcomingBillItem(BaseModel):
    name: str
    category: str
    due_date: str
    expected_amount: Decimal
    status: str


class UpcomingBillsData(BaseModel):
    due_soon_count: int
    overdue_count: int
    total_due_inr: Decimal
    bills: list[UpcomingBillItem]


async def handle_get_upcoming_bills(ctx: ToolContext, args: UpcomingBillsInput) -> ToolResult:
    from datetime import timedelta

    today = get_ist_today()
    horizon = today + timedelta(days=args.days_ahead)
    query = (
        select(RecurringOccurrence, RecurringCommitment)
        .join(RecurringCommitment, RecurringOccurrence.commitment_id == RecurringCommitment.id)
        .where(
            RecurringOccurrence.user_id == ctx.user_id,
            RecurringCommitment.is_active.is_(True),
            RecurringOccurrence.status.in_(["upcoming", "overdue", "missed"]),
            RecurringOccurrence.due_date <= horizon,
        )
        .order_by(RecurringOccurrence.due_date.asc())
    )
    res = await _execute(ctx.session, query)
    rows = res.all()

    bills: list[UpcomingBillItem] = []
    due_soon_count = 0
    overdue_count = 0
    total_due = Decimal("0.00")

    for occ, comm in rows:
        is_overdue = occ.due_date < today or occ.status in ("overdue", "missed")
        if is_overdue:
            overdue_count += 1
        else:
            due_soon_count += 1
        amt = quantize_currency(occ.expected_amount)
        total_due += amt
        bills.append(
            UpcomingBillItem(
                name=comm.name,
                category=comm.category,
                due_date=occ.due_date.isoformat(),
                expected_amount=amt,
                status="overdue" if is_overdue else "upcoming",
            )
        )

    return ToolResult(
        ok=True,
        tool="get_upcoming_bills",
        data=UpcomingBillsData(
            due_soon_count=due_soon_count,
            overdue_count=overdue_count,
            total_due_inr=quantize_currency(total_due),
            bills=bills,
        ).model_dump(),
        facts=[
            Fact(id="upcoming_bills_count", label="Upcoming Bills", value=str(due_soon_count), unit="count"),
            Fact(id="overdue_bills_count", label="Overdue Bills", value=str(overdue_count), unit="count"),
            Fact(id="total_due_inr", label="Total Bills Due", value=str(quantize_currency(total_due)), unit="INR"),
        ],
    )


class HealthScoreInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    month: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}$", description="IST month YYYY-MM")


class HealthScoreToolData(BaseModel):
    formula_version: str
    month: str
    overall_score: int | None
    band: str
    available_components: int
    total_components: int
    best_next_action: str | None
    components: list[dict[str, Any]]


async def handle_get_health_score(ctx: ToolContext, args: HealthScoreInput) -> ToolResult:
    from app.models.user import User
    from app.services.health_score_service import compute_health_score

    u_res = await _execute(ctx.session, select(User).where(User.id == ctx.user_id))
    user = u_res.scalar_one_or_none()
    if user is None:
        return ToolResult(ok=False, tool="get_health_score", data={"error": "User not found"})

    res = await compute_health_score(ctx.session, user, month=args.month, record_snapshot=False)
    best_title = res.best_next_action.title if res.best_next_action else None
    facts = [
        Fact(id="health_formula_version", label="Formula Version", value=res.formula_version, unit="version"),
        Fact(id="health_band", label="Health Band", value=res.band, unit="band", period=res.month),
        Fact(
            id="health_available_components",
            label="Available Components",
            value=str(res.available_components),
            unit="count",
        ),
    ]
    if res.overall_score is not None:
        facts.append(
            Fact(
                id="health_score",
                label="Float Health Score",
                value=str(res.overall_score),
                unit="score_0_100",
                period=res.month,
            )
        )
    if best_title:
        facts.append(Fact(id="best_next_action", label="Best Next Action", value=best_title, unit="step"))

    return ToolResult(
        ok=True,
        tool="get_health_score",
        data=HealthScoreToolData(
            formula_version=res.formula_version,
            month=res.month,
            overall_score=res.overall_score,
            band=res.band,
            available_components=res.available_components,
            total_components=res.total_components,
            best_next_action=best_title,
            components=[c.model_dump() for c in res.components],
        ).model_dump(),
        facts=facts,
    )


class GoalsToolInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    month: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}$", description="IST month YYYY-MM")


class GoalsToolData(BaseModel):
    ist_month: str
    goals_count: int
    total_suggested_monthly_inr: Decimal
    budget_savings_inr: Decimal | None
    has_allocation_conflict: bool
    shortfall_inr: Decimal
    goals: list[dict[str, Any]]


async def handle_get_goals(ctx: ToolContext, args: GoalsToolInput) -> ToolResult:
    from app.services.goals_service import compute_goals_overview

    ov = await compute_goals_overview(ctx.session, ctx.user_id, month=args.month)
    tot_inr = paise_to_rupees(ov.total_suggested_monthly_paise)
    sav_inr = paise_to_rupees(ov.budget_savings_paise) if ov.budget_savings_paise is not None else None
    short_inr = paise_to_rupees(ov.shortfall_paise)
    facts = [
        Fact(id="goals_count", label="Active Goals", value=str(len(ov.goals)), unit="count", period=ov.ist_month),
        Fact(
            id="goals_suggested_monthly_inr",
            label="Total Suggested Monthly Goal Savings",
            value=str(tot_inr),
            unit="INR",
            period=ov.ist_month,
        ),
        Fact(
            id="goals_allocation_conflict",
            label="Allocation Conflict",
            value=str(ov.has_allocation_conflict).lower(),
            unit="boolean",
            period=ov.ist_month,
        ),
    ]
    if sav_inr is not None:
        facts.append(
            Fact(
                id="budget_savings_inr",
                label="Monthly Budget Savings Share",
                value=str(sav_inr),
                unit="INR",
                period=ov.ist_month,
            )
        )
    return ToolResult(
        ok=True,
        tool="get_goals",
        data=GoalsToolData(
            ist_month=ov.ist_month,
            goals_count=len(ov.goals),
            total_suggested_monthly_inr=tot_inr,
            budget_savings_inr=sav_inr,
            has_allocation_conflict=ov.has_allocation_conflict,
            shortfall_inr=short_inr,
            goals=[g.model_dump() for g in ov.goals],
        ).model_dump(),
        facts=facts,
    )


class EmergencyFundToolInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    month: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}$", description="IST month YYYY-MM")


class EmergencyFundToolData(BaseModel):
    ist_month: str
    target_months: int
    essential_monthly_inr: Decimal
    target_amount_inr: Decimal
    effective_saved_inr: Decimal
    remaining_inr: Decimal
    progress_pct: float


async def handle_get_emergency_fund(ctx: ToolContext, args: EmergencyFundToolInput) -> ToolResult:
    from app.services.goals_service import compute_emergency_fund_overview

    ef = await compute_emergency_fund_overview(ctx.session, ctx.user_id, month=args.month)
    ess_inr = paise_to_rupees(ef.essential_monthly_paise)
    tgt_inr = paise_to_rupees(ef.target_amount_paise)
    sav_inr = paise_to_rupees(ef.effective_saved_paise)
    rem_inr = paise_to_rupees(ef.remaining_paise)
    return ToolResult(
        ok=True,
        tool="get_emergency_fund",
        data=EmergencyFundToolData(
            ist_month=ef.ist_month,
            target_months=ef.target_months,
            essential_monthly_inr=ess_inr,
            target_amount_inr=tgt_inr,
            effective_saved_inr=sav_inr,
            remaining_inr=rem_inr,
            progress_pct=ef.progress_pct,
        ).model_dump(),
        facts=[
            Fact(
                id="emergency_target_months",
                label="Emergency Fund Target Months",
                value=str(ef.target_months),
                unit="months",
                period=ef.ist_month,
            ),
            Fact(
                id="emergency_target_inr",
                label="Emergency Fund Target",
                value=str(tgt_inr),
                unit="INR",
                period=ef.ist_month,
            ),
            Fact(
                id="emergency_saved_inr",
                label="Emergency Fund Saved",
                value=str(sav_inr),
                unit="INR",
                period=ef.ist_month,
            ),
            Fact(
                id="emergency_progress_pct",
                label="Emergency Fund Progress",
                value=str(ef.progress_pct),
                unit="percent",
                period=ef.ist_month,
            ),
        ],
    )


class SubscriptionLeaksInput(BaseModel):
    model_config = ConfigDict(extra="forbid")


class SubscriptionLeaksToolData(BaseModel):
    total_leaks: int
    estimated_yearly_savings_inr: Decimal
    potential_yearly_savings_inr: Decimal
    leaks: list[dict[str, Any]]


async def handle_get_subscription_leaks(ctx: ToolContext, args: SubscriptionLeaksInput) -> ToolResult:
    from app.services.subscriptions_networth_service import compute_subscription_leaks

    res = await compute_subscription_leaks(ctx.session, ctx.user_id)
    est_inr = paise_to_rupees(res.estimated_yearly_savings_paise)
    pot_inr = paise_to_rupees(res.potential_yearly_savings_paise)
    return ToolResult(
        ok=True,
        tool="get_subscription_leaks",
        data=SubscriptionLeaksToolData(
            total_leaks=res.total_leaks,
            estimated_yearly_savings_inr=est_inr,
            potential_yearly_savings_inr=pot_inr,
            leaks=[lk.model_dump() for lk in res.leaks],
        ).model_dump(),
        facts=[
            Fact(id="subscription_leaks_count", label="Detected Leaks", value=str(res.total_leaks), unit="count"),
            Fact(
                id="estimated_yearly_savings_inr",
                label="Estimated Yearly Savings (Marked Cancel)",
                value=str(est_inr),
                unit="INR",
            ),
            Fact(
                id="potential_yearly_savings_inr",
                label="Potential Yearly Savings",
                value=str(pot_inr),
                unit="INR",
            ),
        ],
    )


class NetWorthInput(BaseModel):
    model_config = ConfigDict(extra="forbid")


class NetWorthToolData(BaseModel):
    total_assets_inr: Decimal
    total_liabilities_inr: Decimal
    net_worth_inr: Decimal
    is_negative: bool
    stale_count: int
    masked_items: list[dict[str, Any]]


async def handle_get_net_worth(ctx: ToolContext, args: NetWorthInput) -> ToolResult:
    from app.ai.security.masking import mask_pii
    from app.services.subscriptions_networth_service import compute_net_worth_overview

    ov = await compute_net_worth_overview(ctx.session, ctx.user_id)
    assets_inr = paise_to_rupees(ov.total_assets_paise)
    liab_inr = paise_to_rupees(ov.total_liabilities_paise)
    nw_inr = paise_to_rupees(ov.net_worth_paise)
    masked_items = [
        {
            "name_masked": mask_pii(it.name),
            "item_type": it.item_type,
            "category": it.category,
            "is_stale": it.is_stale,
        }
        for it in ov.items
    ]
    return ToolResult(
        ok=True,
        tool="get_net_worth",
        data=NetWorthToolData(
            total_assets_inr=assets_inr,
            total_liabilities_inr=liab_inr,
            net_worth_inr=nw_inr,
            is_negative=ov.is_negative,
            stale_count=ov.stale_count,
            masked_items=masked_items,
        ).model_dump(),
        facts=[
            Fact(id="net_worth_assets_inr", label="Total Assets", value=str(assets_inr), unit="INR"),
            Fact(id="net_worth_liabilities_inr", label="Total Liabilities", value=str(liab_inr), unit="INR"),
            Fact(id="net_worth_inr", label="Net Worth", value=str(nw_inr), unit="INR"),
            Fact(id="net_worth_stale_count", label="Stale Items", value=str(ov.stale_count), unit="count"),
        ],
    )


class SipProjectionToolInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    mode: Literal["forward", "reverse"] = "forward"
    monthly_sip_inr: Decimal = Field(Decimal("5000"), ge=Decimal("0"), le=Decimal("10000000"))
    target_amount_inr: Decimal | None = Field(default=None, gt=Decimal("0"), le=Decimal("1000000000"))
    lumpsum_inr: Decimal = Field(Decimal("0"), ge=Decimal("0"), le=Decimal("100000000"))
    years: int = Field(10, ge=1, le=50)
    expected_return_pct: Decimal = Field(Decimal("10"), ge=Decimal("0"), le=Decimal("30"))
    step_up_type: Literal["none", "percent", "amount"] = "none"
    step_up_interval_months: Literal[1, 2, 3, 6, 12] = 12
    step_up_percent: Decimal = Field(Decimal("0"), ge=Decimal("0"), le=Decimal("100"))
    step_up_amount_inr: Decimal = Field(Decimal("0"), ge=Decimal("0"), le=Decimal("10000000"))
    adjust_for_inflation: bool = True
    inflation_pct: Decimal = Field(Decimal("6"), ge=Decimal("0"), le=Decimal("20"))


class SipProjectionToolData(BaseModel):
    mode: str
    required_starting_sip_inr: Decimal | None = None
    total_invested_inr: Decimal
    projected_nominal_inr: Decimal
    projected_real_inr: Decimal
    extra_from_stepup_inr: Decimal
    final_monthly_contribution_inr: Decimal
    final_monthly_contribution_year: int
    unrealistic_contribution_warning: bool = False
    unrealistic_warning_reason: str | None = None
    disclaimer: str


async def handle_calculate_sip_projection(ctx: ToolContext, args: SipProjectionToolInput) -> ToolResult:
    from app.services.calculators_service import calculate_sip_projection

    if args.mode == "reverse" and (args.target_amount_inr is None or args.target_amount_inr <= Decimal("0")):
        return ToolResult(
            ok=False,
            tool="calculate_sip_projection",
            data={"error": "target_amount_inr must be > 0 for reverse mode"},
        )

    res = calculate_sip_projection(
        monthly_sip_paise=int((args.monthly_sip_inr * 100).to_integral_value()),
        lumpsum_paise=int((args.lumpsum_inr * 100).to_integral_value()),
        years=args.years,
        expected_return_pct=args.expected_return_pct,
        adjust_for_inflation=args.adjust_for_inflation,
        inflation_pct=args.inflation_pct,
        mode=args.mode,
        target_amount_paise=int((args.target_amount_inr * 100).to_integral_value())
        if args.target_amount_inr is not None
        else None,
        step_up_type=args.step_up_type,
        step_up_interval_months=args.step_up_interval_months,
        step_up_percent=args.step_up_percent,
        step_up_amount_paise=int((args.step_up_amount_inr * 100).to_integral_value()),
    )
    inv_inr = paise_to_rupees(res.total_invested_paise)
    nom_inr = paise_to_rupees(res.projected_nominal_paise)
    real_inr = paise_to_rupees(res.projected_real_paise)
    extra_inr = paise_to_rupees(res.extra_from_stepup_paise)
    final_monthly_inr = paise_to_rupees(res.final_monthly_contribution_paise)
    req_sip_inr = (
        paise_to_rupees(res.required_starting_sip_paise) if res.required_starting_sip_paise is not None else None
    )
    facts = [
        Fact(id="sip_invested_inr", label="Total Invested", value=str(inv_inr), unit="INR"),
        Fact(id="sip_nominal_inr", label="Illustrative Nominal Corpus", value=str(nom_inr), unit="INR"),
        Fact(id="sip_real_inr", label="Illustrative Inflation-Adjusted Corpus", value=str(real_inr), unit="INR"),
        Fact(id="sip_extra_stepup_inr", label="Extra From Step-Up", value=str(extra_inr), unit="INR"),
        Fact(
            id="sip_final_monthly_inr",
            label=f"Final Monthly Contribution (Year {res.final_monthly_contribution_year})",
            value=str(final_monthly_inr),
            unit="INR",
        ),
    ]
    if res.unrealistic_contribution_warning:
        facts.append(
            Fact(
                id="sip_unrealistic_contribution_warning",
                label="Step-Up Sustainability Warning",
                value=(
                    f"Final monthly contribution reaches {final_monthly_inr} INR in Year "
                    f"{res.final_monthly_contribution_year} ({res.unrealistic_warning_reason})"
                ),
                unit="warning",
            )
        )
    if req_sip_inr is not None:
        facts.append(
            Fact(
                id="sip_required_starting_inr",
                label="Required Starting Monthly SIP",
                value=str(req_sip_inr),
                unit="INR",
            )
        )
    return ToolResult(
        ok=True,
        tool="calculate_sip_projection",
        data=SipProjectionToolData(
            mode=res.mode,
            required_starting_sip_inr=req_sip_inr,
            total_invested_inr=inv_inr,
            projected_nominal_inr=nom_inr,
            projected_real_inr=real_inr,
            extra_from_stepup_inr=extra_inr,
            final_monthly_contribution_inr=final_monthly_inr,
            final_monthly_contribution_year=res.final_monthly_contribution_year,
            unrealistic_contribution_warning=res.unrealistic_contribution_warning,
            unrealistic_warning_reason=res.unrealistic_warning_reason,
            disclaimer=res.disclaimer,
        ).model_dump(),
        facts=facts,
    )


class InsuranceGapToolInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    annual_income_inr: Decimal = Field(Decimal("600000"), ge=Decimal("0"), le=Decimal("100000000"))
    dependants: int = Field(1, ge=0, le=20)
    existing_life_cover_inr: Decimal = Field(Decimal("0"), ge=Decimal("0"), le=Decimal("1000000000"))
    existing_health_cover_inr: Decimal = Field(Decimal("0"), ge=Decimal("0"), le=Decimal("100000000"))
    liabilities_inr: Decimal = Field(Decimal("0"), ge=Decimal("0"), le=Decimal("100000000"))


class InsuranceGapToolData(BaseModel):
    recommended_life_cover_inr: Decimal
    life_cover_gap_inr: Decimal
    recommended_health_cover_inr: Decimal
    health_cover_gap_inr: Decimal
    disclaimer: str


async def handle_calculate_insurance_gap(ctx: ToolContext, args: InsuranceGapToolInput) -> ToolResult:
    from app.services.calculators_service import calculate_insurance_gap

    res = calculate_insurance_gap(
        annual_income_paise=int((args.annual_income_inr * 100).to_integral_value()),
        dependants=args.dependants,
        existing_life_cover_paise=int((args.existing_life_cover_inr * 100).to_integral_value()),
        existing_health_cover_paise=int((args.existing_health_cover_inr * 100).to_integral_value()),
        liabilities_paise=int((args.liabilities_inr * 100).to_integral_value()),
    )
    rec_l = paise_to_rupees(res.recommended_life_cover_paise)
    gap_l = paise_to_rupees(res.life_cover_gap_paise)
    rec_h = paise_to_rupees(res.recommended_health_cover_paise)
    gap_h = paise_to_rupees(res.health_cover_gap_paise)
    return ToolResult(
        ok=True,
        tool="calculate_insurance_gap",
        data=InsuranceGapToolData(
            recommended_life_cover_inr=rec_l,
            life_cover_gap_inr=gap_l,
            recommended_health_cover_inr=rec_h,
            health_cover_gap_inr=gap_h,
            disclaimer=res.disclaimer,
        ).model_dump(),
        facts=[
            Fact(id="ins_rec_life_inr", label="Heuristic Life Cover", value=str(rec_l), unit="INR"),
            Fact(id="ins_gap_life_inr", label="Life Cover Gap", value=str(gap_l), unit="INR"),
            Fact(id="ins_rec_health_inr", label="Heuristic Health Cover", value=str(rec_h), unit="INR"),
            Fact(id="ins_gap_health_inr", label="Health Cover Gap", value=str(gap_h), unit="INR"),
        ],
    )


class TaxCompareToolInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    gross_income_inr: Decimal = Field(Decimal("1200000"), ge=Decimal("0"), le=Decimal("100000000"))
    is_salaried: bool = True
    deduction_80c_inr: Decimal = Field(Decimal("0"), ge=Decimal("0"), le=Decimal("150000"))
    deduction_80d_inr: Decimal = Field(Decimal("0"), ge=Decimal("0"), le=Decimal("100000"))


class TaxCompareToolData(BaseModel):
    financial_year: str
    as_of: str
    source_url: str
    old_regime_tax_inr: Decimal
    new_regime_tax_inr: Decimal
    lower_tax_regime: str
    educational_notice: str


async def handle_compare_tax_regimes(ctx: ToolContext, args: TaxCompareToolInput) -> ToolResult:
    from app.services.calculators_service import compare_tax_regimes

    res = compare_tax_regimes(
        gross_income_paise=int((args.gross_income_inr * 100).to_integral_value()),
        is_salaried=args.is_salaried,
        deduction_80c_paise=int((args.deduction_80c_inr * 100).to_integral_value()),
        deduction_80d_paise=int((args.deduction_80d_inr * 100).to_integral_value()),
    )
    old_t = paise_to_rupees(res.old_regime.total_tax_paise)
    new_t = paise_to_rupees(res.new_regime.total_tax_paise)
    return ToolResult(
        ok=True,
        tool="compare_tax_regimes",
        data=TaxCompareToolData(
            financial_year=res.financial_year,
            as_of=res.as_of,
            source_url=res.source_url,
            old_regime_tax_inr=old_t,
            new_regime_tax_inr=new_t,
            lower_tax_regime=res.lower_tax_regime,
            educational_notice=res.educational_notice,
        ).model_dump(),
        facts=[
            Fact(id="tax_old_inr", label="Old Regime Tax", value=str(old_t), unit="INR"),
            Fact(id="tax_new_inr", label="New Regime Tax", value=str(new_t), unit="INR"),
            Fact(id="tax_lower_regime", label="Lower Tax Regime", value=res.lower_tax_regime, unit="label"),
        ],
    )


class BorrowEmiAffordabilityToolInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    principal_inr: Decimal = Field(Decimal("500000"), gt=Decimal("0"), le=Decimal("100000000"))
    annual_rate_pct: Decimal = Field(Decimal("10"), ge=Decimal("0"), le=Decimal("60"))
    tenure_months: int = Field(36, ge=1, le=360)
    monthly_income_inr: Decimal = Field(Decimal("80000"), gt=Decimal("0"), le=Decimal("10000000"))
    existing_emi_inr: Decimal = Field(Decimal("0"), ge=Decimal("0"), le=Decimal("10000000"))


class BorrowEmiAffordabilityToolData(BaseModel):
    new_emi_inr: Decimal
    total_interest_inr: Decimal
    total_monthly_emi_inr: Decimal
    emi_to_income_pct: Decimal
    affordability_band: str
    disclaimer: str


async def handle_get_emi_affordability(ctx: ToolContext, args: BorrowEmiAffordabilityToolInput) -> ToolResult:
    from app.services.borrow_emi_service import compute_emi_affordability, get_recurring_emi_paise

    rec_paise = await get_recurring_emi_paise(ctx.session, ctx.user_id)
    res = compute_emi_affordability(
        principal_paise=int((args.principal_inr * 100).to_integral_value()),
        annual_rate_pct=args.annual_rate_pct,
        tenure_months=args.tenure_months,
        monthly_income_paise=int((args.monthly_income_inr * 100).to_integral_value()),
        existing_emi_paise=int((args.existing_emi_inr * 100).to_integral_value()),
        recurring_emi_paise=rec_paise,
    )
    new_emi = paise_to_rupees(res.new_emi_paise)
    tot_int = paise_to_rupees(res.total_interest_paise)
    tot_emi = paise_to_rupees(res.total_monthly_emi_paise)
    return ToolResult(
        ok=True,
        tool="get_emi_affordability",
        data=BorrowEmiAffordabilityToolData(
            new_emi_inr=new_emi,
            total_interest_inr=tot_int,
            total_monthly_emi_inr=tot_emi,
            emi_to_income_pct=res.emi_to_income_pct,
            affordability_band=res.affordability_band,
            disclaimer=res.disclaimer,
        ).model_dump(),
        facts=[
            Fact(id="emi_new_inr", label="Estimated Monthly EMI", value=str(new_emi), unit="INR"),
            Fact(id="emi_total_interest_inr", label="Total Interest", value=str(tot_int), unit="INR"),
            Fact(id="emi_to_income_pct", label="EMI-to-Income Ratio", value=str(res.emi_to_income_pct), unit="%"),
            Fact(id="emi_band", label="Educational Band", value=res.affordability_band, unit="band"),
        ],
    )


class ImprovementPlanToolInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    what_if_emi_reduction_inr: Decimal = Field(Decimal("0"), ge=Decimal("0"), le=Decimal("10000000"))
    what_if_extra_monthly_savings_inr: Decimal = Field(Decimal("0"), ge=Decimal("0"), le=Decimal("10000000"))


class ImprovementPlanToolData(BaseModel):
    has_assessment: bool
    readiness_band: str | None
    step_count: int
    what_if_summary: str
    disclaimer: str


async def handle_get_improvement_plan(ctx: ToolContext, args: ImprovementPlanToolInput) -> ToolResult:
    from app.services.borrow_emi_service import compute_improvement_plan

    res = await compute_improvement_plan(
        session=ctx.session,
        user_id=ctx.user_id,
        what_if_emi_reduction_paise=int((args.what_if_emi_reduction_inr * 100).to_integral_value()),
        what_if_extra_monthly_savings_paise=int((args.what_if_extra_monthly_savings_inr * 100).to_integral_value()),
    )
    return ToolResult(
        ok=True,
        tool="get_improvement_plan",
        data=ImprovementPlanToolData(
            has_assessment=res.has_assessment,
            readiness_band=res.readiness_band,
            step_count=len(res.steps),
            what_if_summary=res.what_if.summary,
            disclaimer=res.disclaimer,
        ).model_dump(),
        facts=[
            Fact(id="imp_steps", label="Actionable Steps", value=str(len(res.steps)), unit="count"),
            Fact(
                id="imp_band",
                label="Current Indicative Band",
                value=res.readiness_band or "not_assessed",
                unit="band",
            ),
        ],
    )


# ============================================================================
# Tool Specifications and Registration
# ============================================================================


class PlanStatusToolInput(BaseModel):
    model_config = ConfigDict(extra="forbid")


class PlanStatusToolData(BaseModel):
    plan: str
    limits: dict[str, Any]
    usage: dict[str, int]
    resets_at: dict[str, str]
    renews_at: str | None = None


async def handle_get_plan_status(ctx: ToolContext, _args: PlanStatusToolInput) -> ToolResult:
    from app.services.entitlements_service import get_entitlements_summary

    summary = await get_entitlements_summary(ctx.session, ctx.user_id)  # type: ignore[arg-type]
    facts = [
        Fact(id="current_plan", label="Current Plan", value=str(summary["plan"]), unit="plan"),
        Fact(
            id="uploads_used",
            label="Uploads used this month",
            value=f"{summary['usage']['uploads_per_month']}/{summary['limits']['uploads_per_month']}",
            unit="count",
        ),
        Fact(
            id="chat_used",
            label="Float.ai messages used today",
            value=f"{summary['usage']['chat_per_day']}/{summary['limits']['chat_per_day']}",
            unit="count",
        ),
    ]
    return ToolResult(
        ok=True,
        tool="get_plan_status",
        data=PlanStatusToolData(
            plan=str(summary["plan"]),
            limits=dict(summary["limits"]),
            usage=dict(summary["usage"]),
            resets_at=dict(summary["resets_at"]),
            renews_at=summary.get("renews_at"),
        ).model_dump(),
        facts=facts,
    )


class RegistryScamCheckInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    message: str = Field(..., min_length=1, max_length=1000, description="Suspicious message text (max 1000 chars)")
    language: Literal["en", "ml", "manglish"] | None = Field(
        default=None, description="Optional response language hint"
    )


class RegistryScamCheckData(BaseModel):
    rules_version: str
    language_detected: str
    risk_score: float
    risk_tier: str
    is_scam: bool
    helpline: str = "1930"
    official_portal: str = "https://cybercrime.gov.in"


async def handle_registry_scam_check(ctx: ToolContext, args: RegistryScamCheckInput) -> ToolResult:
    from app.services.scam_detector import analyze_scam_message

    res = analyze_scam_message(args.message)
    lang = args.language or str(res.get("language", "en"))
    facts = [
        Fact(id="risk_score", label="Scam Risk Score", value=str(res["risk_score"]), unit="score_0_100"),
        Fact(id="risk_tier", label="Risk Tier", value=str(res["risk_tier"]), unit="tier"),
        Fact(id="helpline", label="Official Helpline", value="1930", unit="phone"),
    ]
    return ToolResult(
        ok=True,
        tool="check_scam_message",
        data=RegistryScamCheckData(
            rules_version=str(res["rules_version"]),
            language_detected=lang,
            risk_score=float(res["risk_score"]),
            risk_tier=str(res["risk_tier"]),
            is_scam=bool(res["is_scam"]),
        ).model_dump(),
        facts=facts,
    )


class RegistryVerifiedContactsInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    category: Literal["government", "public_bank", "private_bank", "telecom", "all"] = Field(
        default="all", description="Official directory category"
    )
    search_query: str | None = Field(default=None, max_length=80, description="Optional bank or agency name")


class RegistryVerifiedContactsData(BaseModel):
    total_matches: int
    contacts: list[dict[str, Any]] = Field(default_factory=list)


async def handle_registry_verified_contacts(_ctx: ToolContext, args: RegistryVerifiedContactsInput) -> ToolResult:
    from app.services.verified_contacts import VERIFIED_DIRECTORY, search_verified_contacts

    items = (
        search_verified_contacts(args.search_query)
        if args.search_query
        else [c for c in VERIFIED_DIRECTORY if args.category == "all" or c.get("category") == args.category]
    )
    safe_items = [
        {"name": c.get("name"), "category": c.get("category"), "phone": c.get("phone"), "url": c.get("url")}
        for c in items[:10]
    ]
    facts = [
        Fact(id="contact_count", label="Verified Contacts Matched", value=str(len(safe_items)), unit="count"),
        Fact(id="helpline_1930", label="National Cybercrime Helpline", value="1930", unit="phone"),
    ]
    return ToolResult(
        ok=True,
        tool="get_verified_contacts",
        data=RegistryVerifiedContactsData(total_matches=len(safe_items), contacts=safe_items).model_dump(),
        facts=facts,
        row_count=len(safe_items),
    )


class RecoveryCasesToolInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    language: Literal["en", "ml", "manglish"] = Field(default="en", description="Response language mirror")


class RecoveryCasesToolData(BaseModel):
    total_cases: int
    by_status: dict[str, int] = Field(default_factory=dict)
    latest_status: str | None = None
    helpline: str = "1930"


async def handle_get_recovery_cases(ctx: ToolContext, _args: RecoveryCasesToolInput) -> ToolResult:
    from app.models.protect import RecoveryCase

    stmt = (
        select(RecoveryCase.status)
        .where(RecoveryCase.user_id == ctx.user_id)
        .order_by(RecoveryCase.created_at.desc())
    )
    rows = (await _execute(ctx.session, stmt)).scalars().all()
    counts: dict[str, int] = {}
    for st in rows:
        key = st.value if hasattr(st, "value") else str(st)
        counts[key] = counts.get(key, 0) + 1
    latest = (rows[0].value if hasattr(rows[0], "value") else str(rows[0])) if rows else None
    facts = [Fact(id="recovery_cases_total", label="Total Recovery Cases", value=str(len(rows)), unit="count")]
    return ToolResult(
        ok=True,
        tool="get_recovery_cases",
        data=RecoveryCasesToolData(total_cases=len(rows), by_status=counts, latest_status=latest).model_dump(),
        facts=facts,
        row_count=len(rows),
    )


class RecoveryNextStepsInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    case_id: str | None = Field(default=None, max_length=64, description="Optional recovery case UUID")


class RecoveryNextStepsData(BaseModel):
    has_active_case: bool
    case_status: str | None = None
    next_step_id: str | None = None
    next_step_title: str | None = None
    completed_steps: int = 0
    total_steps: int = 0
    helpline: str = "1930"
    portal_url: str = "https://cybercrime.gov.in"
    user_action_note: str = (
        "Float prepares checklists and drafts only; you must call 1930, submit on cybercrime.gov.in, "
        "or send the email from your own email app."
    )


async def handle_get_recovery_next_steps(ctx: ToolContext, args: RecoveryNextStepsInput) -> ToolResult:
    import uuid as _uuid

    from app.models.protect import RecoveryCase
    from app.services.recovery_service import compute_next_step

    stmt = (
        select(RecoveryCase)
        .where(RecoveryCase.user_id == ctx.user_id)
        .order_by(RecoveryCase.created_at.desc())
        .limit(1)
    )
    if args.case_id:
        try:
            c_uuid = _uuid.UUID(args.case_id)
        except (ValueError, TypeError):
            return ToolResult(
                ok=True,
                tool="get_recovery_next_steps",
                data=RecoveryNextStepsData(has_active_case=False).model_dump(),
                facts=[Fact(id="recovery_case_found", label="Recovery Case Found", value="false", unit="bool")],
                row_count=0,
            )
        stmt = select(RecoveryCase).where(RecoveryCase.id == c_uuid, RecoveryCase.user_id == ctx.user_id)

    case = (await _execute(ctx.session, stmt)).scalar_one_or_none()
    if case is None:
        return ToolResult(
            ok=True,
            tool="get_recovery_next_steps",
            data=RecoveryNextStepsData(has_active_case=False).model_dump(),
            facts=[
                Fact(id="recovery_case_found", label="Recovery Case Found", value="false", unit="bool"),
                Fact(id="emergency_helpline", label="Cybercrime Helpline", value="1930", unit="phone"),
            ],
            row_count=0,
        )

    checklist = case.steps_completed or []
    completed = sum(1 for item in checklist if item.get("status") == "completed")
    nxt = compute_next_step(checklist)
    data = RecoveryNextStepsData(
        has_active_case=True,
        case_status=case.status.value,
        next_step_id=nxt["step"] if nxt else None,
        next_step_title=nxt["title"] if nxt else None,
        completed_steps=completed,
        total_steps=len(checklist),
    )
    facts = [
        Fact(id="recovery_case_status", label="Recovery Case Status", value=case.status.value, unit="status"),
        Fact(id="recovery_steps_completed", label="Completed Steps", value=str(completed), unit="count"),
        Fact(id="recovery_steps_total", label="Total Steps", value=str(len(checklist)), unit="count"),
        Fact(
            id="recovery_next_step",
            label="Next Step",
            value=nxt["title"] if nxt else "All checklist steps completed",
            unit="step",
        ),
    ]
    return ToolResult(
        ok=True,
        tool="get_recovery_next_steps",
        data=data.model_dump(),
        facts=facts,
        row_count=1,
    )


class EmiAffordabilityToolInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    monthly_income_inr: Decimal = Field(
        ..., gt=Decimal("0"), le=Decimal("100000000"), description="Monthly income in INR"
    )
    existing_emis_inr: Decimal = Field(
        default=Decimal("0"), ge=Decimal("0"), le=Decimal("100000000"), description="Existing monthly EMIs in INR"
    )
    proposed_emi_inr: Decimal = Field(
        ..., gt=Decimal("0"), le=Decimal("100000000"), description="Proposed monthly EMI in INR"
    )
    language: Literal["en", "ml", "manglish"] = Field(default="en", description="Response language mirror")


class EmiAffordabilityToolData(BaseModel):
    monthly_income_paise: int
    total_emi_paise: int
    dti_percent: Decimal
    safe_headroom_inr: Decimal
    affordability_band: Literal["comfortable", "stretched", "over_limit"]
    disclaimer: str = "Educational EMI affordability indicator only — not a loan offer."


async def handle_calculate_emi_affordability(_ctx: ToolContext, args: EmiAffordabilityToolInput) -> ToolResult:
    total_emi = args.existing_emis_inr + args.proposed_emi_inr
    dti_pct = quantize_percent((total_emi / args.monthly_income_inr) * Decimal("100"))
    safe_cap = args.monthly_income_inr * Decimal("0.35")
    headroom = quantize_currency(max(Decimal("0"), safe_cap - total_emi))
    band: Literal["comfortable", "stretched", "over_limit"] = (
        "comfortable" if dti_pct <= Decimal("35.00") else "stretched" if dti_pct <= Decimal("50.00") else "over_limit"
    )
    facts = [
        Fact(id="emi_dti_pct", label="Total EMI-to-Income Ratio", value=str(dti_pct), unit="percent"),
        Fact(id="emi_headroom_inr", label="Remaining Safe EMI Headroom (35% cap)", value=str(headroom), unit="INR"),
    ]
    return ToolResult(
        ok=True,
        tool="calculate_emi_affordability",
        data=BorrowEmiAffordabilityToolData(
            monthly_income_paise=int(args.monthly_income_inr * 100),
            total_emi_paise=int(total_emi * 100),
            dti_percent=dti_pct,
            safe_headroom_inr=headroom,
            affordability_band=band,
        ).model_dump(),
        facts=facts,
    )


class NotificationsSummaryToolInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    language: Literal["en", "ml", "manglish"] = Field(default="en", description="Response language mirror")


class NotificationsSummaryToolData(BaseModel):
    unread_count: int
    total_count: int


async def handle_get_notifications_summary(ctx: ToolContext, _args: NotificationsSummaryToolInput) -> ToolResult:
    from app.models.recurring import RecurringNotification

    stmt = select(RecurringNotification.is_read).where(RecurringNotification.user_id == ctx.user_id)
    rows = (await _execute(ctx.session, stmt)).scalars().all()
    unread = sum(1 for r in rows if not r)
    facts = [
        Fact(id="unread_notifications", label="Unread Notifications", value=str(unread), unit="count"),
        Fact(id="total_notifications", label="Total Notifications", value=str(len(rows)), unit="count"),
    ]
    return ToolResult(
        ok=True,
        tool="get_notifications_summary",
        data=NotificationsSummaryToolData(unread_count=unread, total_count=len(rows)).model_dump(),
        facts=facts,
        row_count=len(rows),
    )


class SearchTransactionsInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    query: str | None = Field(default=None, max_length=100, description="Optional merchant, category, or keyword")
    category: str | None = Field(default=None, max_length=64, description="Optional exact category filter")
    transaction_type: Literal["debit", "credit"] | None = Field(default=None, description="Optional debit/credit")
    start_date: date | None = Field(default=None, description="Optional start date (YYYY-MM-DD)")
    end_date: date | None = Field(default=None, description="Optional end date (YYYY-MM-DD)")
    limit: int = Field(default=10, ge=1, le=25, description="Max transactions to return")


class SearchTransactionsItem(BaseModel):
    date: str
    amount_inr: str
    transaction_type: str
    category: str
    merchant_or_desc: str


class SearchTransactionsData(BaseModel):
    matching_count: int
    total_amount_inr: str
    items: list[SearchTransactionsItem]


_CONTROL_CHARS_RE = re.compile(r"[\x00-\x1f\x7f-\x9f]+")
_HTML_TAG_RE = re.compile(r"<[^>]*>")


def _sanitize_untrusted_text(val: str | None, max_len: int = 80) -> str:
    """Strip control characters and HTML tags, mask PII, and cap length for untrusted text."""
    from app.ai.security.masking import mask_pii

    cleaned = _CONTROL_CHARS_RE.sub(" ", val or "")
    cleaned = _HTML_TAG_RE.sub(" ", cleaned).replace("<", " ").replace(">", " ").strip()
    cleaned = re.sub(r"\s+", " ", cleaned)
    masked = mask_pii(cleaned)
    return masked[:max_len]


@lru_cache(maxsize=2048)
def _cached_embed_passage(embedder_id: int, model_name: str, passage: str, embedder: Any) -> tuple[float, ...]:
    return tuple(embedder.embed_passage(passage))


async def handle_search_transactions(ctx: ToolContext, args: SearchTransactionsInput) -> ToolResult:
    today = get_ist_today()
    eff_start = args.start_date or (today - timedelta(days=365))
    eff_end = args.end_date or today

    stmt = (
        select(Transaction)
        .where(
            Transaction.user_id == ctx.user_id,
            Transaction.transaction_date >= datetime.combine(eff_start, time.min, tzinfo=timezone.utc),
            Transaction.transaction_date <= datetime.combine(eff_end, time.max, tzinfo=timezone.utc),
        )
        .order_by(Transaction.transaction_date.desc())
        .limit(500)
    )
    if args.transaction_type is not None:
        t_enum = TransactionType.CREDIT if args.transaction_type == "credit" else TransactionType.DEBIT
        stmt = stmt.where(Transaction.transaction_type == t_enum)

    rows = list((await _execute(ctx.session, stmt)).scalars().all())

    q_norm = (args.query or "").strip().lower()
    cat_norm = (args.category or "").strip().lower()
    scoped_rows = [r for r in rows if not cat_norm or (r.category or "").lower() == cat_norm]
    filtered: list[Transaction] = []
    for row in scoped_rows:
        if q_norm:
            haystack = " ".join(
                filter(None, [row.merchant, row.category, row.description_cleaned])
            ).lower()
            if q_norm not in haystack:
                continue
        filtered.append(row)

    # Token-overlap fallback before dense embedding similarity
    if q_norm and not filtered and scoped_rows:
        tokens = [tok for tok in q_norm.split() if len(tok) >= 3]
        if tokens:
            for row in scoped_rows:
                haystack = " ".join(
                    filter(None, [row.merchant, row.category, row.description_cleaned])
                ).lower()
                if any(tok in haystack for tok in tokens):
                    filtered.append(row)

    # Semantic fallback over PII-masked descriptions for the authenticated user only (capped at 100 rows)
    if q_norm and not filtered and scoped_rows:
        from math import sqrt

        from app.ai.rag.dependencies import get_embedder

        candidates = scoped_rows[:100]
        passages = [
            " ".join(filter(None, [r.category, r.merchant, r.description_cleaned])).strip() or "Transaction"
            for r in candidates
        ]
        embedder = get_embedder()
        q_vec = embedder.embed_query(q_norm)
        p_vecs = [_cached_embed_passage(id(embedder), embedder.model_name, p, embedder) for p in passages]
        q_norm_val = sqrt(sum(x * x for x in q_vec)) or 1.0
        scored: list[tuple[float, Transaction]] = []
        for r, p_vec in zip(candidates, p_vecs, strict=False):
            p_norm_val = sqrt(sum(x * x for x in p_vec)) or 1.0
            sim = sum(a * b for a, b in zip(q_vec, p_vec, strict=False)) / (q_norm_val * p_norm_val)
            if sim >= 0.25:
                scored.append((sim, r))
        scored.sort(key=lambda pair: pair[0], reverse=True)
        filtered = [r for _, r in scored]

    total_dec = sum((Decimal(str(r.amount)) for r in filtered), Decimal("0.00"))
    total_str = str(quantize_currency(total_dec))
    top_rows = filtered[: args.limit]
    items = [
        SearchTransactionsItem(
            date=r.transaction_date.date().isoformat(),
            amount_inr=str(quantize_currency(Decimal(str(r.amount)))),
            transaction_type=r.transaction_type.value,
            category=_sanitize_untrusted_text(r.category or "Other", max_len=40) or "Other",
            merchant_or_desc=_sanitize_untrusted_text(
                r.merchant or r.description_cleaned or r.category or "Transaction", max_len=80
            )
            or "Transaction",
        )
        for r in top_rows
    ]

    facts = [
        Fact(id="matching_transactions_count", label="Matching Transactions", value=str(len(filtered)), unit="count"),
        Fact(id="matching_transactions_total", label="Matching Total", value=total_str, unit="INR"),
    ]
    for idx, item in enumerate(items[:5], 1):
        facts.append(
            Fact(
                id=f"tx_{idx}",
                label=f"{item.date} {item.merchant_or_desc} ({item.transaction_type})",
                value=item.amount_inr,
                unit="INR",
                period=item.category,
            )
        )

    return ToolResult(
        ok=True,
        tool="search_transactions",
        data=SearchTransactionsData(
            matching_count=len(filtered),
            total_amount_inr=total_str,
            items=items,
        ).model_dump(),
        facts=facts,
        row_count=len(items),
    )


def register_financial_tools() -> None:
    """Register all core financial analytical tools into default_registry."""
    tools = [
        Tool(
            name="get_spending_summary",
            description=(
                "Calculate total debits (expenses), total credits (income), net cash flow, "
                "and transaction count for a specified date range. Excludes internal account transfers."
            ),
            input_model=SpendingSummaryInput,
            output_model=SpendingSummaryData,
            handler=handle_spending_summary,
        ),
        Tool(
            name="get_category_breakdown",
            description=(
                "Provide detailed category breakdown for debits (spending) across a date range, "
                "returning top N categories by spending amount, percentage share, and an 'Other' bucket."
            ),
            input_model=CategoryBreakdownInput,
            output_model=CategoryBreakdownData,
            handler=handle_category_breakdown,
        ),
        Tool(
            name="compare_periods",
            description=(
                "Compare financial spending, income, and net cash flow across two distinct date periods "
                "(Period A as baseline, Period B as comparison). Computes absolute differences and percentage changes."
            ),
            input_model=ComparePeriodsInput,
            output_model=ComparePeriodsData,
            handler=handle_compare_periods,
        ),
        Tool(
            name="get_cash_flow",
            description=(
                "Compute aggregated cash inflow, outflow, and net balance over time buckets "
                "(daily, weekly, or monthly) for trend analysis."
            ),
            input_model=CashFlowInput,
            output_model=CashFlowData,
            handler=handle_cash_flow,
        ),
        Tool(
            name="list_recurring_payments",
            description=(
                "List all declared or confirmed recurring commitments (subscriptions, bills, EMIs) "
                "along with their frequency, expected amount, due day, and total monthly committed outflow."
            ),
            input_model=ListRecurringPaymentsInput,
            output_model=ListRecurringPaymentsData,
            handler=handle_list_recurring,
        ),
        Tool(
            name="get_borrow_readiness",
            description=(
                "Retrieve indicative borrow readiness assessment (band and key risk/positive factors). "
                "Never returns an invented credit score. If no assessment is available, returns insufficient_data."
            ),
            input_model=BorrowReadinessInput,
            output_model=BorrowReadinessData,
            handler=handle_borrow_readiness,
        ),
        Tool(
            name="get_budget_plan",
            description=(
                "Retrieve the user's monthly INR budget plan (needs/wants/savings percentages and planned amounts) "
                "for an IST calendar month."
            ),
            input_model=BudgetPlanInput,
            output_model=BudgetPlanData,
            handler=handle_get_budget_plan,
        ),
        Tool(
            name="get_recurring_payments",
            description=(
                "List declared or confirmed recurring commitments (rent, EMIs, SIPs, subscriptions, bills) "
                "with frequency, expected amount, and due day."
            ),
            input_model=ListRecurringPaymentsInput,
            output_model=ListRecurringPaymentsData,
            handler=handle_list_recurring,
        ),
        Tool(
            name="get_upcoming_bills",
            description=(
                "List upcoming and overdue recurring bill reminders within a lookahead window (in IST)."
            ),
            input_model=UpcomingBillsInput,
            output_model=UpcomingBillsData,
            handler=handle_get_upcoming_bills,
        ),
        Tool(
            name="get_health_score",
            description=(
                "Compute the deterministic, versioned Float Health Score (0-100), 6 component statuses "
                "(savings rate, emergency fund months, DTI, budget adherence, subscriptions share, insurance flag), "
                "and ordered Float Path next steps."
            ),
            input_model=HealthScoreInput,
            output_model=HealthScoreToolData,
            handler=handle_get_health_score,
        ),
        Tool(
            name="get_goals",
            description=(
                "List user savings goals with suggested monthly savings (paise/INR), feasibility against "
                "budget savings share, and any multi-goal allocation conflicts."
            ),
            input_model=GoalsToolInput,
            output_model=GoalsToolData,
            handler=handle_get_goals,
        ),
        Tool(
            name="get_emergency_fund",
            description=(
                "Retrieve emergency fund target (target months x essential monthly expenses from needs + recurring), "
                "saved liquid balance, and progress percentage."
            ),
            input_model=EmergencyFundToolInput,
            output_model=EmergencyFundToolData,
            handler=handle_get_emergency_fund,
        ),
        Tool(
            name="get_subscription_leaks",
            description=(
                "Detect potential subscription leaks (duplicates, price increases, small recurring, "
                "annual renewals, trial-to-paid) and estimated yearly savings."
            ),
            input_model=SubscriptionLeaksInput,
            output_model=SubscriptionLeaksToolData,
            handler=handle_get_subscription_leaks,
        ),
        Tool(
            name="get_net_worth",
            description=(
                "Compute net worth (total assets minus liabilities), stale-value prompt count, and masked summary."
            ),
            input_model=NetWorthInput,
            output_model=NetWorthToolData,
            handler=handle_get_net_worth,
        ),
        Tool(
            name="calculate_sip_projection",
            description=(
                "Educational SIP and lumpsum projection calculator with illustrative return range "
                "(8%, 10%, 12%, not a guarantee) and optional inflation adjustment."
            ),
            input_model=SipProjectionToolInput,
            output_model=SipProjectionToolData,
            handler=handle_calculate_sip_projection,
        ),
        Tool(
            name="calculate_insurance_gap",
            description=(
                "Educational insurance gap check heuristic for life and health cover based on "
                "annual income, dependants, and existing cover. No product recommendations."
            ),
            input_model=InsuranceGapToolInput,
            output_model=InsuranceGapToolData,
            handler=handle_calculate_insurance_gap,
        ),
        Tool(
            name="compare_tax_regimes",
            description=(
                "Educational comparison of Old vs New Indian income tax regimes using versioned "
                "parameters with source URL and as_of date. Not tax advice or filing."
            ),
            input_model=TaxCompareToolInput,
            output_model=TaxCompareToolData,
            handler=handle_compare_tax_regimes,
        ),
        Tool(
            name="get_plan_status",
            description=(
                "Read-only check of the user's current Float plan, feature limits, "
                "usage counters, and reset/renewal timestamps."
            ),
            input_model=PlanStatusToolInput,
            output_model=PlanStatusToolData,
            handler=handle_get_plan_status,
        ),
        Tool(
            name="check_scam_message",
            description="Deterministic EN/ML/Manglish scam & phishing message analyzer with 1930 guidance.",
            input_model=RegistryScamCheckInput,
            output_model=RegistryScamCheckData,
            handler=handle_registry_scam_check,
        ),
        Tool(
            name="get_verified_contacts",
            description="Official Indian cybercrime (1930), bank nodal, and telecom contacts directory.",
            input_model=RegistryVerifiedContactsInput,
            output_model=RegistryVerifiedContactsData,
            handler=handle_registry_verified_contacts,
        ),
        Tool(
            name="get_recovery_cases",
            description="Aggregate-only summary of the authenticated user's fraud recovery case counts.",
            input_model=RecoveryCasesToolInput,
            output_model=RecoveryCasesToolData,
            handler=handle_get_recovery_cases,
        ),
        Tool(
            name="get_recovery_next_steps",
            description=(
                "Read-only next-step guidance for the user's fraud recovery checklist. "
                "Float never sends reports on the user's behalf."
            ),
            input_model=RecoveryNextStepsInput,
            output_model=RecoveryNextStepsData,
            handler=handle_get_recovery_next_steps,
        ),
        Tool(
            name="calculate_emi_affordability",
            description="Deterministic EMI-to-income affordability indicator in INR/paise (educational only).",
            input_model=EmiAffordabilityToolInput,
            output_model=EmiAffordabilityToolData,
            handler=handle_calculate_emi_affordability,
        ),
        Tool(
            name="get_notifications_summary",
            description="Aggregate-only unread and total bill/recurring notification counts for the user.",
            input_model=NotificationsSummaryToolInput,
            output_model=NotificationsSummaryToolData,
            handler=handle_get_notifications_summary,
        ),
        Tool(
            name="search_transactions",
            description=(
                "Search or list the user's imported statement and cash transactions (PII-masked) "
                "with deterministic count and INR total."
            ),
            input_model=SearchTransactionsInput,
            output_model=SearchTransactionsData,
            handler=handle_search_transactions,
        ),
        Tool(
            name="get_emi_affordability",
            description=(
                "Compute indicative EMI, total interest, and EMI-to-income ratio (including recurring EMIs) "
                "against educational affordability thresholds. Never a lender rule or approval guarantee."
            ),
            input_model=BorrowEmiAffordabilityToolInput,
            output_model=BorrowEmiAffordabilityToolData,
            handler=handle_get_emi_affordability,
        ),
        Tool(
            name="get_improvement_plan",
            description=(
                "Map indicative borrow readiness factors to actionable improvement steps with what-if "
                "recalculation for lower EMI or higher monthly savings."
            ),
            input_model=ImprovementPlanToolInput,
            output_model=ImprovementPlanToolData,
            handler=handle_get_improvement_plan,
        ),
    ]

    for tool in tools:
        try:
            default_registry.register(tool)
        except ValueError:
            # Already registered
            pass
