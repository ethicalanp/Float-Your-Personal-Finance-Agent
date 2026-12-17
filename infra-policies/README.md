# Least-Privilege IAM & Budget Policies (`infra-policies/`)

Replace `ACCOUNT_ID`, `BACKUP_BUCKET_NAME`, `REPLACE_WITH_INFERENCE_PROFILE_ID`, `REPLACE_WITH_MONTHLY_LIMIT_USD`, and `REPLACE_WITH_ALERT_EMAIL` via `scripts/aws/` or before manual IAM creation.

| File | Purpose |
|---|---|
| `github-ecr-push-trust.json` | GitHub OIDC trust policy scoped strictly to `ethicalanp/Float-Your-Personal-Finance-Agent` on `main` and `develop`. |
| `github-ecr-push-policy.json` | Push-only permissions on `float-api` and `float-web` ECR repos in `ap-south-1`. |
| `ec2-trust-policy.json` | EC2 service trust policy for `FloatEc2RuntimeRole`. |
| `ec2-runtime-policy.json` | Read-only ECR pull on `float-api` and `float-web`, plus read/write on `BACKUP_BUCKET_NAME/postgres/*`. Also attach AWS managed `arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore` to `FloatEc2RuntimeRole`. |
| `ec2-bedrock-optional-policy.json` | Separate optional policy for `bedrock:InvokeModel*` restricted to your chosen inference profile ARN (fill in `REPLACE_WITH_INFERENCE_PROFILE_ID` before attaching). |
| `budget-alert.json` | Monthly AWS Budgets alert definition (50% actual, 80% actual, 100% forecasted). |

## Why `Resource: "*"` appears on `ecr:GetAuthorizationToken`
AWS IAM requires `Resource: "*"` for `ecr:GetAuthorizationToken` because ECR authorization tokens are issued at the account/region level and do not support repository-level resource ARNs ([Amazon ECR IAM Actions](https://docs.aws.amazon.com/service-authorization/latest/reference/list_amazonecr.html)). Every other ECR, S3, and Bedrock action in `infra-policies/` is scoped to explicit resource ARNs.
