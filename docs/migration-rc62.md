# RC62 — Moving to another VPS

The installation folder and workspace can be anywhere; private data is under the Windows user's home in .blogger-publisher. Keep the same Google OAuth client and HTTPS hostname if possible, and register the correct callback URI if changing hostname. Google may require reauthorization (for example after a revoked/expired token). The Cloudflare tunnel/service, external credentials or files outside the archive, OS task scheduler and external application sessions are not migrated automatically.

## Final backup on old VPS
1. Pause scheduling in all external clients (including Muse/Codex); reconcile all running/uncertain publications with the destination services. Stop the dashboard **and its supervisor/auto-start**, plus any separate CLI/worker instances. The CLI detects a listening service on localhost:1826 only; manually check any custom ports.
2. Run scripts/Enable-Migration.cmd from the installation. Optional: restart the dashboard with its original workspace; Settings > Migration Manager lets you download or verify encrypted backups and optionally upload to Google Drive. The server blocks publishing, MCP and scheduled workers when started locked. Do not restart old workers.
3. Alternatively, use PowerShell from the installation folder with the server stopped:
   
```powershell
$env:BP_BACKUP_PASSWORD = [Net.NetworkCredential]::new('', (Read-Host 'Backup passphrase' -AsSecureString)).Password
& .\runtime\node.exe .\scripts\migration.cjs create "D:\backups\migration.bpb" "D:\oldworkspace"
& .\runtime\node.exe .\scripts\migration.cjs verify "D:\backups\migration.bpb"
Remove-Item Env:BP_BACKUP_PASSWORD
```

If using an npm installation, replace .\runtime\node.exe with node. Use an existing backup parent directory. Store the archive off the VPS and the passphrase separately. AES-256-GCM with scrypt and file SHA-256 validation; no plaintext credentials in the download. Limit 128 MiB unencrypted data / 20,000 files; dashboard verification accepts archives up to 48 MiB. Includes private data and workspace .env, articles, content, media, drafts, exports, books, novels, images; no symlinks. Back up other/custom paths and oversized files separately using encrypted storage.

Drive upload is manual and only sends the encrypted archive; requires a selected authorized Google account, enabled Drive API and adequate OAuth scope. It does not alter sharing. Check its existing sharing settings and verify downloaded archive before relying on it.

## New VPS restore
Install RC62 (or compatible newer version) in an empty application folder. Stop all dashboard/worker processes. Use the same Windows user that will run the application. Verify first; restore to a **new, nonexistent** workspace folder whose parent exists. The home data directory will be restored, and existing home data is retained in a dated/unique sibling only if explicitly allowing replacement.

```powershell
$env:BP_BACKUP_PASSWORD = [Net.NetworkCredential]::new('', (Read-Host 'Backup passphrase' -AsSecureString)).Password
& .\runtime\node.exe .\scripts\migration.cjs verify "D:\backups\migration.bpb"
& .\runtime\node.exe .\scripts\migration.cjs apply "D:\backups\migration.bpb" "D:\newworkspace"
Remove-Item Env:BP_BACKUP_PASSWORD
.\Start-Dashboard.cmd "D:\newworkspace"
```

If private data already exists, append --replace-existing to apply only after reviewing the destination and ensuring a separate backup. Restore keeps migration lock active. Review account/blog counts, queued/uncertain jobs, and old absolute file paths (these are not remapped automatically). Review external schedules and logs offline, or via your separate backups, before resuming; running jobs must not be assumed unsuccessful. Repoint the existing Cloudflare hostname/tunnel to the new VPS, stop the old connector and all old writers, verify authorization, then stop the locked dashboard and run scripts/Resume-After-Migration.cmd. Only confirm cutover after reconciling queues and ensuring no duplicate workers; restart and test a small draft. The restored API key enables existing MCP config to keep working provided hostname, access policies and credentials remain valid.

## Optional daily local snapshots
Set BP_AUTO_BACKUP_DIR to an existing directory outside the workspace and private data and BP_AUTO_BACKUP_PASSWORD to a strong backup passphrase (14+ chars) in the Windows user/service environment; protect access to that environment. Restart dashboard. Best-effort once daily while running, keeps at most seven archives (stops saving, never deletes automatically). Copy archives securely off VPS and verify regularly. These live snapshots are not guaranteed transaction-consistent and do not replace a stopped/locked final migration backup.
