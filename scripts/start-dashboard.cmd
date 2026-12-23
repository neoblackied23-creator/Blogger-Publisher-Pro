@echo off
setlocal
set "SOURCE=%~dp0.."
set "WORKSPACE=%~1"
if not defined WORKSPACE set "WORKSPACE=C:\BloggerPublisher"
if not exist "%WORKSPACE%\" (echo Workspace tidak ditemukan: "%WORKSPACE%" & exit /b 1)
if not exist "%SOURCE%\node_modules\express\" (echo Jalankan setup-windows.cmd terlebih dahulu. & exit /b 1)
cd /d "%WORKSPACE%"
echo Dashboard: http://localhost:1826
echo Gunakan API Key lama dari %%USERPROFILE%%\.blogger-publisher\api.key.
node "%SOURCE%\bin\supervise.js"
exit /b %errorlevel%
