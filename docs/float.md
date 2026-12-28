# Float — Your Personal Finance Agent

**Plan. Protect. Borrow.**

> **Production goal:** Build a secure, scalable personal-finance product for many users across Next.js Web and React Native Mobile, backed by controlled FastAPI services.

---

## Why Name It Float?

In finance, Warren Buffett called **'Float'** the secret to building lasting wealth: having smart, low-cost capital on hand to stay protected today and seize opportunities tomorrow. Yet most people feel weighed down — drowning in spreadsheets, hidden loan terms, and financial stress. We built **Float** to change that. As your personal finance agent, Float helps you plan your cash flow, protect your downside, and borrow smarter — keeping your life effortlessly above water.

---

## Why Personal Finance Agent?

### The Problem

Imagine someone checking their bank account at the end of the month.

Their salary came in, but money seems to have disappeared. Some transactions are buried in SMS messages, some are sitting inside email notifications, some are only visible in a bank statement, and cash expenses may exist only in their memory. They know they are spending money, but they don't have a clear picture of where it is going, what is coming next, or whether they are likely to run short before the month ends. Everyone plans to build or use an expense tracker and some do, but very few work well consistently, help make plans, or offer a reliable Q&A system.

Then something worse happens.

They receive a message that looks like it came from their bank. It asks them to verify an account, click a link, or make an urgent payment. The message may be written in **English, Malayalam, or Manglish**. In that stressful moment, the user needs more than a simple *"this looks suspicious"* warning — they need to understand why it is suspicious and what they should do next.

In 2025, Kerala recorded around ₹814 crore to ₹818 crore in cyber financial fraud losses across roughly 42,000 to 47,601 complaints, peaking before dipping in 2026. There are multiple ways to detect spam and fraud, but Float introduces not only detection — it focuses on **protection**. Most people only figure out what to do *after* something happens, and by then the critical first-hour window runs out. Float helps users take rapid, structured action: preparing complaint/bank emails and giving verified numbers to call government cybercrime channels (`1930` / `cybercrime.gov.in`) so they don't lose time.

Later, when they consider taking a loan, another problem appears. They may want to know whether their current financial situation is healthy enough to borrow, but traditional financial decisions can feel like a black box. A score alone does not explain what is helping or hurting their financial readiness.

This is often caused by a **thin credit file** — a credit report that contains very little or no credit history, typically featuring only one to five active accounts (or none at all). Because credit bureaus like CIBIL or major international agencies need at least three to six months of active repayment data to calculate a reliable score, a thin file often leaves lenders unable to assess risk.

Today, these problems are handled separately — by checking bank apps, searching messages, reading statements, asking others for advice, and trying to make financial decisions manually. **The real problem is not a lack of financial data. It is the lack of a trusted system that can turn scattered financial information into understandable, timely, and responsible decisions.**

---

### The Solution — A Story

Float brings these experiences together into one secure platform built around three simple questions:

1. **Plan — *"Where is my money going, and what is likely to happen next?"***
   The system collects transactions from SMS, email (planned vision channel), uploaded statements, and manual entries. It validates, cleans, normalizes, and categorizes the information so the user gets a consistent financial picture instead of disconnected records. From that foundation, it explains spending patterns, calculates cash flow, and surfaces recurring bills, budgets, and goals.
2. **Protect — *"Is this message safe, and what should I do if it isn't?"***
   The system analyzes suspicious messages across English, Malayalam, and Manglish, identifies risk indicators, and explains the reasoning in simple language. If a user suspects a scam, it provides a structured first-hour recovery workflow, complaint email drafts, and verified contact information (`1930`, `cybercrime.gov.in`) while keeping the user in control.
3. **Borrow — *"Am I financially ready to borrow?"***
   The system uses financial information to provide an indicative, explainable readiness assessment. Instead of presenting a mysterious score, it highlights important contributing factors and suggests practical ways the user could improve their financial position.

The result is not an autonomous financial decision-maker. It is a **financial intelligence assistant** that helps people understand their situation, recognize risk, and make better-informed decisions — while keeping privacy, safety, explainability, and human control at the center.

