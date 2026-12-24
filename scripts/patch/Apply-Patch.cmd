@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1 || (echo Node.js belum tersedia. & pause & exit /b 1)
node "%~dp0Apply-Patch.cjs"
if errorlevel 1 (pause & exit /b 1)
pause
