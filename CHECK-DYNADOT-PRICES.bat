@echo off
cd /d "%~dp0"
title HostNova Dynadot Account Price Check
echo Checking YOUR Dynadot account prices without printing credentials...
node scripts\check-dynadot-prices.js
echo.
pause
