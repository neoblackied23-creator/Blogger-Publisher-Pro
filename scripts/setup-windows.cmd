@echo off
setlocal
cd /d "%~dp0.."
where node >nul 2>&1 || (echo Node.js belum tersedia. Instal Node.js 24 LTS terlebih dahulu. & exit /b 1)
where npm >nul 2>&1 || (echo npm belum tersedia. & exit /b 1)
node --version
call npm ci --no-audit --no-fund
if errorlevel 1 (echo Instalasi dependensi gagal. & exit /b 1)
echo.
echo Instalasi selesai. Jalankan scripts\start-dashboard.cmd
echo Workspace dan kredensial lama tidak diubah.
exit /b 0
