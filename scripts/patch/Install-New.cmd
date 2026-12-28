@echo off
setlocal
if exist "%~dp0runtime\node.exe" set "PATH=%~dp0runtime;%PATH%"
if exist "%~dp0..\..\runtime\node.exe" set "PATH=%~dp0..\..\runtime;%PATH%"
cd /d "%~dp0"
where node >nul 2>&1 || (echo Install Node.js 24 LTS terlebih dahulu. & pause & exit /b 1)
node "%~dp0Apply-Patch.cjs" --fresh
if errorlevel 1 (pause & exit /b 1)
pause
