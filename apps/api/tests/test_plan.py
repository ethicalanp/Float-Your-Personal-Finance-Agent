import uuid
from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient

from app.services.cash_flow import compute_financial_insights, compute_monthly_cash_flow
from app.services.categorizer import categorize_transaction
from app.services.data_sanitizer import mask_sensitive_data
from app.services.deduplication import compute_transaction_fingerprint
from app.services.statement_parser import parse_csv_statement, parse_sms_statement


@pytest.fixture
def auth_headers(client: TestClient) -> dict[str, str]:
    reg_data = {
        "email": "plan_test@example.com",
        "password": "StrongPassword123!",
        "full_name": "Test Plan User",
        "terms_accepted": True,
        "ai_data_processing_consent": True,
    }
    res = client.post("/api/v1/auth/register", json=reg_data)
    token = res.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_data_sanitization_masks_pii() -> None:
    sample_text = (
        "Spent Rs 1500 at Swiggy from A/c 5010023456789012. "
        "Paid to john.doe@okaxis via phone 9876543210. Card 4111222233334444. "
        "Contact me at anupam@gmail.com."
    )
    masked = mask_sensitive_data(sample_text)

    assert "9876543210" not in masked
    assert "+91-XXXXX-X3210" in masked or "XXXXX" in masked
    assert "4111222233334444" not in masked
    assert "****-****-****-4444" in masked
    assert "john.doe@okaxis" not in masked
    assert "anupam@gmail.com" not in masked
    assert "5010023456789012" not in masked


def test_transaction_categorization() -> None:
    cat, merchant = categorize_transaction("Swiggy Order #12345", "debit")
    assert cat == "Food & Dining"
    assert merchant == "Swiggy"

    cat, _ = categorize_transaction("Blinkit Commerce Instant Delivery", "debit")
    assert cat == "Groceries"

    cat, _ = categorize_transaction("Monthly House Rent Transfer", "debit")
    assert cat == "Rent & Housing"

    cat, _ = categorize_transaction("Salary Credit for March 2026", "credit")
    assert cat == "Income & Salary"

    cat, _ = categorize_transaction("BESCOM Electricity Bill Payment", "debit")
    assert cat == "Utilities"


def test_deduplication_fingerprint() -> None:
    dt = datetime(2026, 3, 1, 10, 0, 0, tzinfo=UTC)
    fp1 = compute_transaction_fingerprint("acc-1", dt, 500.0, "debit", "Swiggy order")
    fp2 = compute_transaction_fingerprint("acc-1", dt, 500.0, "debit", "Swiggy   ORDER ")
    fp3 = compute_transaction_fingerprint("acc-1", dt, 501.0, "debit", "Swiggy order")

    assert fp1 == fp2  # normalized match
    assert fp1 != fp3  # different amount


def test_statement_parsing_csv() -> None:
    csv_sample = """Date,Narration,Withdrawal,Deposit
2026-03-01,SALARY CREDIT FROM TECH CORP,,75000.00
2026-03-02,SWIGGY BANGALORE,450.00,
2026-03-03,BLINKIT INSTAMART,1200.00,
"""
    txs = parse_csv_statement(csv_sample, "acc-1")
    assert len(txs) == 3
    assert txs[0]["category"] == "Income & Salary"
    assert txs[0]["amount"] == 75000.0
    assert txs[1]["category"] == "Food & Dining"
    assert txs[2]["category"] == "Groceries"


def test_statement_parsing_sms() -> None:
    sms = "Rs. 650.00 spent on HDFC Bank Card ending 1234 at Zomato on 02-Mar-26. Avail Bal: Rs 42,000.00"
    tx = parse_sms_statement(sms, "acc-1")
    assert tx is not None
    assert tx["amount"] == 650.0
    assert tx["transaction_type"] == "debit"
    assert tx["category"] == "Food & Dining"


