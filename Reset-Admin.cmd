@echo off
setlocal
if exist "%~dp0runtime\node.exe" set "PATH=%~dp0runtime;%PATH%"
cd /d "%~dp0"
node bin\admin.js
if errorlevel 1 (echo Gagal mengatur admin. & pause & exit /b 1)
pause
