@echo off
setlocal enabledelayedexpansion

REM Production smoke check wrapper for Windows (delegates to Git Bash + scripts/smoke_prod.sh).
REM Usage: scripts\smoke_prod.cmd <domain-or-web-url> [apk-filename]

if "%~1"=="" (
  echo Usage: %~nx0 ^<domain-or-web-url^> [apk-filename]
  exit /b 1
)

set "BASH_EXE=C:\Program Files\Git\bin\bash.exe"
if not exist "%BASH_EXE%" (
  echo ERROR: Git Bash not found at "%BASH_EXE%". Run scripts/smoke_prod.sh in bash.
  exit /b 1
)

"%BASH_EXE%" "%~dp0smoke_prod.sh" "%~1" "%~2"
exit /b %ERRORLEVEL%
