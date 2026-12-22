import logging
import uuid
from datetime import date, timedelta
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, ValidationError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Session

from app.ai.agent.models import OrchestratorPlan, RouteClass, ToolCallSpec
from app.ai.agent.router import IntentRouter
from app.ai.gateway.errors import CircuitOpen, RateLimited, Timeout, TransientProviderError
from app.ai.gateway.manager import LLMGateway
from app.ai.gateway.types import LLMMessage, LLMRequest
from app.ai.mcp.tools import (
    CheckScamInput,
    DraftComplaintInput,
    GetVerifiedContactsInput,
    SearchKnowledgeInput,
)
from app.ai.tools.financial_tools import (
    BorrowEmiAffordabilityToolInput,
    BorrowReadinessInput,
    BudgetPlanInput,
    CashFlowInput,
    CategoryBreakdownInput,
    ComparePeriodsInput,
    EmergencyFundToolInput,
    EmiAffordabilityToolInput,
    GoalsToolInput,
    HealthScoreInput,
    ImprovementPlanToolInput,
    InsuranceGapToolInput,
    ListRecurringPaymentsInput,
    NetWorthInput,
    NotificationsSummaryToolInput,
    PlanStatusToolInput,
    RecoveryCasesToolInput,
    RecoveryNextStepsInput,
    SearchTransactionsInput,
    SipProjectionToolInput,
    SpendingSummaryInput,
    SubscriptionLeaksInput,
    TaxCompareToolInput,
    UpcomingBillsInput,
)
from app.models.protect import AuditTrail

logger = logging.getLogger("app.ai.agent.planner")

ALLOWED_TOOL_CATALOGUE = {
    "get_spending_summary": SpendingSummaryInput,
    "get_category_breakdown": CategoryBreakdownInput,
    "compare_periods": ComparePeriodsInput,
    "get_cash_flow": CashFlowInput,
    "list_recurring_payments": ListRecurringPaymentsInput,
    "get_upcoming_bills": UpcomingBillsInput,
    "get_borrow_readiness": BorrowReadinessInput,
    "calculate_emi_affordability": EmiAffordabilityToolInput,
    "get_budget_plan": BudgetPlanInput,
    "get_health_score": HealthScoreInput,
    "get_goals": GoalsToolInput,
    "get_emergency_fund": EmergencyFundToolInput,
    "get_subscription_leaks": SubscriptionLeaksInput,
    "get_net_worth": NetWorthInput,
    "get_notifications_summary": NotificationsSummaryToolInput,
    "get_plan_status": PlanStatusToolInput,
    "search_transactions": SearchTransactionsInput,
    "check_scam_message": CheckScamInput,
    "draft_complaint": DraftComplaintInput,
    "get_verified_contacts": GetVerifiedContactsInput,
    "get_recovery_cases": RecoveryCasesToolInput,
    "get_recovery_next_steps": RecoveryNextStepsInput,
    "search_knowledge": SearchKnowledgeInput,
    "calculate_sip_projection": SipProjectionToolInput,
    "calculate_insurance_gap": InsuranceGapToolInput,
    "compare_tax_regimes": TaxCompareToolInput,
    "get_emi_affordability": BorrowEmiAffordabilityToolInput,
    "get_improvement_plan": ImprovementPlanToolInput,
}

MAX_STEPS = 4
MAX_TOOL_CALLS = 4
DEFAULT_TIME_BUDGET_SECONDS = 8.0

PLANNER_SYSTEM_PROMPT = """You are Float's Planning Agent for personal finance, scam protection, and borrowing guidance.
You MUST propose a concise, valid JSON plan to address the user inquiry using ONLY the tools from the allowed catalogue:
1. get_spending_summary(start_date, end_date)
2. get_category_breakdown(start_date, end_date, top_n)
3. compare_periods(period_a_start, period_a_end, period_b_start, period_b_end)
4. get_cash_flow(start_date, end_date, bucket)
5. list_recurring_payments()
6. get_borrow_readiness(as_of_date)
7. check_scam_message(message)
8. draft_complaint(bank_name, account_number_mask, transaction_reference,
   transaction_amount, incident_date, description)
9. get_verified_contacts(category, search_query)
10. search_knowledge(query, language, top_k)
11. get_budget_plan(month)
12. get_health_score(month)
13. get_goals(month)
14. get_emergency_fund(month)
15. get_subscription_leaks()
16. get_net_worth()

Rules:
- Maximum 4 steps total.
- Maximum 4 tool calls total.
- Never invent tool names or tool parameters.
- Provide output strictly adhering to the JSON schema."""


