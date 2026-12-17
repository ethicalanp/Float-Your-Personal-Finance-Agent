@echo off
setlocal enabledelayedexpansion

REM Copies selected docs/ci workflow files into .github/ and removes obsolete workflows.
REM Supports --dry-run, prompts for confirmation, and never runs git add or git commit.

set "REPO_ROOT=%~dp0.."
set "DRY_RUN=0"
if /I "%~1"=="--dry-run" set "DRY_RUN=1"

echo Planned workflow actions in %REPO_ROOT%:
echo   COPY   docs\ci\build-images.yml -^> .github\workflows\build-images.yml
echo   COPY   docs\ci\deploy.yml -^> .github\workflows\deploy.yml
echo   COPY   docs\ci\ci.yml -^> .github\workflows\ci.yml
echo   COPY   docs\ci\web.yml -^> .github\workflows\web.yml
echo   COPY   docs\ci\mobile.yml -^> .github\workflows\mobile.yml
echo   COPY   docs\ci\security.yml -^> .github\workflows\security.yml
echo   COPY   docs\ci\dependabot.yml -^> .github\dependabot.yml
if exist "%REPO_ROOT%\.github\workflows\terraform.yml" echo   DELETE .github\workflows\terraform.yml
if exist "%REPO_ROOT%\.github\workflows\deploy-gcp.yml" echo   DELETE .github\workflows\deploy-gcp.yml

if "%DRY_RUN%"=="1" (
  echo [DRY-RUN] No files modified.
  exit /b 0
)

set /p "CONFIRM=Apply these changes to .github/? [y/N]: "
if /I not "%CONFIRM%"=="y" if /I not "%CONFIRM%"=="yes" (
  echo Aborted.
  exit /b 1
)

if not exist "%REPO_ROOT%\.github\workflows" mkdir "%REPO_ROOT%\.github\workflows"
copy /Y "%REPO_ROOT%\docs\ci\build-images.yml" "%REPO_ROOT%\.github\workflows\build-images.yml" >nul
copy /Y "%REPO_ROOT%\docs\ci\deploy.yml" "%REPO_ROOT%\.github\workflows\deploy.yml" >nul
copy /Y "%REPO_ROOT%\docs\ci\ci.yml" "%REPO_ROOT%\.github\workflows\ci.yml" >nul
copy /Y "%REPO_ROOT%\docs\ci\web.yml" "%REPO_ROOT%\.github\workflows\web.yml" >nul
copy /Y "%REPO_ROOT%\docs\ci\mobile.yml" "%REPO_ROOT%\.github\workflows\mobile.yml" >nul
copy /Y "%REPO_ROOT%\docs\ci\security.yml" "%REPO_ROOT%\.github\workflows\security.yml" >nul
copy /Y "%REPO_ROOT%\docs\ci\dependabot.yml" "%REPO_ROOT%\.github\dependabot.yml" >nul

if exist "%REPO_ROOT%\.github\workflows\terraform.yml" del /F /Q "%REPO_ROOT%\.github\workflows\terraform.yml"
if exist "%REPO_ROOT%\.github\workflows\deploy-gcp.yml" del /F /Q "%REPO_ROOT%\.github\workflows\deploy-gcp.yml"

pushd "%REPO_ROOT%"
git status
git diff --stat
popd
endlocal
