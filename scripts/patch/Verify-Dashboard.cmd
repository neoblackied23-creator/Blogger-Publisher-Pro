@echo off
setlocal
if exist "%~dp0runtime\node.exe" set "PATH=%~dp0runtime;%PATH%"
if exist "%~dp0..\..\runtime\node.exe" set "PATH=%~dp0..\..\runtime;%PATH%"
node "%~dp0Verify-Dashboard.cjs"
if errorlevel 1 (pause & exit /b 1)
pause
