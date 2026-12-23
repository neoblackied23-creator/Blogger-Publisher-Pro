# Blogger Publisher Pro

Private development project for a self-hosted Blogger dashboard, built on [irfnrdh/blogger-publisher](https://github.com/irfnrdh/blogger-publisher).

## Current status

Baseline source imported from upstream commit `9e51b9740b340c96be7aa93159d1c3532906c9f3` (v1.3.4). Dashboard v1.4.0 is planned, not released or tested yet.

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
