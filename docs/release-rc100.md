# RC100 release and acceptance guide

## Packages

- Lite Cumulative Patch: all source changes RC1–RC100, no bundled Windows binaries. Requires compatible Node.js and installed dependencies (Install-and-Start.cmd will install locked dependencies when required). Preserves existing bundled runtime if present.
- Universal Cumulative Patch: GitHub Actions builds this ZIP with portable ImageMagick 7 and the Node.js patch launcher. It retains existing data; dependency installation may still be required.
- Windows x64 Setup: GitHub Actions builds an unsigned Inno Setup installer with Node.js 24, locked dependencies and ImageMagick 7. Install in an empty/new folder, not over an existing install. The workflow verifies startup, WebP processing, API authentication and dashboard assets before publishing. RC100 remains a release candidate.
- Source archive: source only, including the Windows CI workflow. Not an executable or standalone runtime.

## Upgrade an existing installation

1. Stop the dashboard process and leave the Cloudflare tunnel unchanged. Wait until port 1826 is no longer listening. Do not remove a workspace lock without checking its owner and recovery.
2. Backup private state (the Windows user's .blogger-publisher directory) and the actual application/workspace, including .env and draft data; verify the backup. Protect these files.
3. Extract the patch to a separate folder. Run Apply-Patch.cmd. Enter your actual app folder (e.g. D:\Apps\Blogger) rather than a fixed C: or Documents path. Review the detected path and confirm. The patch backs up files it replaces; verify the destination and backup.
4. If the patch indicates dependencies are needed, run Install-and-Start.cmd in the existing app directory. Otherwise launch Start-Dashboard.cmd. Supply your original separate workspace path if applicable.
5. Run Verify-Dashboard.cmd from the extracted patch. Confirm /api/status reports 1.6.0-rc.100. Verify the public tunnel points to the same local port. Refresh the page with Ctrl+F5.
6. Do not publish test content to an existing blog without permission.

## Migration

See docs/migration-rc62.md and docs/recovery-rc73.md. Pause jobs, resolve uncertain publication receipts before resuming, back up app and private state, restore to the intended user and workspace on the new VPS, reuse the OAuth redirect domain if unchanged, and validate credentials, blog IDs, scheduled posts, and cloudflared routing. Never run two servers against the same workspace simultaneously.

## Muse and Codex live acceptance prompt

Connect to the existing Blogger Publisher Pro MCP endpoint using the user's assigned credential. Run health_check, list_tool_groups and list_accounts. Confirm server version 1.6.0-rc.100 and catalog size (full access: 351 tools; scoped keys may see fewer). Inspect authorized blog scope, schedule, migration, storage integrity, image processor capabilities and publication queue. Do not expose secrets, write data or publish.

For an authorized test blog, report an existing news draft's get_news_pipeline_status and validate_article_media. Use publish_dry_run to inspect outgoing title structure, image, caption, provenance, video markup, and article layout. Verify published news media only for an existing live post; report missing or inconclusive findings. Do not download or rehost unlicensed media.

With separate user approval only, create one uniquely titled test draft through a real writing-task claim and complete_writing_task with newsMedia (authorized image or official embed/link). Check duplicate completion returns the same ID; do not publish. Report results, tool names, version and reproducible errors in JSON with sensitive fields removed.

## Release evidence

Local regression coverage verifies portable paths, RC2/RC62 upgrades, data preservation, malformed manifest rejection, media validation, task retry, 30-blog simulation and scoped MCP. Local mocks are not live provider acceptance or Windows binary testing. The GitHub Windows job must succeed before claiming a working standalone installer. Compare release ZIP checksums against the published SHA256SUMS.txt.
