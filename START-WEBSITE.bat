@echo off
cd /d "%~dp0"
if not exist node_modules\express (
  echo Installing the project dependencies. This requires an internet connection...
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo.
    echo Dependency installation failed. Check your network and Node.js installation.
    pause
    exit /b 1
  )
)
if not exist .env (
  copy .env.example .env >nul
  echo Created .env. Edit it with PostgreSQL and Dynadot credentials when ready.
)
echo.
echo Open http://localhost:3000 in your browser after the server starts.
echo.
npm start
pause
