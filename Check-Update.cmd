@echo off
setlocal
if exist "%~dp0runtime\node.exe" set "PATH=%~dp0runtime;%PATH%"
node "%~dp0bin\update.js"
pause
