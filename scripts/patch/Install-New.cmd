@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1 || (echo Install Node.js 24 LTS terlebih dahulu. & pause & exit /b 1)
node "%~dp0Apply-Patch.cjs" --fresh
if errorlevel 1 (pause & exit /b 1)
pause