---

## The Product Journey

```text
Scattered Data → Trusted Financial Picture → Insights → Protection → Readiness → Better Decisions
```

*Plan your money. Protect your money. Understand your readiness to borrow.*

---

## Transaction Ingestion Architecture

```text
Multiple sources → Raw Transaction → Validation → Normalization → Feature Engineering → Business / ML
```

- **SMS**
- **Email Extraction** *(included as a first-class ingestion channel alongside SMS, statement uploads, and manual entry)*
- **Statement Upload** (CSV, PDF, XLSX)
- **Manual Entry**

---

## Product Vision

Help people understand their money, protect themselves from financial scams, and assess financial readiness through useful, explainable, responsible AI.

---

## Core User Problems

### 1. Plan — *"Where is my money going?"*

**Problem**
- Financial transactions are fragmented across SMS, statements, and manual records.
- Users struggle to understand spending, cash flow, and upcoming shortfalls.
- Raw transaction data is difficult to turn into useful decisions.

**Solution**
- Collect transactions through multiple ingestion channels.
- Clean, validate, normalize, and categorize transactions.
- Generate cash-flow insights.
- Forecast month-end balance *(planned — see checklist below)*.
- Detect potential shortfalls early.
- Present insights in simple language.

### 2. Protect — *"Is this message a scam?"*

In 2025, Kerala recorded around ₹814 crore to ₹818 crore in cyber financial fraud losses across roughly 42,000 to 47,601 complaints, peaking before dipping in 2026.

**Problem**
- Scam messages can look legitimate.
- Users may receive suspicious messages in English, Malayalam, or Manglish.
- During the first hour after a suspected scam, users need clear next steps before effective time runs out.

**Solution**
- Detect suspicious/scam messages.
- Explain why a message is suspicious.
- Provide a structured first-hour recovery workflow.
- Use verified bank and government cybercrime contact information (`1930`, `https://cybercrime.gov.in`).
- Help draft reports or bank requests so users can act quickly.
- Never directly file complaints or freeze accounts on the user's behalf.

### 3. Borrow — *"Am I financially ready to borrow?"*

**Problem**
- Users may not understand their financial readiness.
- Credit-related model outputs can be opaque, especially for thin-file users with limited or no credit history.
- A prediction should not be presented as a lender's decision.

**Solution**
- Build an indicative credit-readiness/default-risk assessment.
- Use explainable ML.
- Highlight important contributing factors.
- Provide practical improvement suggestions.
- Clearly distinguish the product's assessment from an actual lending decision.

---

## Development Roadmap

### Phase 1 — Product & Engineering Foundation
**Goal:** Establish a maintainable production foundation before business features.

- Repository and Git workflow; development/integration/release process
- React Web (Next.js) foundation, React Native Mobile (Expo) foundation, FastAPI backend foundation
- PostgreSQL foundation, shared API contracts and types, environment & secret-management strategy
- Docker, testing, documentation, CI, and security baselines

**Done when:** Development workflow is repeatable; web, mobile, and API boundaries are clear; secrets and sensitive data have defined handling rules; automated checks exist before feature development accelerates.

### Phase 2 — Data Platform
**Goal:** Build the reusable data foundation for all finance capabilities.

- **Data ingestion:** SMS ingestion, statement upload, manual transaction entry, future extensible channels
- **Data processing:** Input validation, cleaning, normalization, transformation, deduplication, data quality checks
- **Feature engineering:** Reusable processing pipelines
- **Governance:** Data lineage, versioned datasets, retention rules, deletion capability, sensitive-data minimization, masking/redaction strategy

**Done when:** A validated, normalized transaction representation can safely feed downstream services and ML systems.

### Phase 3 — PLAN
**Goal:** Turn transaction data into useful financial insights.

- Transaction categorization, spending summaries, income/expense analysis, cash-flow calculation
- Month-end balance forecasting and shortfall detection *(planned)*
- Recurring-payment detection: identify likely subscriptions, bills, and repayment patterns with confidence and evidence; estimate next expected date/amount/range; user confirm/edit/dismiss; configurable pre-payment notifications and anomaly flags
- Financial insights
- **ML lifecycle:** `Ingest → Validate → Preprocess → Feature Engineering → Train → Evaluate → Register → Serve → Monitor`
- **Validation:** Model quality, business correctness, API correctness, performance, reliability, data-quality monitoring

