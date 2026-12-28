@echo off
setlocal
if exist "%~dp0runtime\node.exe" set "PATH=%~dp0runtime;%PATH%"
title Blogger Publisher Pro - Setup
echo.
echo Blogger Publisher Pro - installer dan launcher
echo Tutup server lama pada port 1826 sebelum melanjutkan.
echo Default workspace: folder aplikasi; atau berikan argumen folder workspace lama.
if exist "%~dp0runtime\node.exe" if exist "%~dp0node_modules\express\package.json" goto launch
call "%~dp0scripts\setup-windows.cmd"
if errorlevel 1 (
  echo Instalasi gagal. Periksa pesan di atas.
  pause
  exit /b 1
)
:launch
call "%~dp0scripts\start-dashboard.cmd" "%~1"
if errorlevel 1 (
  echo Server berhenti dengan error. Periksa port dan pesan di atas.
  pause
  exit /b 1
)
exit /b 0
