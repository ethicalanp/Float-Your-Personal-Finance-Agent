@echo off
setlocal enabledelayedexpansion

REM Packages only deploy/ and scripts/server/ (no .env, keys, tests, docs, or app source)
REM into dist\float-deploy-<git-sha>.tar.gz + .sha256 for repo-free server delivery.

set "REPO_ROOT=%~dp0..\.."
pushd "%REPO_ROOT%"

for /f "tokens=*" %%s in ('git rev-parse --short^=12 HEAD') do set "GIT_SHA=%%s"
if not exist "dist" mkdir "dist"

set "TAR_NAME=float-deploy-%GIT_SHA%.tar.gz"
set "TAR_PATH=dist\%TAR_NAME%"
set "SHA_PATH=%TAR_PATH%.sha256"

tar -czf "%TAR_PATH%" --exclude=".env" --exclude=".env.local" --exclude="*.pem" --exclude="*.key" deploy scripts/server
if errorlevel 1 exit /b 1

for /f "skip=1 tokens=1" %%h in ('certutil -hashfile "%TAR_PATH%" SHA256') do (
  if not defined HASH set "HASH=%%h"
)
echo %HASH%  %TAR_NAME%> "%SHA_PATH%"

echo Built: %TAR_PATH%
echo SHA-256: %HASH%  %TAR_NAME%
echo.
echo Next, copy to server and unpack:
echo   scp -i "<SSH_KEY_PATH>" "dist\%TAR_NAME%" "dist\%TAR_NAME%.sha256" ^<SERVER_USER^>@^<SERVER_HOST^>:/tmp/
echo   ssh -i "<SSH_KEY_PATH>" ^<SERVER_USER^>@^<SERVER_HOST^> "tar -xzf /tmp/%TAR_NAME% -C /tmp scripts/server/unpack.sh && sudo bash /tmp/scripts/server/unpack.sh /tmp/%TAR_NAME%"

popd
endlocal