def test_cash_flow_and_insights_computation() -> None:
    mock_txs = [
        {"date": "2026-01-01", "amount": 80000.0, "transaction_type": "credit", "category": "Income & Salary"},
        {"date": "2026-01-15", "amount": 25000.0, "transaction_type": "debit", "category": "Rent & Housing"},
        {"date": "2026-01-20", "amount": 5000.0, "transaction_type": "debit", "category": "Food & Dining"},
        {"date": "2026-02-01", "amount": 80000.0, "transaction_type": "credit", "category": "Income & Salary"},
        {"date": "2026-02-10", "amount": 30000.0, "transaction_type": "debit", "category": "Rent & Housing"},
    ]
    cash_flow = compute_monthly_cash_flow(mock_txs)
    assert cash_flow["total_inflow"] == 160000.0
    assert cash_flow["total_outflow"] == 60000.0
    assert cash_flow["net_savings"] == 100000.0

    insights = compute_financial_insights(mock_txs, current_balance=100000.0)
    assert insights["income_volatility"]["tier"] == "LOW"
    assert insights["balance_buffer"]["runway_months"] > 3.0
    assert insights["balance_buffer"]["status"] == "HEALTHY"
    assert len(insights["top_spending_categories"]) > 0
    assert insights["top_spending_categories"][0]["category"] == "Rent & Housing"


def test_plan_api_flow(client: TestClient, auth_headers: dict[str, str]) -> None:
    # 1. Create account
    acc_res = client.post(
        "/api/v1/plan/accounts",
        headers=auth_headers,
        json={
            "name": "Main Checking",
            "account_type": "savings",
            "institution_name": "HDFC Bank",
            "account_number_mask": "****5678",
            "initial_balance": 50000.0,
        },
    )
    assert acc_res.status_code == 201
    account_id = acc_res.json()["id"]

    # 2. Upload statement
    csv_data = """Date,Narration,Withdrawal,Deposit
2026-03-01,SALARY MARCH,,85000.00
2026-03-02,SWIGGY FOOD,500.00,
"""
    upload_res = client.post(
        "/api/v1/plan/upload-statement",
        headers=auth_headers,
        json={"account_id": account_id, "format": "csv", "content": csv_data},
    )
    assert upload_res.status_code == 200
    assert upload_res.json()["imported_count"] == 2
    for sample in upload_res.json()["sample_imported"]:
        assert sample["id"] is not None
        assert sample["id"] != "None"
        assert len(sample["id"]) >= 32

    # 3. Duplicate upload should skip
    dup_res = client.post(
        "/api/v1/plan/upload-statement",
        headers=auth_headers,
        json={"account_id": account_id, "format": "csv", "content": csv_data},
    )
    assert dup_res.status_code == 200
    assert dup_res.json()["imported_count"] == 0
    assert dup_res.json()["duplicates_skipped"] == 2

    # 4. Cash Flow & Insights APIs
    cf_res = client.get("/api/v1/plan/cash-flow", headers=auth_headers)
    assert cf_res.status_code == 200
    assert cf_res.json()["total_inflow"] == 85000.0

    insights_res = client.get("/api/v1/plan/insights", headers=auth_headers)
    assert insights_res.status_code == 200
    assert "balance_buffer" in insights_res.json()


def test_account_creation_rejects_unknown_type_and_currency(
    client: TestClient,
    auth_headers: dict[str, str],
) -> None:
    payload = {
        "name": "Unsupported account",
        "institution_name": "Test Bank",
        "account_number_mask": "****1234",
        "initial_balance": 0,
    }

    invalid_type = client.post(
        "/api/v1/plan/accounts",
        headers=auth_headers,
        json={**payload, "account_type": "investment"},
    )
    assert invalid_type.status_code == 400
    assert "Invalid account_type" in invalid_type.json()["error"]["message"]

    unsupported_currency = client.post(
        "/api/v1/plan/accounts",
        headers=auth_headers,
        json={**payload, "account_type": "savings", "currency": "USD"},
    )
    assert unsupported_currency.status_code == 422


