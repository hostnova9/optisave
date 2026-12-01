@echo off
setlocal
cd /d "%~dp0"
title HostNova Admin Account Check
echo.
echo This safe check only prints account role status. No passwords are displayed.
if not exist node_modules\pg (
 echo Installing project dependencies...
 call npm install --no-audit --no-fund
 if errorlevel 1 (echo Dependency installation failed. & pause & exit /b 1)
)
set /p HOSTNOVA_ACCOUNT_EMAIL=Enter your HostNova login email:
node scripts\check-admin.js "%HOSTNOVA_ACCOUNT_EMAIL%"
echo.
pause
