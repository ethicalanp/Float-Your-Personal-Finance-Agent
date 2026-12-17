# Workflow Diff Report & Apply Guide (`docs/ci/` vs `.github/`)

Generated from `origin/develop` (`eb0a3a0`). Run `scripts\apply-workflows.cmd` (Windows) or `bash scripts/apply-workflows.sh` (Linux/macOS) when ready to apply changes under `.github/`.

## 1. Workflow & Dependabot Comparison

| File | Target Path | Status | Diff Summary | Owner Decision |
|---|---|---|---|---|
| `ci.yml` | `.github/workflows/ci.yml` | **Identical** | Exact match (`python -m` forms, Postgres 17, LangSmith guard step, `scripts.ci_regression_eval`, OpenAPI drift check). | None required. |
| `web.yml` | `.github/workflows/web.yml` | **Identical** | Exact match (Node `22`, `paths:` filters for `apps/web/**` & `packages/**`, lint/tsc/unit/build + Chromium Playwright). | None required. |
| `mobile.yml` | `.github/workflows/mobile.yml` | **Identical** | Exact match (Node `22`, `paths:` filters for `apps/mobile/**` & `packages/**`, tsc/lint/jest/`expo-doctor`). | None required. |
| `security.yml` | `.github/workflows/security.yml` | **Identical** | Exact match. | None required. |
| `dependabot.yml` | `.github/dependabot.yml` | **Identical** | Exact match. | None required. |
| `build-images.yml` | `.github/workflows/build-images.yml` | **New** | Builds `api` & `web` (`linux/amd64`), runs Trivy (`CRITICAL`, fixable), logs sizes. `push_ecr` job gates OIDC (`id-token: write`) + ECR push on `vars.AWS_ROLE_ARN != ''`. | Copy to `.github/workflows/`; set `AWS_ROLE_ARN` repo var once AWS OIDC role exists. |
| `deploy.yml` | `.github/workflows/deploy.yml` | **New** | Approval-gated (`environment: production`) CD via AWS SSM (`AWS-RunShellScript`) + S3 release bundle + ECR image verification + automatic rollback on failure. Zero SSH, zero stored secrets (`vars.*` only). | Copy to `.github/workflows/`; set `AWS_DEPLOY_ROLE_ARN`, `EC2_INSTANCE_ID`, `ECR_REGISTRY`, `RELEASE_BUCKET`, `AWS_REGION` repo vars and configure GitHub Environment `production`. |
| `deploy-vm.yml` | `.github/workflows/deploy-vm.yml` | **Superseded** | Earlier VM deploy proposal superseded by `deploy.yml`. | Use `deploy.yml`. |

## 2. Obsolete Workflows in `.github/workflows/`

| Obsolete File | Status | Why It Will Fail | Owner Action |
|---|---|---|---|
| `.github/workflows/terraform.yml` | **Obsolete** | Runs `terraform init`/`validate` against `infra/gcp`, which was removed when hosting moved from GCP to AWS (`#88`). | Delete `.github/workflows/terraform.yml` (included in `scripts/apply-workflows.*`). |
| `.github/workflows/deploy-gcp.yml` | Not present | Already absent from `.github/workflows/`; keep absent. | — |