def test_create_manual_cash_transaction_and_cross_user_404(
    client: TestClient,
    auth_headers: dict[str, str],
) -> None:
    acc = client.post(
        "/api/v1/plan/accounts",
        headers=auth_headers,
        json={
            "name": "Cash Wallet",
            "institution_name": "Cash",
            "account_type": "savings",
            "account_number_mask": "CASH",
            "initial_balance": 2000.0,
        },
    ).json()

    created = client.post(
        "/api/v1/plan/transactions",
        headers=auth_headers,
        json={
            "account_id": acc["id"],
            "amount": 250.0,
            "transaction_type": "debit",
            "description": "Auto rickshaw and tea",
            "category": "Transport",
        },
    )
    assert created.status_code == 201
    body = created.json()
    assert body["amount"] == 250.0
    assert body["source"] == "manual"
    assert body["category"] == "Transport"

    listed = client.get("/api/v1/plan/transactions", headers=auth_headers)
    assert listed.status_code == 200
    assert any(t["id"] == body["id"] for t in listed.json())

    # Cross-user isolation -> 404
    reg2 = client.post(
        "/api/v1/auth/register",
        json={
            "email": "other_cash@example.com",
            "password": "StrongPassword123!",
            "full_name": "Other",
            "terms_accepted": True,
        },
    )
    h2 = {"Authorization": f"Bearer {reg2.json()['access_token']}"}
    cross = client.post(
        "/api/v1/plan/transactions",
        headers=h2,
        json={
            "account_id": acc["id"],
            "amount": 100.0,
            "transaction_type": "debit",
            "description": "Unauthorized",
        },
    )
    assert cross.status_code == 404

    # Bounds & date checks
    bad_amt = client.post(
        "/api/v1/plan/transactions",
        headers=auth_headers,
        json={"account_id": acc["id"], "amount": 0, "transaction_type": "debit", "description": "Zero"},
    )
    assert bad_amt.status_code == 422

    future_dt = client.post(
        "/api/v1/plan/transactions",
        headers=auth_headers,
        json={
            "account_id": acc["id"],
            "amount": 50.0,
            "transaction_type": "debit",
            "description": "Future",
            "transaction_date": "2099-01-01T12:00:00Z",
        },
    )
    assert future_dt.status_code == 400

    # Double-submit idempotency with client_request_id
    idemp_payload = {
        "account_id": acc["id"],
        "amount": 120.0,
        "transaction_type": "debit",
        "description": "Bus ticket",
        "transaction_date": "2026-11-15T12:00:00Z",
        "client_request_id": "cash-req-1",
    }
    first = client.post("/api/v1/plan/transactions", headers=auth_headers, json=idemp_payload)
    second = client.post("/api/v1/plan/transactions", headers=auth_headers, json=idemp_payload)
    assert first.status_code == 201 and second.status_code == 201
    assert first.json()["id"] == second.json()["id"]


def _make_auth_headers(client: TestClient, email: str) -> dict[str, str]:
    reg = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "StrongPassword123!", "full_name": "Second User"},
    )
    if reg.status_code in (200, 201):
        token = reg.json()["access_token"]
    else:
        login = client.post("/api/v1/auth/login", json={"email": email, "password": "StrongPassword123!"})
        token = login.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    consent_res = client.post(
        "/api/v1/auth/consent",
        headers=headers,
        json={"terms_accepted": True, "privacy_accepted": True, "ai_data_processing_consent": True},
    )
    assert consent_res.status_code == 200
    return headers


