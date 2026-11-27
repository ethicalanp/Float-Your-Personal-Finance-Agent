import hashlib
import uuid
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any, Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import get_db, require_consent
from app.core.errors import BadRequestException, NotFoundException
from app.models.enums import (
    AuditActor,
    CaseStatus,
    ConsentType,
    LanguageCode,
    RiskTier,
)
from app.models.protect import (
    AuditTrail,
    RecoveryCase,
    RecoveryReminder,
    ScamCheckLog,
    ScamSample,
)
from app.models.user import User
from app.services.complaint_drafter import build_recovery_report_pack, draft_fraud_complaint
from app.services.data_sanitizer import mask_sensitive_data
from app.services.recovery_service import (
    build_initial_checklist,
    compute_case_status,
    dispatch_due_recovery_reminders,
    normalize_incident_type,
    schedule_recovery_reminders,
    serialize_recovery_case,
)
from app.services.scam_detector import analyze_scam_message
from app.services.upi_link_checker import UpiLinkCheckResponse, analyze_upi_or_link
from app.services.verified_contacts import (
    get_all_verified_contacts,
    search_verified_contacts,
)

router = APIRouter(prefix="/protect", tags=["Protect — Financial Scam Detection & Recovery"])


class ScamCheckRequest(BaseModel):
    message: str = Field(..., description="Message text in English, Malayalam, or Manglish to evaluate")


class UpiLinkCheckRequest(BaseModel):
    input_text: str = Field(..., min_length=1, max_length=4096)


class CheckFeedbackRequest(BaseModel):
    check_id: str
    is_accurate: bool
    notes: str | None = None


class ScamSampleSubmission(BaseModel):
    text: str
    language: str = Field(..., json_schema_extra={"example": "manglish"})  # en, ml, manglish
    is_scam: bool = True
    scam_type: str = Field("phishing", json_schema_extra={"example": "electricity_bill_scam"})
    source: str = "user_submission"


class CreateRecoveryCaseRequest(BaseModel):
    scam_type: str = Field("upi_fraud", json_schema_extra={"example": "upi_fraud"})
    amount_lost: float = Field(0.0, ge=0.0, json_schema_extra={"example": 25000.0})
    incident_date: datetime | None = None
    platform: str = Field("WhatsApp", json_schema_extra={"example": "WhatsApp"})
    channel: str = Field("UPI", max_length=64)
    bank_name: str | None = Field(None, max_length=128)
    transaction_reference: str | None = Field(None, max_length=128)
    beneficiary_vpa_or_account: str | None = Field(None, max_length=128)
    notes: str | None = Field(None, max_length=1500)
    reminders_enabled: bool = True
    incident_summary: str = Field(..., description="Chronological explanation of what happened")


class UpdateRecoveryCaseRequest(BaseModel):
    status: str | None = None  # reported, in_progress, resolved
    completed_step: str | None = None
    uncomplete_step: str | None = None
    ncrp_ack_number: str | None = Field(None, max_length=128)
    bank_complaint_ref: str | None = Field(None, max_length=128)
    fir_number: str | None = Field(None, max_length=128)
    notes: str | None = Field(None, max_length=1500)
    reminders_enabled: bool | None = None


class GenerateCaseDraftRequest(BaseModel):
    draft_kind: Literal["bank_email", "portal_sheet", "police_letter", "beneficiary_freeze"] = "bank_email"
    language: Literal["en", "ml", "manglish"] = "en"
    victim_name: str | None = Field(None, max_length=128)
    account_number_mask: str | None = Field(None, max_length=64)


class DraftComplaintRequest(BaseModel):
    victim_name: str
    bank_name: str
    account_number_mask: str
    transaction_reference: str
    transaction_amount: float
    scam_type: str = "Unauthorized Electronic Transaction / Fraud"
    incident_description: str = ""


