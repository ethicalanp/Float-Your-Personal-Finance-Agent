<#
.SYNOPSIS
Creates: Private S3 backup bucket in ap-south-1 with Block Public Access,
         versioning enabled, default AES-256 SSE encryption, and lifecycle rules
         (expire postgres/ objects & noncurrent versions, abort incomplete multipart uploads).
#>
param(
    [Parameter(Mandatory = $true)][string]$BucketName,
    [string]$Region = "ap-south-1",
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

$lifecycleJson = '{"Rules":[{"ID":"expire-postgres-backups-14d","Status":"Enabled","Filter":{"Prefix":"postgres/"},"Expiration":{"Days":14},"NoncurrentVersionExpiration":{"NoncurrentDays":14},"AbortIncompleteMultipartUpload":{"DaysAfterInitiation":7}}]}'
$sseJson = '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"},"BucketKeyEnabled":true}]}'

Invoke-AwsCli @("s3api", "create-bucket", "--bucket", $BucketName, "--region", $Region, "--create-bucket-configuration", "LocationConstraint=$Region")
Invoke-AwsCli @("s3api", "put-public-access-block", "--bucket", $BucketName, "--public-access-block-configuration", "BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true")
Invoke-AwsCli @("s3api", "put-bucket-versioning", "--bucket", $BucketName, "--versioning-configuration", "Status=Enabled")
Invoke-AwsCli @("s3api", "put-bucket-encryption", "--bucket", $BucketName, "--server-side-encryption-configuration", $sseJson)
Invoke-AwsCli @("s3api", "put-bucket-lifecycle-configuration", "--bucket", $BucketName, "--lifecycle-configuration", $lifecycleJson)
