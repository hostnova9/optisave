@echo off
setlocal
cd /d "%~dp0"
title HostNova Admin Recovery
if not exist .env (
 echo ERROR: Please configure your private .env first.
 pause
 exit /b 1
)
if not exist node_modules\pg (
 call npm install --no-audit --no-fund
 if errorlevel 1 exit /b 1
)
node scripts\reset-admin-from-env.js
pause
