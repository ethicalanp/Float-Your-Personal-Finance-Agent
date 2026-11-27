import uuid
from decimal import Decimal

from fastapi.testclient import TestClient

from app.services.borrow_emi_service import calculate_emi_paise, compute_emi_affordability


def _register_and_consent(client: TestClient, prefix: str) -> dict[str, str]:
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    res = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "StrongPassword123!", "full_name": "Borrow EMI User"},
    )
    assert res.status_code == 201
    headers = {"Authorization": f"Bearer {res.json()['access_token']}"}
    c_res = client.post(
        "/api/v1/auth/consent",
        headers=headers,
        json={"terms_accepted": True, "privacy_accepted": True, "ai_data_processing_consent": True},
    )
    assert c_res.status_code == 200
    return headers


def test_emi_math_zero_rate_and_bands() -> None:
    # Zero interest -> exact principal / tenure
    assert calculate_emi_paise(12_000_000, Decimal("0"), 12) == 1_000_000

    # ₹5,00,000 at 12% p.a. for 12 months -> EMI = ₹44,424.39 -> 4442439 paise
    emi = calculate_emi_paise(50_000_000, Decimal("12"), 12)
    assert emi == 4_442_439

    # Bands: <=30% comfortable, 30-45% stretched, >45% high_burden
    comf = compute_emi_affordability(10_000_000, Decimal("0"), 10, monthly_income_paise=5_000_000)
    assert comf.emi_to_income_pct == Decimal("20.00")
    assert comf.affordability_band == "comfortable"

    strch = compute_emi_affordability(20_000_000, Decimal("0"), 10, monthly_income_paise=5_000_000)
    assert strch.emi_to_income_pct == Decimal("40.00")
    assert strch.affordability_band == "stretched"

    high = compute_emi_affordability(30_000_000, Decimal("0"), 10, monthly_income_paise=5_000_000)
    assert high.emi_to_income_pct == Decimal("60.00")
    assert high.affordability_band == "high_burden"
    assert "not a credit score" in high.disclaimer.lower()


def test_emi_affordability_validation_and_recurring_inclusion(client: TestClient) -> None:
    headers = _register_and_consent(client, "emiapi")

    # Add a recurring EMI of ₹10,000/month
    rec = client.post(
        "/api/v1/recurring/commitments",
        headers=headers,
        json={
            "name": "Car Loan EMI",
            "category": "EMI",
            "expected_amount": 10000,
            "frequency": "monthly",
            "due_rule_day": 5,
            "merchant": "HDFC Loan",
            "merchant_keywords": ["hdfc loan"],
            "start_date": "2026-10-01",
        },
    )
    assert rec.status_code == 201

    # Zero / negative income -> 422; tenure bounds -> 422
    assert (
        client.post(
            "/api/v1/borrow/emi-affordability",
            headers=headers,
            json={
                "principal_paise": 10_000_000,
                "annual_rate_pct": 10,
                "tenure_months": 12,
                "monthly_income_paise": 0,
            },
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/v1/borrow/emi-affordability",
            headers=headers,
            json={
                "principal_paise": 10_000_000,
                "annual_rate_pct": 10,
                "tenure_months": 361,
                "monthly_income_paise": 5_000_000,
            },
        ).status_code
        == 422
    )

    # Valid check includes recurring ₹10,000 EMI + new ₹10,000 EMI = ₹20,000 on ₹50,000 income (40% stretched)
    ok = client.post(
        "/api/v1/borrow/emi-affordability",
        headers=headers,
        json={
            "principal_paise": 12_000_000,
            "annual_rate_pct": 0,
            "tenure_months": 12,
            "monthly_income_paise": 5_000_000,
            "include_recurring_emis": True,
        },
    )
    assert ok.status_code == 200
    body = ok.json()
    assert body["recurring_emi_paise"] == 1_000_000
    assert body["new_emi_paise"] == 1_000_000
    assert body["total_monthly_emi_paise"] == 2_000_000
    assert body["affordability_band"] == "stretched"


def test_improvement_plan_and_assistant_tool_evals(client: TestClient) -> None:
    headers = _register_and_consent(client, "impplan")

    # Works cleanly even before any assessment
    imp = client.post(
        "/api/v1/borrow/improvement-plan",
        headers=headers,
        json={"what_if_emi_reduction_paise": 500_000, "what_if_extra_monthly_savings_paise": 500_000},
    )
    assert imp.status_code == 200
    imp_json = imp.json()
    assert imp_json["has_assessment"] is False
    assert len(imp_json["steps"]) >= 1
    assert "educational" in imp_json["disclaimer"].lower()

    # Assistant tool eval cases for get_emi_affordability and get_improvement_plan
    c1 = client.post(
        "/api/v1/assistant/chat",
        headers=headers,
        json={"question": "Check my EMI affordability for a loan tenure"},
    )
    assert c1.status_code == 200

    c2 = client.post(
        "/api/v1/assistant/chat",
        headers=headers,
        json={"question": "How can I improve my borrow readiness with a what-if plan?"},
    )
    assert c2.status_code == 200
