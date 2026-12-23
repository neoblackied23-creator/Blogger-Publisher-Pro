@echo off
setlocal
title Blogger Publisher Pro - Dashboard
call "%~dp0scripts\start-dashboard.cmd" "%~1"
if errorlevel 1 (
  echo Server berhenti dengan error. Periksa pesan di atas.
  pause
  exit /b 1
)
exit /b 0
