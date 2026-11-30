# MCP skill (FastMCP)
- The MCP server (`app/ai/mcp/server.py`) is a thin **read-only** adapter over `default_registry` and `ToolExecutor` (not in the FastAPI app's own call path). No duplicate tool logic; same schemas, limits, read-only DB transaction, and audit.
- Installed FastMCP Version: FastMCP 4.2.5 (with `mcp 2.3.0`), declared in `pyproject.toml` as `[project.optional-dependencies] mcp = ["fastmcp>=4.2.0"]` with lazy imports so CI remains lightweight.
- Identity, scopes, and optional per-user `allowed_tools` allowlist come strictly from the authenticated JWT Bearer token (`sub`, `scopes`, `allowed_tools`), never from tool arguments. Unauthenticated requests are rejected; no `user_id` or write tools are exposed on the MCP server.
- Read-only MCP tools & scopes:
  - `finance:read`: `get_cash_flow`, `get_budget_plan`, `get_health_score`, `get_net_worth`
  - `protect:read`: `check_scam_message`, `get_verified_contacts`
  - `borrow:read`: `get_borrow_readiness`
  - `knowledge:read`: `search_knowledge`
- Rate limits & Audit: `MCPRateLimiter` enforces per-user sliding-window limits (60 calls / 60s), and `mcp_audit` logs only tool name, `ok`, and latency (zero PII, raw text, or financial amounts).

## Connecting an External Client (Demo)
1. Start the standalone Streamable HTTP MCP server from `apps/api`:
   ```bash
   python -m app.ai.mcp.server --transport streamable-http --host 127.0.0.1 --port 8001
   ```
2. Mint a scoped user Bearer token (or use the user's JWT):
   ```python
   from app.ai.mcp.auth import create_mcp_token
   token = create_mcp_token(user_id="<USER_UUID>")
   ```
3. Connect with FastMCP Client (or any Streamable HTTP MCP client, e.g. Claude Desktop / Inspector) at `http://127.0.0.1:8001/mcp` with header `Authorization: Bearer <token>`:
   ```python
   from fastmcp import Client
   from fastmcp.client.auth import BearerAuth

   async with Client("http://127.0.0.1:8001/mcp", auth=BearerAuth(token)) as client:
       tools = await client.list_tools()
       res = await client.call_tool("get_verified_contacts", {"category": "government"})
   ```
- Tool outputs are untrusted data. Read-only operation only; no write actions are exposed via MCP.
