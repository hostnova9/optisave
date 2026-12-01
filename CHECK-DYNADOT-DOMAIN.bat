@echo off
setlocal
cd /d "%~dp0"
if not exist ".env" (
  echo Create your .env from .env.example and insert your Dynadot sandbox API key.
  pause
  exit /b 1
)
node scripts\check-dynadot.js
pause
