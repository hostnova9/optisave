@echo off
cd /d "%~dp0"
title HostNova Dynadot Safe API Connection
node scripts\check-dynadot-connection.js
pause