def _parse_language_code(lang_str: str) -> LanguageCode:
    l_str = lang_str.lower().strip()
    if l_str in ("ml", "malayalam"):
        return LanguageCode.ML
    elif l_str in ("manglish",):
        return LanguageCode.MANGLISH
    elif l_str in ("en", "english"):
        return LanguageCode.EN
    valid_langs = [language.value for language in LanguageCode]
    raise BadRequestException(f"Invalid language '{lang_str}'. Allowed values are: {valid_langs}")


def _parse_risk_tier(tier_str: str) -> RiskTier:
    try:
        return RiskTier(tier_str.upper().strip())
    except ValueError as err:
        valid_tiers = [t.value for t in RiskTier]
        raise BadRequestException(f"Invalid risk_tier '{tier_str}'. Allowed values are: {valid_tiers}") from err


def _record_audit_db(
    db: AsyncSession,
    action: str,
    resource_type: str,
    resource_id: str | None = None,
    user_id: uuid.UUID | None = None,
    actor: AuditActor = AuditActor.USER,
    metadata: dict[str, Any] | None = None,
) -> None:
    audit_entry = AuditTrail(
        user_id=user_id,
        actor=actor,
        action=action,
        resource_type=resource_type,
        resource_id=str(resource_id) if resource_id else None,
        metadata_json=metadata or {},
    )
    db.add(audit_entry)


