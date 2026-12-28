@echo off
setlocal
set "SOURCE=%~dp0.."
if exist "%SOURCE%\runtime\node.exe" set "PATH=%SOURCE%\runtime;%PATH%"
set "WORKSPACE=%~1"
if not defined WORKSPACE set "WORKSPACE=%BP_WORKSPACE%"
if not defined WORKSPACE set "WORKSPACE=%SOURCE%"
for %%I in ("%WORKSPACE%") do set "WORKSPACE=%%~fI"
if not exist "%WORKSPACE%\" (echo Workspace tidak ditemukan: "%WORKSPACE%" & exit /b 1)
if not exist "%SOURCE%\node_modules\express\" (echo Jalankan setup-windows.cmd terlebih dahulu. & exit /b 1)
cd /d "%WORKSPACE%" || exit /b 1
echo Workspace: "%WORKSPACE%"
node "%SOURCE%\bin\admin.js" --ensure
if errorlevel 1 exit /b 1
echo Dashboard: http://localhost:1826
echo Login dengan username dan password admin.
node "%SOURCE%\bin\supervise.js"
exit /b %errorlevel%