class PlannedStep(BaseModel):
    model_config = ConfigDict(extra="forbid")
    tool_name: str = Field(description="Name of the tool from the allowed catalogue")
    arguments: dict[str, Any] = Field(default_factory=dict, description="Typed arguments for the tool")
    rationale: str | None = Field(default=None, description="One-sentence reason for this step")


class AgentPlanOutput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    rationale: str = Field(description="Brief planning rationale")
    steps: list[PlannedStep] = Field(default_factory=list, description="Planned sequential steps (max 4)")
    needs_knowledge_retrieval: bool = Field(default=False)
    knowledge_query: str | None = Field(default=None)


class PlannerResult(BaseModel):
    model_config = ConfigDict(extra="forbid")
    plan: OrchestratorPlan
    fallback_used: bool = False
    fallback_reason: str | None = None


class StepExecutionRecord(BaseModel):
    step_index: int
    tool_name: str
    arguments_summary: dict[str, Any]
    duration_ms: float
    status: str
    error: str | None = None


class AgentTrace(BaseModel):
    trace_id: str
    run_id: str
    user_id: str
    created_at: float
    status: str
    fallback_used: bool
    fallback_reason: str | None = None
    steps: list[StepExecutionRecord] = Field(default_factory=list)
    duration_ms: float
    validation_results: dict[str, bool] = Field(default_factory=dict)



# In-memory store for traces
_TRACE_STORE: dict[str, dict[str, Any]] = {}


def record_agent_trace(trace: AgentTrace) -> None:
    """Store trace record without raw financial amounts or raw user PII."""
    _TRACE_STORE[trace.trace_id] = trace.model_dump()


async def get_agent_trace(
    trace_id: str,
    user_id: str,
    session: AsyncSession | Session | None = None,
) -> dict[str, Any] | None:
    """Retrieve trace ensuring user isolation."""
    trace_data = _TRACE_STORE.get(trace_id)
    if trace_data:
        if str(trace_data.get("user_id")) != str(user_id):
            return None
        return trace_data

    if session is not None:
        try:
            stmt = select(AuditTrail).where(
                AuditTrail.resource_type == "agent_trace",
                AuditTrail.resource_id == trace_id,
            )
            if isinstance(session, AsyncSession):
                res = await session.execute(stmt)
                entry = res.scalar_one_or_none()
            else:
                entry = session.execute(stmt).scalar_one_or_none()
            if entry and str(entry.user_id) == str(user_id):
                return entry.metadata_json
        except Exception:
            pass

    return None


def summarize_arguments(tool_name: str, args: dict[str, Any]) -> dict[str, Any]:
    """Summarize tool arguments stripping exact monetary amounts and raw text for safe audit."""
    summary: dict[str, Any] = {"tool": tool_name}
    for k, v in args.items():
        if "date" in k:
            summary[k] = str(v)
        elif "amount" in k:
            summary[k] = "<amount_provided>"
        elif "message" in k or "text" in k or "description" in k or "query" in k:
            summary[k] = f"<{len(str(v))} chars masked text>"
        elif "account" in k or "reference" in k:
            summary[k] = "<masked_ref>"
        else:
            summary[k] = str(v)[:30]
    return summary


