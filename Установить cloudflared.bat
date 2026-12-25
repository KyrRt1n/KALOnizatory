@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "PSModulePath="
powershell -NoProfile -ExecutionPolicy Bypass -File tools\get-cloudflared.ps1
pause
