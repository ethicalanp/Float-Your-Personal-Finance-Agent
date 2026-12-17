<#
.SYNOPSIS
Creates: IAM role FloatGitHubDeployRole with GitHub OIDC trust limited to
         environment:production and inline least-privilege policy for S3 releases,
         SSM SendCommand/GetCommandInvocation, and ECR DescribeImages.
#>
param(
    [Parameter(Mandatory = $true)][string]$AccountId,
    [Parameter(Mandatory = $true)][string]$InstanceId,
    [Parameter(Mandatory = $true)][string]$ReleaseBucket,
    [string]$Region = "ap-south-1",
    [string]$RoleName = "FloatGitHubDeployRole",
    [switch]$DryRun
)

$ErrorActionPreference = "Stop"

$policiesDir = Join-Path $PSScriptRoot "..\..\infra-policies"
$trustRaw = Get-Content (Join-Path $policiesDir "github-deploy-trust.json") -Raw
$policyRaw = Get-Content (Join-Path $policiesDir "github-deploy-policy.json") -Raw

$trustRendered = $trustRaw.Replace("ACCOUNT_ID", $AccountId)
$policyRendered = $policyRaw.Replace("ACCOUNT_ID", $AccountId).Replace("AWS_REGION", $Region).Replace("EC2_INSTANCE_ID", $InstanceId).Replace("RELEASE_BUCKET_NAME", $ReleaseBucket)

foreach ($placeholder in @("ACCOUNT_ID", "AWS_REGION", "EC2_INSTANCE_ID", "RELEASE_BUCKET_NAME")) {
    if ($trustRendered.Contains($placeholder) -or $policyRendered.Contains($placeholder)) {
        throw "Unresolved placeholder '$placeholder' in rendered IAM policy."
    }
}

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$trustFile = [System.IO.Path]::GetTempFileName()
$policyFile = [System.IO.Path]::GetTempFileName()

function Invoke-Aws {
    param([string[]]$ArgsList)
    if ($DryRun) {
        Write-Host "[DRY-RUN] aws $($ArgsList -join ' ')"
        return
    }
    $out = & aws @ArgsList 2>&1
    if ($LASTEXITCODE -ne 0) {
        $msg = ($out | Out-String)
        if ($msg -match "EntityAlreadyExists") {
            Write-Host "[OK] IAM role already exists: $RoleName"
            return
        }
        throw "aws $($ArgsList -join ' ') failed: $msg"
    }
    if ($out) { Write-Host $out }
}

try {
    [System.IO.File]::WriteAllText($trustFile, $trustRendered, $utf8NoBom)
    [System.IO.File]::WriteAllText($policyFile, $policyRendered, $utf8NoBom)

    Invoke-Aws @("iam", "create-role", "--role-name", $RoleName, "--assume-role-policy-document", "file://$trustFile")
    Invoke-Aws @("iam", "update-assume-role-policy", "--role-name", $RoleName, "--policy-document", "file://$trustFile")
    Invoke-Aws @("iam", "put-role-policy", "--role-name", $RoleName, "--policy-name", "${RoleName}Policy", "--policy-document", "file://$policyFile")
} finally {
    Remove-Item -Force -ErrorAction SilentlyContinue $trustFile, $policyFile
}

Write-Host "[OK] Deploy role configured: arn:aws:iam::${AccountId}:role/${RoleName}"
