# RC68 — Stability and legacy publication recovery

## Scope
RC68 is a local development checkpoint. The modern Studio/MCP catalog remains compatible (309 tools). This is not a promise of exactly-once delivery across Blogger, independent files, multiple VPSes, or independent API clients.

- One dashboard server per private data directory (even when listening on different ports). Runtime lock is in the existing private directory, NOT an installation path restriction.
- Legacy scheduler skips overlapping executions for the same Blogger blog in one process; individual file publications hold an exclusive local filesystem lock across processes.
- Legacy Markdown insert writes a durable intent journal next to the source before sending: `.filename.md.bp-publish.json`. No automatic retry of an unresolved insert. Once Blogger returns an ID, record it before optional title/slug patch. Existing remote state transitions are verified and an unconfirmed remote delete does not remove the local file.
- Blogger writes have request timeouts and automatic retries disabled. Studio rejects a mismatched response blog ID and activity log failure does not alter the publication result.
- Automatic backup records most recent success and reports limit/failure; optional rotation only after verifying a new encrypted archive. Default does not delete backups. Set `BP_AUTO_BACKUP_ROTATE=true` intentionally to enable rotation (seven archives, same passphrase). Invalid/unverifiable old archive remains for review.

## Legacy recovery
If a publication result is uncertain, first stop any scheduler or worker that is operating on that file. Keep all .bp-publish.json journal files and check the actual blog in Blogger. Never blindly repeat insert or clear unresolved journals.

Once the actual Post ID is verified, run:
```powershell
node bin/cli.js recover-publication "D:\Your Workspace\articles\article.md" --account ACCOUNT_ID --blog BLOG_ID --post-id POST_ID
```
The recovery verifies remote blog, ID, title and exact content hash; only links the local file and clears the unresolved journal. No remote write occurs. If Blogger normalized the HTML, the strict hash can reject the recovery: review manually rather than guess. If no post exists, review the original attempt and safely archive the journal before allowing a new insertion; never infer absence from a failed request or a missing local ID. Do not move/copy unresolved Markdown independently of its journal. STDIN uses an exact-input fingerprint in private data (identical successful input is skipped); for recovery and editing, prefer files.

## Crash recovery of runtime locks
Normal exit releases the lock. A forced crash may leave `server-worker.lock` in the user's existing private data directory or a `.bp-publish.json.lock` alongside a published file. The lock records PID and timestamp. Stop **all** workers accessing that data, verify no live owner or pending remote operation, and only then remove the *runtime lock* if confirmed stale. Keep the publication journal. No automatic age-based lock stealing. This intentional fail-closed behavior also applies after an unexpected VPS reboot. Runtime locks are excluded from newly created backups; journals are retained in included data folders. Locks are local filesystem safeguards, not distributed fencing.

## Remaining limitations
Legacy REST path restrictions, auth key scopes, storage transaction migration, interrupted provider retries, automatic Blogger reconciliation, full backup portability and remote account UAT remain further roadmap work. Independent standalone legacy MCP post creation is not converted into a journal-backed file publication by RC68.
