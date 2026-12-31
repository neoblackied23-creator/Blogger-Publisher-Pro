@echo off
setlocal
title Blogger Publisher Pro - Recovery
set "BP_RECOVERY_SCRIPT=%~f0"
powershell.exe -NoProfile -Command "$ErrorActionPreference='Stop'; $lines=Get-Content -LiteralPath $env:BP_RECOVERY_SCRIPT; $i=[Array]::IndexOf($lines,'# POWERSHELL-BEGIN'); if($i -lt 0){throw 'Recovery script is invalid.'}; & ([ScriptBlock]::Create(($lines[($i+1)..($lines.Length-1)] -join [Environment]::NewLine)))"
set "RC=%errorlevel%"
echo.
if not "%RC%"=="0" echo Recovery dihentikan. Baca pesan di atas.
pause
exit /b %RC%
# POWERSHELL-BEGIN
$ErrorActionPreference = 'Stop'
$lock = Join-Path ([Environment]::GetFolderPath('UserProfile')) '.blogger-publisher\server-worker.lock'
function Assert-Stopped($ownerPid) {
    $processes = @(Get-CimInstance Win32_Process -ErrorAction Stop)
    if ($ownerPid -gt 0 -and ($processes | Where-Object { $_.ProcessId -eq $ownerPid })) {
        throw "PID pemilik lock ($ownerPid) masih ada. Jangan mengarsipkan lock. Tutup server/supervisor dan periksa PID."
    }
    $workers = @($processes | Where-Object {
        $_.Name -in @('node.exe','node') -and (
          [string]::IsNullOrWhiteSpace($_.CommandLine) -or
          $_.CommandLine -match '(?i)[\\/]bin[\\/](serve|supervise|mcp-server|cli)\.js(?:\s|["'']|$)'
        )
    })
    if ($workers.Count -gt 0) {
        $workers | Select-Object ProcessId,Name,CommandLine | Format-Table -Wrap | Out-Host
        throw 'Masih ada proses Node yang mungkin mengakses workspace. Tutup proses Blogger terkait dengan aman, kemudian ulangi.'
    }
    $listeners = @(Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object { $_.LocalPort -eq 1826 })
    if ($listeners.Count -gt 0) {
        throw 'Port 1826 masih digunakan. Hentikan server lama dengan aman, kemudian ulangi.'
    }
}
try {
    Write-Host '=== BLOGGER PUBLISHER PRO: STALE LOCK RECOVERY ===' -ForegroundColor Cyan
    Write-Host "Lock: $lock"
    if (-not (Test-Path -LiteralPath $lock)) {
        Write-Host 'Tidak ada server-worker.lock. Tidak ada file yang diubah.' -ForegroundColor Green
        exit 0
    }
    $item = Get-Item -LiteralPath $lock
    if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Lock bukan file biasa. Periksa manual.' }
    $before = Get-Content -LiteralPath $lock -Raw
    $record = $before | ConvertFrom-Json
    $ownerPid = 0
    if (-not [int]::TryParse([string]$record.pid,[ref]$ownerPid) -or $ownerPid -le 0) {
        throw 'PID dalam lock tidak valid. Periksa manual.'
    }
    Write-Host "PID lock: $ownerPid"
    Write-Host "Dibuat: $($record.createdAt)"
    Assert-Stopped $ownerPid
    Write-Host 'Tidak ditemukan pemilik lock yang hidup, worker terkait atau listener port 1826.' -ForegroundColor Green
    Write-Host 'Pastikan semua launcher/watchdog Blogger sudah berhenti dan tidak ada pengiriman yang belum direkonsiliasi.'
    Write-Host 'Jurnal publikasi, akun, API key, artikel dan jadwal tidak akan dihapus.'
    if ((Read-Host 'Arsipkan lock lama? Ketik YES untuk konfirmasi') -cne 'YES') {
        Write-Host 'Dibatalkan. Tidak ada file yang diubah.'
        exit 0
    }
    Assert-Stopped $ownerPid
    if ((Get-Content -LiteralPath $lock -Raw) -cne $before) { throw 'Lock berubah selama pemeriksaan. Dibatalkan.' }
    $archiveName = 'server-worker.lock.stale-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '-' + [Guid]::NewGuid().ToString('N').Substring(0,8)
    Rename-Item -LiteralPath $lock -NewName $archiveName -ErrorAction Stop
    Write-Host "BERHASIL: lock lama diarsipkan sebagai $archiveName" -ForegroundColor Green
    Write-Host 'Sekarang buka Start-Dashboard.cmd satu kali dari folder instalasi Blogger.'
    Write-Host 'Jika ada publikasi uncertain, cocokkan dengan Blogger terlebih dahulu; jangan langsung retry.'
    exit 0
} catch {
    Write-Host ("DIBLOKIR: " + $_.Exception.Message) -ForegroundColor Yellow
    exit 1
}
