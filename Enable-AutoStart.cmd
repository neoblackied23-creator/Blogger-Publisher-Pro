@echo off
setlocal
set "BP_LAUNCHER=%~dp0Start-Dashboard.cmd"
if not "%~1"=="" set "BP_WORKSPACE=%~1"
if not defined BP_WORKSPACE set "BP_WORKSPACE=%~dp0"
for %%I in ("%BP_WORKSPACE%") do set "BP_WORKSPACE=%%~fI"
if not exist "%BP_WORKSPACE%\" (echo Workspace tidak ditemukan & pause & exit /b 1)
choice /M "Jalankan dashboard otomatis ketika akun Windows ini login"
if errorlevel 2 exit /b 0
powershell -NoProfile -Command "$ErrorActionPreference='Stop'; $w=New-Object -ComObject WScript.Shell; $p=Join-Path ([Environment]::GetFolderPath('Startup')) 'Blogger Publisher Pro.lnk'; $s=$w.CreateShortcut($p); $s.TargetPath=$env:ComSpec; $q=[char]34; $s.Arguments='/d /c '+$q+$q+$env:BP_LAUNCHER+$q+' '+$q+$env:BP_WORKSPACE+$q+$q; $s.WorkingDirectory=$env:BP_WORKSPACE; $s.Save(); Write-Host 'Autostart configured for this user.'"
if errorlevel 1 (echo Autostart gagal & pause & exit /b 1)
echo Autostart aktif pada login Windows berikutnya.
pause
