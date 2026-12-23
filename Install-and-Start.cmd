@echo off
setlocal
title Blogger Publisher Pro - Setup
echo.
echo Blogger Publisher Pro - installer dan launcher
echo Tutup server lama pada port 1826 sebelum melanjutkan.
echo Workspace default: C:\BloggerPublisher
if not exist "C:\BloggerPublisher\" if "%~1"=="" (
  echo Workspace default belum ditemukan.
  echo Jalankan: "%~f0" "D:\FolderWorkspace"
  pause
  exit /b 1
)
call "%~dp0scripts\setup-windows.cmd"
if errorlevel 1 (
  echo Instalasi gagal. Periksa pesan di atas.
  pause
  exit /b 1
)
call "%~dp0scripts\start-dashboard.cmd" "%~1"
if errorlevel 1 (
  echo Server berhenti dengan error. Periksa port dan pesan di atas.
  pause
  exit /b 1
)
exit /b 0
