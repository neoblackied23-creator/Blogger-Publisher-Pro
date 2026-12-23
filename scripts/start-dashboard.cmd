@echo off
setlocal
set "SOURCE=%~dp0.."
set "WORKSPACE=%~1"
if not defined WORKSPACE set "WORKSPACE=C:\BloggerPublisher"
if not exist "%WORKSPACE%\" (echo Workspace tidak ditemukan: "%WORKSPACE%" & exit /b 1)
if not exist "%SOURCE%\node_modules\express\" (echo Jalankan setup-windows.cmd terlebih dahulu. & exit /b 1)
node "%SOURCE%\bin\admin.js" --ensure
if errorlevel 1 exit /b 1
cd /d "%WORKSPACE%"
echo Dashboard: http://localhost:1826
echo Login dengan username dan password admin.
node "%SOURCE%\bin\supervise.js"
exit /b %errorlevel%
