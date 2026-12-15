<#
.SYNOPSIS
Creates: Amazon ECR repositories float-api and float-web in ap-south-1 with
         scan-on-push enabled and a lifecycle policy keeping the last N images.
#>
param(
    [string]$Region = "ap-south-1",
    [int]$Keep = 10,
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
            if ($AllowAlreadyExists -and ($out -match "RepositoryAlreadyExistsException")) {
                Write-Host "[OK] Repository already exists"
                return
            }
            $out | Write-Error
            exit $LASTEXITCODE
        }
        $out
    }
}

$lifecyclePolicy = "{`"rules`":[{`"rulePriority`":1,`"description`":`"Keep last $Keep images`",`"selection`":{`"tagStatus`":`"any`",`"countType`":`"imageCountMoreThan`",`"countNumber`":$Keep},`"action`":{`"type`":`"expire`"}}]}"
$tmpLife = [System.IO.Path]::GetTempFileName()
try {
    [System.IO.File]::WriteAllText($tmpLife, $lifecyclePolicy, $utf8NoBom)
    foreach ($repo in @("float-api", "float-web")) {
        Invoke-AwsCli @("ecr", "create-repository", "--repository-name", $repo, "--region", $Region, "--image-scanning-configuration", "scanOnPush=true", "--encryption-configuration", "encryptionType=AES256") -AllowAlreadyExists
        Invoke-AwsCli @("ecr", "put-lifecycle-policy", "--repository-name", $repo, "--region", $Region, "--lifecycle-policy-text", "file://$tmpLife")
    }
} finally {
    Remove-Item -Force -ErrorAction SilentlyContinue $tmpLife
}
