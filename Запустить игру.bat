@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Mayaki
if /I "%~1"=="--test" goto test
node server.mjs --open
if errorlevel 1 pause
exit /b
:test
node tests\check.mjs
exit /b %errorlevel%