### Phase 4 — PROTECT
**Goal:** Help users recognize and respond to potential financial scams.

- English, Malayalam, and Manglish scam detection
- Suspiciousness explanation and risk indicators
- First-hour recovery workflow, verified-contact retrieval, report/bank-request drafting
- **Safety boundaries:** No direct complaint filing, no direct account freezing, no autonomous financial actions, clear uncertainty communication, verified contact information only

### Phase 5 — BORROW
**Goal:** Provide an explainable, responsible financial-readiness assessment.

- Feature development, model training, LightGBM-based assessment, hyperparameter optimization, model evaluation, SHAP explanations, improvement recommendations, indicative readiness result
- **Responsible AI requirements:** Explainability, fairness review, model limitations, no representation as a lender decision, appropriate user-facing disclaimers, monitoring for model degradation

### Phase 6 — Advanced AI
**Goal:** Add intelligence that can safely reason across the product's capabilities.

- LLM integration, RAG workflows, agent workflows, MCP tool layer, tool permissions, conversation state, context management, guardrails, prompt/version management, AI evaluation
- **Agent principle:** The agent does not directly access databases, models, or infrastructure. It uses controlled tools with explicit permissions and validated inputs/outputs.

### Phase 7 — MLOps
**Goal:** Make ML systems reproducible, observable, versioned, and deployable.

- Experiment tracking, dataset/version lineage, model versioning, model registry, reproducible training, evaluation gates, deployment pipelines, model/data/feature monitoring, drift detection, retraining strategy, rollback strategy
- **Target lifecycle:** `Data → Training → Evaluation → Registry → Deployment → Monitoring → Drift → Retraining`

### Phase 8 — Production Platform
**Goal:** Move from a working product to a reliable multi-user service.

- **Infrastructure:** Containerized services, cloud deployment, managed database, secure networking, CI/CD, environment separation, configuration management, backups, disaster recovery
- **Security:** Authentication, authorization, secure sessions, rate limiting, input validation, encryption, secret management, audit logging, privacy controls, secure mobile storage, data deletion
- **Observability:** Structured logging, metrics, distributed tracing, application health, ML monitoring, alerting

### Phase 9 — Validation & Scale
**Goal:** Prove the product is reliable before broad usage.

- **Functional validation:** Unit, integration, API, E2E, mobile, and web testing
- **ML validation:** Accuracy & relevant metrics, error analysis, robustness, explainability, bias/fairness review, drift validation
- **Performance validation:** API latency, DB performance, inference latency, concurrent-user, load, and stress testing
- **Reliability validation:** Failure recovery, dependency/DB failures, service degradation, retry behavior, rollback & backup/restore testing
- **Scalability review:** Horizontal & database scaling, queue/background processing, caching, model-serving capacity, observability at scale

---

## Core Architecture Principles

- Web and mobile are first-class clients.
- Clients never directly access databases or ML internals.
- FastAPI provides controlled backend interfaces.
- Business logic remains separated from presentation.
- ML models are treated as production services/components, not notebook artifacts.
- The agent uses controlled tools rather than unrestricted system access.
- Financial data is sensitive by design.
- Privacy, security, and auditability are built from the beginning.
- Every important ML component is versioned and monitored.
- The architecture supports growth without prematurely creating unnecessary microservices.

---

## Privacy & Security Principles

- **Data minimization:** Only collect and retain what is necessary.
- **Sensitive-data protection:** Protect account numbers, UPI identifiers, phone numbers, names, transaction information, and other financial data.
- **External AI protection:** Sensitive information is minimized, masked, or redacted before sending data to external LLM providers where applicable.
- **User control:** Provide mechanisms for data access, deletion, and consent management.
- **Auditability:** Important security, financial, and AI actions are auditable without logging unnecessary sensitive content.

---

## Master Project Checklist

