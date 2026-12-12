"""Notification provider interface for background bill-reminder dispatch."""

from __future__ import annotations

import logging
import uuid
from dataclasses import dataclass
from typing import Protocol

logger = logging.getLogger("float.notifications")


@dataclass(frozen=True)
class NotificationPayload:
    """Structured notification payload passed to a NotificationProvider."""

    user_id: uuid.UUID
    occurrence_id: uuid.UUID
    notification_type: str
    title: str
    message_masked: str


class NotificationProvider(Protocol):
    """Interface for dispatching recurring bill reminders."""

    async def send_bill_reminder(self, payload: NotificationPayload) -> bool:
        """Dispatch a bill reminder; return True if accepted/delivered."""
        ...


class InAppLogNotificationProvider:
    """Default provider for in-app reminders recorded in DB; logs IDs only (zero PII)."""

    async def send_bill_reminder(self, payload: NotificationPayload) -> bool:
        logger.info(
            "bill_reminder_dispatched",
            extra={
                "user_id": str(payload.user_id),
                "occurrence_id": str(payload.occurrence_id),
                "notification_type": payload.notification_type,
            },
        )
        return True


def get_notification_provider() -> NotificationProvider:
    """Return the configured notification provider."""
    return InAppLogNotificationProvider()
