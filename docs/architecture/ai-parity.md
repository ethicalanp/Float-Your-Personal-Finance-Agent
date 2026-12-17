# Float AI, ML & MCP Parity Audit (Stage A)

**Scope**: Read-only audit across `apps/api` (endpoints, `app/ai/tools`, `app/ai/mcp`, `app/services`, `app/ai/rag`), `apps/web`, and `apps/mobile`.

---

## 1. Feature Parity Matrix

| Feature | Backend Endpoint(s) | Assistant Tool (`app/ai/tools`) | MCP Exposure (`app/ai/mcp`) | Web Screen | Mobile Screen | Gap |
| --- | --- | --- | --- | --- | --- | --- |
| **Budget & Actuals** | `GET/PUT /plan/budget`, `/plan/budget/versions` | `get_budget_plan` | None | `/plan` | `/(tabs)/plan` (stub) | Not exposed in MCP; no draft action card from chat |
| **Recurring & Bills** | `GET/POST/PATCH /recurring/*`, `/recurring/reminders` | `list_recurring_payments`, `get_upcoming_bills` | None | `/plan` | `/(tabs)/plan` (stub), Home due-soon | Not exposed in MCP; no recurring draft action card |
| **Goals** | `GET/POST/PATCH /plan/goals` | `get_goals` | None | `/plan` | `/(tabs)/plan` (stub) | Not exposed in MCP; no goal draft action card |
| **Emergency Fund** | `GET/PUT /plan/emergency-fund` | `get_emergency_fund` | None | `/plan` | `/(tabs)/plan` (stub) | Not exposed in MCP |
| **Subscriptions** | `GET /plan/subscriptions` | `get_subscription_leaks` | None | `/plan` | `/(tabs)/plan` (stub) | Not exposed in MCP |
| **Net Worth** | `GET/POST/DELETE /plan/net-worth` | `get_net_worth` | None | `/plan` | Home hero + `/(tabs)/plan` | Not exposed in MCP |
| **Float Health Score** | `GET /plan/health-score`, `/plan/health-score/history` | `get_health_score` | None | `/home`, `/plan` | Home hero + sheet | Not exposed in MCP |
| **Calculators (SIP / Tax / Insurance)** | `POST /plan/calculators/{sip,tax-compare,insurance-gap}` | `calculate_sip_projection`, `compare_tax_regimes`, `calculate_insurance_gap` | None | `/plan` | `/(tabs)/plan` (stub) | Not exposed in MCP |
| **Scam / UPI / Link Check** | `POST /protect/check`, `/protect/feedback`, `/protect/samples` | None in `financial_tools` (handled via router/orchestrator + MCP `check_scam_message`) | `check_scam_message` (`protect:read`) | `/protect` | `/(tabs)/protect` (stub) | Rules hardcoded in `scam_detector.py` without versioned data/eval; no unified `check_scam_message` in `default_registry` |
| **1930 / Recovery & Contacts** | `GET/POST/PATCH /protect/recovery-cases*`, `/protect/recovery-cases/{id}/drafts`, `/protect/recovery-reminders*`, `/protect/verified-contacts` | `get_recovery_cases`, `get_recovery_next_steps`, `get_verified_contacts` | `get_verified_contacts`, `draft_complaint` (`drafts:create`) | `/protect` (Report Pack) | `/(tabs)/protect` (Report Pack + `tel:1930`) | User-sent drafts & checklists only; no outbound sends |
| **Borrow Readiness** | `POST /borrow/assess`, `GET /borrow/latest` | `get_borrow_readiness` | `get_borrow_readiness` (`borrow:read`) | `/borrow` | `/(tabs)/borrow` (stub) | Model-first (`ServiceUnavailableException` 503 if artifact missing); needs safe rules-first default + shadow mode |
| **EMI Affordability** | `POST /borrow/emi-check` (or `borrow` router) | None | None | `/borrow` | `/(tabs)/borrow` (stub) | Missing `calculate_emi_affordability` tool in `default_registry` & MCP |
| **Improvement Plan** | `borrow_recommender` inside `/borrow/assess` | Partial inside `get_borrow_readiness` | Partial inside `get_borrow_readiness` | `/borrow` | `/(tabs)/borrow` (stub) | Included in Borrow assessment; dedicated action link (`open_screen`) missing in chat |
| **Notifications** | `GET/POST /recurring/notifications/*` | None | None | `/home` bell | `/home` bell sheet | Missing aggregate `get_notifications_summary` read-only tool |
| **Plan / Entitlements** | `GET /billing/entitlements`, `/billing/usage` | `get_plan_status` | None | `/profile`, `/plan` | `/profile` | Not exposed in MCP |
| **SMS Later (Device Sync)** | Mobile primer only (no SMS ingestion in v1) | N/A | N/A | N/A | `onboarding.tsx` primer | Intentionally deferred; optional on-device only |

