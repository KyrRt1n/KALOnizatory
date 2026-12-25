@echo off
chcp 65001 >nul
cd /d "%~dp0"
title KALOnizatory Online
if not exist "bin\cloudflared.exe" (
  set "PSModulePath="
  powershell -NoProfile -ExecutionPolicy Bypass -File tools\get-cloudflared.ps1
  if errorlevel 1 goto failed
)
node server.mjs --open --online
if errorlevel 1 goto failed
exit /b 0
:failed
pause
exit /b 1
