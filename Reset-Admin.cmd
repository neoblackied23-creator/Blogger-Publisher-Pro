@echo off
setlocal
cd /d "%~dp0"
node bin\admin.js
if errorlevel 1 (echo Gagal mengatur admin. & pause & exit /b 1)
pause