### Foundation
- [x] Git workflow established
- [x] Repository structure established
- [x] Python environment established
- [x] Backend foundation
- [x] API observability foundation
- [x] Web foundation (Next.js)
- [x] Mobile foundation (Expo / React Native)
- [x] PostgreSQL + pgvector local infrastructure and connectivity
- [x] Hardened Database v2 ORM schema and migration set (composite ownership constraints, checks and indexes) — note: migration `b3c4d5e6f708` still calls `create_all`; squash before first deploy (T4)
- [x] Shared contracts
- [x] Environment configuration
- [x] Secret-management strategy
- [x] Docker foundation
- [x] Testing foundation
- [x] CI baseline
- [x] Initial security/privacy baseline documented

### Data
- [x] Ingestion architecture
- [x] Transaction schema
- [x] Validation
- [x] Cleaning
- [x] Normalization
- [x] Deduplication
- [x] Feature engineering
- [x] Data quality checks
- [x] Dataset versioning
- [ ] Data lineage
- [x] Retention/deletion strategy

### Plan
- [x] Categorization
- [x] Cash-flow engine
- [ ] Forecasting — not implemented: no forecast service in the API (T8)
- [ ] Shortfall detection — goal and budget shortfall exist; a cash-flow shortfall forecast does not (T8)
- [x] Insight generation
- [x] Recurring payments: detection, confirmation and reminders (service, API, tests)
- [x] Budgets, goals, emergency fund, subscriptions, net worth and calculators (API and tests)
- [x] API integration
- [x] Model evaluation
- [ ] Monitoring

### Protect
- [x] Multilingual dataset strategy with source, consent/licence and label-quality notes
- [x] Rule-based scam baseline and documented evaluation set
- [ ] TF-IDF + classical classifier baseline — synthetic demo script only; real-data evaluation blocked (T7)
- [ ] Compare classifier against the rule-based baseline using precision, recall, F1 and confusion/error analysis
- [ ] Try a small multilingual transformer only if suitable GPU/runtime resources are available
- [x] Explainability / risk indicators
- [x] Recovery workflow
- [ ] Verified contacts — directory carries a source URL and last-verified date, but human verification is unconfirmed, there is no verified-by field, and some wording still promises outcomes (T2)
- [x] Draft generation
- [x] Safety controls — baseline in place; fixed since 2 Dec: password echo, unlisted-bank draft, request-ID; open: sanitizer gaps and slowdown, no scam-message length cap (T1)
- [x] Evaluation
- [ ] Monitoring

### Borrow
- [x] Define an indicative credit-readiness scorecard, input features, readiness bands and reason codes — `rules-v1.0.0` is the production default; LightGBM plus SHAP is shadow-only
- [x] Verify Home Credit dataset provenance, original terms/licence and permitted use
- [x] Build a reproducible Home Credit ingestion, validation and preprocessing pipeline
- [x] Dataset validation and target/feature audit
- [x] Establish a simple baseline model before LightGBM
- [x] LightGBM model with class-imbalance handling
- [ ] Probability calibration and decision-threshold analysis
- [x] Hyperparameter optimization
- [x] Evaluation, error analysis and validation strategy
- [x] SHAP explanations at global and individual-assessment levels
- [ ] Fairness checks across appropriate groups and documented limitations — Home Credit run FAILED (owner-reported): age DI 0.31, gender 0.57, education 0.28; research-only until reviewed (T5)
- [ ] MLflow experiment tracking, model artifacts and registry promotion criteria — helper script only; no tracking runs recorded (T6)
- [x] Recommendations grounded in validated model factors
- [ ] Responsible-AI review and user-facing disclaimer (not a lender decision) — model card and promotion runbook exist; review pending (T5)
- [ ] Monitoring

