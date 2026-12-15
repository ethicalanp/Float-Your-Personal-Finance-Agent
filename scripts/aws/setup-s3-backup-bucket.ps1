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
            if ($AllowAlreadyExists -and ($out -match "BucketAlreadyOwnedByYou|BucketAlreadyExists")) {
                Write-Host "[OK] Bucket already exists: $BucketName"
                return
            }
            $out | Write-Error
            exit $LASTEXITCODE
        }
        $out
    }
}

$lifecycleJson = '{"Rules":[{"ID":"expire-postgres-backups-14d","Status":"Enabled","Filter":{"Prefix":"postgres/"},"Expiration":{"Days":14},"NoncurrentVersionExpiration":{"NoncurrentDays":14},"AbortIncompleteMultipartUpload":{"DaysAfterInitiation":7}}]}'
$sseJson = '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"},"BucketKeyEnabled":true}]}'

$tmpSse = [System.IO.Path]::GetTempFileName()
$tmpLife = [System.IO.Path]::GetTempFileName()
try {
    [System.IO.File]::WriteAllText($tmpSse, $sseJson, $utf8NoBom)
    [System.IO.File]::WriteAllText($tmpLife, $lifecycleJson, $utf8NoBom)

    Invoke-AwsCli @("s3api", "create-bucket", "--bucket", $BucketName, "--region", $Region, "--create-bucket-configuration", "LocationConstraint=$Region") -AllowAlreadyExists
    Invoke-AwsCli @("s3api", "put-public-access-block", "--bucket", $BucketName, "--public-access-block-configuration", "BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true")
    Invoke-AwsCli @("s3api", "put-bucket-versioning", "--bucket", $BucketName, "--versioning-configuration", "Status=Enabled")
    Invoke-AwsCli @("s3api", "put-bucket-encryption", "--bucket", $BucketName, "--server-side-encryption-configuration", "file://$tmpSse")
    Invoke-AwsCli @("s3api", "put-bucket-lifecycle-configuration", "--bucket", $BucketName, "--lifecycle-configuration", "file://$tmpLife")
} finally {
    Remove-Item -Force -ErrorAction SilentlyContinue $tmpSse, $tmpLife
}