---

## 2. Model & Rule Inventory

| Component | Artifact / Source | Versioning | Health / Validation | Missing / Failure Behavior |
| --- | --- | --- | --- | --- |
| **Borrow Model (`LightGBM + SHAP`)** | `PFA_BORROW_MODEL_PATH` (`model.txt` + `metadata.json`, DVC-tracked when present) | `MODEL_FORMAT_VERSION = 1`, `FEATURE_VERSION = "v1.1.0"`, 10 cash-flow features (`borrow_features.py`) | `metadata.json` SHA-256 (`hmac.compare_digest`), `feature_version`, `feature_columns`, LightGBM feature count/names | Currently raises `ServiceUnavailableException` (503) when artifact/deps missing. **Gap**: must default to transparent rules-based "indicative readiness" (`PFA_BORROW_MODEL_ENABLED=false`), run LightGBM only in shadow mode unless fairness gate passed, and report status in `/ready`. |
| **Scam Rules (`scam_detector.py`)** | Hardcoded Python `INDICATORS` dict + `MANGLISH_MARKERS` in `app/services/scam_detector.py` | Unversioned | None | Always available (no external deps), **but** lacks versioned data files (`en`/`ml`/`manglish`) and measured precision/recall/CI corpus. |
| **RAG Embedder & Retriever** | `LocalEmbedder` (`sentence-transformers`) or `FakeEmbedder` (`app/ai/rag/dependencies.py`) + PostgreSQL `pgvector` `HybridRetriever` | `Embedding` metadata in `KnowledgeChunk` | `PFA_APP_ENV=test` forces `FakeEmbedder`; `try/except` falls back to `FakeEmbedder` if `sentence_transformers` unavailable | Degrades to `FakeEmbedder` (returns `insufficient_evidence` pre-LLM abstention when no passages clear threshold); never 500s. |

---

## 3. Priority Gaps to Close (Stages B–F)
1. **Stage B**: Make Borrow rules-based by default; gate LightGBM behind `PFA_BORROW_MODEL_ENABLED` (shadow mode unless fairness gate passed); expose model status/mode in `/ready`; add model card + promotion runbook + protected-attribute & fallback tests.
2. **Stage C**: Externalize scam rules into versioned EN/ML/Manglish data files with `rules_version` in responses; build labelled corpus and measure precision/recall/confusion matrix + Wilson 95% CIs.
3. **Stage D**: Expose read-only MCP tools over `default_registry` via streamable HTTP (`FastMCP`) with Bearer auth, per-user allowlist, rate limits, audit, and zero PII in logs; verify with `FastMCP` client tests.
4. **Stage E**: Close safe tool parity gaps (`check_scam_message`, `get_verified_contacts`, `get_recovery_cases`, `calculate_emi_affordability`, `get_notifications_summary` — aggregate-only, paise/INR units documented); add ≥60-question EN/ML/Manglish tool-selection dev eval.
5. **Stage F**: Add typed `actions` (`open_screen`, draft cards for goal/recurring/budget) to assistant responses, render in web chat, document schema + SSE in `docs/skills/agents.md`, and regenerate `packages/api-client`.
