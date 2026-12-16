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
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

function Invoke-AwsCli {
    param([string[]]$ArgsList, [switch]$AllowAlreadyExists)
    if ($DryRun) {
        Write-Host "[DRY-RUN] aws $($ArgsList -join ' ')"
    } else {
        $prevEap = $ErrorActionPreference
        $ErrorActionPreference = "Continue"
        $out = & aws @ArgsList 2>&1
        $ErrorActionPreference = $prevEap
        if ($LASTEXITCODE -ne 0) {
            if ($AllowAlreadyExists -and ($out -match "EntityAlreadyExists")) {
                Write-Host "[OK] IAM entity already exists"
                return
            }
            $out | Write-Error
            exit $LASTEXITCODE
        }
        $out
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
    $trustJson = (Get-Content (Join-Path $repoRoot "infra-policies\github-ecr-push-trust.json") -Raw).Replace("ACCOUNT_ID", $AccountId)
    $permJson = (Get-Content (Join-Path $repoRoot "infra-policies\github-ecr-push-policy.json") -Raw).Replace("ACCOUNT_ID", $AccountId)
    [System.IO.File]::WriteAllText($tmpTrust, $trustJson, $utf8NoBom)
    [System.IO.File]::WriteAllText($tmpPerm, $permJson, $utf8NoBom)

    Invoke-AwsCli @("iam", "create-open-id-connect-provider", "--url", "https://token.actions.githubusercontent.com", "--client-id-list", "sts.amazonaws.com") -AllowAlreadyExists
    Invoke-AwsCli @("iam", "create-role", "--role-name", "FloatGitHubEcrPushRole", "--assume-role-policy-document", "file://$tmpTrust") -AllowAlreadyExists
    Invoke-AwsCli @("iam", "put-role-policy", "--role-name", "FloatGitHubEcrPushRole", "--policy-name", "FloatGitHubEcrPushPolicy", "--policy-document", "file://$tmpPerm")
} finally {
    Remove-Item -Force -ErrorAction SilentlyContinue $tmpTrust, $tmpPerm
}
