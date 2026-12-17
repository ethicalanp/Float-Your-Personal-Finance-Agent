@echo off
setlocal enabledelayedexpansion

where node >nul 2>&1 || (echo ERROR: Node.js not found & exit /b 1)
for /f "tokens=*" %%v in ('node -v') do set NODE_VER=%%v
echo Node version: %NODE_VER%

if "%FLOAT_KEYSTORE_FILE%"=="" (echo ERROR: FLOAT_KEYSTORE_FILE is not set & exit /b 1)
if "%FLOAT_KEYSTORE_PASSWORD%"=="" (echo ERROR: FLOAT_KEYSTORE_PASSWORD is not set & exit /b 1)
if "%FLOAT_KEY_ALIAS%"=="" (echo ERROR: FLOAT_KEY_ALIAS is not set & exit /b 1)
if "%FLOAT_KEY_PASSWORD%"=="" (echo ERROR: FLOAT_KEY_PASSWORD is not set & exit /b 1)
echo "%EXPO_PUBLIC_API_URL%" | findstr /b /c:"\"https://" >nul || (echo ERROR: EXPO_PUBLIC_API_URL must start with https:// & exit /b 1)
if "%GRADLE_USER_HOME%"=="" set "GRADLE_USER_HOME=D:\.gradle"

set ROOT=%~dp0..
pushd "%ROOT%\apps\mobile"
set CI=1
call npx expo prebuild --platform android --non-interactive || exit /b 1
pushd android
call gradlew.bat assembleRelease || exit /b 1
popd

if not exist "%ROOT%\dist" mkdir "%ROOT%\dist"
for /f "tokens=*" %%v in ('node -e "console.log(require('./app.json').expo.version)"') do set APP_VER=%%v
for /f "tokens=*" %%c in ('node -e "console.log(require('./app.json').expo.android.versionCode || 1)"') do set VER_CODE=%%c
set APK_OUT=%ROOT%\dist\float-%APP_VER%-%VER_CODE%.apk
copy /Y "android\app\build\outputs\apk\release\app-release.apk" "%APK_OUT%" >nul

echo === APK SHA-256 ===
certutil -hashfile "%APK_OUT%" SHA256
for /f "skip=1 tokens=*" %%h in ('certutil -hashfile "%APK_OUT%" SHA256') do if not defined APK_SHA set "APK_SHA=%%h"
set "APK_SHA=%APK_SHA: =%"

echo === Signing Certificate SHA-1 ===
where apksigner >nul 2>&1 && (apksigner verify --print-certs "%APK_OUT%") || (keytool -printcert -jarfile "%APK_OUT%" | findstr "SHA1")

node -e "const fs=require('fs');const s=fs.statSync(process.argv[1]).size;fs.writeFileSync(process.argv[2],JSON.stringify({version:process.argv[3],versionCode:Number(process.argv[4]),sha256:process.argv[5],sizeBytes:s,minAppVersion:process.env.PFA_MIN_SUPPORTED_APP_VERSION||process.argv[3]},null,2));" "%APK_OUT%" "%ROOT%\dist\float-latest.json" "%APP_VER%" "%VER_CODE%" "%APK_SHA%"
echo Wrote %APK_OUT% and %ROOT%\dist\float-latest.json
popd