def create_deterministic_plan(route: RouteClass, query: str) -> OrchestratorPlan:
    """Build a deterministic fallback plan from detected route and query keywords."""
    q_lower = query.lower()
    today = date.today()
    start_date = date(today.year, today.month, 1)
    statement_start = today - timedelta(days=180)
    end_date = today

    tool_calls: list[ToolCallSpec] = []
    needs_retrieval = False
    retrieval_query = None

    if route == RouteClass.PERSONAL_FINANCE:
        if any(w in q_lower for w in ("notification", "unread", "alerts", "അറിയിപ്പുകൾ", "notification ethra")):
            tool_calls.append(ToolCallSpec(tool_name="get_notifications_summary", arguments={}))
        elif any(w in q_lower for w in ("due soon", "upcoming bill", "bills due", "അടുത്ത ബില്ലുകൾ", "bill due")):
            tool_calls.append(ToolCallSpec(tool_name="get_upcoming_bills", arguments={"days_ahead": 7}))
        elif any(w in q_lower for w in ("recurring", "bills", "റിക്കറിംഗ്", "recurring bill")):
            tool_calls.append(ToolCallSpec(tool_name="list_recurring_payments", arguments={"is_active": True}))
        elif any(w in q_lower for w in ("tax regime", "old regime", "new regime", "income tax", "80c", "87a")):
            tool_calls.append(ToolCallSpec(tool_name="compare_tax_regimes", arguments={}))
        elif any(w in q_lower for w in ("compare", "last month", "vs", "താരതമ്യം", "kooduthal aano")):
            prev_month = date(today.year - 1, 12, 1) if today.month == 1 else date(today.year, today.month - 1, 1)
            prev_end = date(start_date.year, start_date.month, 1)
            tool_calls.append(
                ToolCallSpec(
                    tool_name="compare_periods",
                    arguments={
                        "period_a_start": str(prev_month),
                        "period_a_end": str(prev_end),
                        "period_b_start": str(start_date),
                        "period_b_end": str(end_date),
                    },
                )
            )
        elif any(w in q_lower for w in ("category", "breakdown", "categories", "വിഭാഗം", "category wise")):
            tool_calls.append(
                ToolCallSpec(
                    tool_name="get_category_breakdown",
                    arguments={"start_date": str(statement_start), "end_date": str(end_date), "top_n": 5},
                )
            )
        elif any(w in q_lower for w in ("cash flow", "trend", "monthly flow", "inflow", "പണമൊഴുക്ക്")):
            tool_calls.append(
                ToolCallSpec(
                    tool_name="get_cash_flow",
                    arguments={"start_date": str(statement_start), "end_date": str(end_date), "bucket": "monthly"},
                )
            )
        elif any(w in q_lower for w in ("health score", "financial health", "float path", "ഹെൽത്ത് സ്കോർ")):
            tool_calls.append(ToolCallSpec(tool_name="get_health_score", arguments={}))
        elif any(w in q_lower for w in ("emergency fund", "rainy day", "emergency buffer", "അടിയന്തിര ഫണ്ട്")):
            tool_calls.append(ToolCallSpec(tool_name="get_emergency_fund", arguments={}))
        elif any(w in q_lower for w in ("goal", "goals", "saving target", "ലക്ഷ്യം", "goal ethra")):
            tool_calls.append(ToolCallSpec(tool_name="get_goals", arguments={}))
        elif any(w in q_lower for w in ("net worth", "assets", "liabilities", "നെറ്റ് വർത്ത്")):
            tool_calls.append(ToolCallSpec(tool_name="get_net_worth", arguments={}))
        elif any(w in q_lower for w in ("leak", "subscription leak", "cancel subscription", "സബ്സ്ക്രിപ്ഷൻ")):
            tool_calls.append(ToolCallSpec(tool_name="get_subscription_leaks", arguments={}))
        elif any(w in q_lower for w in ("plan status", "entitlement", "quota", "upgrade limit")):
            tool_calls.append(ToolCallSpec(tool_name="get_plan_status", arguments={}))
        elif any(w in q_lower for w in ("sip", "corpus", "projection", "compound", "എസ്ഐപി")):
            tool_calls.append(ToolCallSpec(tool_name="calculate_sip_projection", arguments={}))
        elif any(w in q_lower for w in ("insurance gap", "life cover", "health cover", "term cover", "ഇൻഷുറൻസ്")):
            tool_calls.append(ToolCallSpec(tool_name="calculate_insurance_gap", arguments={}))
        elif any(w in q_lower for w in ("budget", "50/30/20", "split", "ബജറ്റ്")):
            tool_calls.append(ToolCallSpec(tool_name="get_budget_plan", arguments={}))
        elif any(
            w in q_lower
            for w in ("transaction", "transactions", "statement", "recent", "merchant", "history", "paid to")
        ):
            tool_calls.append(
                ToolCallSpec(
                    tool_name="search_transactions",
                    arguments={"start_date": str(statement_start), "end_date": str(end_date), "limit": 10},
                )
            )
            tool_calls.append(
                ToolCallSpec(
                    tool_name="get_spending_summary",
                    arguments={"start_date": str(statement_start), "end_date": str(end_date)},
                )
            )
        else:
            tool_calls.append(
                ToolCallSpec(
                    tool_name="get_spending_summary",
                    arguments={"start_date": str(statement_start), "end_date": str(end_date)},
                )
            )
            tool_calls.append(
                ToolCallSpec(
                    tool_name="search_transactions",
                    arguments={"start_date": str(statement_start), "end_date": str(end_date), "limit": 5},
                )
            )

    elif route == RouteClass.CREDIT_READINESS:
        if any(w in q_lower for w in ("improve", "what-if", "what if", "action plan")):
            tool_calls.append(ToolCallSpec(tool_name="get_improvement_plan", arguments={}))
        elif any(w in q_lower for w in ("emi", "afford", "monthly installment", "tenure", "interest", "ഇഎംഐ")):
            tool_calls.append(
                ToolCallSpec(
                    tool_name="calculate_emi_affordability",
                    arguments={"monthly_income_inr": "80000", "existing_emis_inr": "5000", "proposed_emi_inr": "15000"},
                )
            )
        else:
            tool_calls.append(ToolCallSpec(tool_name="get_borrow_readiness", arguments={}))

    elif route == RouteClass.PROTECT:
        if any(w in q_lower for w in ("rbi", "rule", "guideline", "zero liability", "ombudsman")):
            tool_calls.append(ToolCallSpec(tool_name="search_knowledge", arguments={"query": query, "top_k": 3}))
        elif any(w in q_lower for w in ("next step", "recovery step", "what should i do", "recovery progress")):
            tool_calls.append(ToolCallSpec(tool_name="get_recovery_next_steps", arguments={}))
        elif any(w in q_lower for w in ("recovery case", "my cases", "case status", "കേസ് സ്റ്റാറ്റസ്")):
            tool_calls.append(ToolCallSpec(tool_name="get_recovery_cases", arguments={}))
        elif any(w in q_lower for w in ("helpline", "portal", "contact", "phone", "number", "നമ്പർ")):
            tool_calls.append(ToolCallSpec(tool_name="get_verified_contacts", arguments={"category": "all"}))
        elif any(w in q_lower for w in ("draft", "complaint", "dispute", "പരാതി")):
            tool_calls.append(
                ToolCallSpec(
                    tool_name="draft_complaint",
                    arguments={
                        "bank_name": "Bank",
                        "account_number_mask": "XXXX-1234",
                        "transaction_reference": "TXN123456",
                        "transaction_amount": 5000.0,
                    },
                )
            )
        elif any(
            w in q_lower
            for w in ("alert", "disconnect", "urgent", "link", "kyc", "block", "scam", "otp", "തട്ടിപ്പ്", "aano")
        ):
            tool_calls.append(ToolCallSpec(tool_name="check_scam_message", arguments={"message": query}))
        needs_retrieval = True
        retrieval_query = query

    elif route == RouteClass.KNOWLEDGE:
        tool_calls.append(ToolCallSpec(tool_name="search_knowledge", arguments={"query": query, "top_k": 3}))
        needs_retrieval = True
        retrieval_query = query

    elif route == RouteClass.COMBINED:
        if any(w in q_lower for w in ("insurance gap", "life cover", "health cover", "term cover", "ഇൻഷുറൻസ്")):
            tool_calls.append(ToolCallSpec(tool_name="calculate_insurance_gap", arguments={}))
        elif any(
            w in q_lower
            for w in ("transaction", "transactions", "statement", "recent", "merchant", "history", "paid to")
        ):
            tool_calls.append(
                ToolCallSpec(
                    tool_name="search_transactions",
                    arguments={"start_date": str(statement_start), "end_date": str(end_date), "limit": 10},
                )
            )
            tool_calls.append(
                ToolCallSpec(
                    tool_name="get_spending_summary",
                    arguments={"start_date": str(statement_start), "end_date": str(end_date)},
                )
            )
        else:
            tool_calls.append(
                ToolCallSpec(
                    tool_name="get_spending_summary",
                    arguments={"start_date": str(statement_start), "end_date": str(end_date)},
                )
            )
            tool_calls.append(
                ToolCallSpec(
                    tool_name="search_transactions",
                    arguments={"start_date": str(statement_start), "end_date": str(end_date), "limit": 5},
                )
            )
        needs_retrieval = True
        retrieval_query = query

    return OrchestratorPlan(
        route=route,
        tool_calls=tool_calls,
        needs_retrieval=needs_retrieval,
        retrieval_query=retrieval_query,
    )


