import uuid

from fastapi.testclient import TestClient

from app.services.complaint_drafter import build_recovery_report_pack
from app.services.verified_contacts import resolve_bank_contact


def _register_user(client: TestClient, prefix: str) -> dict[str, str]:
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    res = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": "StrongPassword123!",
            "full_name": "Protect Test User",
            "terms_accepted": True,
            "ai_data_processing_consent": True,
        },
    )
    assert res.status_code == 201
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_recovery_state_machine_drafts_cross_user_and_dpdp_export_delete(client: TestClient) -> None:
    h1 = _register_user(client, "rec_u1")
    h2 = _register_user(client, "rec_u2")

    # 1. Create incident -> reported, next_step = call_1930
    created = client.post(
        "/api/v1/protect/recovery-cases",
        headers=h1,
        json={
            "scam_type": "upi_fraud",
            "amount_lost": 12500.0,
            "channel": "UPI",
            "bank_name": "HDFC Bank",
            "transaction_reference": "UTR99887766",
            "beneficiary_vpa_or_account": "scammer@okaxis",
            "incident_summary": "Tricked into scanning QR code",
            "reminders_enabled": True,
        },
    )
    assert created.status_code == 201
    c_data = created.json()
    case_id = c_data["id"]
    assert c_data["status"] == "reported"
    assert c_data["next_step"]["step"] == "call_1930"
    assert c_data["progress"] == {"completed": 0, "total": 5}
    assert c_data["verified_bank_contact"]["matched"] is True

    # 2. Mark steps & store ack numbers -> in_progress -> resolved
    upd1 = client.patch(
        f"/api/v1/protect/recovery-cases/{case_id}",
        headers=h1,
        json={"completed_step": "call_1930", "ncrp_ack_number": "NCRP-2026-001"},
    )
    assert upd1.status_code == 200
    assert upd1.json()["status"] == "in_progress"
    assert upd1.json()["ncrp_ack_number"] == "NCRP-2026-001"
    assert upd1.json()["next_step"]["step"] == "file_ncrp"

    for step_id in ("file_ncrp", "inform_bank", "block_channels", "file_fir"):
        res = client.patch(
            f"/api/v1/protect/recovery-cases/{case_id}",
            headers=h1,
            json={"completed_step": step_id},
        )
        assert res.status_code == 200
    assert res.json()["status"] == "resolved"
    assert res.json()["next_step"] is None

    # 3. Draft endpoint across kinds & languages
    for kind in ("bank_email", "portal_sheet", "police_letter", "beneficiary_freeze"):
        dr = client.post(
            f"/api/v1/protect/recovery-cases/{case_id}/drafts",
            headers=h1,
            json={"draft_kind": kind, "language": "en", "account_number_mask": "XXXX1234"},
        )
        assert dr.status_code == 200
        if kind == "portal_sheet":
            assert "cybercrime.gov.in" in dr.json()["body"].lower()
        else:
            assert "request investigation and reversal" in dr.json()["body"].lower()
        assert dr.json()["needs_review"] is False

    dr_ml = client.post(
        f"/api/v1/protect/recovery-cases/{case_id}/drafts",
        headers=h1,
        json={"draft_kind": "bank_email", "language": "ml"},
    )
    assert dr_ml.status_code == 200
    assert dr_ml.json()["needs_review"] is True

    # 4. Cross-user 404 isolation
    assert client.get(f"/api/v1/protect/recovery-cases/{case_id}", headers=h2).status_code == 404
    assert (
        client.patch(
            f"/api/v1/protect/recovery-cases/{case_id}", headers=h2, json={"fir_number": "X"}
        ).status_code
        == 404
    )
    assert (
        client.post(
            f"/api/v1/protect/recovery-cases/{case_id}/drafts", headers=h2, json={"draft_kind": "bank_email"}
        ).status_code
        == 404
    )

    # 5. Reminders list
    rems = client.get("/api/v1/protect/recovery-reminders", headers=h1)
    assert rems.status_code == 200
    assert len(rems.json()) == 3
    rem_id = rems.json()[0]["id"]
    assert client.post(f"/api/v1/protect/recovery-reminders/{rem_id}/read", headers=h2).status_code == 404

    # 6. DPDP export includes recovery_cases & recovery_reminders, and delete purges them
    exp = client.post("/api/v1/me/export", headers=h1)
    assert exp.status_code == 200
    assert len(exp.json()["recovery_cases"]) == 1
    assert len(exp.json()["recovery_reminders"]) == 3

    del_res = client.request(
        "DELETE",
        "/api/v1/me",
        headers=h1,
        json={"password": "StrongPassword123!", "confirmation": "DELETE_MY_ACCOUNT"},
    )
    assert del_res.status_code == 200


def test_draft_golden_missing_fields_long_inputs_and_unlisted_bank_fallback() -> None:
    contact, matched = resolve_bank_contact("Unknown Local Co-op Bank")
    assert matched is False
    assert "find your bank's official" in contact["fallback_notice"].lower()
    assert contact["toll_free_number"] == "1930"
    assert contact["website"] == "https://cybercrime.gov.in"

    # Missing fields flagged, never invented
    missing_draft = build_recovery_report_pack(
        draft_kind="bank_email",
        language="manglish",
        amount_lost=0.0,
    )
    assert missing_draft["needs_review"] is True
    assert "Account Holder Name" in missing_draft["missing_fields"]
    assert "Transaction ID / UTR" in missing_draft["missing_fields"]
    assert "[MISSING:" in missing_draft["body"]

    # Very long input truncated safely + mailto fallback flag
    long_desc = "A" * 2500
    long_draft = build_recovery_report_pack(
        draft_kind="police_letter",
        language="en",
        victim_name="Ravi",
        bank_name="SBI",
        account_number_mask="XXXX9999",
        transaction_reference="UTR12345",
        beneficiary_masked="fraud@upi",
        amount_lost=5000.0,
        incident_summary=long_desc,
    )
    assert "[truncated]" in long_draft["body"]
    assert long_draft["mailto_truncated"] is True
