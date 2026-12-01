@echo off
setlocal
cd /d "%~dp0"
title HostNova Launch Checklist
echo.
if not exist node_modules\dotenv (
 echo Installing project dependencies...
 call npm install --no-audit --no-fund
 if errorlevel 1 (echo Dependency installation failed. & pause & exit /b 1)
)
node scripts\check-launch.js
echo.
pause
