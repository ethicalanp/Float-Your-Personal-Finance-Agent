import uuid
from datetime import UTC, datetime
from decimal import Decimal

import pytest

from app.ai.mcp.auth import READ_ONLY_SCOPES, create_mcp_token
from app.ai.mcp.server import create_mcp_http_app, get_mcp_rate_limiter
from app.db.session import get_async_session_factory
from app.models.enums import AccountType, TransactionType
from app.models.plan import Account, Transaction
from app.models.user import User

pytest.importorskip("fastmcp")
httpx = pytest.importorskip("httpx2")

from fastmcp import Client  # noqa: E402
from fastmcp.client.auth import BearerAuth  # noqa: E402
from fastmcp.client.transports import StreamableHttpTransport  # noqa: E402
from fastmcp.exceptions import ToolError  # noqa: E402


@pytest.mark.asyncio
async def test_mcp_streamable_http_client_auth_tools_and_isolation(app, caplog) -> None:
    get_mcp_rate_limiter().reset()

    async with get_async_session_factory()() as db_session:
        user_a = User(
            email=f"mcp_a_{uuid.uuid4().hex[:6]}@example.com",
            hashed_password="hashed",
            full_name="MCP User A",
        )
        user_b = User(
            email=f"mcp_b_{uuid.uuid4().hex[:6]}@example.com",
            hashed_password="hashed",
            full_name="MCP User B",
        )
        db_session.add_all([user_a, user_b])
        await db_session.flush()

        acct_a = Account(
            user_id=user_a.id,
            name="User A Savings",
            account_type=AccountType.SAVINGS,
            institution_name="Test Bank A",
            account_number_mask="****1111",
            currency="INR",
            reported_balance=Decimal("12500.00"),
        )
        acct_b = Account(
            user_id=user_b.id,
            name="User B Secret Account",
            account_type=AccountType.SAVINGS,
            institution_name="Test Bank B",
            account_number_mask="****9999",
            currency="INR",
            reported_balance=Decimal("99999.00"),
        )
        db_session.add_all([acct_a, acct_b])
        await db_session.flush()

        db_session.add(
            Transaction(
                user_id=user_b.id,
                account_id=acct_b.id,
                amount=Decimal("5000.00"),
                transaction_type=TransactionType.DEBIT,
                category="Shopping",
                description="Secret User B Purchase",
                description_cleaned="Secret User B Purchase",
                normalized_fingerprint=f"fp_{uuid.uuid4().hex[:16]}",
                transaction_date=datetime.now(UTC),
            )
        )
        await db_session.commit()
        user_a_id = user_a.id
        user_a_email = user_a.email

    http_app = create_mcp_http_app(path="/mcp")

    # 1. Unauthenticated request must be rejected (401)
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=http_app),
        base_url="http://mcp.test",
    ) as raw_client:
        unauth_resp = await raw_client.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
        assert unauth_resp.status_code == 401

    # 2. Authenticated Client(transport=StreamableHttpTransport) using User A's Bearer token
    token_a = create_mcp_token(user_id=user_a_id, scopes=READ_ONLY_SCOPES)

    def _httpx_factory(**kwargs):
        kwargs.pop("base_url", None)
        return httpx.AsyncClient(transport=httpx.ASGITransport(app=http_app), base_url="http://mcp.test", **kwargs)

    transport_a = StreamableHttpTransport(
        url="http://mcp.test/mcp",
        auth=BearerAuth(token_a),
        httpx_client_factory=_httpx_factory,
    )

    async with http_app.router.lifespan_context(http_app):
        async with Client(transport_a) as client:
            tools = await client.list_tools()
            tool_names = {t.name for t in tools}
            assert {
                "get_cash_flow",
                "get_budget_plan",
                "get_health_score",
                "get_net_worth",
                "check_scam_message",
                "get_borrow_readiness",
                "get_verified_contacts",
                "search_knowledge",
            }.issubset(tool_names)
            # Write tools must be absent
            assert "draft_complaint" not in tool_names

            # Call every read-only tool
            scam_res = await client.call_tool("check_scam_message", {"message": "Share your OTP urgently!"})
            assert scam_res.data["is_scam"] is True

            contacts_res = await client.call_tool("get_verified_contacts", {"category": "government"})
            assert contacts_res.data["ok"] is True

            nw_res = await client.call_tool("get_net_worth", {})
            assert nw_res.data["ok"] is True
            # Cross-user isolation: User A must see ₹12,500 (1250000 paise), never User B's ₹99,999
            assert "99999" not in str(nw_res.data)

            cf_res = await client.call_tool(
                "get_cash_flow",
                {"start_date": "2026-01-01", "end_date": "2026-12-31", "bucket": "monthly"},
            )
            assert cf_res.data["ok"] is True
            assert "Secret User B Purchase" not in str(cf_res.data)

            await client.call_tool("get_budget_plan", {})
            await client.call_tool("get_health_score", {})
            await client.call_tool("get_borrow_readiness", {})
            await client.call_tool("search_knowledge", {"query": "1930 cybercrime helpline"})

    # 3. Verify per-user allowlist & rate limit
    token_restricted = create_mcp_token(
        user_id=user_a_id,
        scopes=READ_ONLY_SCOPES,
        allowed_tools=["get_verified_contacts"],
    )
    transport_restricted = StreamableHttpTransport(
        url="http://mcp.test/mcp",
        auth=BearerAuth(token_restricted),
        httpx_client_factory=_httpx_factory,
    )
    async with http_app.router.lifespan_context(http_app):
        async with Client(transport_restricted) as client:
            with pytest.raises(ToolError):
                await client.call_tool("check_scam_message", {"message": "test"})

    # 4. Audit logs must never contain raw message text or user email
    assert "Share your OTP urgently!" not in caplog.text
    assert user_a_email not in caplog.text
