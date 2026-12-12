# AWS OIDC & ECR IAM Setup (Float)

> [!NOTE]
> **Unverified Account State**: Exact AWS Account ID (`<ACCOUNT_ID>`) and live IAM policy attachment are `[UNVERIFIED]` until provisioned in the AWS `ap-south-1` (Mumbai) account.

## 1. Create GitHub OIDC Identity Provider in AWS IAM
1. Open **IAM Console → Identity providers → Add provider → OpenID Connect**.
2. **Provider URL**: `https://token.actions.githubusercontent.com`
3. **Audience**: `sts.amazonaws.com`
4. Reference: [Configuring OpenID Connect in AWS (GitHub Docs)](https://docs.github.com/en/actions/security-for-github-actions/security-hardening-your-deployments/configuring-openid-connect-in-amazon-web-services).

## 2. GitHub Actions Push Role (`FloatGitHubEcrPushRole`)
- **Trust Policy** (restricted strictly to this repository and `develop`/`main` branches):
```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Federated": "arn:aws:iam::<ACCOUNT_ID>:oidc-provider/token.actions.githubusercontent.com"
      },
      "Action": "sts:AssumeRoleWithWebIdentity",
      "Condition": {
        "StringEquals": {
          "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
          "token.actions.githubusercontent.com:sub": [
            "repo:ethicalanp/Float-Your-Personal-Finance-Agent:ref:refs/heads/develop",
            "repo:ethicalanp/Float-Your-Personal-Finance-Agent:ref:refs/heads/main"
          ]
        }
      }
    }
  ]
}
```
- **Permissions Policy** (ECR push only on `float-api` & `float-web` in `ap-south-1`, plus `ecr:GetAuthorizationToken` which AWS requires on `*`):
```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": "ecr:GetAuthorizationToken",
      "Resource": "*"
    },
    {
      "Effect": "Allow",
      "Action": [
        "ecr:BatchCheckLayerAvailability",
        "ecr:CompleteLayerUpload",
        "ecr:InitiateLayerUpload",
        "ecr:PutImage",
        "ecr:UploadLayerPart"
      ],
      "Resource": [
        "arn:aws:ecr:ap-south-1:<ACCOUNT_ID>:repository/float-api",
        "arn:aws:ecr:ap-south-1:<ACCOUNT_ID>:repository/float-web"
      ]
    }
  ]
}
```
- Store the role ARN in GitHub Repository Variables as `AWS_ECR_PUSH_ROLE_ARN` (never store IAM access keys).

## 3. EC2 Instance Pull Role (`FloatEc2RuntimeRole`)
Attach an IAM instance profile to the `ap-south-1` EC2 host with **read-only ECR pull** on the repositories:
```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": "ecr:GetAuthorizationToken",
      "Resource": "*"
    },
    {
      "Effect": "Allow",
      "Action": [
        "ecr:BatchCheckLayerAvailability",
        "ecr:GetDownloadUrlForLayer",
        "ecr:BatchGetImage"
      ],
      "Resource": [
        "arn:aws:ecr:ap-south-1:<ACCOUNT_ID>:repository/float-api",
        "arn:aws:ecr:ap-south-1:<ACCOUNT_ID>:repository/float-web"
      ]
    }
  ]
}
```
