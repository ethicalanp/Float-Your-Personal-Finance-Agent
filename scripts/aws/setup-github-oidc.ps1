<#
.SYNOPSIS
Creates: GitHub Actions IAM OIDC identity provider (token.actions.githubusercontent.com)
         and FloatGitHubEcrPushRole scoped to ethicalanp/Float-Your-Personal-Finance-Agent (main/develop)
         with least-privilege ECR push permissions from infra-policies/.
#>
param(
    [string]$AccountId = "",
    [switch]$DryRun
)

$ErrorActionPreference = "Stop"

function Invoke-AwsCli {
    param([string[]]$ArgsList)
    if ($DryRun) {
        Write-Host "[DRY-RUN] aws $($ArgsList -join ' ')"
    } else {
        & aws @ArgsList
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    }
}

$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..")
if ([string]::IsNullOrWhiteSpace($AccountId)) {
    if ($DryRun) {
        $AccountId = "123456789012"
    } else {
        $AccountId = (& aws sts get-caller-identity --query Account --output text).Trim()
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    }
}

$tmpTrust = [System.IO.Path]::GetTempFileName()
$tmpPerm = [System.IO.Path]::GetTempFileName()
try {
    (Get-Content (Join-Path $repoRoot "infra-policies\github-ecr-push-trust.json") -Raw).Replace("ACCOUNT_ID", $AccountId) | Set-Content $tmpTrust -Encoding utf8
    (Get-Content (Join-Path $repoRoot "infra-policies\github-ecr-push-policy.json") -Raw).Replace("ACCOUNT_ID", $AccountId) | Set-Content $tmpPerm -Encoding utf8

    Invoke-AwsCli @("iam", "create-open-id-connect-provider", "--url", "https://token.actions.githubusercontent.com", "--client-id-list", "sts.amazonaws.com")
    Invoke-AwsCli @("iam", "create-role", "--role-name", "FloatGitHubEcrPushRole", "--assume-role-policy-document", "file://$tmpTrust")
    Invoke-AwsCli @("iam", "put-role-policy", "--role-name", "FloatGitHubEcrPushRole", "--policy-name", "FloatGitHubEcrPushPolicy", "--policy-document", "file://$tmpPerm")
} finally {
    Remove-Item -Force -ErrorAction SilentlyContinue $tmpTrust, $tmpPerm
}
