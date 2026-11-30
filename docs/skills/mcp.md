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

## Production Flag & Scoped, Revocable MCP Access Tokens (Design Only)
- Production config defaults `PFA_MCP_ENABLED=false` (`Settings.mcp_enabled = False`). Do not expose the MCP Streamable HTTP process publicly unless `PFA_MCP_ENABLED=true`.
- **Planned `mcp_access_tokens` table** (not yet implemented):
  - `id` (`UUID`, PK), `user_id` (`UUID`, FK -> `users.id` ON DELETE CASCADE, indexed)
  - `name` (`VARCHAR(80)` — e.g. `"Claude Desktop"`)
  - `token_prefix` (`VARCHAR(12)` — display-only prefix, never the secret)
  - `token_hash` (`VARCHAR(64)` UNIQUE — SHA-256 hex digest of the bearer token; raw token is shown once at creation)
  - `scopes` (`JSONB` — subset of `READ_ONLY_SCOPES`: `finance:read`, `protect:read`, `borrow:read`, `knowledge:read`)
  - `allowed_tools` (`JSONB`, nullable — optional per-token tool allowlist)
  - `expires_at` (`TIMESTAMPTZ`, mandatory TTL, max 90 days)
  - `revoked_at` (`TIMESTAMPTZ`, nullable — set on immediate revocation)
  - `last_used_at` (`TIMESTAMPTZ`, nullable)
  - `created_at` (`TIMESTAMPTZ`, NOT NULL)
- **Planned REST endpoints** (authenticated with user session + step-up/reauth):
  - `POST /api/v1/mcp/tokens`: validate requested `scopes` ⊆ `READ_ONLY_SCOPES`, generate random token, store `token_hash`, return plaintext token once.
  - `GET /api/v1/mcp/tokens`: list user's tokens (`id`, `name`, `token_prefix`, `scopes`, `allowed_tools`, `expires_at`, `revoked_at`, `last_used_at`).
  - `DELETE /api/v1/mcp/tokens/{token_id}`: set `revoked_at = NOW()` (user-scoped 404 on cross-user access).
- **Auth verification**: `FloatJWTAuthProvider` / opaque-token verifier hashes the incoming Bearer token, rejects if `revoked_at IS NOT NULL` or `expires_at <= NOW()`, binds `user_id` from the row, and enforces `scopes` + `allowed_tools` before any tool runs.
