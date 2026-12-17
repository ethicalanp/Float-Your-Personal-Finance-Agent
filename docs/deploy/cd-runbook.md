# CD Runbook: Approval-Gated Production Deploy via AWS SSM

This runbook configures GitHub Actions (`docs/ci/deploy.yml` → `.github/workflows/deploy.yml`) to deploy already-built ECR images to `float-prod` via **AWS Systems Manager (SSM)** with **zero SSH from GitHub** and **zero stored AWS secrets**.

---

## 1. One-Time Setup (In Order)

### Step 1: Provision S3 Release Bucket & `FloatGitHubDeployRole`
Run from `D:\PersonalFinanceAgent` with your AWS admin profile (`float-admin`):

```powershell
$env:AWS_PROFILE = "float-admin"
$acct = "<YOUR_ACCOUNT_ID>"
$instance = "<YOUR_EC2_INSTANCE_ID>"
$releaseBucket = "float-releases-$acct"
$backupBucket = "float-pg-backups-$acct"

# Dry-run first
powershell -ExecutionPolicy Bypass -File scripts\aws\setup-release-bucket.ps1 -BucketName $releaseBucket -DryRun
powershell -ExecutionPolicy Bypass -File scripts\aws\setup-deploy-role.ps1 -AccountId $acct -InstanceId $instance -ReleaseBucket $releaseBucket -DryRun

# Apply
powershell -ExecutionPolicy Bypass -File scripts\aws\setup-release-bucket.ps1 -BucketName $releaseBucket
powershell -ExecutionPolicy Bypass -File scripts\aws\setup-deploy-role.ps1 -AccountId $acct -InstanceId $instance -ReleaseBucket $releaseBucket
```

### Step 2: Grant `FloatEc2RuntimeRole` Read-Only Access to `releases/*` & Verify SSM
1. Update the inline policy on `FloatEc2RuntimeRole` so EC2 can download release bundles (`s3:GetObject` on `releases/*` only, no delete):
   ```powershell
   $tmp = [System.IO.Path]::GetTempFileName()
   $p = (Get-Content infra-policies\ec2-runtime-policy.json -Raw).Replace("ACCOUNT_ID",$acct).Replace("BACKUP_BUCKET_NAME",$backupBucket).Replace("RELEASE_BUCKET_NAME",$releaseBucket)
   [System.IO.File]::WriteAllText($tmp, $p, (New-Object System.Text.UTF8Encoding($false)))
   aws iam put-role-policy --role-name FloatEc2RuntimeRole --policy-name FloatEc2RuntimePolicy --policy-document "file://$tmp"
   Remove-Item $tmp
   ```
2. Confirm `AmazonSSMManagedInstanceCore` is attached to `FloatEc2RuntimeRole` and the instance profile is attached to `float-prod`.
3. Verify in **AWS Console → Systems Manager → Fleet Manager → Managed nodes** that your instance shows **Ping status: Online**.

### Step 3: Set GitHub Repository Variables (NOT Secrets)
In **GitHub → Settings → Secrets and variables → Actions → Variables**, add:

| Variable | Example Value |
|---|---|
| `AWS_DEPLOY_ROLE_ARN` | `arn:aws:iam::<acct>:role/FloatGitHubDeployRole` |
| `EC2_INSTANCE_ID` | `i-042a8b77e03f7ddef` |
| `ECR_REGISTRY` | `<acct>.dkr.ecr.ap-south-1.amazonaws.com` |
| `RELEASE_BUCKET` | `float-releases-<acct>` |
| `AWS_REGION` | `ap-south-1` |

### Step 4: Create GitHub Environment `production`
In **GitHub → Settings → Environments → New environment**:
1. Name: `production`
2. Enable **Required reviewers** and add yourself.
3. Under **Deployment branches and tags**, select **Selected branches and tags** → add `main`.

### Step 5: Apply the Workflow to `.github/workflows/deploy.yml`
```cmd
scripts\apply-workflows.cmd --dry-run
scripts\apply-workflows.cmd
```
Commit `.github/workflows/deploy.yml` in a PR to `develop`, then merge to `main`.

### Step 6: First Run
- Merging to `main` triggers **Build & Push Images**; when it succeeds, **Deploy Production (AWS SSM)** queues and pauses for your approval in the `production` environment.
- Approve the deployment and watch the SSM stdout/stderr and external `/ready` check complete.

---

## 2. Deploy an Older SHA or Roll Back
- **Deploy a specific SHA**: **GitHub → Actions → Deploy Production (AWS SSM) → Run workflow** → select `main` → enter the 40-char `sha` → approve.
- **Automatic rollback**: If `deploy.sh` fails `/ready`, it automatically rolls back to `/opt/float/.current_sha`. If the external HTTPS check fails, `deploy.yml` invokes `deploy.sh --rollback` via SSM and marks the job failed.
- **Manual on-host rollback** (via Session Manager):
  ```bash
  sudo REPO_DIR=/opt/float/current ECR_REGISTRY=<acct>.dkr.ecr.ap-south-1.amazonaws.com bash /opt/float/current/scripts/server/deploy.sh --rollback
  ```

---

## 3. Troubleshooting SSM Failures
1. **Instance not reachable / `InvalidInstanceId`**: Open **AWS Systems Manager → Fleet Manager**; confirm the instance is **Online** and `snap.amazon-ssm-agent.amazon-ssm-agent.service` is active.
2. **`AccessDenied` on `sts:AssumeRoleWithWebIdentity`**: Check that the workflow ran in the `production` environment and that `FloatGitHubDeployRole`'s trust `sub` matches the exact OIDC claim emitted by GitHub (note: if your GitHub org/repo uses `@id` suffixes in `sub`, update `github-deploy-trust.json` accordingly).
3. **`s3:GetObject` denied on EC2**: Re-run Step 2 above to update `FloatEc2RuntimePolicy` with `RELEASE_BUCKET_NAME`.
4. **Migration or `/ready` failure**: Inspect the `=== SSM STDOUT ===` and `=== SSM STDERR ===` blocks in the GitHub Actions log (never prints `/opt/float/.env`).

---

## 4. Verification Status

| Item | Status | Evidence |
|---|---|---|
| `docs/ci/deploy.yml` YAML, `vars.*`-only, 40-char SHA pins | **Verified** | `apps/api/tests/test_cd_ssm_deploy.py` |
| IAM policy JSONs (`github-deploy-*`, `ec2-runtime-policy.json`) | **Verified** | `apps/api/tests/test_aws_iam_policies.py` & `test_cd_ssm_deploy.py` |
| `scripts/aws/setup-*.sh` & `scripts/server/deploy.sh` syntax | **Verified** | `bash -n` |
| `scripts/aws/setup-*.ps1` syntax | **Verified** | PowerShell AST parser |
| Live AWS provisioning (`setup-release-bucket`, `setup-deploy-role`) | **UNVERIFIED** | Not run by agent (no AWS commands executed). |
| Live end-to-end GitHub Actions → OIDC → SSM deploy on `float-prod` | **UNVERIFIED** | Requires owner to create `production` environment, set repo vars, and apply `.github/workflows/deploy.yml`. |
