# RC70 — Data reliability

RC70 preserves the current private workspace and JSON format. No path is tied to
the installation directory, and no conversion to SQLite is performed.

- Atomic replacement: write a unique temporary file in the same directory, flush
  its content, rename into place, and attempt to flush directory metadata on
  supported POSIX systems. Windows does not support the directory flush via
  Node; this is crash-resistant, not a guarantee against hardware failure.
- The Studio, legacy config, account credentials, blog list, schedules, admin
  and Search Console tokens use validated JSON storage and exclusive short-lived
  per-file writer locks. Corrupt data is not assumed empty or overwritten.
- Studio article updates and publication intent use a compare-and-swap on the
  existing article while holding the store lock. A second process must not
  silently replace an article changed by the first. Longform project saves
  compare revisions in the transaction; schedule add/remove also mutate inside
  a lock. The RC68 workspace singleton remains required.
- Only articles and longform projects keep one previous validated generation
  (private file <collection>.json.previous). No automatic restore; a previous
  record may lack an already-accepted remote post ID. It is included in encrypted
  snapshots and increases private storage usage. Credentials are not duplicated
  into rolling previous copies by RC70.
- Operations → Periksa integritas data (under Server & Integrasi) and MCP
  check_storage_integrity report basic JSON/store issues without disclosing
  contents, and are independent of article listing. A detected issue on startup
  prevents automatic background workers; after correcting the issue restart.
  The scanner is bounded, not a comprehensive schema/referential audit.
- All lock files refer to the private data file, not a fixed installation path.
  A crash can leave a .store.lock. Stop all servers/CLI writers, verify the
  owner is no longer running, review live files and encrypted backups, then
  remove only the confirmed stale lock. Do not clear an active lock.

## Recover a previous snapshot safely

Stop server and workers first. Run from any installation folder, providing a
NEW destination outside the private data folder:

```powershell
node scripts/recover-store.cjs articles "D:\Recovery\articles-review.json"
node scripts/recover-store.cjs longform-projects "D:\Recovery\books-review.json"
```

The destination's parent must already exist. The tool exports a valid previous
generation, never overwriting an existing destination or modifying live data.
Keep exports confidential. Compare prior and current data offline and reconcile
Blogger Post IDs before restoring anything that can trigger a remote write.
Use encrypted Migration Manager backups for full restore and staging.

Limitations: this release retains whole-file synchronous JSON, does not provide
multi-collection ACID transactions, and does not enforce revision checks on
every older subsystem. It does not meet an independently measured 5,000-article
latency target yet. Windows and real provider UAT remain required.
