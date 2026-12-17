# Float — Personal Finance Agent for India

**Plan. Protect. Borrow.** — A privacy-first personal finance assistant built for Indian users in **English, Malayalam, and Manglish**.

**Live Beta:** [https://app.floatfinance.website](https://app.floatfinance.website)

---

## Core Capabilities

- **Plan**: Accounts, cash-flow tracking, bank statement ingestion (CSV/PDF/XLSX), 50/30/20 & custom budgets, recurring bills, goals, emergency fund, SIP/EMI calculators, and financial health score.
- **Protect**: Deterministic UPI/link & message scam risk checker, fraud recovery checklists, and direct guidance to official Indian channels (**1930** & `cybercrime.gov.in`).
- **Borrow**: Indicative borrowing readiness (rules + LightGBM/SHAP scoring when enabled, with graceful degradation when disabled), EMI affordability, and what-if improvement plans.
- **Float.ai**: Grounded, bilingual/trilingual AI assistant backed by hybrid pgvector RAG (`intfloat/multilingual-e5-base` offline embedder) and read-only user tools.
- **Android Companion App**: Expo / React Native mobile app with on-device financial SMS parsing (opt-in consent, never uploads raw personal SMS or OTPs).

---

## Architecture

| Layer | Stack |
|---|---|
| **Backend API** (`apps/api`) | FastAPI, SQLAlchemy 2 (async), Alembic, PostgreSQL 17 + `pgvector`, LightGBM, SHAP |
| **Web App** (`apps/web`) | Next.js (App Router), TypeScript, Tailwind CSS, BFF proxy with strict CSP |
| **Mobile App** (`apps/mobile`) | Expo / React Native (Android), TypeScript, encrypted local cache |
| **Shared Packages** (`packages/`) | Generated OpenAPI TypeScript client (`api-client`), design tokens (`ui-tokens`) |
| **Hosting & CI/CD** (`deploy/`, `scripts/`) | Docker Compose + Caddy 2 (auto HTTPS) on AWS EC2 (`ap-south-1`), ECR, S3 backups, GitHub Actions OIDC + AWS SSM approval-gated CD |

---

## Security & AI Safety Invariants

- **Strict Tenant Isolation**: Every user-scoped query derives `user_id` from the authenticated session/JWT; cross-user access returns `404`.
- **PII-Safe & Grounded AI**: PII is masked before any external LLM call; the LLM has no direct DB/SQL access and only calls named, typed, read-only tools.
- **No LLM Math on Money**: All financial figures, phone numbers, and URLs are validated against deterministic tool facts, cited knowledge chunks, or verified official contacts.
- **Graceful Degradation**: Plan, Protect, Borrow, and helplines continue working even if the LLM or RAG layer is unavailable.
- **Production Hardening**: Non-root containers, internal-only Postgres & API networks, HSTS/CSP headers, `/docs` & `/admin` disabled externally, and zero stored AWS keys in GitHub (OIDC only).

---

## Repository Structure

```text
apps/
  api/          # FastAPI backend, Alembic migrations, ML/RAG pipeline, pytest suite
  web/          # Next.js web app, unit tests, Playwright E2E tests
  mobile/       # Expo React Native Android app, Jest & Maestro tests
packages/
  api-client/   # Generated TypeScript client from OpenAPI spec
  ui-tokens/    # Shared design tokens
deploy/         # Production/lean Docker Compose files, Caddyfile, env template
infra-policies/ # Least-privilege AWS IAM & OIDC policy JSONs
scripts/        # Server delivery, AWS setup, smoke checks, APK build scripts
docs/           # Architecture skills, deploy/CD runbooks, legal drafts, audits
```

---

## Quickstart (Local Development)

### 1. Backend API (`apps/api`)
Requires Python 3.13+ and PostgreSQL 17 with `pgvector` (e.g., `pgvector/pgvector:pg17` on port `5432`).

```bash
python -m venv venv
# Activate venv, then:
python -m pip install -e "apps/api[dev]"
cd apps/api
python -m alembic upgrade head
python -m uvicorn app.main:app --reload
```

### 2. Web App (`apps/web`)
```bash
cd apps/web
npm ci
npm run dev
```

### 3. Mobile App (`apps/mobile`)
```bash
cd apps/mobile
npm ci
npx expo start
```

---

## Verification & CI Parity

- **API**: `python -m ruff check .`, `python -m mypy app --ignore-missing-imports`, `python -m pytest -q` (from `apps/api`)
- **Web**: `npx tsc --noEmit`, `npm run lint`, `npm test`, `npm run build` (from `apps/web`)
- **Mobile**: `npx tsc --noEmit`, `npm run lint`, `npm test` (from `apps/mobile`)

---

## Documentation

- [AWS Hosting & Architecture](docs/skills/hosting-aws.md)
- [CI/CD via AWS SSM](docs/skills/cicd.md) & [CD Runbook](docs/deploy/cd-runbook.md)
- [Security Invariants](docs/skills/security.md)
- [Android Release Checklist](docs/release/android-checklist.md)
- [Launch Hardening Audit (2026-12-16)](docs/testing/launch-audit-2026-12-16.md)
