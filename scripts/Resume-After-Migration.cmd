@echo off
setlocal
if exist "%~dp0..\runtime\node.exe" set "PATH=%~dp0..\runtime;%PATH%"
echo Pastikan VPS lama dan semua worker berhenti, data dan jadwal telah direview.
set /p CONFIRM=Ketik CONFIRM-CUTOVER untuk membuka mode migrasi:
if not "%CONFIRM%"=="CONFIRM-CUTOVER" exit /b 1
node "%~dp0migration.cjs" unlock CONFIRM-CUTOVER
pause