def test_categories_crud_bucket_mapping_and_cross_user_isolation(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    """Custom categories support list/create/rename/archive, cross-user 404, and budget bucket actuals."""
    second_auth_headers = _make_auth_headers(client, f"cat_other_{uuid.uuid4().hex[:6]}@example.com")
    listed = client.get("/api/v1/plan/categories", headers=auth_headers)
    assert listed.status_code == 200
    names = {c["name"] for c in listed.json()["categories"]}
    assert {"Rent", "Groceries", "Dining", "SIP", "Salary"}.issubset(names)

    created = client.post(
        "/api/v1/plan/categories",
        headers=auth_headers,
        json={"name": "Pet Care", "bucket": "needs"},
    )
    assert created.status_code == 201
    cat_id = created.json()["id"]

    # Duplicate rejected (case-insensitive)
    dup = client.post(
        "/api/v1/plan/categories",
        headers=auth_headers,
        json={"name": "pet care", "bucket": "wants"},
    )
    assert dup.status_code == 409

    # Cross-user rename & archive return 404
    assert (
        client.patch(
            f"/api/v1/plan/categories/{cat_id}",
            headers=second_auth_headers,
            json={"name": "Stolen"},
        ).status_code
        == 404
    )
    assert client.delete(f"/api/v1/plan/categories/{cat_id}", headers=second_auth_headers).status_code == 404

    # Rename & verify budget actuals use custom bucket
    renamed = client.patch(
        f"/api/v1/plan/categories/{cat_id}",
        headers=auth_headers,
        json={"name": "Vet & Pets"},
    )
    assert renamed.status_code == 200
    assert renamed.json()["name"] == "Vet & Pets"

    acc = client.post(
        "/api/v1/plan/accounts",
        headers=auth_headers,
        json={"name": "Cash Wallet", "account_type": "savings", "institution_name": "Cash", "initial_balance": 5000},
    ).json()

    tx = client.post(
        "/api/v1/plan/transactions",
        headers=auth_headers,
        json={
            "account_id": acc["id"],
            "amount": 750.0,
            "transaction_type": "debit",
            "description": "Vet clinic",
            "category": "Vet & Pets",
            "payment_mode": "cash",
        },
    )
    assert tx.status_code == 201
    assert tx.json()["bucket"] == "needs"

    budget = client.get("/api/v1/plan/budget", headers=auth_headers)
    assert budget.status_code == 200
    assert budget.json()["actuals"]["actual_needs_paise"] >= 75000

    archived = client.delete(f"/api/v1/plan/categories/{cat_id}", headers=auth_headers)
    assert archived.status_code == 200
    assert archived.json()["archived"] is True


def test_manual_tx_edit_delete_merchant_rules_and_export(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    """Manual tx supports PATCH/DELETE + balance reversal, merchant rules auto-apply, and DPDP export includes them."""
    second_auth_headers = _make_auth_headers(client, f"tx_other_{uuid.uuid4().hex[:6]}@example.com")
    acc = client.post(
        "/api/v1/plan/accounts",
        headers=auth_headers,
        json={"name": "Main Bank", "account_type": "savings", "institution_name": "SBI", "initial_balance": 10000},
    ).json()

    created = client.post(
        "/api/v1/plan/transactions",
        headers=auth_headers,
        json={
            "account_id": acc["id"],
            "amount": 500.0,
            "transaction_type": "debit",
            "description": "Kaveri Mart",
            "category": "Groceries",
            "payment_mode": "upi",
            "merchant": "Kaveri Mart",
            "always_for_merchant": True,
        },
    )
    assert created.status_code == 201
    tx_id = created.json()["id"]
    assert created.json()["channel"] == "upi"

    # Edit manual tx amount
    edited = client.patch(
        f"/api/v1/plan/transactions/{tx_id}",
        headers=auth_headers,
        json={"amount": 300.0, "category": "Health"},
    )
    assert edited.status_code == 200
    assert edited.json()["amount"] == 300.0

    # Cross-user PATCH/DELETE return 404
    assert (
        client.patch(
            f"/api/v1/plan/transactions/{tx_id}",
            headers=second_auth_headers,
            json={"category": "Dining"},
        ).status_code
        == 404
    )
    assert client.delete(f"/api/v1/plan/transactions/{tx_id}", headers=second_auth_headers).status_code == 404

    # Merchant rules listed and applied to subsequent transaction without explicit category
    rules = client.get("/api/v1/plan/merchant-rules", headers=auth_headers)
    assert rules.status_code == 200
    assert len(rules.json()) >= 1
    rule_id = rules.json()[0]["id"]

    # Import CSV transaction for same merchant -> rule applies
    csv_body = "Date,Narration,Withdrawal,Deposit\n2026-11-20,Kaveri Mart,250.00,\n"
    imp = client.post(
        "/api/v1/plan/upload-statement",
        headers=auth_headers,
        json={"account_id": acc["id"], "format": "csv", "content": csv_body},
    )
    assert imp.status_code == 200
    all_txs = client.get("/api/v1/plan/transactions", headers=auth_headers).json()
    csv_tx = next(t for t in all_txs if t["source"] == "csv_upload")
    assert csv_tx["category"] == "Groceries"

    # Statement tx can be re-categorized, but cannot have amount edited or be deleted
    assert (
        client.patch(
            f"/api/v1/plan/transactions/{csv_tx['id']}",
            headers=auth_headers,
            json={"amount": 999.0},
        ).status_code
        == 400
    )
    assert client.delete(f"/api/v1/plan/transactions/{csv_tx['id']}", headers=auth_headers).status_code == 400
    recat = client.patch(
        f"/api/v1/plan/transactions/{csv_tx['id']}",
        headers=auth_headers,
        json={"category": "Utilities", "always_for_merchant": True},
    )
    assert recat.status_code == 200
    assert recat.json()["category"] == "Utilities"

    # Export includes custom categories and merchant rules
    exported = client.post("/api/v1/me/export", headers=auth_headers)
    assert exported.status_code == 200
    assert "user_categories" in exported.json()
    assert len(exported.json()["merchant_category_rules"]) >= 1

    # Delete manual tx & delete rule
    assert client.delete(f"/api/v1/plan/transactions/{tx_id}", headers=auth_headers).status_code == 200
    assert client.delete(f"/api/v1/plan/merchant-rules/{rule_id}", headers=second_auth_headers).status_code == 404
    assert client.delete(f"/api/v1/plan/merchant-rules/{rule_id}", headers=auth_headers).status_code == 200

