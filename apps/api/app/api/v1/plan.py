import base64
import binascii
import time
import uuid
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Any, Literal

from fastapi import APIRouter, Depends, File, Form, Response, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import get_db, require_consent
from app.core.errors import (
    BadRequestException,
    ConflictException,
    NotFoundException,
    PayloadTooLargeException,
    UnsupportedMediaTypeException,
)
from app.core.rate_limit import rate_limiter
from app.models.billing import SavedSipScenario
from app.models.budget import DEFAULT_CATEGORY_MAPPINGS, BudgetPlan
from app.models.enums import (
    AccountStatus,
    AccountType,
    AuditActor,
    ConsentType,
    ImportStatus,
    TransactionSource,
    TransactionType,
)
from app.models.goals import EmergencyFundConfig, Goal
from app.models.plan import Account, MerchantCategoryRule, Transaction, TransactionImport, UserCategory
from app.models.protect import AuditTrail
from app.models.subscriptions_networth import NetWorthItem, NetWorthSnapshot, SubscriptionLeakDecision
from app.models.user import User
from app.services.budget_service import (
    BUDGET_PRESETS,
    MAX_INCOME_PAISE,
    allocate_budget_paise,
    compute_irregular_avg_paise,
    compute_plan_vs_actual,
    get_ist_month,
)
from app.services.calculators_service import (
    InsuranceGapResponse,
    SipProjectionResponse,
    TaxComparisonResponse,
    calculate_insurance_gap,
    calculate_sip_projection,
    compare_tax_regimes,
)
from app.services.cash_flow import compute_financial_insights, compute_monthly_cash_flow
from app.services.categorizer import categorize_transaction
from app.services.category_service import (
    DEFAULT_CATEGORIES,
    BucketType,
    get_user_bucket_map,
    normalize_merchant_key,
)
from app.services.data_sanitizer import mask_sensitive_data
from app.services.deduplication import compute_transaction_fingerprint
from app.services.entitlements_service import (
    consume_metered_quota,
    enforce_entity_limit,
    get_effective_subscription,
    require_premium_feature,
)
from app.services.goals_service import (
    EmergencyFundResponse,
    GoalsOverviewResponse,
    compute_emergency_fund_overview,
    compute_goals_overview,
)
from app.services.health_score_service import FORMULA_VERSION, HealthScoreResponse, compute_health_score
from app.services.recurring_service import match_transactions_bulk
from app.services.statement_parser import (
    StatementParseError,
    decode_statement_bytes,
    parse_csv_statement,
    parse_pdf_statement,
    parse_sms_statement,
)
from app.services.subscriptions_networth_service import (
    NetWorthOverviewResponse,
    SubscriptionLeaksResponse,
    compute_net_worth_overview,
    compute_subscription_leaks,
)

router = APIRouter(prefix="/plan", tags=["Plan — Personal Finance Management"])

from app.api.v1.sms import router as sms_router  # noqa: E402

router.include_router(sms_router)


class CreateAccountRequest(BaseModel):
    name: str = Field(..., json_schema_extra={"example": "Primary HDFC Savings"})
    account_type: str = Field("savings", json_schema_extra={"example": "savings"})  # savings, checking, credit_card
    institution_name: str = Field("HDFC Bank", json_schema_extra={"example": "HDFC Bank"})
    account_number_mask: str = Field("****1234", json_schema_extra={"example": "****1234"})
    currency: Literal["INR"] = Field("INR", json_schema_extra={"example": "INR"})
    initial_balance: float = Field(0.0, json_schema_extra={"example": 50000.0})


class AccountResponse(BaseModel):
    id: str
    user_id: str
    name: str
    account_type: str
    institution_name: str
    account_number_mask: str
    currency: str
    current_balance: float
    created_at: str


class UploadStatementRequest(BaseModel):
    account_id: str
    format: str = Field("csv", json_schema_extra={"example": "csv"})  # csv, sms, or pdf
    content: str = Field(..., description="Raw text of the CSV/SMS, or base64-encoded PDF bytes")


class StatementUploadSummary(BaseModel):
    account_id: str
    total_parsed: int
    imported_count: int
    duplicates_skipped: int
    sample_imported: list[dict[str, Any]]


def _parse_account_type(type_str: str) -> AccountType:
    try:
        return AccountType(type_str.lower().strip())
    except ValueError as err:
        valid_types = [e.value for e in AccountType]
        raise BadRequestException(f"Invalid account_type '{type_str}'. Allowed values are: {valid_types}") from err


