@echo off
setlocal enabledelayedexpansion

set OUT_DIR=%~dp0..\apps\mobile\docs\screenshots
if not exist "%OUT_DIR%" mkdir "%OUT_DIR%"

set PKG=in.floatfinance.app
set ROUTES=onboarding login signup forgot-password home plan chat protect borrow profile consent

for %%M in (light dark) do (
    if "%%M"=="light" (
        adb shell cmd uimode night no >nul
    ) else (
        adb shell cmd uimode night yes >nul
    )
    ping -n 2 127.0.0.1 >nul

    for %%R in (%ROUTES%) do (
        echo Capturing %%M / %%R...
        adb shell am start -W -a android.intent.action.VIEW -d "float:///%%R" %PKG% >nul 2>&1
        ping -n 3 127.0.0.1 >nul
        adb exec-out screencap -p > "%OUT_DIR%\%%M_%%R.png"
    )
)

adb shell cmd uimode night no >nul
echo Screenshots saved to %OUT_DIR%
