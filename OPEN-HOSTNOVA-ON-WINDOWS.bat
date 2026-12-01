@echo off
setlocal
cd /d "%~dp0"
title HostNova for Windows - Local website
where node >nul 2>&1
if errorlevel 1 (
 echo.
 echo ERROR: Node.js is not installed, or not on PATH.
 echo Download current Node.js LTS from https://nodejs.org/ then try again.
 pause
 exit /b 1
)
where npm >nul 2>&1
if errorlevel 1 (
 echo npm was not found. Please reinstall Node.js.
 pause
 exit /b 1
)
if not exist ".env" (
 copy ".env.example" ".env" >nul
 echo Created local .env from template. Edit .env for accounts and payments.
)
if not exist "node_modules\express" (
 echo Installing HostNova dependencies...
 call npm install --no-audit --no-fund
 if errorlevel 1 (
   echo Installation failed. Check internet connection and try again.
   pause
   exit /b 1
 )
)
echo.
echo Starting HostNova...
start "HostNova local server" cmd /k "cd /d ""%~dp0"" && npm start"
timeout /t 4 /nobreak >nul
start "" "http://localhost:3000"
echo.
echo HostNova is opening in your default browser.
echo Keep the server window running while testing.
echo To enable registration, fill DATABASE_URL in .env and restart.
pause
