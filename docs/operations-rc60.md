# RC60 — Operations
RC56–60 are delivered as one cumulative release candidate. Diagnostics are local by default, not a guarantee of remote publication.

- Diagnostics: server version, uptime, storage, process memory and lifetime CPU, account counts and queue holds. Use `test_blogger_connection` for an opt-in read-only Google API request per registered blog; quota remaining is unknown. `check_token_expiry` only checks cached metadata, never exposes credentials.
- `publish_dry_run` checks the local article and intended operation without remote mutation. Queue failures are held persistently; only explicitly pre-write 502/503/504 failures get up to three delayed retries. Uncertain sends must be reconciled before retry. Releasing a non-uncertain queued item requires explicit confirmation and may let an active schedule send it.
- Advanced SEO: lexical keyword overlap, local link inventory, missing alt, JSON-LD syntax, age-based review. This does not measure SERP rankings or test external HTTP links. The renderer removes script tags.
- Local reports: 1/7/30 calendar days WIB, last 500 activity entries, CSV (Excel compatible). Counts are not proof of remote delivery. Telegram alerts are optional; configure `BP_TELEGRAM_BOT_TOKEN` and `BP_TELEGRAM_CHAT_ID` in the server environment and restart. The initial snapshot is a baseline. New publication failures are summarized without titles or credentials; deduplicated with five-minute cooldown. No automatic resend for ambiguous alerts.
- Dashboard: Server & Integrasi → Diagnostik & operasi; choose account/blog and enter the Studio article ID for scoped actions.

## Offline private backup (Windows)
Stop the dashboard and all workers first. Use the same Windows user profile as the server. Choose an existing backup parent directory outside private data. Protect the backup passphrase. Do not upload credentials or plaintext restore files to GitHub.
From the installation folder (any path), PowerShell:
```powershell
$secure = Read-Host "Backup passphrase (14+ characters)" -AsSecureString
$env:BP_BACKUP_PASSWORD = [Net.NetworkCredential]::new('', $secure).Password
node .\scripts\private-backup.cjs create "D:\backups\blogger-private.bpb" "$PWD"
node .\scripts\private-backup.cjs verify "D:\backups\blogger-private.bpb"
Remove-Item Env:BP_BACKUP_PASSWORD
```
If Node is bundled, substitute `& .\runtime\node.exe` for `node`. The optional workspace argument is the location of the .env to include. The encrypted archive includes private home data and that .env only, not arbitrary workspace files, media or articles stored elsewhere. Limit 128 MiB/20,000 files. AES-256-GCM and scrypt; archive cannot be decrypted without the passphrase.
To stage restoration, set the passphrase as above and use `node .\scripts\private-backup.cjs restore "D:\backups\blogger-private.bpb" "D:\restore-review"` with a nonexistent destination. No live overwrite. Review and reconcile remote publication records and pause schedules before migrating; the staging files contain secrets and must be protected. Existing dashboard JSON backup remains non-credential.
## Patch selection
Lite cumulative ZIP omits Node runtime; requires Node already in PATH (or append your installed runtime folder to PATH before opening the patch). Universal ZIP bundles runtime. Setup EXE is for new/empty destinations. All preserve the existing user data and support arbitrary install paths. RC60 remains a release candidate pending real VPS/account UAT.
