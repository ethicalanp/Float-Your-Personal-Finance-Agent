from __future__ import annotations

import hashlib
import time
import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import and_, delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import get_current_active_user, get_db
from app.core.errors import AppException, ForbiddenException
from app.models.enums import AccountType, AuditActor, ConsentType, ImportStatus, TransactionSource, TransactionType
from app.models.plan import Account, Transaction, TransactionImport
from app.models.protect import AuditTrail
from app.models.user import Consent, User
from app.services.recurring_service import match_transaction_to_occurrence
from app.services.sms_config import SMS_PARSER_VERSION, SMS_SENDER_ALLOWLIST, sanitize_counterparty

router = APIRouter(tags=["SMS Tracking"])

# Sliding-window per-user rate limit: 20 ingest batches per 60 seconds
_SMS_RATE_LIMIT: dict[str, list[float]] = {}
_SMS_WINDOW_SEC = 60.0
_SMS_MAX_BATCHES = 20


class SmsConfigResponse(BaseModel):
    parser_version: str
    sender_allowlist: list[str]


class SmsConsentRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    consent_version: str = Field(default="v1", min_length=1, max_length=24)


class SmsConsentResponse(BaseModel):
    consent_type: str = "sms_tracking"
    granted: bool
    consent_version: str
    granted_at: datetime | None = None
    revoked_at: datetime | None = None


class SmsTransactionIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    dedupe_key: str | None = Field(default=None, min_length=8, max_length=64)
    bank_name: str = Field(..., min_length=1, max_length=64)
    account_last4: str = Field(..., pattern=r"^\d{4}$")
    amount_paise: int = Field(..., gt=0, le=10_000_000_000)
    direction: Literal["debit", "credit"]
    transaction_at: datetime
    counterparty: str = Field(default="Unknown", max_length=120)
    channel: Literal["UPI", "card", "NEFT", "IMPS", "ATM", "EMI-ECS", "other"] = "UPI"
    reference_id: str | None = Field(default=None, max_length=128)
    status: Literal["posted", "failed", "declined", "reversal", "refund"] = "posted"
    category: str = Field(default="Other", max_length=64)
    reported_balance_paise: int | None = Field(default=None, ge=0, le=100_000_000_000)
    confidence_score: float = Field(default=0.85, ge=0.0, le=1.0)
    parser_version: str = Field(default=SMS_PARSER_VERSION, min_length=1, max_length=32)


class SmsBatchIngestRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    transactions: list[SmsTransactionIn] = Field(..., min_length=1, max_length=200)


class SmsBatchIngestResponse(BaseModel):
    total_received: int
    imported_count: int
    duplicates_skipped: int
    accounts_matched_or_created: int
    recurring_matched: int


class SmsPurgeResponse(BaseModel):
    deleted_transactions: int
    deleted_imports: int


def _compute_dedupe_key(item: SmsTransactionIn) -> str:
    if item.dedupe_key:
        return hashlib.sha256(item.dedupe_key.encode("utf-8")).hexdigest()
    ts_minute = item.transaction_at.astimezone(UTC).strftime("%Y-%m-%dT%H:%M")
    raw = f"{item.account_last4}|{item.amount_paise}|{item.direction}|{ts_minute}|{item.reference_id or ''}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def _enforce_sms_rate_limit(user_id: uuid.UUID) -> None:
    now = time.monotonic()
    key = str(user_id)
    hits = [t for t in _SMS_RATE_LIMIT.get(key, []) if now - t < _SMS_WINDOW_SEC]
    if len(hits) >= _SMS_MAX_BATCHES:
        raise AppException(
            message="SMS sync rate limit exceeded. Please retry in 60s.",
            code="RATE_LIMITED",
            status_code=429,
        )
    hits.append(now)
    _SMS_RATE_LIMIT[key] = hits


async def _require_sms_consent(db: AsyncSession, user_id: uuid.UUID) -> Consent:
    stmt = (
        select(Consent)
        .where(
            Consent.user_id == user_id,
            Consent.consent_type == ConsentType.SMS_TRACKING,
            Consent.revoked_at.is_(None),
        )
        .order_by(Consent.granted_at.desc())
        .limit(1)
    )
    row = (await db.execute(stmt)).scalar_one_or_none()
    if not row:
        raise ForbiddenException("SMS tracking consent is required before syncing SMS transactions.")
    return row


