import inspect
import uuid

from fastapi.testclient import TestClient

from app.services import upi_link_checker
from app.services.upi_link_checker import MAX_INPUT_LENGTH, analyze_upi_or_link


def _register_and_consent(client: TestClient, prefix: str) -> dict[str, str]:
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    res = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "StrongPassword123!", "full_name": "Protect User"},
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


def test_no_ssrf_network_imports() -> None:
    src = inspect.getsource(upi_link_checker)
    for forbidden in ("httpx", "requests", "urllib.request", "aiohttp", "socket"):
        assert forbidden not in src


def test_malicious_url_corpus() -> None:
    malicious_urls = [
        "http://bit.ly/kseb-urgent-pay",
        "https://tinyurl.com/claim-refund-now",
        "http://192.168.1.50/sbi-kyc",
        "https://hdfcbank.com@evil-login.xyz/verify",
        "https://kyc-reward-portal.tk/login",
    ]
    for url in malicious_urls:
        res = analyze_upi_or_link(url)
        assert res.risk_level in ("high", "critical"), f"Expected high/critical for {url}, got {res.risk_level}"
        assert len(res.reasons) >= 1
        assert "never a guarantee" in res.disclaimer.lower()


def test_homoglyphs_punycode_and_lookalikes() -> None:
    # Cyrillic 'а' (\u0430) in hdfcbank.com
    cyrillic_url = "https://hdfcb\u0430nk.com/login"
    r1 = analyze_upi_or_link(cyrillic_url)
    assert "homoglyph_characters" in r1.indicators
    assert "lookalike_domain" in r1.indicators
    assert r1.risk_level in ("high", "critical")

    # Punycode xn--
    puny = analyze_upi_or_link("https://xn--hdfcbnk-9qa.com")
    assert "punycode_domain" in puny.indicators
    assert puny.risk_level in ("high", "critical")

    # Lookalike icic1bank.com
    leet = analyze_upi_or_link("https://icic1bank.com")
    assert "lookalike_domain" in leet.indicators


def test_upi_collect_vs_pay_patterns() -> None:
    trap = analyze_upi_or_link("Please enter PIN to receive money for your cashback")
    assert "upi_collect_pin_trap" in trap.indicators
    assert trap.risk_level in ("high", "critical")

    qr = analyze_upi_or_link("upi://pay?pa=refund.support@okaxis&am=4999&tn=collect")
    assert qr.input_type == "upi_qr"
    assert "suspicious_upi_handle" in qr.indicators
    assert qr.risk_level in ("high", "critical")


def test_malformed_and_very_long_inputs() -> None:
    malformed = analyze_upi_or_link("http://[::1")
    assert malformed.input_type == "url"
    assert "malformed_url" in malformed.indicators

    very_long = "https://example.xyz/" + ("a" * (MAX_INPUT_LENGTH + 500))
    long_res = analyze_upi_or_link(very_long)
    assert "truncated_oversized_input" in long_res.indicators


def test_check_upi_link_endpoint(client: TestClient) -> None:
    headers = _register_and_consent(client, "upi1930")

    res = client.post(
        "/api/v1/protect/check-upi-link",
        headers=headers,
        json={"input_text": "http://bit.ly/sbi-kyc-update"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["risk_level"] in ("high", "critical")
    assert any(c["toll_free_number"] == "1930" for c in body["verified_channels"])

    # Very long payload rejected cleanly with 422
    too_long = client.post(
        "/api/v1/protect/check-upi-link",
        headers=headers,
        json={"input_text": "a" * (MAX_INPUT_LENGTH + 1)},
    )
    assert too_long.status_code == 422
