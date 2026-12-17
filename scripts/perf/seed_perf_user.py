"""Idempotently seed a perf test user + 25 transactions via the Float API (no DB internals)."""

from __future__ import annotations

import os
import sys
import httpx


def main() -> int:
    base_url = os.environ.get("PFA_API_URL", "http://127.0.0.1:8000").rstrip("/")
    email = os.environ.get("PERF_TEST_EMAIL")
    password = os.environ.get("PERF_TEST_PASSWORD")
    if not email or not password:
        print("Set PERF_TEST_EMAIL and PERF_TEST_PASSWORD in environment.", file=sys.stderr)
        return 2

    with httpx.Client(base_url=base_url, timeout=15.0) as client:
        reg = client.post(
            "/api/v1/auth/register",
            json={"email": email, "password": password, "full_name": "Perf Baseline User"},
        )
        if reg.status_code not in (200, 201, 409):
            print(f"Register failed: {reg.status_code} {reg.text}", file=sys.stderr)
            return 1

        login = client.post("/api/v1/auth/login", json={"email": email, "password": password})
        login.raise_for_status()
        token = login.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        existing = client.get("/api/v1/plan/transactions", headers=headers).json()
        existing_count = len(existing) if isinstance(existing, list) else 0
        needed = max(0, 25 - existing_count)
        for i in range(needed):
            client.post(
                "/api/v1/plan/transactions",
                headers=headers,
                json={
                    "amount": 150 + i * 25,
                    "transaction_type": "debit",
                    "category": "Groceries" if i % 2 == 0 else "Utilities",
                    "description": f"Perf Seed Tx #{existing_count + i + 1}",
                },
            ).raise_for_status()

        print(f"Seeded perf user with {existing_count + needed} transactions.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

