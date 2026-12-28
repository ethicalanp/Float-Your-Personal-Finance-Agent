<div align="center">

<img src="docs/assets/float-logo.svg" alt="Float Logo" width="76" height="76" />

# Float — Personal Finance Agent

**Plan. Protect. Borrow.**

A privacy-first personal finance assistant for Indian users in **English, Malayalam, and Manglish**.

[Live Beta](https://app.floatfinance.website) · [Android APK](https://app.floatfinance.website/download) · [Architecture](docs/skills/hosting-aws.md) · [Security](docs/skills/security.md)

</div>

---

## Tech Stack

### Backend & AI
<p>
  <img src="https://img.shields.io/badge/Python-3.13-3776AB?style=for-the-badge&logo=python&logoColor=white" alt="Python" />
  <img src="https://img.shields.io/badge/FastAPI-009688?style=for-the-badge&logo=fastapi&logoColor=white" alt="FastAPI" />
  <img src="https://img.shields.io/badge/PostgreSQL_17_%2B_pgvector-4169E1?style=for-the-badge&logo=postgresql&logoColor=white" alt="PostgreSQL" />
  <img src="https://img.shields.io/badge/SQLAlchemy-D71F00?style=for-the-badge&logo=sqlalchemy&logoColor=white" alt="SQLAlchemy" />
  <img src="https://img.shields.io/badge/PyTorch_CPU-EE4C2C?style=for-the-badge&logo=pytorch&logoColor=white" alt="PyTorch" />
  <img src="https://img.shields.io/badge/scikit--learn-F7931E?style=for-the-badge&logo=scikitlearn&logoColor=white" alt="scikit-learn" />
  <img src="https://img.shields.io/badge/LightGBM-02569B?style=for-the-badge&logo=leaflet&logoColor=white" alt="LightGBM" />
  <img src="https://img.shields.io/badge/DVC-13ADC7?style=for-the-badge&logo=dvc&logoColor=white" alt="DVC" />
</p>

### Web & Mobile
<p>
  <img src="https://img.shields.io/badge/Next.js-000000?style=for-the-badge&logo=nextdotjs&logoColor=white" alt="Next.js" />
  <img src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS" />
  <img src="https://img.shields.io/badge/Expo-000020?style=for-the-badge&logo=expo&logoColor=white" alt="Expo" />
  <img src="https://img.shields.io/badge/React_Native-61DAFB?style=for-the-badge&logo=react&logoColor=black" alt="React Native" />
  <img src="https://img.shields.io/badge/Android-3DDC84?style=for-the-badge&logo=android&logoColor=black" alt="Android" />
</p>

### Infrastructure, CI/CD & Testing
<p>
  <img src="https://img.shields.io/badge/AWS_EC2_%7C_ECR_%7C_S3_%7C_SSM-232F3E?style=for-the-badge&logo=amazonaws&logoColor=white" alt="AWS" />
  <img src="https://img.shields.io/badge/Docker_Compose-2496ED?style=for-the-badge&logo=docker&logoColor=white" alt="Docker" />
  <img src="https://img.shields.io/badge/Caddy_2-00ADD8?style=for-the-badge&logo=caddy&logoColor=white" alt="Caddy" />
  <img src="https://img.shields.io/badge/GitHub_Actions_OIDC-2088FF?style=for-the-badge&logo=githubactions&logoColor=white" alt="GitHub Actions" />
  <img src="https://img.shields.io/badge/Pytest-0A9EDC?style=for-the-badge&logo=pytest&logoColor=white" alt="Pytest" />
  <img src="https://img.shields.io/badge/Playwright-2EAD33?style=for-the-badge&logo=playwright&logoColor=white" alt="Playwright" />
  <img src="https://img.shields.io/badge/Jest-C21325?style=for-the-badge&logo=jest&logoColor=white" alt="Jest" />
</p>

---

## Screenshots

<table align="center">
  <tr>
    <td align="center">
      <img height="185" alt="Float desktop screenshot" src="https://github.com/user-attachments/assets/de570661-06a1-4870-bdab-4d50c7742137" />
    </td>
    <td align="center">
      <img height="185" alt="Mobile app download" src="https://github.com/user-attachments/assets/8312bf26-1d41-4f96-b162-be08af6ccfc8" />
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <img height="420" alt="Float mobile screenshot" src="https://github.com/user-attachments/assets/5fd8ba02-fc25-4d6a-9a8f-cd01d5c8f4f3" />
    </td>
  </tr>
</table>

---

## Core Capabilities

- **Plan**: Accounts, cash-flow tracking, bank statement ingestion (CSV, PDF, XLSX), 50/30/20 and custom budgets, recurring bills, goals, emergency fund, SIP/EMI calculators, and financial health score.
- **Protect**: Deterministic UPI/link and message scam risk checker, fraud recovery checklists, and direct guidance to official Indian channels (**1930** and `cybercrime.gov.in`).
- **Borrow**: Indicative borrowing readiness (rules + LightGBM/SHAP scoring when enabled, with graceful degradation when disabled), EMI affordability, and what-if improvement plans.
- **Float.ai**: Grounded, multilingual AI assistant backed by hybrid `pgvector` RAG (`intfloat/multilingual-e5-base` offline embedder) and typed read-only user tools.
- **Android Companion App**: Expo / React Native mobile app with opt-in on-device financial SMS parsing (never uploads raw personal SMS or OTPs).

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
- **Production Hardening**: Non-root containers, internal-only Postgres and API networks, HSTS/CSP headers, `/docs` and `/admin` disabled externally, and zero stored AWS keys in GitHub (OIDC only).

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

- [Float — Product Plan & Overview](docs/float.md)
- [AWS Hosting & Architecture](docs/skills/hosting-aws.md)
- [CI/CD via AWS SSM](docs/skills/cicd.md) & [CD Runbook](docs/deploy/cd-runbook.md)
- [Security Invariants](docs/skills/security.md)
- [Android Release Checklist](docs/release/android-checklist.md)
- [Launch Hardening Audit (2026-12-16)](docs/testing/launch-audit-2026-12-16.md)
