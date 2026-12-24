@echo off
setlocal
node "%~dp0Verify-Dashboard.cjs"
if errorlevel 1 (pause & exit /b 1)
pause
