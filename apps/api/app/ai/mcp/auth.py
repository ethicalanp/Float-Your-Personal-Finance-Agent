import time
import uuid
from collections import defaultdict, deque

from app.core.security import create_access_token, decode_access_token

SCOPE_FINANCE_READ = "finance:read"
SCOPE_PROTECT_READ = "protect:read"
SCOPE_BORROW_READ = "borrow:read"
SCOPE_DRAFTS_CREATE = "drafts:create"
SCOPE_KNOWLEDGE_READ = "knowledge:read"

READ_ONLY_SCOPES = [
    SCOPE_FINANCE_READ,
    SCOPE_PROTECT_READ,
    SCOPE_BORROW_READ,
    SCOPE_KNOWLEDGE_READ,
]

ALL_SCOPES = [
    *READ_ONLY_SCOPES,
    SCOPE_DRAFTS_CREATE,
]

TOOL_SCOPE_MAP: dict[str, str] = {
    "get_cash_flow": SCOPE_FINANCE_READ,
    "get_budget_plan": SCOPE_FINANCE_READ,
    "get_health_score": SCOPE_FINANCE_READ,
    "get_net_worth": SCOPE_FINANCE_READ,
    "check_scam_message": SCOPE_PROTECT_READ,
    "get_borrow_readiness": SCOPE_BORROW_READ,
    "draft_complaint": SCOPE_DRAFTS_CREATE,
    "get_verified_contacts": SCOPE_PROTECT_READ,
    "search_knowledge": SCOPE_KNOWLEDGE_READ,
}


def create_mcp_token(
    user_id: uuid.UUID | str,
    scopes: list[str] | None = None,
    allowed_tools: list[str] | None = None,
    expires_minutes: int = 60,
) -> str:
    """Create a scoped JWT token for MCP clients carrying authorized role scopes and optional per-user tool allowlist."""
    effective_scopes = scopes if scopes is not None else READ_ONLY_SCOPES
    claims: dict[str, object] = {"scopes": effective_scopes}
    if allowed_tools is not None:
        claims["allowed_tools"] = list(allowed_tools)
    return create_access_token(
        subject=str(user_id),
        claims=claims,
        expires_minutes=expires_minutes,
    )


def decode_mcp_token(token: str) -> tuple[uuid.UUID, list[str]]:
    """Decode and validate an MCP bearer token returning (user_id, scopes)."""
    payload = decode_access_token(token)
    user_id_str = payload.get("sub")
    if not user_id_str:
        raise ValueError("Token missing subject (sub)")
    scopes = payload.get("scopes", [])
    return uuid.UUID(user_id_str), list(scopes)


def decode_mcp_token_claims(token: str) -> tuple[uuid.UUID, list[str], list[str] | None]:
    """Decode an MCP bearer token returning (user_id, scopes, optional allowed_tools allowlist)."""
    payload = decode_access_token(token)
    user_id_str = payload.get("sub")
    if not user_id_str:
        raise ValueError("Token missing subject (sub)")
    scopes = list(payload.get("scopes", []))
    raw_allowlist = payload.get("allowed_tools")
    allowed_tools = [str(item) for item in raw_allowlist] if isinstance(raw_allowlist, list) else None
    return uuid.UUID(user_id_str), scopes, allowed_tools


class MCPRateLimiter:
    """In-memory per-user sliding-window rate limiter for MCP tool calls."""

    def __init__(self, max_calls: int = 60, window_seconds: float = 60.0) -> None:
        self.max_calls = max_calls
        self.window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def check_and_record(self, user_id: uuid.UUID | str) -> None:
        now = time.monotonic()
        key = str(user_id)
        bucket = self._hits[key]
        cutoff = now - self.window_seconds
        while bucket and bucket[0] < cutoff:
            bucket.popleft()
        if len(bucket) >= self.max_calls:
            raise PermissionError("MCP rate limit exceeded for user.")
        bucket.append(now)

    def reset(self) -> None:
        self._hits.clear()
