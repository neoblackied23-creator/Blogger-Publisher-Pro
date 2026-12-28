@echo off
setlocal
if exist "%~dp0..\runtime\node.exe" set "PATH=%~dp0..\runtime;%PATH%"
node "%~dp0migration.cjs" lock
pause
