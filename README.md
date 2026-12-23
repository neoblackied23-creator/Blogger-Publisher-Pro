# Blogger Publisher Pro

Private development project for a self-hosted Blogger dashboard, built on [irfnrdh/blogger-publisher](https://github.com/irfnrdh/blogger-publisher).

## Current status

Baseline source imported from upstream commit `9e51b9740b340c96be7aa93159d1c3532906c9f3` (v1.3.4). **v1.4.0** introduces a first web dashboard on the existing local API server. Account discovery, authorization initiation, blog refresh, and schedule overview are supported. Full Google OAuth and Windows/tunnel operation require validation with a real account.

## Start the dashboard (Windows)

1. Stop the old server with Ctrl+C. Download/extract this private repository or clone it after signing in to GitHub (do not copy credentials into it).
2. In the source directory, run `npm ci` (Node.js 24 recommended).
3. From the existing workspace, run the new CLI, for example:

```cmd
cd /d C:\BloggerPublisher
node C:\BloggerPublisherPro\bin\cli.js serve
```

Open <http://localhost:1826>. Sign in with the existing key from `%USERPROFILE%\.blogger-publisher\api.key`. The app uses an expiring, HttpOnly session cookie; the API key is never persisted in browser storage. The old CLI and X-API-Key API still work.

Use **Akun & Blog** to select an account, view its cached blogs, initiate Google authorization, or refresh a selected account's blogs. Google authorization must be started on the server computer with the local browser and the registered callback `http://localhost:1826/api/accounts/_callback`. Every account has its own credential store. Existing accounts and workspace files are not replaced.

The scheduler screen is read-only in this version. AI Writer, article editor, CDN manager, and remote MCP setup are not implemented yet.

Before exposing via Cloudflare Tunnel, use HTTPS and restrict access with Cloudflare Access. Do not expose an unauthenticated endpoint or edit existing credentials. Dashboard connect-account is local only.

## Tests

Run `npm test` for local API, dashboard login/session, multi-account data isolation, OAuth-start and logout tests with fictional credentials. No real Google account is contacted.

## Development targets

- v1.4.0 — Secure responsive dashboard and API status.
- v1.4.1 — Multi-account and blog manager.
- v1.4.2 — Article editor and publishing manager.
- v1.4.3 — AI writer with configurable providers.
- v1.4.4 — Scheduler and publishing progress.
- v1.4.5 — Image CDN manager.
- v1.4.6 — MCP/Muse integration.
- v1.4.7 — Analytics and activity log.
- v1.5.0 — Integration testing and stable release.

## Baseline usage (upstream CLI)

Run `npm ci` in a local source checkout. Run the existing CLI from the intended workspace (e.g. `C:\BloggerPublisher`) using the path to the cloned repository's `bin/cli.js`. The existing API serves on localhost:1826 when started using `serve`. Preserve existing local account configuration under `~/.blogger-publisher` and workspace `.env`.

Never commit credentials, refresh tokens, API keys, or local article data. Keep the API authenticated and review tunnel access before publication.

This initial import includes the CLI, engine, API, MCP, dependency files, article template and original MIT license; the upstream documentation website, image assets, Obsidian plugin, and release workflows were intentionally not imported.

## License

MIT — see [LICENSE](LICENSE). Original copyright © 2026 @irfnrdh - Irfannur Diah (or respective authors).