@router.post("/check")
async def check_scam_message(
    req: ScamCheckRequest,
    current_user: User = Depends(require_consent(ConsentType.AI_DATA_PROCESSING)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Analyze suspicious message for fraud/phishing indicators across English, Malayalam, and Manglish."""
    result = analyze_scam_message(req.message)
    masked_msg = mask_sensitive_data(req.message)

    log_entry = ScamCheckLog(
        user_id=current_user.id,
        message_masked=masked_msg,
        language_detected=_parse_language_code(result.get("language", "en")),
        risk_score=Decimal(str(result.get("risk_score", 0.0))),
        risk_tier=_parse_risk_tier(result.get("risk_tier", "SAFE")),
        indicators=result.get("detected_indicators", []),
        model_version=result.get("rules_version", "1.1.0"),
        is_scam=result.get("risk_tier", "SAFE") in ("HIGH", "CRITICAL"),
    )
    db.add(log_entry)
    await db.flush()

    _record_audit_db(
        db=db,
        action="SCAM_CHECK_EXECUTED",
        resource_type="scam_check",
        resource_id=str(log_entry.id),
        user_id=current_user.id,
        metadata={
            "risk_tier": result.get("risk_tier"),
            "language": result.get("language"),
            "risk_score": result.get("risk_score"),
        },
    )
    await db.commit()

    return {
        "check_id": str(log_entry.id),
        "analysis": result,
        "message_masked": masked_msg,
    }


@router.post("/check-upi-link", response_model=UpiLinkCheckResponse)
async def check_upi_link(
    req: UpiLinkCheckRequest,
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> UpiLinkCheckResponse:
    """Inspect a UPI ID, QR text, or URL deterministically without any server-side URL fetch (no SSRF)."""
    result = analyze_upi_or_link(req.input_text)
    _record_audit_db(
        db=db,
        action="UPI_LINK_CHECK_EXECUTED",
        resource_type="upi_link_check",
        resource_id=None,
        user_id=current_user.id,
        metadata={
            "input_type": result.input_type,
            "risk_level": result.risk_level,
            "risk_score": result.risk_score,
        },
    )
    await db.commit()
    return result


@router.post("/check/feedback")
async def submit_check_feedback(
    req: CheckFeedbackRequest,
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Capture user accuracy feedback to refine detection rules and active learning datasets."""
    try:
        check_uuid = uuid.UUID(req.check_id)
    except (ValueError, TypeError) as err:
        raise NotFoundException("Specified scam check record not found.") from err

    stmt = select(ScamCheckLog).where(
        ScamCheckLog.id == check_uuid,
        ScamCheckLog.user_id == current_user.id,
    )
    result = await db.execute(stmt)
    check = result.scalar_one_or_none()
    if not check:
        raise NotFoundException("Specified scam check record not found.")

    check.user_feedback_accurate = req.is_accurate
    check.user_feedback_notes = mask_sensitive_data(req.notes) if req.notes else None

    _record_audit_db(
        db=db,
        action="FEEDBACK_RECORDED",
        resource_type="scam_check",
        resource_id=str(check.id),
        user_id=current_user.id,
        metadata={"is_accurate": req.is_accurate},
    )
    await db.commit()

    return {"status": "feedback_recorded", "check_id": str(check.id)}


@router.post("/samples", status_code=201)
async def submit_scam_sample(
    sample: ScamSampleSubmission,
    current_user: User = Depends(require_consent(ConsentType.AI_DATA_PROCESSING)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Submit a real labeled scam example for dataset curation. Requires AI data contribution consent."""
    masked_text = mask_sensitive_data(sample.text)
    text_hash = hashlib.sha256(masked_text.encode("utf-8")).hexdigest()

    # Deduplicate sample by text_hash
    stmt = select(ScamSample).where(ScamSample.text_hash == text_hash)
    result = await db.execute(stmt)
    existing = result.scalar_one_or_none()
    if existing:
        return {"status": "sample_already_exists"}

    new_sample = ScamSample(
        text=masked_text,
        text_hash=text_hash,
        language=_parse_language_code(sample.language),
        is_scam=sample.is_scam,
        scam_type=sample.scam_type,
        source=sample.source,
        labeled_by=current_user.id,
    )
    db.add(new_sample)
    await db.flush()

    _record_audit_db(
        db=db,
        action="DATASET_SAMPLE_ADDED",
        resource_type="scam_sample",
        resource_id=str(new_sample.id),
        user_id=current_user.id,
        metadata={"language": sample.language, "scam_type": sample.scam_type},
    )
    await db.commit()

    return {"status": "sample_added", "sample_id": str(new_sample.id)}


@router.get("/samples")
async def list_scam_samples(
    language: str | None = None,
    limit: int = Query(50, ge=1, le=200),
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    """Retrieve user's own contributed scam samples. Cross-tenant sample text is never exposed."""
    stmt = (
        select(ScamSample)
        .where(ScamSample.labeled_by == current_user.id)
        .order_by(ScamSample.created_at.desc())
        .limit(limit)
    )
    if language:
        stmt = stmt.where(ScamSample.language == _parse_language_code(language))

    result = await db.execute(stmt)
    samples = result.scalars().all()

    return [
        {
            "id": str(s.id),
            "text": s.text,
            "language": s.language.value,
            "is_scam": s.is_scam,
            "scam_type": s.scam_type,
            "source": s.source,
            "created_at": s.created_at.isoformat(),
        }
        for s in samples
    ]


async def _get_owned_recovery_case(db: AsyncSession, case_id: str, user_id: uuid.UUID) -> RecoveryCase:
    try:
        case_uuid = uuid.UUID(case_id)
    except (ValueError, TypeError) as err:
        raise NotFoundException("Recovery case not found.") from err

    stmt = select(RecoveryCase).where(
        RecoveryCase.id == case_uuid,
        RecoveryCase.user_id == user_id,
    )
    case = (await db.execute(stmt)).scalar_one_or_none()
    if not case:
        raise NotFoundException("Recovery case not found.")
    return case


@router.post("/recovery-cases", status_code=201)
async def create_recovery_case(
    req: CreateRecoveryCaseRequest,
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Initiate a fraud recovery case with a 5-step checklist, next_step, and follow-up reminders."""
    masked_summary = mask_sensitive_data(req.incident_summary)
    masked_notes = mask_sensitive_data(req.notes) if req.notes else None
    masked_benef = mask_sensitive_data(req.beneficiary_vpa_or_account) if req.beneficiary_vpa_or_account else None
    tx_ref = (req.transaction_reference or "").strip()[:128] or None
    bank_clean = (req.bank_name or "").strip()[:128] or None
    inc_dt = req.incident_date or datetime.now(UTC)
    if inc_dt.tzinfo is None:
        inc_dt = inc_dt.replace(tzinfo=UTC)

    checklist = build_initial_checklist()
    case = RecoveryCase(
        user_id=current_user.id,
        incident_date=inc_dt,
        scam_type=normalize_incident_type(req.scam_type),
        amount_lost=Decimal(str(round(req.amount_lost, 2))),
        platform=req.platform.strip()[:64] or "SMS",
        channel=req.channel.strip()[:64] or "UPI",
        bank_name=bank_clean,
        transaction_reference=tx_ref,
        beneficiary_masked=masked_benef[:128] if masked_benef else None,
        notes_masked=masked_notes,
        reminders_enabled=req.reminders_enabled,
        incident_summary_masked=masked_summary,
        status=CaseStatus.REPORTED,
        steps_completed=checklist,
    )
    db.add(case)
    await db.flush()
    await schedule_recovery_reminders(db, case)

    _record_audit_db(
        db=db,
        action="RECOVERY_CASE_CREATED",
        resource_type="recovery_case",
        resource_id=str(case.id),
        user_id=current_user.id,
        metadata={"scam_type": case.scam_type, "channel": case.channel},
    )
    await db.commit()
    await db.refresh(case)
    return serialize_recovery_case(case)


@router.get("/recovery-cases")
async def list_recovery_cases(
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    """List all recovery cases for the authenticated user."""
    stmt = select(RecoveryCase).where(RecoveryCase.user_id == current_user.id).order_by(RecoveryCase.created_at.desc())
    cases = (await db.execute(stmt)).scalars().all()
    return [serialize_recovery_case(c) for c in cases]


@router.get("/recovery-cases/{case_id}")
async def get_recovery_case(
    case_id: str,
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Get a single recovery case by ID (strict user isolation)."""
    case = await _get_owned_recovery_case(db, case_id, current_user.id)
    return serialize_recovery_case(case)


@router.patch("/recovery-cases/{case_id}")
async def update_recovery_case(
    case_id: str,
    req: UpdateRecoveryCaseRequest,
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Update progress on recovery checklist, acknowledgment refs, reminders, or case status."""
    case = await _get_owned_recovery_case(db, case_id, current_user.id)
    now_iso = datetime.now(UTC).isoformat()

    if req.ncrp_ack_number is not None:
        case.ncrp_ack_number = req.ncrp_ack_number.strip()[:128] or None
    if req.bank_complaint_ref is not None:
        case.bank_complaint_ref = req.bank_complaint_ref.strip()[:128] or None
    if req.fir_number is not None:
        case.fir_number = req.fir_number.strip()[:128] or None
    if req.notes is not None:
        case.notes_masked = mask_sensitive_data(req.notes) if req.notes.strip() else None
    if req.reminders_enabled is not None:
        case.reminders_enabled = req.reminders_enabled
        await schedule_recovery_reminders(db, case)

    if req.completed_step or req.uncomplete_step:
        updated_checklist = []
        for item in case.steps_completed:
            copied = dict(item)
            if req.completed_step and copied.get("step") == req.completed_step:
                copied["status"] = "completed"
                copied["completed_at"] = now_iso
            elif req.uncomplete_step and copied.get("step") == req.uncomplete_step:
                copied["status"] = "pending"
                copied["completed_at"] = None
            updated_checklist.append(copied)
        case.steps_completed = updated_checklist
        if not req.status:
            case.status = compute_case_status(updated_checklist, case.status)

    if req.status:
        try:
            case.status = CaseStatus(req.status.lower().strip())
        except ValueError as err:
            valid_statuses = [s.value for s in CaseStatus]
            raise BadRequestException(f"Invalid status '{req.status}'. Allowed values are: {valid_statuses}") from err

    case.updated_at = datetime.now(UTC)
    _record_audit_db(
        db=db,
        action="RECOVERY_CASE_UPDATED",
        resource_type="recovery_case",
        resource_id=str(case.id),
        user_id=current_user.id,
        metadata={"status": case.status.value, "completed_step": req.completed_step},
    )
    await db.commit()
    await db.refresh(case)
    return serialize_recovery_case(case)


@router.post("/recovery-cases/{case_id}/drafts")
async def generate_recovery_case_draft(
    case_id: str,
    req: GenerateCaseDraftRequest,
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Generate a deterministic, user-sent recovery draft from case facts and verified contacts."""
    case = await _get_owned_recovery_case(db, case_id, current_user.id)
    draft = build_recovery_report_pack(
        draft_kind=req.draft_kind,
        language=req.language,
        victim_name=req.victim_name or current_user.full_name,
        bank_name=case.bank_name,
        account_number_mask=req.account_number_mask,
        transaction_reference=case.transaction_reference,
        beneficiary_masked=case.beneficiary_masked,
        amount_lost=float(case.amount_lost),
        incident_date=case.incident_date.strftime("%Y-%m-%d %H:%M UTC"),
        channel=case.channel,
        scam_type=case.scam_type,
        incident_summary=case.incident_summary_masked,
        ncrp_ack_number=case.ncrp_ack_number,
        bank_complaint_ref=case.bank_complaint_ref,
    )
    _record_audit_db(
        db=db,
        action="RECOVERY_DRAFT_GENERATED",
        resource_type="recovery_case",
        resource_id=str(case.id),
        user_id=current_user.id,
        metadata={"draft_kind": req.draft_kind, "language": req.language},
    )
    await db.commit()
    return draft


@router.get("/recovery-reminders")
async def list_recovery_reminders(
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    """Dispatch any due 24h/3d/7d follow-up reminders and return active reminders."""
    return await dispatch_due_recovery_reminders(db, current_user.id)


@router.post("/recovery-reminders/{reminder_id}/read")
async def mark_recovery_reminder_read(
    reminder_id: str,
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Mark a recovery follow-up reminder as read."""
    try:
        r_uuid = uuid.UUID(reminder_id)
    except (ValueError, TypeError) as err:
        raise NotFoundException("Recovery reminder not found.") from err

    stmt = select(RecoveryReminder).where(
        RecoveryReminder.id == r_uuid,
        RecoveryReminder.user_id == current_user.id,
    )
    rem = (await db.execute(stmt)).scalar_one_or_none()
    if not rem:
        raise NotFoundException("Recovery reminder not found.")
    rem.is_read = True
    await db.commit()
    return {"id": str(rem.id), "is_read": True}


@router.get("/verified-contacts")
async def get_verified_contacts(
    query: str | None = None,
) -> list[dict[str, Any]]:
    """Retrieve verified, official contacts for banks, National Cyber Crime Helpline (1930), and portals."""
    if query:
        return search_verified_contacts(query)
    return get_all_verified_contacts()


@router.post("/draft-complaint")
async def generate_complaint_draft(
    req: DraftComplaintRequest,
    current_user: User = Depends(require_consent(ConsentType.AI_DATA_PROCESSING)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Generate a formal bank and cybercell dispute grievance notice using verified institution contacts."""
    draft = draft_fraud_complaint(
        victim_name=req.victim_name,
        bank_name=req.bank_name,
        account_number_mask=req.account_number_mask,
        transaction_reference=req.transaction_reference,
        transaction_amount=req.transaction_amount,
        scam_type=req.scam_type,
        description=req.incident_description,
    )

    _record_audit_db(
        db=db,
        action="COMPLAINT_DRAFTED",
        resource_type="complaint_draft",
        user_id=current_user.id,
        metadata={"bank": req.bank_name, "amount": req.transaction_amount},
    )
    await db.commit()

    return draft


@router.get("/audit-trail")
async def get_audit_trail(
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    """Retrieve the immutable audit log strictly scoped to the authenticated user."""
    stmt = select(AuditTrail).where(AuditTrail.user_id == current_user.id).order_by(AuditTrail.created_at.desc())
    result = await db.execute(stmt)
    entries = result.scalars().all()

    return [
        {
            "id": str(e.id),
            "user_id": str(e.user_id) if e.user_id else None,
            "actor": e.actor.value,
            "action": e.action,
            "resource_type": e.resource_type,
            "resource_id": e.resource_id,
            "metadata": e.metadata_json,
            "created_at": e.created_at.isoformat(),
        }
        for e in entries
    ]
