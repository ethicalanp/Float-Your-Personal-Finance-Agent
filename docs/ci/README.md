# CI Workflow Proposals

> [!IMPORTANT]
> Nothing under `.github/` was modified by this branch. Copy the proposed files to their target paths below to activate them.

## File Destination Map

| Proposal File | Target Path in Repo |
| :--- | :--- |
| `docs/ci/ci.yml` | `.github/workflows/ci.yml` |
| `docs/ci/web.yml` | `.github/workflows/web.yml` |
| `docs/ci/mobile.yml` | `.github/workflows/mobile.yml` |
| `docs/ci/security.yml` | `.github/workflows/security.yml` |
| `docs/ci/dependabot.yml` | `.github/dependabot.yml` |
| `docs/ci/audit-exceptions.md` | Keep at `docs/ci/audit-exceptions.md` |

## Key Design Notes

- **Branch-Protection Caveat (Path Filters)**: `web.yml` and `mobile.yml` use `paths:` filters (`apps/web/**`, `apps/mobile/**`, `packages/**`). When a PR touches only `apps/api/**` or `docs/**`, GitHub skips those workflows and never reports a status for them. **Do not** mark path-filtered jobs as required branch-protection checks unless you also add an always-run gate or remove `paths:`.
- **API Regression Eval (`ci_regression_eval`)**: On `feature/mlops-langsmith-real`, `apps/api/scripts/ci_regression_eval.py` runs completely offline (`PFA_MLFLOW_DISABLED=true`, `LANGSMITH_TRACING=false`) using the deterministic hash embedder and committed eval fixtures (no `dvc pull`, no network, no model download). Both `tests/test_mlops_guards.py` and `scripts/ci_regression_eval.py` require `feature/mlops-langsmith-real` to be merged into `develop`.
- **Fullstack Playwright E2E**: `apps/web/tests/fullstack/*.spec.ts` stays out of CI for now because it requires booting a live FastAPI + Postgres/pgvector + seeded DB on port `3010` alongside Next.js. `web.yml` runs the 23 mocked Playwright tests (`--project=chromium`).
- **OpenAPI Client Drift (`packages/api-client`)**: `packages/api-client` is currently hand-written (`src/types.ts`, `src/client.ts`, `src/errors.ts`, `src/index.ts`) with no generator script in `packages/api-client/package.json`. A ready-to-enable `openapi-client-drift` job is included commented in `docs/ci/ci.yml` once a generator is added.
- **Mobile `.npmrc`**: `apps/mobile/.npmrc` already documents `legacy-peer-deps=true` for `eslint-plugin-react-native-a11y@3.5.1` (`eslint <= 8` peer) with `eslint-config-expo@58.0.4` (`eslint@9.x`), so `npm ci` works cleanly without passing `--legacy-peer-deps` on the CLI.

## Local Verification Summary

- **API (`apps/api`)**: `ruff`, `mypy`, `alembic upgrade head`, `alembic check`, and `pytest` passed earlier on `feature/mlops-langsmith-real` via `venv\Scripts\python.exe -m ...`. `python -m pip_audit` could not run (`No module named pip_audit` in local venv).
- **Web (`apps/web`)**: `npm ci`, `npm run lint` (0 errors), `npx tsc --noEmit`, `npm test` (92/92 passed), `npm audit --omit=dev --audit-level=high` (0 vulnerabilities), and `npx playwright test --project=chromium --list` (23 tests) passed. `npm run build` hit a Windows Node v26.13.1 Turbopack PostCSS child-process panic locally; CI runs on Ubuntu Node 22.
- **Mobile (`apps/mobile`)**: `npm ci`, `npx tsc --noEmit`, `npm run lint` (0 errors, 5 warnings), and `npm test` (14 suites, 47/47 passed) passed. `npx expo-doctor` passed 18/20 (2 mismatches: `metro.config.js` `unstable_enableSymlinks`, `expo`/`expo-router` patch versions). `npm audit --omit=dev --audit-level=high` flagged 1 critical (`cross-spawn`, documented in `docs/ci/audit-exceptions.md`).
