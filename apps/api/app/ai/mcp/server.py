import argparse
import logging
import time
import uuid
from datetime import date
from typing import Any, Literal

from app.ai.mcp.auth import (
    SCOPE_BORROW_READ,
    SCOPE_FINANCE_READ,
    SCOPE_KNOWLEDGE_READ,
    SCOPE_PROTECT_READ,
    MCPRateLimiter,
    decode_mcp_token_claims,
)
from app.ai.mcp.tools import (
    BorrowReadinessToolInput,
    CashFlowToolInput,
    CheckScamInput,
    GetVerifiedContactsInput,
    SearchKnowledgeInput,
    execute_borrow_readiness,
    execute_cash_flow,
    execute_check_scam_message,
    execute_get_verified_contacts,
    execute_search_knowledge,
)
from app.ai.tools.base import ToolContext
from app.ai.tools.executor import ToolExecutionBudget, ToolExecutor
from app.ai.tools.registry import default_registry
from app.db.session import get_async_session_factory

logger = logging.getLogger("app.ai.mcp.server")

try:
    from fastmcp import FastMCP
    from fastmcp.server.auth import AccessToken, AuthProvider, require_scopes
    from fastmcp.server.dependencies import get_access_token

    FASTMCP_AVAILABLE = True
except ImportError:
    FASTMCP_AVAILABLE = False
    FastMCP = Any  # type: ignore[misc,assignment]
    AuthProvider = object  # type: ignore[misc,assignment]
    require_scopes = None  # type: ignore[assignment]


_rate_limiter = MCPRateLimiter(max_calls=60, window_seconds=60.0)


def get_mcp_rate_limiter() -> MCPRateLimiter:
    """Return the shared MCP per-user rate limiter."""
    return _rate_limiter


class FloatJWTAuthProvider(AuthProvider):  # type: ignore[misc,valid-type]
    """FastMCP AuthProvider verifying Float HS256 JWT bearer tokens and extracting scopes + allowlist."""

    def __init__(self, required_scopes: list[str] | None = None) -> None:
        if FASTMCP_AVAILABLE:
            super().__init__(required_scopes=required_scopes or [])
        else:
            self.required_scopes = required_scopes or []

    async def verify_token(self, token: str) -> Any:
        try:
            user_id, scopes, allowed_tools = decode_mcp_token_claims(token)
            claims: dict[str, Any] = {"sub": str(user_id), "scopes": scopes}
            if allowed_tools is not None:
                claims["allowed_tools"] = allowed_tools
            return AccessToken(
                token=token,
                client_id=str(user_id),
                subject=str(user_id),
                scopes=scopes,
                claims=claims,
            )
        except Exception as exc:
            logger.warning("MCP token verification failed: %s", type(exc).__name__)
            return None


def _resolve_auth_context() -> tuple[uuid.UUID, list[str] | None]:
    """Resolve authenticated user UUID and optional per-user tool allowlist strictly from Bearer token."""
    if not FASTMCP_AVAILABLE:
        raise PermissionError("FastMCP is unavailable.")
    token = get_access_token()
    if not token or not token.subject:
        raise PermissionError("Authentication required: missing bearer token.")
    user_id = uuid.UUID(str(token.subject))
    raw_allow = token.claims.get("allowed_tools") if isinstance(token.claims, dict) else None
    allowlist = [str(item) for item in raw_allow] if isinstance(raw_allow, list) else None
    return user_id, allowlist


def _enforce_policy_and_audit(
    tool_name: str,
    user_id: uuid.UUID,
    allowlist: list[str] | None,
) -> float:
    if allowlist is not None and tool_name not in allowlist:
        logger.info("mcp_audit tool=%s status=denied_allowlist", tool_name)
        raise PermissionError(f"Tool '{tool_name}' is not in user allowlist.")
    _rate_limiter.check_and_record(user_id)
    return time.perf_counter()


def _log_audit(tool_name: str, start: float, ok: bool) -> None:
    elapsed_ms = round((time.perf_counter() - start) * 1000.0, 2)
    # Never log PII, raw user text, or financial amounts.
    logger.info("mcp_audit tool=%s ok=%s latency_ms=%.2f", tool_name, ok, elapsed_ms)


