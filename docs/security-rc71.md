# RC71 security hardening

## MCP credentials
Open **Server & Integrasi → Akses konektor MCP**. Name a connector, choose profile, optionally set expiry (1–365 days), and enter the dashboard admin password. Copy the generated key once and provide it directly to the MCP client using X-API-Key or Bearer authentication. Never paste the key in a public conversation or commit it. Key hashes, labels, scope, timestamps and revocation state are stored in private studio storage; plaintext named keys cannot be recovered. Rotate by issuing a new key, updating the client, verifying it, and revoking the old key.

- **Full workspace:** all 314 tools, including publication and automation; suitable for trusted Muse instances or Codex when instructed.
- **Read-only:** allowlisted local article, blog, remote post and system read diagnostics; no publication tools.
- **One blog read:** only allowlisted reads and the selected account/blog.
- **One blog write:** allowlisted reads and article creation/edit/queue/send/publish within the selected blog; usual confirmation arguments remain required. This does not grant social/WordPress/longform operations.
- Existing legacy key is unchanged and active by default, with full workspace access. Optional legacy disable affects MCP only. Old REST API continues to use its original key, not named MCP keys. Use only trusted clients, HTTPS and appropriate Cloudflare policies. Scoped keys are not complete multi-tenant account isolation.
- A revoked/expired key cannot start a new MCP request; revocation does not cancel an already running request or previously scheduled job. Key last-used is recorded at most every five minutes. A separate named-key idempotency namespace avoids accidental collisions; changing key creates new namespace, so reconcile uncertain requests first. Do not disable legacy until clients are migrated. Admin can re-enable it.
- No new dashboard approval is imposed on full-access Muse; user prompt/workflow can still specify operating boundaries.

## Legacy Markdown publish and scheduler
HTTP /api/publish and legacy scheduled Markdown jobs now accept existing Markdown files in approved content directories relative to the server working directory: articles, content, drafts, books, novels. This affects file-based legacy API and scheduler, not Studio drafts, MCP articles or CLI direct publishing.
For another location, add explicitly approved absolute **content directory** paths via BP_PUBLISH_ROOTS (semicolon on Windows, colon on Linux). Example in PowerShell before launching from the real installation directory:
```powershell
$env:BP_PUBLISH_ROOTS = "D:\Content\BlogA;E:\My Articles"
node .\bin\serve.js
```
For persistent startup, configure the variable in the server account/service environment, then restart the service. No installation path is fixed. Never allow a whole home, install root, drive root, hidden folder, credential or backup directory. Existing scheduled paths are rechecked at run time; update the root configuration before upgrading if they use other folders. Symlinks cannot escape approved roots; approved images are PNG/JPEG/GIF/WebP. Remote Markdown status=deleted no longer deletes posts or files; direct CLI manual operation remains available. Do not give remote clients write access to content directories themselves.

## Scope and limitations
Remote Blogger dashboard OAuth remains unchanged. Local legacy callbacks require actual loopback, localhost host, and no proxy headers. Historical OAuth credentials and legacy key keep their existing storage design; no new encryption at rest is claimed. Named keys are SHA-256 hashed. Running a real VPS, browser-based OAuth, Windows installer and third-party publishing remain UAT checks. This release does not modify a live blog or disable Cloudflare.