### Advanced AI
- [x] LLM integration — built; a real LLM is used in the evaluation paraphrasing; full real-provider answer-quality run still pending (T9)
- [x] RAG — built; report of 4 Dec 2026: recall@8 about 0.77 overall (n=37) but only 0.40 for Malayalam; the real embedder could not load on the Windows host, so dense retrieval is not yet measured (T9)
- [x] Knowledge sources
- [x] LangGraph / agent orchestration
- [x] MCP tools — 7 tests pass when `fastmcp` is installed; CI must install the `mcp` extra (T3)
- [x] Tool permissions
- [x] Agent guardrails
- [x] AI evaluation — fake-provider suites plus a real-LLM paraphrase set and RAG report (4 Dec); real embedder run pending (T9)
- [x] Prompt/version management

### MLOps
- [ ] Experiment tracking (MLflow) — helper script only; no tracking server or recorded runs (T6)
- [ ] Dataset lineage and reproducible dataset/version records
- [ ] Model registry with evaluation gates and promotion criteria — promotion runbook documented; no registry in use yet (T6)
- [ ] Model versioning
- [ ] Deployment pipeline
- [ ] Monitoring
- [ ] Drift detection
- [ ] Retraining strategy
- [ ] Rollback strategy

### Production
- [x] Authentication
- [x] Authorization
- [x] API security — baseline done; password echo and request-ID validation fixed; open: sanitizer gaps and slowdown, no length cap on the scam-check message (proxy limit is 15 MB) (T1)
- [ ] Mobile security
- [ ] Rate limiting
- [ ] Encryption
- [ ] Secrets management
- [ ] Audit logging
- [ ] Observability
- [ ] Backups — backup and restore scripts and a 02:30 UTC timer exist; restore drill unverified (T11)
- [ ] Disaster recovery
- [ ] Cloud deployment — assets exist (Dockerfiles, production compose, Caddy, systemd units, AWS scripts, deploy workflow) but build, runtime and server are unverified per [go-live-status.md](deploy/go-live-status.md) (T11)
- [ ] CI/CD — CI workflows exist (API with alembic upgrade and check, web, mobile, security, image build); the deploy workflow has not been verified end to end (T11)

### Validation
- [x] Functional testing
- [x] Integration testing
- [x] End-to-end testing — web: 96 node tests plus Playwright; mobile: 70 Jest tests in 21 suites; full demo path still to verify against a deployed stack (T10)
- [x] Model validation
- [x] Performance testing — local report 27 Nov, fake provider; re-run on staging (T12)
- [x] Load testing — local only; re-run after the sanitizer fix and on staging (T12)
- [x] Reliability testing — local failure injection (DB down, provider failure); repeat on staging (T12)
- [ ] Security testing — a written audit ([audit-2026-12-04.md](security/audit-2026-12-04.md)) and a security workflow exist; probes on 21 Dec still reproduced the sanitizer issues (T1)
- [ ] Scalability review
- [ ] Production readiness review

---

## Original Weekly Plan (Historical — Superseded on 2 Dec 2026)

> Kept for project history.

### Week 2
1. **Set Up the Engineering Foundation (Days 1–2):** App factory & config; request IDs, JSON logs, uniform error format; Postgres + pgvector in Docker with migrations; sign-in tokens, users, consent; CI tests, lint, type checks.
2. **Build the Plan Module (Days 3–5):** Accounts & bank statement upload; clean, mask PII, categorize; duplicate-import prevention; monthly cash flow; income volatility, balance buffer, top spending insights.
3. **Build the Protect Module (Day 6 to Week 2 Day 1):** Rule-based scam check; daily Malayalam/Manglish/English scam labeling; recovery cases with encrypted details; complaint drafting using verified contacts only; feedback capture & audit trail.

### Week 3
4. **Build the Models (Days 1–3):** Explainable credit-readiness scorecard; Home Credit pipeline + LightGBM with imbalance handling; SHAP explanations, fairness check, MLflow tracking & registry; TF-IDF scam classifier vs rules baseline; small multilingual transformer if GPU time allows.
5. **Add the LLM and RAG (Day 4):** Provider-neutral LLM interface with masking, timeouts & retries; structured JSON schema outputs; curated official knowledge base with licence notes; hybrid vector + keyword search in pgvector; cited answers or refusal tested on 30 labelled questions.
6. **Build the Agent and the MCP Server (Days 5–6):** Role-scoped MCP server (cash flow, scam check, readiness, draft complaint, verified contacts, knowledge search); step-limited agent with validated tool calls; user confirmation before drafts; masked-only conversation storage; 30 scripted scenarios with traces; onboarding & consent.

