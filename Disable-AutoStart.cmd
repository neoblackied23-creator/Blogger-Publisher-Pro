@echo off
setlocal
choice /M "Nonaktifkan autostart Blogger Publisher Pro"
if errorlevel 2 exit /b 0
powershell -NoProfile -Command "$p=Join-Path ([Environment]::GetFolderPath('Startup')) 'Blogger Publisher Pro.lnk'; if(Test-Path -LiteralPath $p){Remove-Item -LiteralPath $p -Force}; Write-Host 'Autostart disabled.'"
pause
