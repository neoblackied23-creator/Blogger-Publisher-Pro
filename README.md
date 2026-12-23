# Blogger Publisher Pro

Private self-hosted publishing workspace built on [irfnrdh/blogger-publisher](https://github.com/irfnrdh/blogger-publisher) (MIT).

## v1.5.0-beta.1 — Integrated dashboard

- Multi-account Google Blogger and blog selection.
- Article Studio: per-blog local Markdown drafts, edit, submit to Blogger as draft, or explicitly publish; list remote posts.
- AI Writer: Gemini, OpenAI, Anthropic, and a configurable OpenAI-compatible chat completion endpoint. Model ID and API key are supplied by admin. AI output remains an editable draft.
- Scheduler: cron and timezone; each run publishes one **explicitly queued** article for the selected account and blog. Pause/resume included. Server must remain running; missed jobs are not backfilled.
- Image CDN: Google Drive, ImgBB, Cloudinary, GitHub + jsDelivr; settings and manual public image upload (max 5 MB). Existing environment values take precedence. GitHub CDN requires an authorized public image repository, not this private project.
- Analytics: local operational metrics/log and on-demand Blogger pageviews where available.
- MCP: authenticated, stateless Streamable HTTP POST at /mcp with nine multi-account Studio tools. Use Bearer API Key or X-API-Key. Original STDIO CLI can operate with BLOGGER_ACCOUNT_ID set to the specific legacy account.
- API and CLI compatibility preserved. No external account, CDN, AI or Blogger publishing tests have been executed with real credentials.

## Windows installation

1. Stop the previous API server with Ctrl+C; keep the whole existing workspace and home account storage.
2. Download the repository ZIP (requires GitHub sign-in), extract to C:\BloggerPublisherPro.
3. Double-click `Install-and-Start.cmd` (Node.js 24 recommended). After the first successful installation, use `Start-Dashboard.cmd`. Alternatively, run the commands below in CMD:

```cmd
cd /d C:\BloggerPublisherPro
scripts\setup-windows.cmd
scripts\start-dashboard.cmd
```

Use an alternative workspace via `scripts\start-dashboard.cmd "D:\MyWorkspace"`.

Open http://localhost:1826. Use your **existing** API key from `%USERPROFILE%\.blogger-publisher\api.key`. Login sessions expire; secrets are not sent in dashboard configuration responses or stored in browser storage. New Studio data lives in `~/.blogger-publisher/studio`, separate from your current account files. Do not commit or share this directory.

Account addition must be completed in the server computer's local browser with Google OAuth redirect URI `http://localhost:1826/api/accounts/_callback`. Existing .env configuration is read from your chosen workspace. Legacy CLI OAuth uses port 3030 callback; no reauthorization is required for existing authorized accounts.

## MCP & tunnel

Use `http://localhost:1826/mcp` locally, or your Cloudflare Tunnel HTTPS hostname with suffix `/mcp`. Client must support stateless MCP Streamable HTTP and supply `Authorization: Bearer <your server API key>` or `X-API-Key`. This beta has not been verified against Muse. If the client requires OAuth, SSE or Cloudflare Access service-token headers, compatibility must be validated.

Before exposing the service remotely configure Cloudflare Access, HTTPS and a client authentication method. Restrict access to the server; do not publish keys or embed them in a URL. Credential configuration and Google OAuth addition are local-browser only.

## Validation and limitations

Run `npm test` after dependency installation. Automated tests use fictional credentials and mocked external requests. Real Google OAuth, actual publishing, provider quota/credentials, CDN upload, pageviews and Muse/Cloudflare integration require live testing after installation. Dashboard Studio manages its own drafts; it lists but does not edit or delete existing posts created outside Studio. If an insert's outcome is uncertain, the article is blocked from retries until manually reviewed in Blogger; recovery UI is not included in this beta. Analytics reports actual available pageviews and local Studio counts, not MGID income. No background auto-generation is enabled: AI drafts require review and intentional queuing.

## License

MIT, original copyright © 2026 @irfnrdh - Irfannur Diah (or respective authors). Baseline imported from upstream commit `9e51b9740b340c96be7aa93159d1c3532906c9f3`. See [LICENSE](LICENSE).