class AgentPlanner:
    """Proposes and validates multi-step plans with strict bounded limits and fallback to deterministic router."""

    def __init__(
        self,
        gateway: LLMGateway,
        router: IntentRouter,
        time_budget_seconds: float = DEFAULT_TIME_BUDGET_SECONDS,
    ) -> None:
        self.gateway = gateway
        self.router = router
        self.time_budget_seconds = time_budget_seconds

    def validate_plan(self, plan: AgentPlanOutput) -> tuple[bool, str | None]:
        """Validate proposed plan against allowed catalogue, step limits, and input schemas."""
        if len(plan.steps) > MAX_STEPS:
            return False, f"Step limit exceeded: proposed {len(plan.steps)} steps (max {MAX_STEPS})"

        if len(plan.steps) > MAX_TOOL_CALLS:
            return False, f"Tool calls limit exceeded: proposed {len(plan.steps)} tool calls (max {MAX_TOOL_CALLS})"

        for idx, step in enumerate(plan.steps):
            if step.tool_name not in ALLOWED_TOOL_CATALOGUE:
                return False, f"Step {idx + 1}: Tool '{step.tool_name}' not in allowed catalogue"

            input_cls: Any = ALLOWED_TOOL_CATALOGUE[step.tool_name]
            try:
                input_cls.model_validate(step.arguments)
            except ValidationError as ve:
                return False, f"Step {idx + 1}: Invalid arguments for '{step.tool_name}': {ve}"

        return True, None

    async def plan(
        self,
        masked_question: str,
        user_id: str,
        trace_id: str | None = None,
        default_route: RouteClass | None = None,
    ) -> PlannerResult:
        """Generate a plan via LLM or return deterministic fallback route."""
        trace_id = trace_id or str(uuid.uuid4())

        llm_messages = [
            LLMMessage(role="system", content=PLANNER_SYSTEM_PROMPT),
            LLMMessage(
                role="user",
                content=(
                    f"User Inquiry: {masked_question}\n"
                    f"Construct a valid plan using allowed tools. Keep it under {MAX_STEPS} steps."
                ),
            ),
        ]

        llm_req = LLMRequest(
            messages=llm_messages,
            response_schema=AgentPlanOutput,
            temperature=0.0,
            max_output_tokens=1500,
            prompt_version="planner_v1",
            trace_id=trace_id,
            user_id=user_id,
            data_class="masked_real",
        )

        try:
            llm_resp = await self.gateway.complete(llm_req)
            if isinstance(llm_resp.parsed, AgentPlanOutput):
                plan_out = llm_resp.parsed
            elif isinstance(llm_resp.parsed, dict):
                plan_out = AgentPlanOutput.model_validate(llm_resp.parsed)
            else:
                raise ValueError("Planner output could not be parsed as AgentPlanOutput")

            # Validate plan constraints
            is_valid, validation_err = self.validate_plan(plan_out)
            if not is_valid:
                logger.warning("Proposed plan invalid (%s), falling back to deterministic router", validation_err)
                fallback_route = default_route or (await self.router.route(masked_question)).route
                det_plan = create_deterministic_plan(fallback_route, masked_question)
                return PlannerResult(plan=det_plan, fallback_used=True, fallback_reason=validation_err)

            # Valid plan -> convert to OrchestratorPlan
            tool_calls = [
                ToolCallSpec(tool_name=s.tool_name, arguments=s.arguments)
                for s in plan_out.steps
            ]
            orch_plan = OrchestratorPlan(
                route=default_route or (RouteClass.COMBINED if len(tool_calls) > 1 else RouteClass.PERSONAL_FINANCE),
                tool_calls=tool_calls,
                needs_retrieval=plan_out.needs_knowledge_retrieval,
                retrieval_query=plan_out.knowledge_query,
            )
            return PlannerResult(plan=orch_plan, fallback_used=False, fallback_reason=None)

        except (CircuitOpen, RateLimited, Timeout, TransientProviderError, Exception) as exc:
            reason = f"LLMPlannerUnavailable({type(exc).__name__})"
            logger.warning("Planner LLM failed (%s), falling back to deterministic router", reason)
            fallback_route = default_route or (await self.router.route(masked_question)).route
            det_plan = create_deterministic_plan(fallback_route, masked_question)
            return PlannerResult(plan=det_plan, fallback_used=True, fallback_reason=reason)
