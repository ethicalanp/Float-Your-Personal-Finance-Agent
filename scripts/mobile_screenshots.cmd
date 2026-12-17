@echo off
setlocal enabledelayedexpansion

set SCALE=%1
if "%SCALE%"=="" set SCALE=1.0

if "%SCALE%"=="1.0" (
    set OUT_DIR=%~dp0..\apps\mobile\docs\screenshots
) else (
    set OUT_DIR=%~dp0..\apps\mobile\docs\screenshots\scale_%SCALE%
)
if not exist "%OUT_DIR%" mkdir "%OUT_DIR%"

set PKG=in.floatfinance.app
set ROUTES=onboarding login signup forgot-password home plan chat protect borrow profile consent

adb shell svc power stayon true >nul 2>&1
adb shell wm dismiss-keyguard >nul 2>&1
adb shell settings put system font_scale %SCALE% >nul 2>&1
adb shell am start -W -a android.intent.action.VIEW -d "float:///home" %PKG% >nul 2>&1
ping -n 5 127.0.0.1 >nul

for %%M in (light dark) do (
    if "%%M"=="light" (
        adb shell cmd uimode night no >nul
    ) else (
        adb shell cmd uimode night yes >nul
    )
    ping -n 3 127.0.0.1 >nul

    for %%R in (%ROUTES%) do (
        echo Capturing scale %SCALE% %%M / %%R...
        adb shell am start -W -a android.intent.action.VIEW -d "float:///%%R" %PKG% >nul 2>&1
        ping -n 3 127.0.0.1 >nul
        adb exec-out screencap -p > "%OUT_DIR%\%%M_%%R.png"
    )
)

adb shell cmd uimode night no >nul
adb shell settings put system font_scale 1.0 >nul
echo Screenshots saved to %OUT_DIR%
