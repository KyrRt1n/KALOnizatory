@echo off
chcp 65001 >nul
cd /d "%~dp0"
title KALOnizatory
if /I "%~1"=="--test" goto test
node server.mjs --open
if errorlevel 1 pause
exit /b
:test
node --test
exit /b %errorlevel%