@router.get("/sms/config", response_model=SmsConfigResponse)
async def get_sms_config(
    _current_user: User = Depends(get_current_active_user),
) -> SmsConfigResponse:
    """Return DLT sender allowlist and parser version as plain JSON data."""
    return SmsConfigResponse(parser_version=SMS_PARSER_VERSION, sender_allowlist=list(SMS_SENDER_ALLOWLIST))


@router.post("/sms-consent", response_model=SmsConsentResponse)
async def grant_sms_consent(
    req: SmsConsentRequest,
    request: Request,
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
) -> SmsConsentResponse:
    """Grant purpose-specific sms_tracking consent with version tracking and audit."""
    now = datetime.now(UTC)
    existing = (
        await db.execute(
            select(Consent).where(
                Consent.user_id == current_user.id,
                Consent.consent_type == ConsentType.SMS_TRACKING,
                Consent.revoked_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if existing:
        existing.consent_version = req.consent_version
        consent_row = existing
    else:
        ip = request.client.host if request.client else None
        consent_row = Consent(
            user_id=current_user.id,
            consent_type=ConsentType.SMS_TRACKING,
            consent_version=req.consent_version,
            granted_at=now,
            ip_address_mask=ip,
        )
        db.add(consent_row)
    db.add(
        AuditTrail(
            user_id=current_user.id,
            actor=AuditActor.USER,
            action="sms_consent_granted",
            resource_type="consent",
            resource_id=req.consent_version,
        )
    )
    await db.commit()
    return SmsConsentResponse(
        granted=True,
        consent_version=consent_row.consent_version,
        granted_at=consent_row.granted_at,
    )


@router.delete("/sms-consent", response_model=SmsConsentResponse)
async def withdraw_sms_consent(
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
) -> SmsConsentResponse:
    """Withdraw sms_tracking consent and audit the revocation."""
    now = datetime.now(UTC)
    rows = (
        await db.execute(
            select(Consent).where(
                Consent.user_id == current_user.id,
                Consent.consent_type == ConsentType.SMS_TRACKING,
                Consent.revoked_at.is_(None),
            )
        )
    ).scalars().all()
    version = "v1"
    for row in rows:
        row.revoked_at = now
        version = row.consent_version
    db.add(
        AuditTrail(
            user_id=current_user.id,
            actor=AuditActor.USER,
            action="sms_consent_withdrawn",
            resource_type="consent",
            resource_id=version,
        )
    )
    await db.commit()
    return SmsConsentResponse(granted=False, consent_version=version, revoked_at=now)


@router.post("/sms-transactions", response_model=SmsBatchIngestResponse)
async def ingest_sms_transactions(
    req: SmsBatchIngestRequest,
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
) -> SmsBatchIngestResponse:
    """Ingest a batch (<=200) of locally parsed SMS transactions with cross-source dedupe."""
    await _require_sms_consent(db, current_user.id)
    _enforce_sms_rate_limit(current_user.id)

    user_accounts = list(
        (await db.execute(select(Account).where(Account.user_id == current_user.id))).scalars().all()
    )
    account_cache: dict[tuple[str, str], Account] = {}
    for acc in user_accounts:
        account_cache[(acc.institution_name.lower(), acc.account_number_mask[-4:])] = acc

    created_accounts = 0
    imported = 0
    duplicates = 0
    batch_keys: set[str] = set()
    touched_accounts: dict[uuid.UUID, TransactionImport] = {}
    new_debits: list[Transaction] = []

    for item in req.transactions:
        dedupe_key = _compute_dedupe_key(item)
        if dedupe_key in batch_keys:
            duplicates += 1
            continue
        batch_keys.add(dedupe_key)

        bank_clean = sanitize_counterparty(item.bank_name, max_len=64)
        acct_key = (bank_clean.lower(), item.account_last4)
        account = account_cache.get(acct_key)
        if account is None:
            account = Account(
                user_id=current_user.id,
                name=f"{bank_clean} ••{item.account_last4}",
                account_type=AccountType.CREDIT_CARD if item.channel == "card" else AccountType.SAVINGS,
                institution_name=bank_clean,
                account_number_mask=f"XXXX{item.account_last4}",
            )
            db.add(account)
            await db.flush()
            account_cache[acct_key] = account
            created_accounts += 1

        if item.reported_balance_paise is not None:
            account.reported_balance = Decimal(item.reported_balance_paise) / Decimal("100")
            account.reported_balance_at = item.transaction_at

        # 1. Exact dedupe by fingerprint (covers same SMS & statement imports with same key)
        exists_fp = (
            await db.execute(
                select(Transaction.id).where(
                    Transaction.user_id == current_user.id,
                    Transaction.normalized_fingerprint == dedupe_key,
                )
            )
        ).scalar_one_or_none()
        if exists_fp is not None:
            duplicates += 1
            continue

        # 2. Cross-source & bank-SMS vs UPI duplicate within +-2 minutes (same amount & counterparty)
        amt_dec = (Decimal(item.amount_paise) / Decimal("100")).quantize(Decimal("0.01"))
        cp_clean = sanitize_counterparty(item.counterparty, max_len=80)
        cp_norm = cp_clean.lower()
        win_start = item.transaction_at - timedelta(minutes=2)
        win_end = item.transaction_at + timedelta(minutes=2)
        nearby = (
            await db.execute(
                select(Transaction.id).where(
                    and_(
                        Transaction.user_id == current_user.id,
                        Transaction.amount == amt_dec,
                        Transaction.transaction_date >= win_start,
                        Transaction.transaction_date <= win_end,
                        Transaction.normalized_merchant == cp_norm,
                    )
                )
            )
        ).scalar_one_or_none()
        if nearby is not None:
            duplicates += 1
            continue

        imp = touched_accounts.get(account.id)
        if imp is None:
            imp = TransactionImport(
                user_id=current_user.id,
                account_id=account.id,
                source=TransactionSource.SMS,
                status=ImportStatus.COMPLETED,
                total_parsed=len(req.transactions),
                imported_count=0,
                duplicates_skipped=0,
                error_count=0,
                started_at=datetime.now(UTC),
                completed_at=datetime.now(UTC),
            )
            db.add(imp)
            await db.flush()
            touched_accounts[account.id] = imp

        txn = Transaction(
            user_id=current_user.id,
            account_id=account.id,
            import_id=imp.id,
            transaction_date=item.transaction_at,
            amount=amt_dec,
            transaction_type=TransactionType.DEBIT if item.direction == "debit" else TransactionType.CREDIT,
            category=sanitize_counterparty(item.category, max_len=64),
            description=f"{item.channel}: {cp_clean}",
            description_cleaned=cp_clean,
            merchant=cp_clean,
            normalized_merchant=cp_norm,
            provider_reference=item.reference_id,
            normalized_fingerprint=dedupe_key,
            source=TransactionSource.SMS,
            parser_version=item.parser_version,
            confidence_score=Decimal(str(round(item.confidence_score, 3))),
            sms_status=item.status,
            channel=item.channel,
        )
        db.add(txn)
        if txn.transaction_type == TransactionType.DEBIT:
            new_debits.append(txn)
        imp.imported_count += 1
        imported += 1

    await db.flush()
    recurring_matched = 0
    for debit_txn in new_debits:
        try:
            occ = await match_transaction_to_occurrence(db=db, user_id=current_user.id, transaction=debit_txn)
            if occ is not None:
                recurring_matched += 1
        except Exception:
            continue

    await db.commit()
    return SmsBatchIngestResponse(
        total_received=len(req.transactions),
        imported_count=imported,
        duplicates_skipped=duplicates,
        accounts_matched_or_created=created_accounts + len(touched_accounts),
        recurring_matched=recurring_matched,
    )


@router.delete("/sms-transactions", response_model=SmsPurgeResponse)
async def purge_sms_transactions(
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
) -> SmsPurgeResponse:
    """Purge all SMS-sourced transactions and import records for the current user."""
    del_txns = await db.execute(
        delete(Transaction).where(
            Transaction.user_id == current_user.id,
            Transaction.source == TransactionSource.SMS,
        )
    )
    del_imps = await db.execute(
        delete(TransactionImport).where(
            TransactionImport.user_id == current_user.id,
            TransactionImport.source == TransactionSource.SMS,
        )
    )
    db.add(
        AuditTrail(
            user_id=current_user.id,
            actor=AuditActor.USER,
            action="sms_data_purged",
            resource_type="transaction",
            resource_id="sms",
        )
    )
    await db.commit()
    return SmsPurgeResponse(
        deleted_transactions=int(del_txns.rowcount or 0),  # type: ignore[attr-defined]
        deleted_imports=int(del_imps.rowcount or 0),  # type: ignore[attr-defined]
    )
