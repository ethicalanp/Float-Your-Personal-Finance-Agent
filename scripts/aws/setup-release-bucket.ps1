<#
.SYNOPSIS
Creates: Private S3 release bundle bucket with Block Public Access, versioning,
         default AES-256 SSE encryption, and 30-day lifecycle expiry on releases/.
#>
param(
    [Parameter(Mandatory = $true)][string]$BucketName,
    [string]$Region = "ap-south-1",
    [switch]$DryRun
)

$ErrorActionPreference = "Stop"

function Invoke-Aws {
    param([string[]]$ArgsList)
    if ($DryRun) {
        Write-Host "[DRY-RUN] aws $($ArgsList -join ' ')"
        return
    }
    $out = & aws @ArgsList 2>&1
    if ($LASTEXITCODE -ne 0) {
        $msg = ($out | Out-String)
        if ($msg -match "BucketAlreadyOwnedByYou|BucketAlreadyExists") {
            Write-Host "[OK] Bucket already exists: $BucketName"
            return
        }
        throw "aws $($ArgsList -join ' ') failed: $msg"
    }
    if ($out) { Write-Host $out }
}

Invoke-Aws @("s3api", "create-bucket", "--bucket", $BucketName, "--region", $Region, "--create-bucket-configuration", "LocationConstraint=$Region")
Invoke-Aws @("s3api", "put-public-access-block", "--bucket", $BucketName, "--region", $Region, "--public-access-block-configuration", "BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true")
Invoke-Aws @("s3api", "put-bucket-versioning", "--bucket", $BucketName, "--region", $Region, "--versioning-configuration", "Status=Enabled")

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$sseFile = [System.IO.Path]::GetTempFileName()
$lifeFile = [System.IO.Path]::GetTempFileName()
try {
    $sseJson = '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"},"BucketKeyEnabled":true}]}'
    $lifeJson = '{"Rules":[{"ID":"expire-releases-30d","Status":"Enabled","Filter":{"Prefix":"releases/"},"Expiration":{"Days":30},"NoncurrentVersionExpiration":{"NoncurrentDays":30},"AbortIncompleteMultipartUpload":{"DaysAfterInitiation":7}}]}'
    [System.IO.File]::WriteAllText($sseFile, $sseJson, $utf8NoBom)
    [System.IO.File]::WriteAllText($lifeFile, $lifeJson, $utf8NoBom)

    Invoke-Aws @("s3api", "put-bucket-encryption", "--bucket", $BucketName, "--region", $Region, "--server-side-encryption-configuration", "file://$sseFile")
    Invoke-Aws @("s3api", "put-bucket-lifecycle-configuration", "--bucket", $BucketName, "--region", $Region, "--lifecycle-configuration", "file://$lifeFile")
} finally {
    Remove-Item -Force -ErrorAction SilentlyContinue $sseFile, $lifeFile
}

Write-Host "[OK] Release bucket configured: $BucketName ($Region)"
