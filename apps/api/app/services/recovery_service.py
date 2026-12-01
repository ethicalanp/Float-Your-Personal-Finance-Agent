from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.enums import CaseStatus
from app.models.protect import RecoveryCase, RecoveryReminder
from app.services.verified_contacts import resolve_bank_contact

RECOVERY_STEP_DEFS: tuple[tuple[str, str], ...] = (
    ("call_1930", "Call 1930 National Cybercrime Helpline"),
    ("file_ncrp", "File complaint on cybercrime.gov.in (NCRP)"),
    ("inform_bank", "Inform bank & request dispute/freeze reference"),
    ("block_channels", "Block cards, UPI ID, and reset passwords"),
    ("file_fir", "File police FIR if needed"),
)

REMINDER_OFFSETS: tuple[tuple[str, timedelta, str, str], ...] = (
    (
        "24h",
        timedelta(hours=24),
        "24-Hour Fraud Recovery Follow-Up",
        "Check if you received your NCRP acknowledgment number and bank complaint reference.",
    ),
    (
        "3d",
        timedelta(days=3),
        "3-Day Bank & Cybercrime Follow-Up",
        "Follow up with your bank's fraud/nodal team using your complaint reference and UTR.",
    ),
    (
        "7d",
        timedelta(days=7),
        "7-Day Case Escalation Check",
        "Review your recovery checklist and escalate with your bank or police station if unresolved.",
    ),
)

VALID_INCIDENT_TYPES = {"phishing", "upi_fraud", "card_fraud", "loan_app", "other"}


def normalize_incident_type(raw: str | None) -> str:
    val = (raw or "other").strip().lower().replace(" ", "_").replace("-", "_")
    return val if val in VALID_INCIDENT_TYPES else "other"


def build_initial_checklist() -> list[dict[str, Any]]:
    return [
        {"step": step_id, "title": title, "status": "pending", "completed_at": None}
        for step_id, title in RECOVERY_STEP_DEFS
    ]


def compute_next_step(checklist: list[dict[str, Any]]) -> dict[str, Any] | None:
    for item in checklist:
        if item.get("status") != "completed":
            return {"step": item.get("step"), "title": item.get("title")}
    return None


def compute_case_status(checklist: list[dict[str, Any]], current: CaseStatus) -> CaseStatus:
    if not checklist:
        return current
    completed = sum(1 for item in checklist if item.get("status") == "completed")
    if completed == len(checklist):
        return CaseStatus.RESOLVED
    if completed > 0:
        return CaseStatus.IN_PROGRESS
    return CaseStatus.REPORTED


def serialize_recovery_case(case: RecoveryCase) -> dict[str, Any]:
    checklist = case.steps_completed or []
    completed_count = sum(1 for item in checklist if item.get("status") == "completed")
    bank_contact, _ = resolve_bank_contact(case.bank_name)
    return {
        "id": str(case.id),
        "user_id": str(case.user_id),
        "scam_type": case.scam_type,
        "amount_lost": float(case.amount_lost),
        "incident_date": case.incident_date.isoformat(),
        "platform": case.platform,
        "channel": case.channel,
        "bank_name": case.bank_name,
        "transaction_reference": case.transaction_reference,
        "beneficiary_masked": case.beneficiary_masked,
        "ncrp_ack_number": case.ncrp_ack_number,
        "bank_complaint_ref": case.bank_complaint_ref,
        "fir_number": case.fir_number,
        "notes_masked": case.notes_masked,
        "reminders_enabled": case.reminders_enabled,
        "incident_summary_masked": case.incident_summary_masked,
        "status": case.status.value,
        "checklist": checklist,
        "next_step": compute_next_step(checklist),
        "progress": {"completed": completed_count, "total": len(checklist)},
        "verified_bank_contact": bank_contact,
        "created_at": case.created_at.isoformat(),
        "updated_at": case.updated_at.isoformat(),
    }


async def schedule_recovery_reminders(
    db: AsyncSession,
    case: RecoveryCase,
    now: datetime | None = None,
) -> None:
    """Create 24h, 3d, 7d follow-up reminders when enabled, or dismiss pending ones when disabled."""
    base_time = now or datetime.now(UTC)
    if not case.reminders_enabled:
        await db.execute(
            update(RecoveryReminder)
            .where(RecoveryReminder.case_id == case.id, RecoveryReminder.sent_at.is_(None))
            .values(dismissed=True)
        )
        return

    existing_keys = set(
        (
            await db.execute(
                select(RecoveryReminder.milestone_key).where(RecoveryReminder.case_id == case.id)
            )
        )
        .scalars()
        .all()
    )
    for key, delta, title, body in REMINDER_OFFSETS:
        if key in existing_keys:
            continue
        db.add(
            RecoveryReminder(
                case_id=case.id,
                user_id=case.user_id,
                milestone_key=key,
                scheduled_for=base_time + delta,
                title=title,
                body=body,
            )
        )


async def dispatch_due_recovery_reminders(
    db: AsyncSession,
    user_id: Any,
    now: datetime | None = None,
) -> list[dict[str, Any]]:
    """Mark due reminders as sent at `now` (deterministic for frozen-clock tests) and return all active."""
    curr = now or datetime.now(UTC)
    stmt = (
        select(RecoveryReminder)
        .where(RecoveryReminder.user_id == user_id, RecoveryReminder.dismissed.is_(False))
        .order_by(RecoveryReminder.scheduled_for.asc())
    )
    rows = list((await db.execute(stmt)).scalars().all())
    changed = False
    for r in rows:
        sched = r.scheduled_for.replace(tzinfo=UTC) if r.scheduled_for.tzinfo is None else r.scheduled_for
        if r.sent_at is None and sched <= curr:
            r.sent_at = curr
            changed = True
    if changed:
        await db.commit()

    return [
        {
            "id": str(r.id),
            "case_id": str(r.case_id),
            "milestone_key": r.milestone_key,
            "scheduled_for": r.scheduled_for.isoformat(),
            "sent_at": r.sent_at.isoformat() if r.sent_at else None,
            "is_read": r.is_read,
            "title": r.title,
            "body": r.body,
        }
        for r in rows
    ]
