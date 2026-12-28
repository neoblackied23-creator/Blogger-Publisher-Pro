@echo off
setlocal
if exist "%~dp0runtime\node.exe" set "PATH=%~dp0runtime;%PATH%"
echo Memerlukan GitHub CLI yang sudah login dan memiliki akses repository private.
echo Update hanya mengunduh source baru ke folder lain; konfigurasi lama tidak diubah.
choice /M "Unduh update dari repository Blogger-Publisher-Pro"
if errorlevel 2 exit /b 0
node "%~dp0bin\update.js" --apply
pause
