param(
  [string]$DeviceId = "emulator-5554",
  [string]$Package = "in.floatfinance.app",
  [int]$Runs = 5,
  [int]$SwipesPerRun = 5,
  [int]$MinFrames = 20
)

$ErrorActionPreference = "Stop"

Write-Output "=== Cold Start ($Runs runs) ==="
$coldTimes = @()
for ($i = 1; $i -le $Runs; $i++) {
  adb -s $DeviceId shell am force-stop $Package | Out-Null
  Start-Sleep -Milliseconds 500
  $out = adb -s $DeviceId shell am start -W -S "$Package/.MainActivity"
  $totalLine = ($out | Select-String "TotalTime:\s*(\d+)").Matches.Groups[1].Value
  $waitLine = ($out | Select-String "WaitTime:\s*(\d+)").Matches.Groups[1].Value
  if (-not $totalLine) {
    throw "ColdRun=${i} did not return TotalTime."
  }
  $totalMs = [int]$totalLine
  $coldTimes += $totalMs
  Write-Output "ColdRun=${i} TotalTime=${totalMs}ms WaitTime=${waitLine}ms"
  Start-Sleep -Seconds 2
}

$sortedCold = $coldTimes | Sort-Object
$coldMedian = $sortedCold[[math]::Floor($sortedCold.Count / 2)]
Write-Output "COLD_SUMMARY median=${coldMedian}ms min=$($sortedCold[0])ms max=$($sortedCold[-1])ms"

Write-Output "=== Scroll Performance ($Runs runs, $SwipesPerRun swipes each, MinFrames=$MinFrames) ==="
$jankPcts = @()
for ($i = 1; $i -le $Runs; $i++) {
  $focus = adb -s $DeviceId shell dumpsys window | Select-String "mCurrentFocus"
  if ($focus -and ($focus -notmatch [regex]::Escape($Package))) {
    throw "Target package '$Package' is not in foreground (mCurrentFocus: $focus). Aborting."
  }

  adb -s $DeviceId shell dumpsys gfxinfo $Package reset | Out-Null
  Start-Sleep -Milliseconds 300
  for ($s = 1; $s -le $SwipesPerRun; $s++) {
    if ($s % 2 -eq 1) {
      adb -s $DeviceId shell input swipe 540 1600 540 500 300 | Out-Null
    } else {
      adb -s $DeviceId shell input swipe 540 500 540 1600 300 | Out-Null
    }
    Start-Sleep -Milliseconds 350
  }
  Start-Sleep -Milliseconds 500
  $gfx = adb -s $DeviceId shell dumpsys gfxinfo $Package
  $framesMatch = ($gfx | Select-String "Total frames rendered:\s*(\d+)")
  $frames = if ($framesMatch) { [int]$framesMatch.Matches.Groups[1].Value } else { 0 }
  if ($frames -lt $MinFrames) {
    throw "Perf aborted: ScrollRun=${i} rendered ${frames} frames (< MinFrames=${MinFrames}). Screen is likely not scrollable or not the target screen."
  }
  $janky = ($gfx | Select-String "Janky frames:\s*(\d+)\s*\(([\d.]+)%\)")
  $jCount = $janky.Matches.Groups[1].Value
  $jPct = [double]$janky.Matches.Groups[2].Value
  $p90 = ($gfx | Select-String "90th percentile:\s*(\d+ms)").Matches.Groups[1].Value
  $p95 = ($gfx | Select-String "95th percentile:\s*(\d+ms)").Matches.Groups[1].Value
  $jankPcts += $jPct
  Write-Output "ScrollRun=${i} frames=${frames} janky=${jCount} (${jPct}%) p90=${p90} p95=${p95}"
}

$sortedJank = $jankPcts | Sort-Object
$jankMedian = $sortedJank[[math]::Floor($sortedJank.Count / 2)]
Write-Output "SCROLL_SUMMARY median_jank=${jankMedian}% min=$($sortedJank[0])% max=$($sortedJank[-1])%"
