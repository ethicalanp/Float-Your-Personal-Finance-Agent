"""Isolated, killable subprocess worker for PDF text extraction."""

from __future__ import annotations

import argparse
import sys
import time
from collections.abc import Sequence

from app.services.statement_parser import (
    MAX_PDF_PAGES,
    MAX_PDF_TEXT_BYTES,
    PDF_PARSE_TIMEOUT_SECONDS,
    StatementParseError,
    _extract_pdf_text_pypdf,
)


def _apply_memory_limit(max_memory_mb: int) -> None:
    if max_memory_mb <= 0:
        return
    try:
        import resource

        setrlimit_fn = getattr(resource, "setrlimit", None)
        rlimit_as = getattr(resource, "RLIMIT_AS", None)
        if setrlimit_fn is not None and rlimit_as is not None:
            limit_bytes = max_memory_mb * 1024 * 1024
            setrlimit_fn(rlimit_as, (limit_bytes, limit_bytes))
    except (ImportError, ValueError, OSError):
        # Windows does not provide resource.RLIMIT_AS
        pass


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Isolated PDF text extractor")
    parser.add_argument("--max-pages", type=int, default=MAX_PDF_PAGES)
    parser.add_argument("--max-text-bytes", type=int, default=MAX_PDF_TEXT_BYTES)
    parser.add_argument("--timeout", type=float, default=PDF_PARSE_TIMEOUT_SECONDS)
    parser.add_argument("--max-memory-mb", type=int, default=512)
    args = parser.parse_args(argv)

    _apply_memory_limit(args.max_memory_mb)
    pdf_bytes = sys.stdin.buffer.read()

    try:
        text = _extract_pdf_text_pypdf(
            pdf_bytes,
            parse_start=time.monotonic(),
            max_pages=args.max_pages,
            timeout_seconds=args.timeout,
            max_text_bytes=args.max_text_bytes,
        )
    except StatementParseError as err:
        sys.stderr.write("; ".join(err.errors))
        return 2
    except Exception as err:
        sys.stderr.write(str(err) or "PDF extraction failed.")
        return 3

    sys.stdout.buffer.write(text.encode("utf-8", errors="replace"))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
