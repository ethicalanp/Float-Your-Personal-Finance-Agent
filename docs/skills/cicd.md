# CI/CD Design: Approval-Gated Deploy via AWS SSM (Float)

## Architecture
- **CI Build (`build-images.yml`)**: Builds `float-api` and `float-web` (`linux/amd64`), scans with Trivy, and pushes immutable `<git-sha>` tags to Amazon ECR via GitHub OIDC (`FloatGitHubEcrPushRole`).
- **CD Deploy (`docs/ci/deploy.yml` → `.github/workflows/deploy.yml`)**:
  - **No SSH from GitHub**: Uses AWS Systems Manager (`ssm:SendCommand` with `AWS-RunShellScript`) targeting the single EC2 instance (`EC2_INSTANCE_ID`) via GitHub OIDC (`FloatGitHubDeployRole`).
  - **Approval Gate**: Runs in GitHub Environment `production` with a required reviewer and `main` deployment branch policy.
  - **Zero Stored Secrets**: Uses only GitHub repository `vars.*` (`AWS_DEPLOY_ROLE_ARN`, `EC2_INSTANCE_ID`, `ECR_REGISTRY`, `RELEASE_BUCKET`, `AWS_REGION`) and OIDC federation (`id-token: write`).
  - **Release Bundle Delivery**: Packages only `deploy/` and `scripts/server/` into `release-<sha>.tar.gz` + `.sha256`, uploads to `s3://<RELEASE_BUCKET>/releases/<sha>/` (30-day lifecycle expiry), and downloads/verifies on EC2 using `FloatEc2RuntimeRole`.
  - **Automatic Rollback**: `scripts/server/deploy.sh` runs one-off `alembic upgrade head`, switches containers, verifies `/ready`, and rolls back to `.current_sha` on failure; `deploy.yml` also triggers `deploy.sh --rollback` if post-deploy external HTTPS checks fail.

## Action Pinning Rule
- Every `uses:` in `docs/ci/deploy.yml` is pinned to a full 40-character commit SHA resolved via `git ls-remote`:
  - `actions/checkout@11d5960a326750d5838078e36cf38b85af677262` (`v4`)
  - `aws-actions/configure-aws-credentials@ff717079ee2060e4bcee96c4779b553acc87447c` (`v4`)