@router.post("/accounts", response_model=AccountResponse, status_code=201)
async def create_account(
    req: CreateAccountRequest,
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> AccountResponse:
    """Create a new financial account (savings, checking, credit card). Requires terms consent."""
    account = Account(
        user_id=current_user.id,
        name=req.name,
        account_type=_parse_account_type(req.account_type),
        status=AccountStatus.ACTIVE,
        institution_name=req.institution_name,
        account_number_mask=req.account_number_mask,
        currency=req.currency,
        reported_balance=Decimal(str(req.initial_balance)),
        reported_balance_at=datetime.now(UTC),
    )
    db.add(account)
    await db.commit()
    await db.refresh(account)

    return AccountResponse(
        id=str(account.id),
        user_id=str(account.user_id),
        name=account.name,
        account_type=account.account_type.value,
        institution_name=account.institution_name,
        account_number_mask=account.account_number_mask,
        currency=account.currency,
        current_balance=float(account.reported_balance),
        created_at=account.created_at.isoformat(),
    )


@router.get("/accounts", response_model=list[AccountResponse])
async def list_accounts(
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> list[AccountResponse]:
    """Retrieve all accounts belonging to the authenticated user."""
    stmt = select(Account).where(Account.user_id == current_user.id).order_by(Account.created_at.desc())
    result = await db.execute(stmt)
    accounts = result.scalars().all()

    return [
        AccountResponse(
            id=str(acc.id),
            user_id=str(acc.user_id),
            name=acc.name,
            account_type=acc.account_type.value,
            institution_name=acc.institution_name,
            account_number_mask=acc.account_number_mask,
            currency=acc.currency,
            current_balance=float(acc.reported_balance),
            created_at=acc.created_at.isoformat(),
        )
        for acc in accounts
    ]


async def _get_owned_account(db: AsyncSession, account_id: str, user_id: uuid.UUID) -> Account:
    try:
        acc_uuid = uuid.UUID(account_id)
    except (ValueError, TypeError) as err:
        raise NotFoundException("Specified account does not exist or does not belong to you.") from err

    stmt = select(Account).where(Account.id == acc_uuid, Account.user_id == user_id)
    account = (await db.execute(stmt)).scalar_one_or_none()
    if not account:
        raise NotFoundException("Specified account does not exist or does not belong to you.")
    return account


async def _ingest_parsed_transactions(
    db: AsyncSession,
    current_user: User,
    account: Account,
    parsed_txs: list[dict[str, Any]],
    source: TransactionSource,
) -> StatementUploadSummary:
    if not parsed_txs:
        raise BadRequestException("Could not extract any valid transactions from the provided content.")

    await consume_metered_quota(db, current_user.id, "uploads_per_month")

    tx_import = TransactionImport(
        user_id=current_user.id,
        account_id=account.id,
        source=source,
        status=ImportStatus.PROCESSING,
        total_parsed=len(parsed_txs),
        imported_count=0,
        duplicates_skipped=0,
        error_count=0,
        started_at=datetime.now(UTC),
    )
    db.add(tx_import)
    await db.flush()

    fingerprints = [t["fingerprint"] for t in parsed_txs]
    existing_fp_stmt = select(Transaction.normalized_fingerprint).where(
        Transaction.user_id == current_user.id,
        Transaction.normalized_fingerprint.in_(fingerprints),
    )
    seen_fps = set((await db.execute(existing_fp_stmt)).scalars().all())
    rule_rows = (
        await db.execute(select(MerchantCategoryRule).where(MerchantCategoryRule.user_id == current_user.id))
    ).scalars().all()
    rule_map = {r.merchant_key: r.category for r in rule_rows}

    imported: list[dict[str, Any]] = []
    new_tx_objects: list[Transaction] = []
    skipped_count = 0
    balance_delta = Decimal("0")

    for tx in parsed_txs:
        fp = tx["fingerprint"]
        if fp in seen_fps:
            skipped_count += 1
            continue

        seen_fps.add(fp)
        t_type = TransactionType.CREDIT if tx["transaction_type"].lower() == "credit" else TransactionType.DEBIT
        amt_decimal = Decimal(str(tx["amount"]))

        merchant_raw = tx.get("merchant")
        desc_raw = tx.get("description", "")
        m_key = normalize_merchant_key(merchant_raw) or normalize_merchant_key(desc_raw)
        resolved_cat = rule_map.get(m_key, tx.get("category", "Other"))

        new_tx_id = uuid.uuid4()
        new_tx = Transaction(
            id=new_tx_id,
            user_id=current_user.id,
            account_id=account.id,
            import_id=tx_import.id,
            transaction_date=tx["date"],
            amount=amt_decimal,
            transaction_type=t_type,
            category=resolved_cat,
            description=desc_raw,
            description_cleaned=tx.get("description_cleaned", ""),
            merchant=merchant_raw,
            normalized_merchant=merchant_raw.lower() if merchant_raw else None,
            normalized_fingerprint=fp,
            source=source,
        )
        new_tx_objects.append(new_tx)

        if t_type == TransactionType.CREDIT:
            balance_delta += amt_decimal
        else:
            balance_delta -= amt_decimal

        imported.append(
            {
                "id": str(new_tx.id),
                "account_id": str(account.id),
                "user_id": str(current_user.id),
                "date": tx["date"].isoformat() if isinstance(tx["date"], datetime) else str(tx["date"]),
                "amount": float(amt_decimal),
                "transaction_type": t_type.value,
                "category": new_tx.category,
                "description": new_tx.description,
                "description_cleaned": new_tx.description_cleaned,
                "merchant": new_tx.merchant,
            }
        )

    if new_tx_objects:
        db.add_all(new_tx_objects)
        await db.flush()
        account.reported_balance += balance_delta
        await match_transactions_bulk(db, current_user.id, new_tx_objects)

    tx_import.imported_count = len(imported)
    tx_import.duplicates_skipped = skipped_count
    tx_import.status = ImportStatus.COMPLETED
    tx_import.completed_at = datetime.now(UTC)
    await db.commit()

    return StatementUploadSummary(
        account_id=str(account.id),
        total_parsed=len(parsed_txs),
        imported_count=len(imported),
        duplicates_skipped=skipped_count,
        sample_imported=imported[:5],
    )


@router.post(
    "/upload-statement",
    response_model=StatementUploadSummary,
    responses={
        413: {"description": "Statement content exceeds maximum allowed size of 10 MB."},
        415: {"description": "Unsupported statement format (e.g. XLSX)."},
    },
)
async def upload_statement(
    req: UploadStatementRequest,
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> StatementUploadSummary:
    """Upload a bank statement (CSV, SMS text, or base64 PDF) with deduplication and sanitization."""
    rate_limiter.check_and_record(
        "statement_upload",
        str(current_user.id),
        limit=20,
        window_seconds=3600.0,
        message="Too many statement uploads. Please try again later.",
    )
    account = await _get_owned_account(db, req.account_id, current_user.id)

    fmt = req.format.lower()
    if fmt == "xlsx":
        raise UnsupportedMediaTypeException(
            "XLSX uploads are not supported yet. Please export your statement as CSV or an unlocked text-based PDF."
        )
    if fmt not in ("csv", "sms", "pdf"):
        raise UnsupportedMediaTypeException("Unsupported statement format. Use 'csv', 'pdf', or 'sms'.")

    is_sms = fmt == "sms"
    is_pdf = fmt == "pdf"

    if is_pdf:
        raw_b64 = req.content.strip()
        if raw_b64.startswith("data:"):
            _, _, raw_b64 = raw_b64.partition(",")
        if len(raw_b64) > 14 * 1024 * 1024:
            raise PayloadTooLargeException("Statement content exceeds maximum allowed size of 10 MB.")
        try:
            pdf_bytes = base64.b64decode(raw_b64, validate=True)
        except (binascii.Error, ValueError) as err:
            raise BadRequestException("Invalid base64-encoded PDF content.") from err
        if len(pdf_bytes) > 10 * 1024 * 1024:
            raise PayloadTooLargeException("Statement content exceeds maximum allowed size of 10 MB.")
    elif len(req.content.encode("utf-8")) > 10 * 1024 * 1024:
        raise PayloadTooLargeException("Statement content exceeds maximum allowed size of 10 MB.")

    try:
        if is_sms:
            parsed_single = parse_sms_statement(req.content, str(account.id))
            parsed_txs = [parsed_single] if parsed_single else []
        elif is_pdf:
            parsed_txs = parse_pdf_statement(pdf_bytes, str(account.id)).transactions
        else:
            parsed_txs = parse_csv_statement(req.content, str(account.id))
    except StatementParseError as err:
        raise BadRequestException(str(err)) from err

    return await _ingest_parsed_transactions(
        db=db,
        current_user=current_user,
        account=account,
        parsed_txs=parsed_txs,
        source=TransactionSource.SMS if is_sms else TransactionSource.CSV_UPLOAD,
    )


@router.post(
    "/upload-statement/file",
    response_model=StatementUploadSummary,
    responses={
        413: {"description": "Uploaded file exceeds maximum allowed size of 10 MB."},
        415: {"description": "Unsupported media type (e.g. XLSX or binary executable)."},
    },
)
async def upload_statement_file(
    account_id: str = Form(...),
    format: str | None = Form(None),
    file: UploadFile = File(...),
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> StatementUploadSummary:
    """Multipart streamed bank statement upload (CSV or text-based PDF, 10 MB max)."""
    rate_limiter.check_and_record(
        "statement_upload",
        str(current_user.id),
        limit=20,
        window_seconds=3600.0,
        message="Too many statement uploads. Please try again later.",
    )
    account = await _get_owned_account(db, account_id, current_user.id)

    max_bytes = 10 * 1024 * 1024
    chunks: list[bytes] = []
    total_bytes = 0
    while True:
        chunk = await file.read(64 * 1024)
        if not chunk:
            break
        total_bytes += len(chunk)
        if total_bytes > max_bytes:
            raise PayloadTooLargeException("Uploaded statement exceeds maximum allowed size of 10 MB.")
        chunks.append(chunk)

    raw_bytes = b"".join(chunks)
    if not raw_bytes:
        raise BadRequestException("Empty statement file.")

    filename_lower = (file.filename or "").lower()
    fmt_lower = (format or "").lower()

    if raw_bytes.startswith((b"MZ", b"\x7fELF", b"\xca\xfe\xba\xbe")):
        raise UnsupportedMediaTypeException("Executable files are strictly forbidden.")
    if raw_bytes.startswith(b"PK\x03\x04") or filename_lower.endswith(".xlsx") or fmt_lower == "xlsx":
        raise UnsupportedMediaTypeException(
            "XLSX uploads are not supported yet. Please export your statement as CSV or an unlocked text-based PDF."
        )

    is_pdf = raw_bytes.startswith(b"%PDF-") or filename_lower.endswith(".pdf") or fmt_lower == "pdf"
    if is_pdf:
        if not raw_bytes.startswith(b"%PDF-"):
            raise UnsupportedMediaTypeException("Invalid PDF file: missing %PDF- header.")
        try:
            parsed_txs = parse_pdf_statement(raw_bytes, str(account.id)).transactions
        except StatementParseError as err:
            raise BadRequestException(str(err)) from err
    else:
        if b"\x00" in raw_bytes[:2048]:
            raise UnsupportedMediaTypeException("Binary content detected; only CSV and text-based PDF are supported.")
        try:
            parsed_txs = parse_csv_statement(decode_statement_bytes(raw_bytes), str(account.id))
        except StatementParseError as err:
            raise BadRequestException(str(err)) from err

    return await _ingest_parsed_transactions(
        db=db,
        current_user=current_user,
        account=account,
        parsed_txs=parsed_txs,
        source=TransactionSource.CSV_UPLOAD,
    )


@router.get("/transactions")
async def list_transactions(
    account_id: str | None = None,
    category: str | None = None,
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    """List transactions with optional filtering by account and category."""
    query = (
        select(Transaction).where(Transaction.user_id == current_user.id).order_by(Transaction.transaction_date.desc())
    )

    if account_id:
        try:
            acc_uuid = uuid.UUID(account_id)
            query = query.where(Transaction.account_id == acc_uuid)
        except (ValueError, TypeError):
            return []

    if category:
        query = query.where(Transaction.category.ilike(category))

    result = await db.execute(query)
    txs = result.scalars().all()
    bucket_map = await get_user_bucket_map(db, current_user.id)

    return [_serialize_tx(t, bucket_map=bucket_map) for t in txs]


_MANUAL_TX_RATE_WINDOW: dict[str, list[float]] = {}
_MANUAL_TX_RATE_LIMIT = 120


def _enforce_manual_rate_limit(user_id: uuid.UUID) -> None:
    now = time.monotonic()
    key = str(user_id)
    hits = [ts for ts in _MANUAL_TX_RATE_WINDOW.get(key, []) if now - ts < 60.0]
    if len(hits) >= _MANUAL_TX_RATE_LIMIT:
        raise BadRequestException("Too many transaction requests. Please wait a moment and try again.")
    hits.append(now)
    _MANUAL_TX_RATE_WINDOW[key] = hits


class CreateManualTransactionRequest(BaseModel):
    account_id: str
    amount: float = Field(..., gt=0, le=10_000_000)
    transaction_type: Literal["debit", "credit"] = "debit"
    description: str = Field(..., min_length=1, max_length=300)
    category: str | None = Field(None, max_length=64)
    transaction_date: datetime | None = None
    payment_mode: Literal["cash", "upi", "card", "other"] = "cash"
    merchant: str | None = Field(None, max_length=128)
    always_for_merchant: bool = False
    client_request_id: str | None = Field(None, max_length=64)


class UpdateTransactionRequest(BaseModel):
    amount: float | None = Field(None, gt=0, le=10_000_000)
    transaction_type: Literal["debit", "credit"] | None = None
    description: str | None = Field(None, min_length=1, max_length=300)
    category: str | None = Field(None, min_length=1, max_length=64)
    transaction_date: datetime | None = None
    payment_mode: Literal["cash", "upi", "card", "other"] | None = None
    merchant: str | None = Field(None, max_length=128)
    always_for_merchant: bool = False


class CreateCategoryRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=64)
    bucket: BucketType


class UpdateCategoryRequest(BaseModel):
    name: str | None = Field(None, min_length=1, max_length=64)
    bucket: BucketType | None = None
    is_archived: bool | None = None


def _serialize_tx(t: Transaction, bucket_map: dict[str, str] | None = None) -> dict[str, Any]:
    bucket = (
        bucket_map.get((t.category or "").strip().lower(), "wants")
        if bucket_map is not None
        else "wants"
    )
    return {
        "id": str(t.id),
        "account_id": str(t.account_id),
        "user_id": str(t.user_id),
        "date": t.transaction_date.isoformat(),
        "amount": float(t.amount),
        "transaction_type": t.transaction_type.value,
        "category": t.category,
        "bucket": bucket,
        "description": t.description,
        "description_cleaned": t.description_cleaned,
        "merchant": t.merchant,
        "channel": t.channel,
        "is_recurring": t.is_recurring,
        "source": t.source.value,
    }


def _validate_tx_date(tx_dt: datetime | None) -> datetime:
    now_utc = datetime.now(UTC)
    resolved = tx_dt or now_utc
    if resolved.tzinfo is None:
        resolved = resolved.replace(tzinfo=UTC)
    if resolved > now_utc + timedelta(days=1):
        raise BadRequestException("Transaction date cannot be more than 1 day in the future.")
    if resolved < now_utc - timedelta(days=3650):
        raise BadRequestException("Transaction date cannot be older than 10 years.")
    return resolved


async def _upsert_merchant_rule(
    db: AsyncSession,
    user_id: uuid.UUID,
    merchant_raw: str | None,
    category: str,
) -> MerchantCategoryRule | None:
    m_key = normalize_merchant_key(merchant_raw)
    if not m_key:
        return None
    existing = (
        await db.execute(
            select(MerchantCategoryRule).where(
                MerchantCategoryRule.user_id == user_id,
                MerchantCategoryRule.merchant_key == m_key,
            )
        )
    ).scalar_one_or_none()
    display = (merchant_raw or "").strip()[:128] or m_key
    if existing is not None:
        existing.category = category
        existing.merchant_display = display
        return existing
    rule = MerchantCategoryRule(
        user_id=user_id,
        merchant_key=m_key,
        merchant_display=display,
        category=category,
    )
    db.add(rule)
    return rule


@router.post("/transactions", status_code=201)
async def create_manual_transaction(
    req: CreateManualTransactionRequest,
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Record a manual cash or in-hand transaction for an owned account."""
    _enforce_manual_rate_limit(current_user.id)
    account = await _get_owned_account(db, req.account_id, current_user.id)
    tx_dt = _validate_tx_date(req.transaction_date)

    # Entitlement hook: resolve active subscription tier without consuming statement upload quota
    await get_effective_subscription(db, current_user.id)

    inferred_cat, inferred_merchant = categorize_transaction(req.description, req.transaction_type)
    final_merchant = (req.merchant or "").strip() or inferred_merchant or req.description.strip()[:128]
    m_key = normalize_merchant_key(final_merchant)

    explicit_cat = (req.category or "").strip()
    if explicit_cat:
        category = explicit_cat
    else:
        matched_rule = (
            (
                await db.execute(
                    select(MerchantCategoryRule).where(
                        MerchantCategoryRule.user_id == current_user.id,
                        MerchantCategoryRule.merchant_key == m_key,
                    )
                )
            ).scalar_one_or_none()
            if m_key
            else None
        )
        category = matched_rule.category if matched_rule else inferred_cat

    cleaned_desc = mask_sensitive_data(req.description)
    t_type = TransactionType.CREDIT if req.transaction_type == "credit" else TransactionType.DEBIT
    amt_decimal = Decimal(str(round(req.amount, 2)))

    req_key = (req.client_request_id or "").strip()
    fp = compute_transaction_fingerprint(
        str(account.id),
        tx_dt,
        float(amt_decimal),
        req.transaction_type,
        f"manual:{req_key}" if req_key else f"{req.description}:{uuid.uuid4().hex[:8]}",
    )

    bucket_map = await get_user_bucket_map(db, current_user.id)
    if req_key:
        existing_stmt = select(Transaction).where(
            Transaction.user_id == current_user.id,
            Transaction.normalized_fingerprint == fp,
        )
        existing_tx = (await db.execute(existing_stmt)).scalar_one_or_none()
        if existing_tx is not None:
            return _serialize_tx(existing_tx, bucket_map=bucket_map)

    new_tx = Transaction(
        id=uuid.uuid4(),
        user_id=current_user.id,
        account_id=account.id,
        transaction_date=tx_dt,
        amount=amt_decimal,
        transaction_type=t_type,
        category=category,
        description=req.description.strip(),
        description_cleaned=cleaned_desc,
        merchant=final_merchant,
        normalized_merchant=m_key or None,
        channel=req.payment_mode,
        normalized_fingerprint=fp,
        source=TransactionSource.MANUAL,
    )
    db.add(new_tx)
    if t_type == TransactionType.CREDIT:
        account.reported_balance += amt_decimal
    else:
        account.reported_balance -= amt_decimal

    if req.always_for_merchant and final_merchant:
        await _upsert_merchant_rule(db, current_user.id, final_merchant, category)

    db.add(
        AuditTrail(
            user_id=current_user.id,
            actor=AuditActor.USER,
            action="create_manual_transaction",
            resource_type="transaction",
            resource_id=str(new_tx.id),
            metadata_json={"source": "manual", "channel": req.payment_mode, "category": category},
        )
    )

    await db.commit()
    await db.refresh(new_tx)

    return _serialize_tx(new_tx, bucket_map=bucket_map)


@router.patch("/transactions/{tx_id}")
async def update_transaction(
    tx_id: str,
    req: UpdateTransactionRequest,
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Edit a manual transaction or re-categorize any transaction (optionally saving a merchant rule)."""
    _enforce_manual_rate_limit(current_user.id)
    try:
        tx_uuid = uuid.UUID(tx_id)
    except ValueError as err:
        raise NotFoundException("Transaction not found.") from err

    tx = (
        await db.execute(select(Transaction).where(Transaction.id == tx_uuid, Transaction.user_id == current_user.id))
    ).scalar_one_or_none()
    if tx is None:
        raise NotFoundException("Transaction not found.")

    is_manual = tx.source == TransactionSource.MANUAL
    has_non_category_edit = any(
        val is not None
        for val in (
            req.amount,
            req.transaction_type,
            req.description,
            req.transaction_date,
            req.payment_mode,
            req.merchant,
        )
    )
    if not is_manual and has_non_category_edit:
        raise BadRequestException(
            "Only manual transactions can be edited; statement and SMS transactions can only be re-categorized."
        )

    if is_manual:
        account = await _get_owned_account(db, str(tx.account_id), current_user.id)
        old_signed = tx.amount if tx.transaction_type == TransactionType.CREDIT else -tx.amount

        if req.amount is not None:
            tx.amount = Decimal(str(round(req.amount, 2)))
        if req.transaction_type is not None:
            tx.transaction_type = (
                TransactionType.CREDIT if req.transaction_type == "credit" else TransactionType.DEBIT
            )
        if req.description is not None:
            tx.description = req.description.strip()
            tx.description_cleaned = mask_sensitive_data(req.description)
        if req.transaction_date is not None:
            tx.transaction_date = _validate_tx_date(req.transaction_date)
        if req.payment_mode is not None:
            tx.channel = req.payment_mode
        if req.merchant is not None:
            m_clean = req.merchant.strip()
            tx.merchant = m_clean or None
            tx.normalized_merchant = normalize_merchant_key(m_clean) or None

        new_signed = tx.amount if tx.transaction_type == TransactionType.CREDIT else -tx.amount
        account.reported_balance += new_signed - old_signed

    if req.category is not None:
        tx.category = req.category.strip()

    if req.always_for_merchant:
        target_merchant = tx.merchant or tx.description_cleaned or tx.description
        await _upsert_merchant_rule(db, current_user.id, target_merchant, tx.category)

    db.add(
        AuditTrail(
            user_id=current_user.id,
            actor=AuditActor.USER,
            action="update_transaction",
            resource_type="transaction",
            resource_id=str(tx.id),
            metadata_json={"source": tx.source.value, "category": tx.category, "always_rule": req.always_for_merchant},
        )
    )

    await db.commit()
    await db.refresh(tx)
    bucket_map = await get_user_bucket_map(db, current_user.id)
    return _serialize_tx(tx, bucket_map=bucket_map)


@router.delete("/transactions/{tx_id}")
async def delete_manual_transaction(
    tx_id: str,
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Delete a manual transaction and reverse its balance impact."""
    _enforce_manual_rate_limit(current_user.id)
    try:
        tx_uuid = uuid.UUID(tx_id)
    except ValueError as err:
        raise NotFoundException("Transaction not found.") from err

    tx = (
        await db.execute(select(Transaction).where(Transaction.id == tx_uuid, Transaction.user_id == current_user.id))
    ).scalar_one_or_none()
    if tx is None:
        raise NotFoundException("Transaction not found.")

    if tx.source != TransactionSource.MANUAL:
        raise BadRequestException("Only manual transactions can be deleted.")

    account = await _get_owned_account(db, str(tx.account_id), current_user.id)
    if tx.transaction_type == TransactionType.CREDIT:
        account.reported_balance -= tx.amount
    else:
        account.reported_balance += tx.amount

    await db.delete(tx)
    db.add(
        AuditTrail(
            user_id=current_user.id,
            actor=AuditActor.USER,
            action="delete_manual_transaction",
            resource_type="transaction",
            resource_id=str(tx_uuid),
            metadata_json={"source": "manual"},
        )
    )
    await db.commit()
    return {"deleted": True, "id": str(tx_uuid)}


@router.get("/categories")
async def list_categories(
    include_archived: bool = False,
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """List default and custom user categories with recent-first ordering."""
    custom_stmt = select(UserCategory).where(UserCategory.user_id == current_user.id)
    if not include_archived:
        custom_stmt = custom_stmt.where(UserCategory.is_archived.is_(False))
    custom_rows = (await db.execute(custom_stmt.order_by(UserCategory.name.asc()))).scalars().all()

    items: list[dict[str, Any]] = [
        {"id": None, "name": d["name"], "bucket": d["bucket"], "is_custom": False, "is_archived": False}
        for d in DEFAULT_CATEGORIES
    ]
    by_norm = {d["name"].strip().lower(): i for i, d in enumerate(items)}
    for uc in custom_rows:
        entry = {
            "id": str(uc.id),
            "name": uc.name,
            "bucket": uc.bucket,
            "is_custom": True,
            "is_archived": uc.is_archived,
        }
        if uc.name_normalized in by_norm:
            items[by_norm[uc.name_normalized]] = entry
        else:
            items.append(entry)

    recent_tx_rows = (
        await db.execute(
            select(Transaction.category)
            .where(Transaction.user_id == current_user.id)
            .order_by(Transaction.transaction_date.desc())
            .limit(40)
        )
    ).scalars().all()
    recent: list[str] = []
    seen_recent: set[str] = set()
    for cat_name in recent_tx_rows:
        norm = (cat_name or "").strip().lower()
        if norm and norm not in seen_recent:
            seen_recent.add(norm)
            recent.append(cat_name.strip())

    return {"categories": items, "recent": recent}


@router.post("/categories", status_code=201)
async def create_custom_category(
    req: CreateCategoryRequest,
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Create a custom user category mapped to a bucket (needs/wants/savings/income)."""
    clean_name = " ".join(req.name.strip().split())
    if not clean_name:
        raise BadRequestException("Category name cannot be empty.")
    norm = clean_name.lower()

    if any(d["name"].strip().lower() == norm for d in DEFAULT_CATEGORIES):
        raise ConflictException("A default category with this name already exists.")

    existing = (
        await db.execute(
            select(UserCategory).where(
                UserCategory.user_id == current_user.id,
                UserCategory.name_normalized == norm,
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        if existing.is_archived:
            existing.is_archived = False
            existing.name = clean_name
            existing.bucket = req.bucket
            await db.commit()
            await db.refresh(existing)
            return {
                "id": str(existing.id),
                "name": existing.name,
                "bucket": existing.bucket,
                "is_custom": True,
                "is_archived": existing.is_archived,
            }
        raise ConflictException("Category already exists.")

    uc = UserCategory(
        user_id=current_user.id,
        name=clean_name,
        name_normalized=norm,
        bucket=req.bucket,
    )
    db.add(uc)
    db.add(
        AuditTrail(
            user_id=current_user.id,
            actor=AuditActor.USER,
            action="create_custom_category",
            resource_type="user_category",
            resource_id=norm,
            metadata_json={"bucket": req.bucket},
        )
    )
    await db.commit()
    await db.refresh(uc)
    return {
        "id": str(uc.id),
        "name": uc.name,
        "bucket": uc.bucket,
        "is_custom": True,
        "is_archived": uc.is_archived,
    }


@router.patch("/categories/{category_id}")
async def update_custom_category(
    category_id: str,
    req: UpdateCategoryRequest,
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Rename, re-bucket, or archive a user's custom category."""
    try:
        cat_uuid = uuid.UUID(category_id)
    except ValueError as err:
        raise NotFoundException("Category not found.") from err

    uc = (
        await db.execute(
            select(UserCategory).where(UserCategory.id == cat_uuid, UserCategory.user_id == current_user.id)
        )
    ).scalar_one_or_none()
    if uc is None:
        raise NotFoundException("Category not found.")

    if req.name is not None:
        clean_name = " ".join(req.name.strip().split())
        if not clean_name:
            raise BadRequestException("Category name cannot be empty.")
        norm = clean_name.lower()
        if any(d["name"].strip().lower() == norm for d in DEFAULT_CATEGORIES):
            raise ConflictException("A default category with this name already exists.")
        dup = (
            await db.execute(
                select(UserCategory).where(
                    UserCategory.user_id == current_user.id,
                    UserCategory.name_normalized == norm,
                    UserCategory.id != uc.id,
                )
            )
        ).scalar_one_or_none()
        if dup is not None:
            raise ConflictException("Another category with this name already exists.")
        uc.name = clean_name
        uc.name_normalized = norm

    if req.bucket is not None:
        uc.bucket = req.bucket
    if req.is_archived is not None:
        uc.is_archived = req.is_archived

    db.add(
        AuditTrail(
            user_id=current_user.id,
            actor=AuditActor.USER,
            action="update_custom_category",
            resource_type="user_category",
            resource_id=str(uc.id),
            metadata_json={"bucket": uc.bucket, "is_archived": uc.is_archived},
        )
    )
    await db.commit()
    await db.refresh(uc)
    return {
        "id": str(uc.id),
        "name": uc.name,
        "bucket": uc.bucket,
        "is_custom": True,
        "is_archived": uc.is_archived,
    }


@router.delete("/categories/{category_id}")
async def archive_custom_category(
    category_id: str,
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Archive a custom category (cross-user returns 404)."""
    try:
        cat_uuid = uuid.UUID(category_id)
    except ValueError as err:
        raise NotFoundException("Category not found.") from err

    uc = (
        await db.execute(
            select(UserCategory).where(UserCategory.id == cat_uuid, UserCategory.user_id == current_user.id)
        )
    ).scalar_one_or_none()
    if uc is None:
        raise NotFoundException("Category not found.")

    uc.is_archived = True
    db.add(
        AuditTrail(
            user_id=current_user.id,
            actor=AuditActor.USER,
            action="archive_custom_category",
            resource_type="user_category",
            resource_id=str(uc.id),
            metadata_json={"is_archived": True},
        )
    )
    await db.commit()
    return {"archived": True, "id": str(uc.id)}


@router.get("/merchant-rules")
async def list_merchant_rules(
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    """List the user's deterministic merchant-to-category rules."""
    rows = (
        await db.execute(
            select(MerchantCategoryRule)
            .where(MerchantCategoryRule.user_id == current_user.id)
            .order_by(MerchantCategoryRule.updated_at.desc())
        )
    ).scalars().all()
    return [
        {
            "id": str(r.id),
            "merchant_key": r.merchant_key,
            "merchant_display": r.merchant_display,
            "category": r.category,
            "created_at": r.created_at.isoformat(),
        }
        for r in rows
    ]


@router.delete("/merchant-rules/{rule_id}")
async def delete_merchant_rule(
    rule_id: str,
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Delete a user's merchant-to-category rule (cross-user returns 404)."""
    try:
        rule_uuid = uuid.UUID(rule_id)
    except ValueError as err:
        raise NotFoundException("Merchant rule not found.") from err

    rule = (
        await db.execute(
            select(MerchantCategoryRule).where(
                MerchantCategoryRule.id == rule_uuid, MerchantCategoryRule.user_id == current_user.id
            )
        )
    ).scalar_one_or_none()
    if rule is None:
        raise NotFoundException("Merchant rule not found.")

    await db.delete(rule)
    db.add(
        AuditTrail(
            user_id=current_user.id,
            actor=AuditActor.USER,
            action="delete_merchant_rule",
            resource_type="merchant_category_rule",
            resource_id=str(rule_uuid),
            metadata_json={"deleted": True},
        )
    )
    await db.commit()
    return {"deleted": True, "id": str(rule_uuid)}


@router.get("/cash-flow")
async def get_cash_flow(
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Calculate monthly cash flow (inflow, outflow, net savings, savings rate)."""
    stmt = select(Transaction).where(Transaction.user_id == current_user.id)
    result = await db.execute(stmt)
    tx_models = result.scalars().all()

    tx_dicts = [
        {
            "date": t.transaction_date,
            "amount": float(t.amount),
            "transaction_type": t.transaction_type.value,
            "category": t.category,
        }
        for t in tx_models
    ]
    return compute_monthly_cash_flow(tx_dicts)


@router.get("/insights")
async def get_insights(
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Retrieve personal finance insights: income volatility, balance runway, top spending categories."""
    tx_stmt = select(Transaction).where(Transaction.user_id == current_user.id)
    tx_result = await db.execute(tx_stmt)
    tx_models = tx_result.scalars().all()

    acc_stmt = select(Account).where(Account.user_id == current_user.id)
    acc_result = await db.execute(acc_stmt)
    acc_models = acc_result.scalars().all()

    total_balance = sum(float(a.reported_balance) for a in acc_models)

    tx_dicts = [
        {
            "date": t.transaction_date,
            "amount": float(t.amount),
            "transaction_type": t.transaction_type.value,
            "category": t.category,
        }
        for t in tx_models
    ]
    return compute_financial_insights(tx_dicts, current_balance=total_balance)


class BudgetPlanUpsertRequest(BaseModel):
    month: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}$")
    monthly_income_paise: int = Field(..., gt=0, le=MAX_INCOME_PAISE)
    extra_income_paise: int = Field(default=0, ge=0, le=MAX_INCOME_PAISE)
    income_mode: Literal["fixed", "irregular_avg", "irregular_conservative"] = "fixed"
    irregular_months: int = Field(default=3, ge=1, le=12)
    needs_pct: Decimal = Field(default=Decimal("50.00"), ge=Decimal("0"), le=Decimal("100"))
    wants_pct: Decimal = Field(default=Decimal("30.00"), ge=Decimal("0"), le=Decimal("100"))
    savings_pct: Decimal = Field(default=Decimal("20.00"), ge=Decimal("0"), le=Decimal("100"))
    category_mappings: dict[str, Literal["needs", "wants", "savings"]] | None = None
    expected_version: int | None = Field(default=None, ge=0)


class BudgetPlanItemResponse(BaseModel):
    id: str
    month: str
    version: int
    monthly_income_paise: int
    extra_income_paise: int
    total_income_paise: int
    income_mode: str
    irregular_months: int
    needs_pct: float
    wants_pct: float
    savings_pct: float
    needs_paise: int
    wants_paise: int
    savings_paise: int
    category_mappings: dict[str, str]
    updated_at: str


class BudgetPlanOverviewResponse(BaseModel):
    month: str
    plan: BudgetPlanItemResponse | None
    actuals: dict[str, Any]
    irregular_avg_paise: int
    presets: dict[str, dict[str, float]]
    default_category_mappings: dict[str, str]
    educational_disclaimer: str


def _serialize_budget_plan(plan: BudgetPlan) -> BudgetPlanItemResponse:
    return BudgetPlanItemResponse(
        id=str(plan.id),
        month=plan.month,
        version=plan.version,
        monthly_income_paise=plan.monthly_income_paise,
        extra_income_paise=plan.extra_income_paise,
        total_income_paise=plan.monthly_income_paise + plan.extra_income_paise,
        income_mode=plan.income_mode,
        irregular_months=plan.irregular_months,
        needs_pct=float(plan.needs_pct),
        wants_pct=float(plan.wants_pct),
        savings_pct=float(plan.savings_pct),
        needs_paise=plan.needs_paise,
        wants_paise=plan.wants_paise,
        savings_paise=plan.savings_paise,
        category_mappings={str(k): str(v) for k, v in (plan.category_mappings or {}).items()},
        updated_at=plan.updated_at.isoformat(),
    )


@router.get("/budget", response_model=BudgetPlanOverviewResponse)
async def get_budget_plan(
    month: str | None = None,
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> BudgetPlanOverviewResponse:
    """Get current versioned budget plan for an IST month with deterministic actuals and warnings."""
    target_month = month or get_ist_month()
    stmt = select(BudgetPlan).where(
        BudgetPlan.user_id == current_user.id,
        BudgetPlan.month == target_month,
        BudgetPlan.is_current.is_(True),
    )
    res = await db.execute(stmt)
    plan = res.scalar_one_or_none()

    actuals = await compute_plan_vs_actual(db, current_user.id, target_month, plan)
    irregular_avg = await compute_irregular_avg_paise(db, current_user.id, months=3, as_of_month=target_month)
    presets = {k: {bk: float(bv) for bk, bv in v.items()} for k, v in BUDGET_PRESETS.items()}

    return BudgetPlanOverviewResponse(
        month=target_month,
        plan=_serialize_budget_plan(plan) if plan else None,
        actuals=actuals,
        irregular_avg_paise=irregular_avg,
        presets=presets,
        default_category_mappings=dict(DEFAULT_CATEGORY_MAPPINGS),
        educational_disclaimer="For educational and personal planning only; not investment advice.",
    )


@router.get("/budget/history", response_model=list[BudgetPlanItemResponse])
async def get_budget_plan_history(
    month: str | None = None,
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> list[BudgetPlanItemResponse]:
    """List version history of budget plans for the given IST month."""
    target_month = month or get_ist_month()
    stmt = (
        select(BudgetPlan)
        .where(BudgetPlan.user_id == current_user.id, BudgetPlan.month == target_month)
        .order_by(BudgetPlan.version.desc())
    )
    res = await db.execute(stmt)
    return [_serialize_budget_plan(p) for p in res.scalars().all()]


@router.put("/budget", response_model=BudgetPlanItemResponse)
async def upsert_budget_plan(
    req: BudgetPlanUpsertRequest,
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> BudgetPlanItemResponse:
    """Create or update a monthly budget plan with optimistic concurrency and largest-remainder rounding."""
    target_month = req.month or get_ist_month()
    total_income_paise = req.monthly_income_paise + req.extra_income_paise
    try:
        needs_paise, wants_paise, savings_paise = allocate_budget_paise(
            total_income_paise,
            req.needs_pct,
            req.wants_pct,
            req.savings_pct,
        )
    except ValueError as err:
        raise BadRequestException(str(err)) from err

    stmt = select(BudgetPlan).where(
        BudgetPlan.user_id == current_user.id,
        BudgetPlan.month == target_month,
        BudgetPlan.is_current.is_(True),
    )
    res = await db.execute(stmt)
    current = res.scalar_one_or_none()

    if current is not None:
        if req.expected_version is not None and req.expected_version != current.version:
            raise ConflictException(
                "Budget plan was updated in another tab or session. Please reload and try again."
            )
        current.is_current = False
        next_version = current.version + 1
    else:
        if req.expected_version not in (None, 0):
            raise ConflictException("Budget plan version mismatch. Please reload and try again.")
        next_version = 1

    merged_mappings = dict(DEFAULT_CATEGORY_MAPPINGS)
    if req.category_mappings:
        merged_mappings.update(req.category_mappings)

    new_plan = BudgetPlan(
        user_id=current_user.id,
        month=target_month,
        version=next_version,
        is_current=True,
        monthly_income_paise=req.monthly_income_paise,
        extra_income_paise=req.extra_income_paise,
        income_mode=req.income_mode,
        irregular_months=req.irregular_months,
        needs_pct=req.needs_pct.quantize(Decimal("0.01")),
        wants_pct=req.wants_pct.quantize(Decimal("0.01")),
        savings_pct=req.savings_pct.quantize(Decimal("0.01")),
        needs_paise=needs_paise,
        wants_paise=wants_paise,
        savings_paise=savings_paise,
        category_mappings=merged_mappings,
    )
    db.add(new_plan)
    await db.flush()
    db.add(
        AuditTrail(
            user_id=current_user.id,
            actor=AuditActor.USER,
            action="budget_plan_updated",
            resource_type="budget_plan",
            resource_id=str(new_plan.id),
            metadata_json={"month": target_month, "version": next_version, "income_mode": req.income_mode},
        )
    )
    await db.commit()
    await db.refresh(new_plan)
    return _serialize_budget_plan(new_plan)


class HealthInsuranceFlagRequest(BaseModel):
    has_essential_insurance: bool | None = Field(
        default=None,
        description="Self-reported essential health/term insurance status (true, false, or null if unknown).",
    )


@router.get("/health-score", response_model=HealthScoreResponse)
async def get_health_score_endpoint(
    month: str | None = None,
    formula_version: str | None = None,
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> HealthScoreResponse:
    """Compute deterministic, explainable, versioned Float Health Score and Float Path."""
    res = await compute_health_score(
        db,
        current_user,
        month=month,
        formula_version=formula_version or FORMULA_VERSION,
        record_snapshot=True,
    )
    await db.commit()
    return res


@router.put("/health-score/insurance", response_model=HealthScoreResponse)
async def update_health_insurance_flag(
    req: HealthInsuranceFlagRequest,
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> HealthScoreResponse:
    """Update user-entered essential insurance flag and recompute Float Health Score."""
    prefs = dict(current_user.notification_preferences or {})
    if req.has_essential_insurance is None:
        prefs.pop("has_essential_insurance", None)
    else:
        prefs["has_essential_insurance"] = bool(req.has_essential_insurance)
    current_user.notification_preferences = prefs

    db.add(
        AuditTrail(
            user_id=current_user.id,
            actor=AuditActor.USER,
            action="health_insurance_flag_updated",
            resource_type="health_score",
            resource_id=str(current_user.id),
            metadata_json={"has_essential_insurance": req.has_essential_insurance},
        )
    )
    await db.flush()
    res = await compute_health_score(db, current_user, record_snapshot=True)
    await db.commit()
    return res


class CreateGoalRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    target_amount_paise: int = Field(..., gt=0)
    saved_paise: int = Field(0, ge=0)
    target_date: date
    priority: int = Field(1, ge=1)


class UpdateGoalRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    target_amount_paise: int | None = Field(default=None, gt=0)
    saved_paise: int | None = Field(default=None, ge=0)
    target_date: date | None = None
    priority: int | None = Field(default=None, ge=1)
    expected_version: int | None = None


class UpdateEmergencyFundRequest(BaseModel):
    target_months: int = Field(..., ge=0, le=36)
    saved_paise: int = Field(0, ge=0)
    expected_version: int | None = None


@router.get("/goals", response_model=GoalsOverviewResponse)
async def get_goals_endpoint(
    month: str | None = None,
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> GoalsOverviewResponse:
    return await compute_goals_overview(db, current_user.id, month=month)


@router.post("/goals", response_model=GoalsOverviewResponse, status_code=201)
async def create_goal_endpoint(
    req: CreateGoalRequest,
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> GoalsOverviewResponse:
    existing_goals = int(
        (await db.execute(select(func.count(Goal.id)).where(Goal.user_id == current_user.id))).scalar() or 0
    )
    await enforce_entity_limit(db, current_user.id, "goals", existing_goals)

    goal = Goal(
        user_id=current_user.id,
        name=req.name.strip(),
        target_amount_paise=req.target_amount_paise,
        saved_paise=req.saved_paise,
        target_date=req.target_date,
        priority=req.priority,
        version=1,
    )
    db.add(goal)
    await db.flush()
    db.add(
        AuditTrail(
            user_id=current_user.id,
            actor=AuditActor.USER,
            action="goal_created",
            resource_type="goal",
            resource_id=str(goal.id),
            metadata_json={"priority": goal.priority},
        )
    )
    await db.commit()
    return await compute_goals_overview(db, current_user.id)


@router.put("/goals/{goal_id}", response_model=GoalsOverviewResponse)
async def update_goal_endpoint(
    goal_id: uuid.UUID,
    req: UpdateGoalRequest,
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> GoalsOverviewResponse:
    res = await db.execute(select(Goal).where(Goal.id == goal_id, Goal.user_id == current_user.id))
    goal = res.scalar_one_or_none()
    if goal is None:
        raise NotFoundException("Goal not found.")
    if req.expected_version is not None and req.expected_version != goal.version:
        raise ConflictException("Goal was changed elsewhere. Latest version reloaded.")

    if req.name is not None:
        goal.name = req.name.strip()
    if req.target_amount_paise is not None:
        goal.target_amount_paise = req.target_amount_paise
    if req.saved_paise is not None:
        goal.saved_paise = req.saved_paise
    if req.target_date is not None:
        goal.target_date = req.target_date
    if req.priority is not None:
        goal.priority = req.priority
    goal.version += 1

    db.add(
        AuditTrail(
            user_id=current_user.id,
            actor=AuditActor.USER,
            action="goal_updated",
            resource_type="goal",
            resource_id=str(goal.id),
            metadata_json={"version": goal.version, "priority": goal.priority},
        )
    )
    await db.commit()
    return await compute_goals_overview(db, current_user.id)


@router.delete("/goals/{goal_id}", response_model=GoalsOverviewResponse)
async def delete_goal_endpoint(
    goal_id: uuid.UUID,
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> GoalsOverviewResponse:
    res = await db.execute(select(Goal).where(Goal.id == goal_id, Goal.user_id == current_user.id))
    goal = res.scalar_one_or_none()
    if goal is None:
        raise NotFoundException("Goal not found.")
    await db.delete(goal)
    db.add(
        AuditTrail(
            user_id=current_user.id,
            actor=AuditActor.USER,
            action="goal_deleted",
            resource_type="goal",
            resource_id=str(goal_id),
            metadata_json={},
        )
    )
    await db.commit()
    return await compute_goals_overview(db, current_user.id)


@router.get("/emergency-fund", response_model=EmergencyFundResponse)
async def get_emergency_fund_endpoint(
    month: str | None = None,
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> EmergencyFundResponse:
    return await compute_emergency_fund_overview(db, current_user.id, month=month)


@router.put("/emergency-fund", response_model=EmergencyFundResponse)
async def update_emergency_fund_endpoint(
    req: UpdateEmergencyFundRequest,
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> EmergencyFundResponse:
    res = await db.execute(select(EmergencyFundConfig).where(EmergencyFundConfig.user_id == current_user.id))
    cfg = res.scalar_one_or_none()
    if cfg is not None:
        if req.expected_version is not None and req.expected_version != cfg.version:
            raise ConflictException("Emergency fund config was changed elsewhere. Latest version reloaded.")
        cfg.target_months = req.target_months
        cfg.saved_paise = req.saved_paise
        cfg.version += 1
        cfg_id = cfg.id
        new_ver = cfg.version
    else:
        if req.expected_version not in (None, 0):
            raise ConflictException("Emergency fund config was changed elsewhere. Latest version reloaded.")
        cfg = EmergencyFundConfig(
            user_id=current_user.id,
            target_months=req.target_months,
            saved_paise=req.saved_paise,
            version=1,
        )
        db.add(cfg)
        await db.flush()
        cfg_id = cfg.id
        new_ver = 1

    db.add(
        AuditTrail(
            user_id=current_user.id,
            actor=AuditActor.USER,
            action="emergency_fund_updated",
            resource_type="emergency_fund",
            resource_id=str(cfg_id),
            metadata_json={"target_months": req.target_months, "version": new_ver},
        )
    )
    await db.commit()
    return await compute_emergency_fund_overview(db, current_user.id)


class LeakDecisionRequest(BaseModel):
    decision: Literal["keep", "cancel"]


class CreateNetWorthItemRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    item_type: Literal["asset", "liability"]
    category: str = Field("other", min_length=1, max_length=64)
    amount_paise: int = Field(..., ge=0)
    valued_at: datetime | None = None


class UpdateNetWorthItemRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    category: str | None = Field(default=None, min_length=1, max_length=64)
    amount_paise: int | None = Field(default=None, ge=0)
    valued_at: datetime | None = None
    expected_version: int | None = None


class CreateSnapshotRequest(BaseModel):
    snapshot_date: date | None = None


@router.get("/subscriptions/leaks", response_model=SubscriptionLeaksResponse)
async def get_subscription_leaks_endpoint(
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> SubscriptionLeaksResponse:
    return await compute_subscription_leaks(db, current_user.id)


@router.put("/subscriptions/leaks/{leak_key}", response_model=SubscriptionLeaksResponse)
async def set_subscription_leak_decision(
    leak_key: str,
    req: LeakDecisionRequest,
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> SubscriptionLeaksResponse:
    res = await db.execute(
        select(SubscriptionLeakDecision).where(
            SubscriptionLeakDecision.user_id == current_user.id,
            SubscriptionLeakDecision.leak_key == leak_key,
        )
    )
    existing = res.scalar_one_or_none()
    if existing:
        existing.decision = req.decision
    else:
        db.add(
            SubscriptionLeakDecision(
                user_id=current_user.id,
                leak_key=leak_key,
                decision=req.decision,
            )
        )
    db.add(
        AuditTrail(
            user_id=current_user.id,
            actor=AuditActor.USER,
            action="subscription_leak_decision",
            resource_type="subscription_leak",
            resource_id=leak_key,
            metadata_json={"decision": req.decision},
        )
    )
    await db.commit()
    return await compute_subscription_leaks(db, current_user.id)


@router.get("/net-worth", response_model=NetWorthOverviewResponse)
async def get_net_worth_endpoint(
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> NetWorthOverviewResponse:
    return await compute_net_worth_overview(db, current_user.id)


@router.post("/net-worth/items", response_model=NetWorthOverviewResponse, status_code=201)
async def create_net_worth_item_endpoint(
    req: CreateNetWorthItemRequest,
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> NetWorthOverviewResponse:
    item = NetWorthItem(
        user_id=current_user.id,
        name=req.name.strip(),
        item_type=req.item_type,
        category=req.category.strip(),
        amount_paise=req.amount_paise,
        valued_at=req.valued_at or datetime.now(UTC),
        version=1,
    )
    db.add(item)
    await db.flush()
    db.add(
        AuditTrail(
            user_id=current_user.id,
            actor=AuditActor.USER,
            action="net_worth_item_created",
            resource_type="net_worth_item",
            resource_id=str(item.id),
            metadata_json={"item_type": item.item_type, "category": item.category},
        )
    )
    await db.commit()
    return await compute_net_worth_overview(db, current_user.id)


@router.put("/net-worth/items/{item_id}", response_model=NetWorthOverviewResponse)
async def update_net_worth_item_endpoint(
    item_id: uuid.UUID,
    req: UpdateNetWorthItemRequest,
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> NetWorthOverviewResponse:
    res = await db.execute(
        select(NetWorthItem).where(NetWorthItem.id == item_id, NetWorthItem.user_id == current_user.id)
    )
    item = res.scalar_one_or_none()
    if item is None:
        raise NotFoundException("Net worth item not found.")
    if req.expected_version is not None and req.expected_version != item.version:
        raise ConflictException("Net worth item was changed elsewhere. Latest version reloaded.")

    if req.name is not None:
        item.name = req.name.strip()
    if req.category is not None:
        item.category = req.category.strip()
    if req.amount_paise is not None:
        item.amount_paise = req.amount_paise
        item.valued_at = req.valued_at or datetime.now(UTC)
    elif req.valued_at is not None:
        item.valued_at = req.valued_at
    item.version += 1

    db.add(
        AuditTrail(
            user_id=current_user.id,
            actor=AuditActor.USER,
            action="net_worth_item_updated",
            resource_type="net_worth_item",
            resource_id=str(item.id),
            metadata_json={"version": item.version},
        )
    )
    await db.commit()
    return await compute_net_worth_overview(db, current_user.id)


@router.delete("/net-worth/items/{item_id}", response_model=NetWorthOverviewResponse)
async def delete_net_worth_item_endpoint(
    item_id: uuid.UUID,
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> NetWorthOverviewResponse:
    res = await db.execute(
        select(NetWorthItem).where(NetWorthItem.id == item_id, NetWorthItem.user_id == current_user.id)
    )
    item = res.scalar_one_or_none()
    if item is None:
        raise NotFoundException("Net worth item not found.")
    await db.delete(item)
    db.add(
        AuditTrail(
            user_id=current_user.id,
            actor=AuditActor.USER,
            action="net_worth_item_deleted",
            resource_type="net_worth_item",
            resource_id=str(item_id),
            metadata_json={},
        )
    )
    await db.commit()
    return await compute_net_worth_overview(db, current_user.id)


@router.post("/net-worth/snapshots", response_model=NetWorthOverviewResponse, status_code=201)
async def create_net_worth_snapshot_endpoint(
    req: CreateSnapshotRequest,
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> NetWorthOverviewResponse:
    ov = await compute_net_worth_overview(db, current_user.id)
    snap_date = req.snapshot_date or datetime.now(UTC).date()
    snap = NetWorthSnapshot(
        user_id=current_user.id,
        snapshot_date=snap_date,
        total_assets_paise=ov.total_assets_paise,
        total_liabilities_paise=ov.total_liabilities_paise,
        net_worth_paise=ov.net_worth_paise,
    )
    db.add(snap)
    await db.commit()
    return await compute_net_worth_overview(db, current_user.id)


class SipCalculatorRequest(BaseModel):
    mode: Literal["forward", "reverse"] = "forward"
    monthly_sip_paise: int = Field(0, ge=0, le=10_000_000_00)
    target_amount_paise: int | None = Field(default=None, gt=0, le=1_000_000_000_00)
    lumpsum_paise: int = Field(0, ge=0, le=100_000_000_00)
    years: int = Field(..., ge=1, le=50)
    expected_return_pct: Decimal = Field(Decimal("10"), ge=Decimal("0"), le=Decimal("30"))
    step_up_type: Literal["none", "percent", "amount"] = "none"
    step_up_interval_months: Literal[1, 2, 3, 6, 12] = 12
    step_up_percent: Decimal = Field(Decimal("0"), ge=Decimal("0"), le=Decimal("100"))
    step_up_amount_paise: int = Field(0, ge=0, le=10_000_000_00)
    adjust_for_inflation: bool = True
    inflation_pct: Decimal = Field(Decimal("6"), ge=Decimal("0"), le=Decimal("20"))
    max_income_share_pct: Decimal = Field(Decimal("50"), gt=Decimal("0"), le=Decimal("100"))


class InsuranceGapRequest(BaseModel):
    annual_income_paise: int = Field(..., ge=0, le=100_000_000_00)
    dependants: int = Field(0, ge=0, le=20)
    existing_life_cover_paise: int = Field(0, ge=0, le=1_000_000_000_00)
    existing_health_cover_paise: int = Field(0, ge=0, le=100_000_000_00)
    liabilities_paise: int = Field(0, ge=0, le=100_000_000_00)


class TaxCompareRequest(BaseModel):
    gross_income_paise: int = Field(..., ge=0, le=100_000_000_00)
    is_salaried: bool = True
    deduction_80c_paise: int = Field(0, ge=0, le=15_000_000)
    deduction_80d_paise: int = Field(0, ge=0, le=10_000_000)
    other_deductions_paise: int = Field(0, ge=0, le=50_000_000_00)


@router.post("/calculators/sip", response_model=SipProjectionResponse)
async def sip_calculator_endpoint(
    req: SipCalculatorRequest,
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> SipProjectionResponse:
    if req.mode == "reverse" and (req.target_amount_paise is None or req.target_amount_paise <= 0):
        raise BadRequestException("Target amount must be greater than 0 for reverse SIP mode.")
    budget_res = await db.execute(
        select(BudgetPlan)
        .where(BudgetPlan.user_id == current_user.id, BudgetPlan.is_current.is_(True))
        .order_by(BudgetPlan.updated_at.desc())
        .limit(1)
    )
    budget = budget_res.scalar_one_or_none()
    monthly_income_paise = (budget.monthly_income_paise + budget.extra_income_paise) if budget is not None else None
    return calculate_sip_projection(
        monthly_sip_paise=req.monthly_sip_paise,
        lumpsum_paise=req.lumpsum_paise,
        years=req.years,
        expected_return_pct=req.expected_return_pct,
        adjust_for_inflation=req.adjust_for_inflation,
        inflation_pct=req.inflation_pct,
        mode=req.mode,
        target_amount_paise=req.target_amount_paise,
        step_up_type=req.step_up_type,
        step_up_interval_months=req.step_up_interval_months,
        step_up_percent=req.step_up_percent,
        step_up_amount_paise=req.step_up_amount_paise,
        monthly_income_paise=monthly_income_paise,
        max_income_share_pct=req.max_income_share_pct,
    )


@router.post("/calculators/insurance-gap", response_model=InsuranceGapResponse)
async def insurance_gap_endpoint(
    req: InsuranceGapRequest,
    _current_user: User = Depends(require_consent(ConsentType.TERMS)),
) -> InsuranceGapResponse:
    return calculate_insurance_gap(
        annual_income_paise=req.annual_income_paise,
        dependants=req.dependants,
        existing_life_cover_paise=req.existing_life_cover_paise,
        existing_health_cover_paise=req.existing_health_cover_paise,
        liabilities_paise=req.liabilities_paise,
    )


@router.post("/calculators/tax-compare", response_model=TaxComparisonResponse)
async def tax_compare_endpoint(
    req: TaxCompareRequest,
    _current_user: User = Depends(require_consent(ConsentType.TERMS)),
) -> TaxComparisonResponse:
    return compare_tax_regimes(
        gross_income_paise=req.gross_income_paise,
        is_salaried=req.is_salaried,
        deduction_80c_paise=req.deduction_80c_paise,
        deduction_80d_paise=req.deduction_80d_paise,
        other_deductions_paise=req.other_deductions_paise,
    )


class SaveSipScenarioRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=128)
    params: SipCalculatorRequest


class SavedSipScenarioResponse(BaseModel):
    id: str
    name: str
    params: dict[str, Any]
    projected_corpus_paise: int
    created_at: str


@router.get("/calculators/sip/scenarios", response_model=list[SavedSipScenarioResponse])
async def list_sip_scenarios_endpoint(
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> list[SavedSipScenarioResponse]:
    rows = (
        await db.execute(
            select(SavedSipScenario)
            .where(SavedSipScenario.user_id == current_user.id)
            .order_by(SavedSipScenario.created_at.desc())
        )
    ).scalars().all()
    return [
        SavedSipScenarioResponse(
            id=str(r.id),
            name=r.name,
            params=r.params_json,
            projected_corpus_paise=r.projected_corpus_paise,
            created_at=r.created_at.isoformat(),
        )
        for r in rows
    ]


@router.post("/calculators/sip/scenarios", response_model=SavedSipScenarioResponse, status_code=201)
async def save_sip_scenario_endpoint(
    req: SaveSipScenarioRequest,
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> SavedSipScenarioResponse:
    existing_count = int(
        (
            await db.execute(
                select(func.count(SavedSipScenario.id)).where(SavedSipScenario.user_id == current_user.id)
            )
        ).scalar()
        or 0
    )
    await enforce_entity_limit(db, current_user.id, "saved_sip_scenarios", existing_count)

    proj = calculate_sip_projection(
        monthly_sip_paise=req.params.monthly_sip_paise,
        lumpsum_paise=req.params.lumpsum_paise,
        years=req.params.years,
        expected_return_pct=req.params.expected_return_pct,
        adjust_for_inflation=req.params.adjust_for_inflation,
        inflation_pct=req.params.inflation_pct,
        mode=req.params.mode,
        target_amount_paise=req.params.target_amount_paise,
        step_up_type=req.params.step_up_type,
        step_up_interval_months=req.params.step_up_interval_months,
        step_up_percent=req.params.step_up_percent,
        step_up_amount_paise=req.params.step_up_amount_paise,
    )
    row = SavedSipScenario(
        user_id=current_user.id,
        name=req.name.strip(),
        params_json=req.params.model_dump(mode="json"),
        projected_corpus_paise=int(proj.total_invested_paise + proj.estimated_returns_paise),
    )
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return SavedSipScenarioResponse(
        id=str(row.id),
        name=row.name,
        params=row.params_json,
        projected_corpus_paise=row.projected_corpus_paise,
        created_at=row.created_at.isoformat(),
    )


@router.delete("/calculators/sip/scenarios/{scenario_id}", status_code=204)
async def delete_sip_scenario_endpoint(
    scenario_id: uuid.UUID,
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> None:
    row = (
        await db.execute(
            select(SavedSipScenario).where(
                SavedSipScenario.id == scenario_id,
                SavedSipScenario.user_id == current_user.id,
            )
        )
    ).scalar_one_or_none()
    if row is None:
        raise NotFoundException("Saved SIP scenario not found")
    await db.delete(row)
    await db.commit()


@router.get("/reports/pdf")
async def export_plan_pdf_report(
    current_user: User = Depends(require_consent(ConsentType.TERMS)),
    db: AsyncSession = Depends(get_db),
) -> Response:
    await require_premium_feature(db, current_user.id, "pdf_reports")
    pdf_bytes = (
        b"%PDF-1.4\n1 0 obj<< /Type /Catalog /Pages 2 0 R >>endobj\n"
        b"2 0 obj<< /Type /Pages /Kids [3 0 R] /Count 1 >>endobj\n"
        b"3 0 obj<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>endobj\n"
        b"xref\n0 4\n0000000000 65535 f \ntrailer<< /Size 4 /Root 1 0 R >>\nstartxref\n180\n%%EOF\n"
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="float-financial-report.pdf"'},
    )
