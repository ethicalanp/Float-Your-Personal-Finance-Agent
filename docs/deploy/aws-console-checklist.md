# AWS Console Setup Checklist (`ap-south-1`, Mumbai)

> [!NOTE]
> All console steps and account state are `[UNVERIFIED]` until executed by the AWS account owner. Never commit credentials, account IDs, or real secrets. Prices are intentionally omitted.

## 1. Root MFA
- **Console**: Sign in as root -> **IAM -> Security credentials -> Multi-factor authentication (MFA) -> Assign MFA device** (authenticator app or hardware key).
- **Verify**: Console shows `MFA active` on root; CLI (`aws iam get-account-summary --query 'SummaryMap.AccountMFAEnabled'`) returns `1`.
- **Docs**: [AWS Root User MFA](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_mfa_enable_root.html).

## 2. Billing Alert Thresholds (AWS Budgets)
- **Console**: **Billing and Cost Management -> Budgets -> Create budget -> Cost budget (Monthly)** using thresholds `50%` (actual), `80%` (actual), and `100%` (forecasted), or apply `infra-policies/budget-alert.json`.
- **Verify**: **Budgets** dashboard lists `float-monthly-cost-budget` with confirmed email subscribers; CLI: `aws budgets describe-budgets --account-id <ACCOUNT_ID>`.
- **Docs**: [Managing Costs with AWS Budgets](https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-managing-costs.html).

## 3. Non-Root IAM Admin User
- **Console**: **IAM -> Users -> Create user** (e.g. `float-admin`) with MFA enabled and `AdministratorAccess` (for initial setup only; daily deploys use OIDC / instance role). Stop using root after this step.
- **Verify**: Sign in via IAM user URL; `aws sts get-caller-identity` returns `arn:aws:iam::<ACCOUNT_ID>:user/float-admin`.
- **Docs**: [Creating IAM Admin Users](https://docs.aws.amazon.com/IAM/latest/UserGuide/getting-started_create-admin-group.html).

## 4. EBS Encryption by Default (`ap-south-1`)
- **Console**: Switch region to **Mumbai (`ap-south-1`) -> EC2 -> Settings (EBS encryption) -> Manage -> Enable Always encrypt new EBS volumes**.
- **Verify**: Console shows `Always encrypt new EBS volumes: Enabled`; CLI: `aws ec2 get-ebs-encryption-by-default --region ap-south-1` returns `{"EbsEncryptionByDefault": true}`.
- **Docs**: [EBS Encryption by Default](https://docs.aws.amazon.com/ebs/latest/userguide/encryption-by-default.html).

## 5. Encrypted Ubuntu 24.04 LTS Relaunch with IMDSv2 Required
- **Console**: **EC2 -> Instances -> Launch instances** -> AMI: **Ubuntu Server 24.04 LTS (HVM), x86_64** -> Instance type: `t3.medium` (or `t3.small` for `compose.lean.yml`) -> Storage: `30 GiB gp3` (**Encrypted: Yes**) -> **Advanced details -> Metadata version: V2 only (token required)**.
- **Verify**: **Instance -> Details -> IMDSv2** shows `Required` and **Storage -> Encrypted** shows `Yes`; CLI: `aws ec2 describe-instances --instance-ids <ID> --query 'Reservations[0].Instances[0].MetadataOptions.HttpTokens'` returns `"required"`.
- **Docs**: [Configure Instance Metadata Service (IMDSv2)](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/configuring-instance-metadata-service.html).

## 6. Elastic IP
- **Console**: **EC2 -> Network & Security -> Elastic IPs -> Allocate Elastic IP address** (`ap-south-1`) -> **Actions -> Associate Elastic IP address** -> select the new instance.
- **Verify**: **Instance -> Networking -> Elastic IP addresses** shows the allocated IPv4; CLI: `aws ec2 describe-addresses --region ap-south-1`.
- **Docs**: [Elastic IP Addresses](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/elastic-ip-addresses-eip.html).

## 7. Security Group
- **Console**: **EC2 -> Security Groups -> Create security group** -> Inbound rules: allow `TCP 80` and `TCP 443` from `0.0.0.0/0` only (omit `TCP 22` when using AWS SSM Session Manager). Attach to the instance.
- **Verify**: **Instance -> Security -> Inbound rules** lists only ports `80` and `443`; CLI: `aws ec2 describe-security-groups --group-ids <SG_ID>`.
- **Docs**: [Amazon EC2 Security Groups](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-security-groups.html).

## 8. Attach EC2 IAM Instance Role (`FloatEc2RuntimeRole`)
- **Console**: Create `FloatEc2RuntimeRole` with `infra-policies/ec2-trust-policy.json`, attach `infra-policies/ec2-runtime-policy.json` + AWS managed `AmazonSSMManagedInstanceCore` (and optionally `infra-policies/ec2-bedrock-optional-policy.json` after filling the inference profile ARN). Then **EC2 -> Instance -> Actions -> Security -> Modify IAM role**.
- **Verify**: **Instance -> Security -> IAM Role** shows `FloatEc2RuntimeRole`; on host, `bash scripts/server/preflight.sh` prints `[PASS] EC2 IAM instance role reachable` and `aws ssm describe-instance-information` shows `PingStatus: Online`.
- **Docs**: [IAM Roles for Amazon EC2](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/iam-roles-for-amazon-ec2.html).

## 9. Termination Protection
- **Console**: **EC2 -> Instance -> Actions -> Instance settings -> Change termination protection -> Enable**.
- **Verify**: Console shows `Termination protection: Enabled`; CLI: `aws ec2 describe-instance-attribute --instance-id <ID> --attribute disableApiTermination` returns `true`.
- **Docs**: [Enable Termination Protection](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/terminating-instances.html#Using_ChangingDisableAPITermination).

## 10. EBS Snapshot Policy (Data Lifecycle Manager)
- **Console**: **EC2 -> Elastic Block Store -> Lifecycle Manager -> Create lifecycle policy -> EBS snapshot policy** targeting the instance/volume tag (`Float=prod`), daily schedule, retaining `7`–`14` snapshots.
- **Verify**: **Lifecycle Manager** policy state is `ENABLED`, and **Snapshots** lists scheduled automated snapshots after the first window.
- **Docs**: [Automate Snapshots with Amazon DLM](https://docs.aws.amazon.com/ebs/latest/userguide/snapshot-lifecycle.html).
