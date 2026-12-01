@echo off
setlocal
cd /d "%~dp0"
title HostNova - Generate owner login hash
powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\make-owner-hash.ps1"
echo.
pause