### Hosting Week (Week 4 of 4)
7. **Build the Web Interface (Day 7):** Statement upload & cash-flow home; scam check & recovery; borrow screen with reasons; chat screen over the agent.
8. **Host the Application (Days 1–3):** Provider & India-region decision; container images for API & web; deploy API & Postgres with pgvector; secrets & HTTPS; budget alerts & LLM spend limit.
9. **Automate and Monitor (Days 3–5):** CI/CD staging deploy & smoke test; health & uptime checks; latency, error & LLM cost reports; synthetic drift check; written rollback steps.
10. **Validate, Document and Present (Days 5–7):** Load test (`p50`/`p95`/`p99`); failure tests (DB down, missing model, LLM timeout, bad file); security, privacy & AI-risk checklist; final docs (built, tested, open); demo script & backup recording.

---

## Verified Status (21 Dec 2026)

> Verified by running the code on `develop @ c09e3b7` (newest commit 17 Dec 2026). Overstated checklist items were unticked and annotated with the task that closes them.

| Area | Status |
|---|---|
| **API** | 500 tests pass (2 skipped need Postgres with pgvector); ruff and mypy clean; GitHub CI status could not be read during this check (API rate limit) |
| **Plan** | Built, including recurring payments; month-end forecast and shortfall not built |
| **Protect** | Built; contact provenance fields added but human verification unconfirmed; sanitizer gaps and slowdown still open |
| **Borrow** | Rules scorecard is the default; LightGBM shadow-only; Home Credit benchmark is research-only and failed fairness |
| **AI (LLM, RAG, agent, MCP)** | Built; real-LLM paraphrase set and a RAG report exist (Malayalam retrieval weak, 0.40 recall@8); real embedder not yet measured |
| **Web and mobile** | Web builds (51 pages, 96 tests pass); mobile typechecks, 70 tests pass; demo path not verified against a deployed stack |
| **Hosting** | Assets built (Dockerfiles, `compose.prod.yml`, Caddy, systemd, backups, AWS scripts, deploy workflow); build, runtime and server unverified |
| **MLflow** | Start scripts only; no recorded runs |

---

## Current Status

- **Stage:** Pre-launch hardening and deployment verification (verified 21 Dec 2026, `develop @ c09e3b7`).
- **Completed and merged:** Backend core; Plan (statements, categoriser, cash flow, recurring payments, budgets, goals, net worth, calculators); Protect (rule-based scam check, recovery drafts, contacts with source and date); Borrow (rules scorecard default, LightGBM shadow-only); AI subsystem (LLM gateway, RAG, agent, MCP, evals); web app (51 pages, 96 tests); mobile app (70 tests); billing and extra sign-in methods; deployment assets (Dockerfiles, production compose, Caddy, systemd, backups, AWS scripts, workflows); legal drafts (privacy notice, data map, retention, grievance, breach runbook). 500 API tests pass; ruff and mypy clean.
- **Still open:** Sanitizer speed and gaps, with no scam-message length cap (T1); human verification of contacts (T2); migration squash, now 19 revisions, one still calls `create_all` (T4); month-end forecast (T8); MLflow runs (T6); Home Credit fairness remediation (T5); real embedder evaluation (T9); end-to-end verification of the deployment on a real server (T11).
- **Branches:** `develop` is the integration branch (newest commit 17 Dec 2026).
- **Next milestone:** Close the remaining security items (T1), verify the deployment end to end (T11), then ship the forecast (T8).

---

## Definition of Success

This project is not considered complete merely because the application works. Each major capability is complete only when it is:

```text
Designed → Implemented → Tested → Secured → Observable → Evaluated → Documented → Production-ready
```

---

## Working Method

For every major feature:

```text
Requirement → Problem → Design → Implementation → Testing → Validation → Documentation → Review → Merge
```

We deliberately avoid premature complexity: build a modular system first, and introduce distributed infrastructure, queues, additional services, or other complexity only when the product actually requires it.
