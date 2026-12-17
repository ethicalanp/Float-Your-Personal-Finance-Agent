"""Tests for upload hardening: killable PDF subprocess, bomb guards, and CSV formula injection."""

from __future__ import annotations

import gzip
import subprocess
import zlib
from unittest.mock import MagicMock, patch

import pytest
from httpx import ASGITransport, AsyncClient

from app.main import app
from app.services.statement_parser import (
    StatementParseError,
    _extract_pdf_text_fallback,
    _extract_pdf_text_subprocess,
    escape_csv_formula,
    parse_csv_statement_with_diagnostics,
    parse_pdf_statement,
)


def test_csv_formula_injection_neutralized_on_ingest_and_export() -> None:
    payload = (
        "Date,Description,Debit,Credit\n"
        "2026-12-01,=CMD('calc'),100.00,\n"
        "2026-12-02,+1+1,200.00,\n"
        "2026-12-03,-1+1,300.00,\n"
        "2026-12-04,@SUM(1+1),400.00,\n"
    )
    res = parse_csv_statement_with_diagnostics(payload, account_id="acc-1")
    assert len(res.transactions) == 4
    for tx in res.transactions:
        assert tx["description"].startswith("'")

    # Export helper neutralizes dangerous prefixes while keeping normal strings intact
    assert escape_csv_formula("=HYPERLINK(\"http://evil\")").startswith("'")
    assert escape_csv_formula("\t=cmd").startswith("'")
    assert escape_csv_formula("Swiggy Order") == "Swiggy Order"


def test_pdf_subprocess_timeout_kills_child_process() -> None:
    mock_proc = MagicMock()
    mock_proc.communicate.side_effect = [
        subprocess.TimeoutExpired(cmd="pdf_worker", timeout=0.1),
        (b"", b""),
    ]
    with patch("app.services.statement_parser.subprocess.Popen", return_value=mock_proc):
        with pytest.raises(StatementParseError, match="timed out"):
            _extract_pdf_text_subprocess(b"%PDF-1.4\n", parse_start=0.0, timeout_seconds=0.1)

    mock_proc.kill.assert_called_once()


def test_pdf_decompression_bomb_and_page_limits() -> None:
    # Tiny hostile compressed stream that expands beyond max_stream_bytes=64
    bomb_stream = zlib.compress(b"A" * 4096)
    hostile_pdf = b"%PDF-1.4\nstream\n" + bomb_stream + b"\nendstream\n%%EOF"
    with pytest.raises(StatementParseError, match="decompression limit|zip bomb"):
        _extract_pdf_text_fallback(hostile_pdf, parse_start=1e12, max_stream_bytes=64)

    # Encrypted / password-protected PDF marker rejected immediately
    with pytest.raises(StatementParseError, match="password-protected"):
        parse_pdf_statement(b"%PDF-1.4\n/Encrypt\n%%EOF", account_id="acc-1")


@pytest.mark.asyncio
async def test_gzip_decompression_bomb_rejected_with_413() -> None:
    # 3 MB of zeros compresses to a tiny gzip payload (~3 KB) but exceeds 2 MB decompressed cap
    bomb = gzip.compress(b"0" * (3 * 1024 * 1024))
    assert len(bomb) < 32 * 1024

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        res = await client.post(
            "/api/v1/auth/login",
            content=bomb,
            headers={"Content-Encoding": "gzip", "Content-Type": "application/json"},
        )
    assert res.status_code == 413
