import asyncio
import logging
import smtplib
from email.message import EmailMessage
from urllib.parse import urlencode

import httpx

from app.core.config import Settings, get_settings
from app.services.phone_service import hash_identifier

logger = logging.getLogger(__name__)

RESEND_API_URL = "https://api.resend.com/emails"


class FakeEmailStore:
    """In-memory capture for tests when PFA_EMAIL_PROVIDER=fake (never used in production)."""

    sent: list[dict[str, str]] = []

    @classmethod
    def clear(cls) -> None:
        cls.sent.clear()


def _send_smtp_sync(
    *,
    host: str,
    port: int,
    username: str | None,
    password: str | None,
    use_tls: bool,
    from_addr: str,
    to_email: str,
    subject: str,
    text_body: str,
    html_body: str,
) -> None:
    msg = EmailMessage()
    msg["From"] = from_addr
    msg["To"] = to_email
    msg["Subject"] = subject
    msg.set_content(text_body)
    msg.add_alternative(html_body, subtype="html")

    with smtplib.SMTP(host, port, timeout=10) as server:
        if use_tls:
            server.starttls()
        if username and password:
            server.login(username, password)
        server.send_message(msg)


async def send_email(
    *,
    to_email: str,
    subject: str,
    text_body: str,
    html_body: str,
    settings: Settings | None = None,
) -> bool:
    """Send a transactional email via Resend or SMTP. Never logs raw email or token."""
    cfg = settings or get_settings()
    provider = cfg.email_provider
    ident_hash = hash_identifier(to_email)

    if provider == "disabled":
        return False

    if provider == "fake":
        FakeEmailStore.sent.append(
            {
                "to": to_email,
                "subject": subject,
                "text": text_body,
                "html": html_body,
            }
        )
        return True

    if provider == "resend":
        api_key = cfg.resend_api_key.get_secret_value().strip() if cfg.resend_api_key else ""
        if not api_key:
            logger.warning("Email delivery skipped: resend_api_key not configured (ident_hash=%s)", ident_hash)
            return False
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.post(
                    RESEND_API_URL,
                    headers={
                        "Authorization": f"Bearer {api_key}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "from": cfg.email_from,
                        "to": [to_email],
                        "subject": subject,
                        "text": text_body,
                        "html": html_body,
                    },
                )
            if 200 <= resp.status_code < 300:
                logger.info("Transactional email sent via resend (ident_hash=%s)", ident_hash)
                return True
            logger.warning(
                "Resend email delivery failed with status=%d (ident_hash=%s)",
                resp.status_code,
                ident_hash,
            )
            return False
        except Exception as exc:
            logger.warning("Resend email error=%s (ident_hash=%s)", type(exc).__name__, ident_hash)
            return False

    if provider == "smtp":
        if not cfg.smtp_host:
            logger.warning("Email delivery skipped: smtp_host not configured (ident_hash=%s)", ident_hash)
            return False
        smtp_password = cfg.smtp_password.get_secret_value() if cfg.smtp_password else None
        try:
            await asyncio.to_thread(
                _send_smtp_sync,
                host=cfg.smtp_host,
                port=cfg.smtp_port,
                username=cfg.smtp_username,
                password=smtp_password,
                use_tls=cfg.smtp_use_tls,
                from_addr=cfg.email_from,
                to_email=to_email,
                subject=subject,
                text_body=text_body,
                html_body=html_body,
            )
            logger.info("Transactional email sent via smtp (ident_hash=%s)", ident_hash)
            return True
        except Exception as exc:
            logger.warning("SMTP email error=%s (ident_hash=%s)", type(exc).__name__, ident_hash)
            return False

    return False


async def send_verification_email(
    *,
    to_email: str,
    raw_token: str,
    settings: Settings | None = None,
) -> bool:
    cfg = settings or get_settings()
    base = cfg.web_base_url.rstrip("/")
    link = f"{base}/verify-email?{urlencode({'token': raw_token})}"
    subject = "Verify your Float email address"
    text_body = (
        "Welcome to Float.\n\n"
        f"Verify your email address by opening this link:\n{link}\n\n"
        f"This link expires in {cfg.email_verification_token_expire_hours} hours. "
        "If you did not create a Float account, you can ignore this email."
    )
    html_body = (
        "<p>Welcome to Float.</p>"
        f'<p><a href="{link}">Verify your email address</a></p>'
        f"<p>This link expires in {cfg.email_verification_token_expire_hours} hours. "
        "If you did not create a Float account, you can ignore this email.</p>"
    )
    return await send_email(
        to_email=to_email,
        subject=subject,
        text_body=text_body,
        html_body=html_body,
        settings=cfg,
    )


async def send_password_reset_email(
    *,
    to_email: str,
    raw_token: str,
    settings: Settings | None = None,
) -> bool:
    cfg = settings or get_settings()
    base = cfg.web_base_url.rstrip("/")
    link = f"{base}/reset-password?{urlencode({'token': raw_token})}"
    subject = "Reset your Float password"
    text_body = (
        "We received a request to reset your Float password.\n\n"
        f"Open this link to set a new password:\n{link}\n\n"
        f"This link expires in {cfg.password_reset_token_expire_minutes} minutes. "
        "If you did not request this, you can ignore this email."
    )
    html_body = (
        "<p>We received a request to reset your Float password.</p>"
        f'<p><a href="{link}">Reset your password</a></p>'
        f"<p>This link expires in {cfg.password_reset_token_expire_minutes} minutes. "
        "If you did not request this, you can ignore this email.</p>"
    )
    return await send_email(
        to_email=to_email,
        subject=subject,
        text_body=text_body,
        html_body=html_body,
        settings=cfg,
    )
