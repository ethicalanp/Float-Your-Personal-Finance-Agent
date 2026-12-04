"""Client metadata & minimum-version config endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Request
from pydantic import BaseModel

from app.core.config import get_settings

router = APIRouter(tags=["Meta"])


class ClientConfigResponse(BaseModel):
    """Minimum supported and latest mobile app version metadata."""

    min_supported_version: str
    latest_version: str
    update_url: str


@router.get(
    "/meta/client-config",
    response_model=ClientConfigResponse,
    summary="Get minimum supported client version and update URL",
)
async def get_client_config(request: Request) -> ClientConfigResponse:
    """Return client version gate metadata from application settings."""
    settings = getattr(request.app.state, "settings", None) or get_settings()
    return ClientConfigResponse(
        min_supported_version=settings.min_supported_app_version,
        latest_version=settings.latest_app_version,
        update_url=settings.app_update_url,
    )
