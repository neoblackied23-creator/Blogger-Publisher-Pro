@echo off
setlocal
if exist "%~dp0runtime\node.exe" set "PATH=%~dp0runtime;%PATH%"
title Blogger Publisher Pro - Dashboard
call "%~dp0scripts\start-dashboard.cmd" "%~1"
if errorlevel 1 (
  echo Server berhenti dengan error. Periksa pesan di atas.
  pause
  exit /b 1
)
exit /b 0
