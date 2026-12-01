@echo off
setlocal
cd /d "%~dp0"
title HostNova - Configure owner login
powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\setup-owner-login.ps1"
echo.
pause
