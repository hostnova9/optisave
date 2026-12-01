@echo off
setlocal
cd /d "%~dp0"
title HostNova Admin Centre Setup
where node >nul 2>&1
if errorlevel 1 (
 echo ERROR: Node.js not found. Install Node.js LTS first.
 pause
 exit /b 1
)
if not exist .env (
 echo ERROR: Set DATABASE_URL in your private .env file first.
 pause
 exit /b 1
)
if not exist node_modules\pg (
 echo Installing required HostNova dependencies...
 call npm install --no-audit --no-fund
 if errorlevel 1 (
  echo Package installation failed.
  pause
  exit /b 1
 )
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\setup-admin.ps1"
if errorlevel 1 echo Admin setup did not complete. Read the error above.
echo.
pause
