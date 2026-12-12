from fastapi.testclient import TestClient


def test_validation_error_strips_raw_user_input(client: TestClient) -> None:
    secret_payload = {"email": "not-an-email", "password": "SuperSecretPassword123!"}
    resp = client.post("/api/v1/auth/login", json=secret_payload)
    assert resp.status_code == 422
    body = resp.json()
    assert body["error"]["code"] == "VALIDATION_ERROR"
    assert "SuperSecretPassword123!" not in resp.text
    for err in body["error"]["details"]:
        assert "input" not in err


def test_request_id_header_is_validated_and_bounded(client: TestClient) -> None:
    valid_id = "req_abc-123"
    ok_resp = client.get("/api/v1/health", headers={"X-Request-ID": valid_id})
    assert ok_resp.status_code == 200
    assert ok_resp.headers["X-Request-ID"] == valid_id

    bad_id = "bad\r\nid " + ("x" * 100)
    sanitized_resp = client.get("/api/v1/health", headers={"X-Request-ID": bad_id})
    assert sanitized_resp.status_code == 200
    assert sanitized_resp.headers["X-Request-ID"] != bad_id
    assert len(sanitized_resp.headers["X-Request-ID"]) <= 64
