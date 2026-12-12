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

function Invoke-AwsCli {
    param([string[]]$ArgsList)
    if ($DryRun) {
        Write-Host "[DRY-RUN] aws $($ArgsList -join ' ')"
    } else {
        & aws @ArgsList
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    }
}

$lifecyclePolicy = "{`"rules`":[{`"rulePriority`":1,`"description`":`"Keep last $Keep images`",`"selection`":{`"tagStatus`":`"any`",`"countType`":`"imageCountMoreThan`",`"countNumber`":$Keep},`"action`":{`"type`":`"expire`"}}]}"

foreach ($repo in @("float-api", "float-web")) {
    Invoke-AwsCli @("ecr", "create-repository", "--repository-name", $repo, "--region", $Region, "--image-scanning-configuration", "scanOnPush=true", "--encryption-configuration", "encryptionType=AES256")
    Invoke-AwsCli @("ecr", "put-lifecycle-policy", "--repository-name", $repo, "--region", $Region, "--lifecycle-policy-text", $lifecyclePolicy)
}
