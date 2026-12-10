from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.requests import Request
from starlette.responses import JSONResponse, Response


class AdminIPAllowlistMiddleware(BaseHTTPMiddleware):
    """Middleware enforcing IP allowlisting for all routes under /admin."""

    def __init__(self, app, allowed_ips: str | list[str] = "127.0.0.1,::1,testclient") -> None:
        super().__init__(app)
        if isinstance(allowed_ips, str):
            self.allowed_ips = {ip.strip() for ip in allowed_ips.split(",") if ip.strip()}
        else:
            self.allowed_ips = set(allowed_ips)

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        if request.url.path == "/admin" or request.url.path.startswith("/admin/"):
            # ProxyHeadersMiddleware (outermost) already resolves request.client.host
            # from X-Forwarded-For ONLY when the direct peer is in trusted_proxy_hosts.
            # Never trust raw X-Forwarded-For headers here to prevent spoofing.
            client_ip = request.client.host if request.client else "unknown"

            if client_ip not in self.allowed_ips:
                return JSONResponse(
                    status_code=403,
                    content={
                        "error": {
                            "code": "ADMIN_FORBIDDEN_IP",
                            "message": f"Access to /admin from IP '{client_ip}' is not permitted.",
                            "request_id": getattr(request.state, "request_id", None),
                        }
                    },
                )

        return await call_next(request)