async def _run_registry_tool(
    tool_name: str,
    arguments: dict[str, Any],
    user_id: uuid.UUID,
) -> dict[str, Any]:
    session_factory = get_async_session_factory()
    async with session_factory() as session:
        exec_inst = ToolExecutor(registry=default_registry)
        ctx = ToolContext(user_id=user_id, request_id=f"mcp_{uuid.uuid4().hex[:8]}", session=session)
        res = await exec_inst.execute(
            name=tool_name,
            arguments=arguments,
            context=ctx,
            budget=ToolExecutionBudget(),
        )
        return {
            "ok": res.ok,
            "tool": tool_name,
            "data": res.data,
            "facts": [f.model_dump() for f in res.facts],
            "period": res.period,
            "row_count": res.row_count,
        }


def create_float_mcp_server(name: str = "Float Personal Finance Agent MCP") -> Any:
    """Create the read-only FastMCP server over the shared Float tool registry."""
    if not FASTMCP_AVAILABLE:
        raise RuntimeError("fastmcp is not installed. Install with `pip install fastmcp` or `pip install .[mcp]`.")

    auth_provider = FloatJWTAuthProvider(required_scopes=[])
    server = FastMCP(
        name=name,
        instructions=(
            "Float read-only MCP server over the shared tool registry. "
            "Identity is derived strictly from the authenticated Bearer token."
        ),
        auth=auth_provider,  # type: ignore[arg-type]
    )

    @server.tool(name="get_cash_flow", auth=require_scopes(SCOPE_FINANCE_READ))
    async def get_cash_flow(
        start_date: str,
        end_date: str,
        bucket: Literal["daily", "weekly", "monthly"] = "monthly",
    ) -> dict[str, Any]:
        """Compute aggregated cash inflow, outflow, and net balance over time buckets (read-only)."""
        user_id, allowlist = _resolve_auth_context()
        t0 = _enforce_policy_and_audit("get_cash_flow", user_id, allowlist)
        try:
            session_factory = get_async_session_factory()
            async with session_factory() as session:
                inp = CashFlowToolInput(
                    start_date=date.fromisoformat(start_date),
                    end_date=date.fromisoformat(end_date),
                    bucket=bucket,
                )
                out = await execute_cash_flow(inp, user_id=user_id, session=session)
            _log_audit("get_cash_flow", t0, bool(out.get("ok", True)))
            return out
        except Exception:
            _log_audit("get_cash_flow", t0, False)
            raise

    @server.tool(name="get_budget_plan", auth=require_scopes(SCOPE_FINANCE_READ))
    async def get_budget_plan(month: str | None = None) -> dict[str, Any]:
        """Retrieve the user's planned 50/30/20 budget and actuals for an IST month (read-only)."""
        user_id, allowlist = _resolve_auth_context()
        t0 = _enforce_policy_and_audit("get_budget_plan", user_id, allowlist)
        try:
            out = await _run_registry_tool("get_budget_plan", {"month": month}, user_id)
            _log_audit("get_budget_plan", t0, bool(out.get("ok", True)))
            return out
        except Exception:
            _log_audit("get_budget_plan", t0, False)
            raise

    @server.tool(name="get_health_score", auth=require_scopes(SCOPE_FINANCE_READ))
    async def get_health_score(month: str | None = None) -> dict[str, Any]:
        """Retrieve deterministic Float Health Score and component breakdown (read-only)."""
        user_id, allowlist = _resolve_auth_context()
        t0 = _enforce_policy_and_audit("get_health_score", user_id, allowlist)
        try:
            out = await _run_registry_tool("get_health_score", {"month": month}, user_id)
            _log_audit("get_health_score", t0, bool(out.get("ok", True)))
            return out
        except Exception:
            _log_audit("get_health_score", t0, False)
            raise

    @server.tool(name="get_net_worth", auth=require_scopes(SCOPE_FINANCE_READ))
    async def get_net_worth() -> dict[str, Any]:
        """Retrieve aggregated assets, liabilities, and net worth in INR/paise (read-only)."""
        user_id, allowlist = _resolve_auth_context()
        t0 = _enforce_policy_and_audit("get_net_worth", user_id, allowlist)
        try:
            out = await _run_registry_tool("get_net_worth", {}, user_id)
            _log_audit("get_net_worth", t0, bool(out.get("ok", True)))
            return out
        except Exception:
            _log_audit("get_net_worth", t0, False)
            raise

    @server.tool(name="check_scam_message", auth=require_scopes(SCOPE_PROTECT_READ))
    async def check_scam_message(message: str) -> dict[str, Any]:
        """Analyze suspicious messages using Protect deterministic scam rules (read-only)."""
        user_id, allowlist = _resolve_auth_context()
        t0 = _enforce_policy_and_audit("check_scam_message", user_id, allowlist)
        try:
            out = await execute_check_scam_message(CheckScamInput(message=message))
            _log_audit("check_scam_message", t0, True)
            return out
        except Exception:
            _log_audit("check_scam_message", t0, False)
            raise

    @server.tool(name="get_borrow_readiness", auth=require_scopes(SCOPE_BORROW_READ))
    async def get_borrow_readiness(as_of_date: str | None = None) -> dict[str, Any]:
        """Retrieve indicative borrow readiness evaluation (read-only)."""
        user_id, allowlist = _resolve_auth_context()
        t0 = _enforce_policy_and_audit("get_borrow_readiness", user_id, allowlist)
        try:
            session_factory = get_async_session_factory()
            async with session_factory() as session:
                inp = BorrowReadinessToolInput(
                    as_of_date=date.fromisoformat(as_of_date) if as_of_date else None,
                )
                out = await execute_borrow_readiness(inp, user_id=user_id, session=session)
            _log_audit("get_borrow_readiness", t0, bool(out.get("ok", True)))
            return out
        except Exception:
            _log_audit("get_borrow_readiness", t0, False)
            raise

    @server.tool(name="get_verified_contacts", auth=require_scopes(SCOPE_PROTECT_READ))
    async def get_verified_contacts(
        category: Literal["government", "public_bank", "private_bank", "telecom", "all"] = "all",
        search_query: str | None = None,
    ) -> dict[str, Any]:
        """Lookup official bank nodal contacts, cybercrime helpline 1930, and emergency block numbers."""
        user_id, allowlist = _resolve_auth_context()
        t0 = _enforce_policy_and_audit("get_verified_contacts", user_id, allowlist)
        try:
            out = await execute_get_verified_contacts(
                GetVerifiedContactsInput(category=category, search_query=search_query)
            )
            _log_audit("get_verified_contacts", t0, True)
            return out
        except Exception:
            _log_audit("get_verified_contacts", t0, False)
            raise

    @server.tool(name="search_knowledge", auth=require_scopes(SCOPE_KNOWLEDGE_READ))
    async def search_knowledge(query: str, language: str = "en", top_k: int = 3) -> dict[str, Any]:
        """Search verified regulatory documentation with cited snippets (read-only)."""
        user_id, allowlist = _resolve_auth_context()
        t0 = _enforce_policy_and_audit("search_knowledge", user_id, allowlist)
        try:
            session_factory = get_async_session_factory()
            async with session_factory() as session:
                out = await execute_search_knowledge(
                    SearchKnowledgeInput(query=query, language=language, top_k=top_k),
                    session=session,
                )
            _log_audit("search_knowledge", t0, bool(out.get("ok", True)))
            return out
        except Exception:
            _log_audit("search_knowledge", t0, False)
            raise

    return server


def create_mcp_http_app(path: str = "/mcp") -> Any:
    """Create standalone Streamable HTTP ASGI app for the read-only Float MCP server."""
    server = create_float_mcp_server()
    return server.http_app(path=path, transport="streamable-http")


mcp: Any = create_float_mcp_server() if FASTMCP_AVAILABLE else None


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Run Float read-only MCP server")
    parser.add_argument("--transport", choices=["stdio", "streamable-http"], default="streamable-http")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8001)
    args = parser.parse_args()
    srv = create_float_mcp_server()
    if args.transport == "stdio":
        srv.run(transport="stdio")
    else:
        srv.run(transport="streamable-http", host=args.host, port=args.port)
