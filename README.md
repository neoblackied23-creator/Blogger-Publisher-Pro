# Blogger Publisher Pro

Private self-hosted publishing workspace built on [irfnrdh/blogger-publisher](https://github.com/irfnrdh/blogger-publisher) (MIT).

## Product roadmap

- [Long-form references and roadmap](docs/longform-reference-roadmap.md) — three GitHub references supplied by the user.

- [SEO Writing & Content Studio — feature reference and proposed roadmap](docs/seo-writing-reference.md) (24 Dec 2026). This is a requirements reference, not shipped functionality.

## Windows standalone installer (x64)

Download the Windows setup executable from [Releases](https://github.com/neoblackied23-creator/Blogger-Publisher-Pro/releases/latest) after the Windows installer workflow finishes. It packages Node.js 24 and the locked application dependencies, so normal startup needs no separate Node or npm installation. Choose a new/empty destination (the default is under the current user's LocalAppData). Existing installations should use the cumulative patch. Start the dashboard from the Start Menu or Start-Dashboard.cmd; use your original Windows profile and workspace if migrating private data. The executable is unsigned; verify SHA256SUMS.txt before opening. Source and Windows smoke test are in the standalone workflow. RC67 is a release candidate pending real-account UAT.

## v1.6.0-rc.72 — MCP optimization

Optional focused tool discovery, text-only responses, summary article pages, prebuilt catalogs and bounded MCP tool concurrency. The original URL and 314 tools are retained. See [RC72 MCP optimization](docs/mcp-rc72.md). Local development checkpoint, not a new public release.

## v1.6.0-rc.71 — Security hardening

Optional named MCP credentials with full, read-only and single-blog profiles, revocation and expiry. The existing key remains active by default. See [RC71 security guide](docs/security-rc71.md), including the updated legacy Markdown file policy. Local development checkpoint; no new public release.

## v1.6.0-rc.70 — Data reliability

See [RC70 storage guide](docs/storage-rc70.md) for validated atomic storage, protected article and longform revisions, integrity checks and offline previous-generation exports. Existing JSON data is retained; this is a local development checkpoint.

## v1.6.0-rc.69 — Blogger metadata sync

See [RC69 sync guide](docs/blogger-sync-rc69.md) for scoped read-only metadata reconciliation, optional per-blog periodic checks and link index protection. Local development checkpoint; cumulative release planned for RC80.

## v1.6.0-rc.68 — Publication stability

See [RC68 recovery and stability guide](docs/stability-rc68.md) for persistent legacy publication journal, server worker lock, scheduler overlap prevention and verified opt-in backup rotation. This development checkpoint is not yet the RC80 cumulative release.

## v1.6.0-rc.67 — Cumulative publishing upgrade

Upgrade directly from RC62 (or supported older releases) using the cumulative patch: extract separately, run Apply-Patch.cmd, select the actual application folder, stop the old server and confirm. Preserve your existing Windows profile and workspace; never overwrite an existing install using the standalone EXE. RC63–RC66 changes include heading normalization, internal links, Humanizer, optional FAQ schema, featured image selection and Muse Auto Blogging. See CHANGELOG for details.

## v1.6.0-rc.62 — Migration Manager

Encrypted private backups, staged restore into a new workspace, migration mode blocking workers and MCP, optional manual Drive upload and daily local snapshots. See [migration guide](docs/migration-rc62.md).

## v1.6.0-rc.61 — Google account and blog discovery

Connect Google from the HTTPS dashboard, preview authorized Blogger destinations and save selected blogs. Configure a dedicated Web OAuth client once. See [Google connection guide](docs/google-blogger-connect.md).

## v1.6.0-rc.60 — Operations, queue safety and backup

See [RC60 operations guide](docs/operations-rc60.md) for deep diagnostics, read-only Blogger connectivity test, dry-run, held queues, encrypted private backup, SEO audit, CSV and optional Telegram reports. Lite cumulative patch is available from the Windows release workflow.

## v1.6.0-rc.55 — Muse reliability and publishing workflow

Includes RC51–RC54 and a Windows standalone release. See [MCP reliability guide](docs/mcp-rc55.md) for optional idempotency keys, compact health, filtered catalog, metadata, pagination and workflow status. Existing clients can still use the original text payload and tool names. No live publishing was performed during testing.

## v1.6.0-rc.50 — Integrated release candidate

RC50 combines the previously shipped features. Use the Universal Cumulative Patch to update RC1–RC49 (also permits reapplying RC50) from the real installation folder. For a separate, empty folder, use Install-New.cmd and then Install-and-Start.cmd. Node.js 24 LTS and npm are required. Keep the original Windows user profile and workspace to retain credentials, tokens, schedules and manuscripts. Back up the private data directory and workspace separately before upgrading. No cloud or platform credentials are embedded in the patch. Verify-Dashboard.cmd checks the running version, all declared assets, key menus and unauthenticated rejection of API/MCP. External platform publishing and provider behavior still require authenticated live account tests.

## v1.6.0-rc.49 — Publishing Center

Select a book or novel, set rights, categories, ISBN/GGKEY, KDP Select and translation disclosure, and review independent destination checklists. Export a local ZIP (extract it first), targeted EPUB with selected embedded cover, KDP DOCX, or QuarterFull chapter text. For PDF use the print preview and Save as PDF; review pagination and cover separately. The system tracks submitter-reported title and QuarterFull chapter statuses with freshness markers; no remote upload, platform validation, or publishing credentials are implemented. Google automated content fetching requires separate publisher setup; the dashboard does not expose manuscripts for fetching. Validate EPUB using EPUBCheck or Kindle Previewer. Official references: [KDP formats](https://kdp.amazon.com/en_US/help/topic/G200634390), [KDP disclosure](https://kdp.amazon.com/en_US/help/topic/G200672390), [Google Play Books file requirements](https://support.google.com/books/partner/answer/3424254), [QuarterFull authors](https://authors.quarterfull.io/id/).

## v1.6.0-rc.48 — Series Manager

Use Series Manager to create a book collection or novel series, save a shared bible, attach existing projects or create new volumes, reorder, and maintain each volume’s editorial status and goal. Review saved chapter summaries/memory and approve a concise recap tied to the current project revision. New outline/writing/continuity tasks use a bounded shared bible and up to ten preceding current recaps. No future volume or raw prior manuscript is sent; stale recaps are excluded. Existing task prompts and manuscripts remain unchanged.

## v1.6.0-rc.47 — Market & Keyword Research

Open Market Research to save independent research for an article, book or novel. Use the Muse research prompt, record candidate keywords, comparable titles/URLs, dates, observations and original angles. Observations are submitter-reported, not live or independently verified. Use a selected idea to create a new novel/book project or article dossier, or copy article ideas into a selected blog keyword bank. This does not generate or publish content. Google Play Books preparation is planned for RC49.

## v1.6.0-rc.46 — Illustration Studio

In Novel/Book Studio, save visual style, select a chapter, prepare a prompt for Muse, upload authorized PNG/JPEG or generate with configured OpenAI Image API (explicit consent). Choose chapter start/end for each version, or detach/delete. Export EPUB/DOCX/HTML includes selected illustrations, ZIP includes image files and placements; Markdown is text-only. Limit 60 versions, 50 MB stored, 20 selected images / 20 MB. Review final layout and AI-origin metadata before publishing. No automatic provider retries or platform upload.

## v1.6.0-rc.45 — Language Settings & Prompt Library

Settings → Bahasa konten default: English (en) by default, Bahasa Indonesia (id) next, other BCP 47 codes supported. Article fields inherit the blog/preset/profile/default unless explicitly overridden. New Book/Novel projects use the default, existing projects retain their language. Optional output-language override for manuscript AI tasks. Settings → Prompt Library: reusable editorial profiles with scope, role and instructions. Bind a snapshot to Book/Novel or select a profile in AI Writer. No additional credit system or implicit publication rights.

## v1.6.0-rc.44 — Research Library & Disclaimer Generator

Keep project-specific research, quotes, notes and sources, retrieve relevant entries as advisory AI context, and optionally include selected references in exports. Search existing blog research dossiers and copy sources into manuscripts. Generate editable Indonesian or English disclaimer templates; save a front/back disclaimer page and optional DOCX/HTML print footer. EPUB has a disclaimer page rather than repeated footer. No external verification, legal assurance or new AI charges for template generation.

## v1.6.0-rc.43 — Manuscript Import Studio

Import authorized TXT/Markdown/DOCX/EPUB from either manuscript studio. Preview extracted text and chapter order, select and rename chapters, confirm source rights and AI origin, then create a project or append to the current revision. No external calls; originals remain on your computer. DOCX/EPUB are text conversions, not layout-preserving migrations. Limits: 4 MiB file, 200 chapters, 100,000 characters/chapter and 1,000,000 total; encrypted/DRM and unsupported archives rejected. MCP accepts TXT/MD text up to 100,000 characters.

## v1.6.0-rc.42 — AI Quality Review & Auto Revision

Review a saved chapter or scene (up to 12,000 characters) for seven editorial dimensions and evidence-linked findings. Select findings to generate a revision proposal, compare and explicitly apply. Batch and Director offer optional review and a single automatic revision pass before memory and continuity. AI scores are subjective, not verified fact checks. Existing Muse connection or configured direct provider; provenance and previous versions are retained.

## v1.6.0-rc.41 — Author Voice and Natural Editing

Save reusable writing profiles in Novel/Book Studio, bind a revision snapshot to a manuscript, and select a profile for article revisions. Humanize a complete chapter or scene up to 12,000 characters, compare text metrics and retain original versions. Batch editing of existing chapters requires explicit confirmation; optionally humanize new drafts before memory and review. Uses the existing Muse connector or configured AI provider; results require editorial judgment and preserve AI provenance.

## v1.6.0-rc.40 — Dynamic Memory Bank
- Project-scoped chapter memory snapshots: summary, events/facts, character states, relationships, world rules, timeline, and open/resolved plot threads. Manual editing or advisory AI/Muse extraction from saved chapter text; previous five snapshots retained. Revisions and source SHA-256 identify stale records, which are excluded from writing context. No manuscript alteration.
- Bounded memory context (up to approximately 4,000 characters) prioritizes unresolved prior threads and recent fresh chapter memories. Explicit coverage/manifest, no future memory; exact normalized label matching, no semantic resolution guarantee. All memory is advisory, not canon verification; older details can be omitted by budget.
- Extraction uses full saved text up to 24,000 characters, otherwise marked first/last excerpts. Muse uses existing claim/complete/apply; direct configured provider may cost API usage. Opt-in batch/Director memory stage persistently generates and applies memory before the next chapter, with explicit retry or skip on failure. Additional AI call per written chapter; no automatic publication. Old records remain available for review.
- Three additional MCP tools (228 total). Existing endpoint, login and API key unchanged. No final cumulative patch.

## v1.6.0-rc.39 — AI Creative Director
- Durable original novel/book workflow using the existing Muse MCP task claim/complete contract or configured direct AI provider. Two modes: review the outline before append, or automatically append and write the expressly confirmed finite scope of 1–40 new chapters.
- Director stages: structure planning, outline approval (review mode), write new chapters with existing batch worker, optional per-chapter continuity review, readiness summary. Existing chapters are not rewritten; scenes are plans, not separately generated drafts. User instructions guide generation. No automatic research fetching, humanize, artwork generation, formatting change or publication in this release.
- Persistent project-scoped director and task/batch IDs, one active director per project, existing standalone batch conflict guard, pause/resume/cancel, explicit retry for failed/interrupted/stale outlines, existing batch controls for chapter failures. Existing revision checks and claim leases protect against inadvertent duplicate work. Multiple Muse connectors can use the same endpoint and existing API authentication; no new Muse login or account-specific permissions.
- Four MCP tools (225 total); no extra server, tunnel, credits or final cumulative patch. Direct provider charges may apply; Muse must poll and complete tasks and server must run for progress.

## v1.6.0-rc.38 — Manuscript Formatting Studio
- Per-project revision-checked interior layout and front/back matter: title/subtitle, copyright, dedication, preface, acknowledgments and author biography; selectable visual contents, five trim sizes, font, point size, line height, symmetric margin, alignment, indentation, chapter breaks and page numbering.
- EPUB navigation always available, reflowable CSS and optional visible contents, Markdown heading/bold/italic and scene break support. DOCX includes page dimensions, margins, heading styles, static contents list (no computed page numbers), optional PAGE footer and front/back matter. Unsupported Markdown remains plain text; no remote image fetching or embedding.
- Authenticated, script-free print HTML preview plus HTML file download and KDP ZIP interior HTML. Use browser print to save PDF (no new server browser dependency), turn off browser default headers/footers and inspect final trim, margins, page count, fonts and KDP Previewer. No bleed, symmetric margins, no certified print-ready PDF or platform upload.
- Two new MCP tools for get/save formatting (221 total). Existing chapters untouched; uses current project revision. Cumulative patch deferred.

## v1.6.0-rc.37 — Cover Studio, Humanize & Cross-platform Publishing
- Novel and book projects can independently track both Amazon KDP and QuarterFull, and export destination-specific ZIP packages. KDP package includes separate cover (if selected), EPUB, DOCX, Markdown and metadata. Upload is manual; no platform publishing API is assumed.
- Create original portrait covers with Canvas typography, imported authorized JPEG/PNG artwork or optional configured OpenAI Image API (explicit confirmation, possible provider charges). KDP eBook preset 1600×2560; QuarterFull portrait preset 1200×1800 is not an official specification. Verify platform rules and KDP Select exclusivity.
- Store cover versions locally with origin, source lineage, integrity hash and independent destination selection; protect downloads via dashboard auth. Review typography and rights manually. Cover files are not included in the legacy article backup; back up the application data directory.
- Humanize edits a full saved chapter or scene (up to 12,000 characters per request) for natural voice, rhythm and clarity via Muse or configured direct provider. Preview and explicitly apply; keep previous version and AI provenance. No detector guarantee or disclosure evasion.
- Five additional MCP tools (219 total); no final cumulative patch yet.

## v1.6.0-rc.36 — Auto Novel & Book Writer
- Select 1–40 chapters; worker processes in project order, only empty chapters without written scene drafts, with approximate 100–4000 words per chapter. Explicit auto-save authorizes applying generated original drafts, not publishing. Existing manuscripts never overwritten by batch.
- Muse uses existing task list/claim/complete; worker waits for results, applies then creates next chapter task with current context. Direct AI uses configured provider and may cost API usage. Optional continuity review adds a separate request per written chapter; findings do not change text or block writing unless request fails.
- Persistent progress, pause/resume/cancel, retry and skip review. In-flight request may finish after pause/cancel but worker will not auto-apply then. Interrupted direct requests require explicit retry; stale proposals pause rather than overwrite. Server must run for worker progress; Muse must actually poll. Word count is a target, not enforced exact length. Scene-level automation is not included.
- Four more tools, 214 total; cumulative patch deferred.

## v1.6.0-rc.35 — Story Bible & Continuity
- Novel: structured characters, relationships, locations/world rules, timeline, definitions and sources. Book: fact/claim, term, source, timeline and concept records. Store source URLs as references only; they are never automatically fetched or verified.
- Each entry is project scoped, pinnable, chapter-linked, editable and archivable. Relationship list and chronological event list shown in dashboard. Relevant entries are selected by explicit pins/links and lexical matches, not guaranteed semantic recall.
- Continuity Checker runs local integrity checks and optionally asks configured provider/Muse to review bounded excerpts of up to eight selected chapters against relevant canon. Findings are advisory and cannot overwrite manuscript. Research exclusion removes fact/source entries and source URLs in structured canon, not arbitrary material in manuscript.
- Six more MCP tools, 210 total. No changes to existing credentials or final patch.

## v1.6.0-rc.34 — AI Outline & Story Architecture
- Generate original story/book plans from saved project brief and story/research hub, even if no chapter exists. Fiction presets: three-act, hero journey, episodic, mystery, freeform. Book presets: problem-solution, how-to, thematic, chronological, freeform.
- Specify 1–40 new chapters and 0–5 scenes or sections each, grouped into up to 12 acts/parts. Direct provider or Muse via existing task claim/complete/apply tools. Outline requests require valid structured JSON; malformed outputs are rejected and never become chapters.
- Preview the plan and context, append on explicit instruction, preserve existing chapters and reject duplicate names/stale results. Manual JSON plan import supported. Created chapters and scenes are individually editable; plan metadata feeds chapter context. Actual manuscript generation is separate.
- Three new tools, 204 total. No platform auto-publish or final cumulative patch yet.

## v1.6.0-rc.33 — Scene & section editor
- Break each novel chapter into scene drafts or nonfiction chapter into section drafts: title, POV, setting/topic, writing goal, manuscript, revision history and ordering.
- AI/Muse can target the selected scene only. Context includes its plan and nearby material. Accept suggestions without changing the chapter until explicit assembly. Replacing a chapter preserves its previous version.
- Scene drafts are separate from export; assemble chapters first. Total 201 MCP tools. Existing installation paths and credentials unchanged.

## v1.6.0-rc.32 — Novel & Book Studio (phase 1)
- Separate Novel Studio and Book Studio projects, no Blogger account required. Metadata, story/research hub, persistent chapter outline, scene planning notes, chapter editor, word counts, and 30 saved revisions per chapter.
- Existing AI provider configuration or Muse via the existing MCP URL. Generate chapter drafts, continue, rewrite, translate, critique, summarize or brainstorm. Context is bounded (not entire manuscript), preview its manifest; Muse polls and claims tasks, returns suggestions, and can apply on direct user instruction. No internal credit system. API provider costs still apply.
- Export basic text-only reflowable EPUB/DOCX, Markdown, and ZIP with separate numbered chapter TXT files and publication metadata. Inline Markdown formatting is not fully rendered in EPUB/DOCX; preserve original Markdown for editing. No cover or print-ready PDF yet.
- QuarterFull manual chapter upload and Amazon KDP manual manuscript upload; track user-reported status, not verified remote status. Check platform rules, rights, AI disclosure and cover/format preview. KDP Select participation may impose ebook exclusivity; verify before distributing elsewhere.
- Back up the profile data directory (.blogger-publisher) before upgrading. 16 additional MCP tools; final cumulative patch deferred.

## v1.6.0-rc.31 — Google Index Monitor

- Central Google Search Console sitemap discovery and index-status monitoring for confirmed published Studio articles on Blogger, WordPress, and approved Yield Studio. No Rank Math/Yoast dependency; no direct Google Indexing API for ordinary articles. Google controls crawling and indexing.
- Separate optional OAuth consent for `https://www.googleapis.com/auth/webmasters` using existing Google client and localhost redirect, without overwriting Blogger or read-only Search Console credentials. Multi-Google connections, verified owner/full-user properties, explicit matching URL prefix and existing sitemap URL. Credentials remain local, protected by server profile (not encrypted). No sitemap deletion.
- Durable discovery scans every minute while server runs; deduplicates canonical URL and only submits a verified-property sitemap if not registered (official Sitemaps API GET then PUT on 404). Already registered sitemaps are not resubmitted for every article. One check per binding/day while work is pending. This is sitemap registration, not a direct URL request or guarantee the sitemap contains the URL. Website must update its own sitemap.
- URL Inspection API checks the indexed version after roughly 24 hours, then 3/7/14 days if not indexed (max four successful checks, max 20 local checks/property/day). Backoff errors, needs-review queue and explicit resume after fixing issues. No live test or ranking claim. Existing published Studio URLs are discovered on enable; external posts not tracked by this application are not auto-discovered. Yield pending moderation is rechecked by known remote ID at bounded hourly intervals (24 attempts) before discovery; manually sync if it remains pending longer.
- Eight new MCP tools on existing gateway, total 180. Mock Google API tests only; actual Google consent, site verification, sitemap submissions and index coverage require live user-side testing. Final cumulative ZIP planned for RC32.

## v1.6.0-rc.30 — WordPress Publishing Foundation

- Third publishing destination; self-hosted WordPress 5.6+ REST API with Application Password authentication for individual websites, including subdomains and subdirectory installs. Use the canonical public HTTPS installation URL. Plain permalink mode uses `index.php?rest_route=/wp/v2/...`. Requires a public IPv4 address; redirects are not followed, TLS is verified, DNS resolves to a public address pinned to each request. Private/IPv6-only websites are not supported by this initial connector.
- Dashboard WordPress > Website: configure locally on server, use username and generated 24-character Application Password (Users > Profile), test account edit/publish capabilities. Store credentials in local Studio config with restricted file mode (not encrypted; protect server profile and backups). No secrets returned to MCP. Credential changes never retarget previously created jobs.
- AI Writer supports independent manual/direct AI/Muse workflows, one or finite batch topics, draft/publish and scheduling with existing 15-second local worker (server must remain running, jobs missed by >15 minutes require rescheduling). No WordPress cron or new tunnel. Local draft edit, Blogger copy, existing categories/tags/featured media ID; inline HTML/Markdown images supported using permitted CDN links. No native media upload or Rank Math/Yoast custom meta yet; core excerpt is not a guaranteed SEO meta description.
- WordPress local title/slug duplicate guard plus remote slug check, explicit publication authorization, no ambiguous write replay. Default generated slug includes a short job suffix; custom slug can be supplied via MCP for single article. Remote draft promotion updates original ID. Recovery requires exact slug, user, raw title and HTML for unknown IDs; if WordPress altered formatting, manual inspection is needed.
- 16 new WordPress MCP tools, total 172. Tests use mocked REST, local API and schema; no real website credentials or actual publication tested. Final integration/cumulative ZIP deferred to RC32.

## v1.6.0-rc.29 — Yield Studio / Muse REST Bridge

- Implements the eleven exact tool names requested in the supplied Muse/Glint architecture brief: `yield_status`, `yield_list_domains`, `yield_list_categories`, `yield_list_languages`, `yield_list_authors`, `yield_create_article`, `yield_get_article`, `yield_update_article`, `yield_list_articles`, `yield_upload_media_by_url`, `yield_purge_article_cache`.
- Same existing `/mcp` gateway, no second MCP server, tunnel, key, or credit system. Select connectionId from `list_yield_connections` and domainId from `yield_list_domains`. Connection credentials are configured locally, not supplied to Muse. Dashboard Test koneksi revalidates identity/scope/domain allowlist.
- Default create is remote draft, queued through the durable worker. Poll `get_yield_job` with the returned job ID until sent, then use the numeric remoteArticle ID (remoteId) in `yield_get_article`. Explicit user instruction with confirm=true permits publish or remote update without separate dashboard approval. Read article moderation, not merely sent status, before sharing. Creation supports slug, metadata, tags, citations, custom fields, optional publication timestamp and authorized media. Existing local duplicate guard applies across both sets of creation tools; use remote list to check articles created outside this workspace. Only GET requests may be retried.
- Remote update and cache purge verify the article belongs to the selected domain. Remote update preserves the local correlation marker; custom fields are merged. Media re-host uses official URL upload endpoint only and requires rights. No stats, destructive delete, or import scraping. Effective author is determined by the remote account/domain or selected author; status endpoint does not document a separate effective-author field.
- Mock REST and application tests only; real account/token and actual delivery still need a user-side test. 156 MCP tools; final integration/cumulative ZIP deferred to RC32.

## v1.6.0-rc.28 — Yield Studio Publisher

- Independent multiple Yield Studio connections and authorized domains; base URL confirmed by user: https://yieldstudio.com/api/v1. Store a per-account Bearer token locally (prefer Content Publishing scope and allowed domains). Configure via server-local dashboard; no token returned via MCP.
- AI Writer platform selector: reuse editorial settings with direct AI or Muse, independently of Blogger. Choose local draft, remote draft or scheduled direct publication; bulk topics with a finite interval. Existing Blogger workflow unchanged.
- Markdown converted to sanitized HTML with SEO metadata, category, author, tags and optional user-authorized HTTPS featured image. Copy authorized local Blogger articles into a separate Yield draft if desired.
- Durable local job queue and one outbound operation per worker tick, explicit publication mode, moderation-aware status, duplicate checks, correlation marker, no automatic retry after ambiguous writes or interrupted AI calls. Sync remote status and promote verified remote drafts by ID. No financial endpoints or remote deletion.
- Based on supplied Yield Studio OpenAPI 1.0.0; live Bearer authentication and real API behavior require testing with user credentials. Fifteen new MCP tools (145 total). No new dependencies or credits. Final cumulative patch now planned for RC32.

## v1.6.0-rc.27 — Search Console & Monitoring

- Official read-only Google Search Console connection using the existing Google OAuth client and localhost callback. Enable Search Console API in the same Google Cloud project and grant the additional `webmasters.readonly` scope via the local dashboard; separate token storage preserves Blogger credentials. Select a Google account with access to the blog property.
- Discover matching URL-prefix/domain properties and bind per blog. All Search Analytics queries are filtered to the registered blog URL prefix; domain-wide unrelated data is not returned. Exact URL scheme/path must match the registered Blogger URL.
- Refresh 7/28/90-day finalized web performance reports, total clicks/impressions/CTR/position, daily rows, top 100 queries/pages; retain latest successful snapshot per period. No data is not zero traffic. Date range ends three Pacific calendar days before today; data can still be delayed.
- Inspect one known published Blogger article using URL Inspection; cached verdict, indexing/robots/crawl/canonical fields. No indexing submission, live test, or background crawling. Optional local low-CTR alert and index attention flags; no external notification delivery.
- Seven new MCP tools (130 total), no new npm dependencies or internal credits. Live Google authorization and metrics require user-side verification.

## v1.6.0-rc.26 — Content Quality & Auto Formatting

- Local advisory audit for saved or proposed Markdown: heading hierarchy, duplicate paragraphs/headings, paragraph length, readability estimate, metadata and image alt text.
- Optional per-blog word limits and literal watch terms, never a publication gate. No credits or external AI calls.
- Preview selective blank-line normalization, ATX H1 demotion and filling missing description from the article itself; preserve code, HTML and Markdown semantics. Stale preview and queued/uncertain articles cannot be applied.
- Five new MCP tools (123 total). Muse may apply directly when instructed by the user; no automatic publication or mandatory dashboard approval. No new dependencies.

## v1.6.0-rc.25 — Advanced Image Processing

- Inspect supplied PNG/JPEG/GIF/WebP bytes, dimensions, animation and hash before CDN upload; structural validation (not full decoding), 5 MB / 24 MP / max 8192 px side. Existing URLs are never fetched.
- Optional Canvas optimization in dashboard (JPEG/PNG/WebP, resize without upscaling, quality, before/after size); optional ImageMagick 7 on server PATH for server/Muse processing. Animated inputs remain original. PNG quality control does not apply.
- Store measured upload-byte metadata and reject identical-byte duplicate uploads per blog; CDN may alter the delivered bytes.
- Audit image alt, duplicates and known size; preview cover/end/after-H2/H3 placement, stale check, local-only writes. Advanced placement rejects queued/uncertain articles.
- Seven MCP tools added (118 total). No new npm dependency or fixed installation directory; server optimization is unavailable without ImageMagick 7.

## v1.6.0-rc.24 — Advanced Internal Linking

- Rank published same-blog article candidates from local topics and existing natural anchor phrases. No fabricated URLs, self-links or repeat destinations.
- Select inline, related, or automatic placement; inline only changes plain Markdown paragraphs, never existing links, headings, code or HTML. Preview token prevents stale writes; queued/uncertain articles cannot be modified.
- Audit Markdown/HTML links and local published inbound/outbound counts, flag potential orphan pages, distinguish sitemap-only/unknown internal links from actual known articles. No network requests, HTTP status checks or ranking claims.
- Existing direct-provider generation internalLinks option uses advanced placement when enabled. Five MCP tools added (111 total).

## v1.6.0-rc.23 — Keyword Research, Trends & Sitemap

- Bank keyword per akun/blog, sampai 100 topik per bank; ide template lokal, intent dan data minat relatif yang dilaporkan Muse/pengguna dengan sumber, wilayah dan periode. Tidak ada data search volume atau integrasi Trends live.
- Impor isi sitemap XML/TXT berizin (tanpa URL fetching); hostname blog dipisahkan, indeks sitemap mengembalikan daftar anak, gabung/ganti inventaris hingga 4000 URL.
- Audit kandidat menggunakan pekerjaan lokal, planner dan slug sitemap; kecocokan adalah heuristik, bukan bukti indeks atau ranking. Handoff topik baru ke Bulk Content tanpa membuat task otomatis.
- Tujuh tool MCP baru (106 total). Patch kumulatif tetap menunggu RC28.

## v1.6.0-rc.22 — Content Rewriter & Rework

- Revisi teks yang dimiliki/berizin atau artikel Blogger lokal (impor dulu artikel remote).
- Rewrite, naturalize, expand, summarize, refresh dengan profil blog dan instruksi editorial.
- Muse melalui MCP, atau provider API langsung yang telah dikonfigurasi; tidak ada sistem kredit internal.
- Snapshot sumber, hingga 20 versi per sesi, perbandingan kata/baris dan URL yang hilang. Pemeriksaan ini heuristik, bukan verifikasi kebenaran atau plagiarisme.
- Terapkan sebagai draft baru atau revisi artikel lokal; tidak menerbitkan/mengantrekan otomatis. Artikel sumber yang berubah atau queued tidak ditimpa.
- Tujuh tool MCP baru (99 total). Paket patch universal kumulatif tetap direncanakan untuk RC28.

## v1.6.0-rc.21 — Muse MCP Integration Audit

- 92 tools on the remote Streamable HTTP endpoint, including explicit blog workspace summary, article read/update/import/recovery, queue and schedule management, writing-task changes, media read/upload, saved social variants and manual-share cancellation. Existing tool names remain available.
- The advertised JSON Schema is enforced at runtime without coercion or extra properties, including nested fields. Responses and activity records do not return provider secrets; the existing API key authorizes the whole workspace. Explicit blog scopes guard accidental target mixing; they are not per-user authorization.
- Muse Integration Center shows the server's actual tool catalog, searchable by name or description. When changing an already-linked Blogger post, uncertainty is recorded before a remote write; sync the verified same ID before retrying. Remote content differing from the local draft remains edited.
- Direct scheduling and publishing follow user instructions, without separate dashboard approval. Manual profile sharing stays manual; credential configuration stays outside MCP. MCP media uploads accept up to 300 KiB raw (base64), while larger files use the existing dashboard. No automatic Muse invocation, no live provider test.
- See [Muse connector contract](docs/muse-mcp-contract.md) for operations and limits.

## v1.6.0-rc.20 — Brand Voice & Multi-Blog

- Each authorized account/blog can have an optional independent profile: identity, niche, writing persona, audience, country, language, tone, length, article format, brand voice, default Blogger labels and visual preferences.
- Editorial precedence: explicit fields > named preset > blog profile > built-in defaults. Blank writing controls inherit defaults; profile definitions are context, not publishing permissions. AI Writer, Muse, Bulk, Content Planner dispatch, Campaign and Auto Blogging resolve profiles; jobs and campaigns snapshot settings. Previously created jobs/campaigns do not pick up a new profile automatically.
- Muse receives the profile snapshot; omitted labels use profile defaults, explicit labels (including empty list) override. Direct Writer suggests labels; automatic generation combines default labels with the keyword. Explicit image generation may inherit profile style/size and visual guidance. Profiles never trigger media generation or provider charges.
- Three authenticated MCP tools to read, save and delete profiles. Keep local private workspace backups; profiles are outside the existing draft/schedule backup export.

## v1.6.0-rc.19 — Super Page & Landing Page

- Blog-scoped responsive page editor with landing, affiliate product showcase and link collection layouts; three themes, ordered text, CTA, image, product, link and FAQ blocks, and optional Media Hub hero.
- Save locally, preview desktop/mobile, copy HTML or publish using Blogger Pages (not Posts). Existing remote page IDs are updated rather than reinserted. If the response is uncertain, recover via a verified Blogger page ID and sync. A remote draft is not assumed live.
- Affiliate-marked CTAs have disclosure and sponsored link attributes. No scripts, tracking pixels, raw HTML, redirects or server-side URL retrieval. Preview does not load external images unless explicitly enabled; links are inert.
- Seven MCP tools let Muse create, edit, preview and publish based on user instructions. No paid AI request or extra dashboard approval; publishing still requires explicit user instruction. Remote appearance depends on the Blogger template. Local deletion preserves Blogger Pages. Preserve private Studio data backups.

## v1.6.0-rc.18 — Campaign Workflow

- One blog-scoped campaign holds a brief, editorial snapshot, selected gallery assets and promotional platforms. Link an existing article or start one Muse task / direct-provider background draft. The source article stays associated even after ordinary worker history is pruned. Existing jobs are not automatically repeated.
- Use Media Hub to create or register assets, select them in the campaign, and explicitly insert into the local article. Send the article as a remote draft, publish, or queue for an existing active blog schedule using existing Blogger safeguards.
- After publication with a recorded URL, create local caption templates per selected platform or save Muse-written variants. Campaign captions are separate from other campaigns and global repurpose drafts; changing an article URL invalidates stale captions.
- Load connected native, Postiz or manual Facebook destinations and schedule one chosen channel at a time using the existing social worker and duplicate/uncertainty safeguards. Native Facebook Page/Threads/Instagram, configured text-capable Postiz channels, and manual Facebook profile reminders are supported. TikTok, Pinterest, YouTube Community and unavailable channels remain caption preparation/manual use; a Postiz accepted schedule is not delivery confirmation.
- Eleven MCP campaign tools. Muse can act on user instructions without a separate dashboard approval. Paid provider usage requires consent; no credit system. Campaign deletion preserves writing tasks, articles, media and existing schedules. No automatic publication upon creation or writing completion.
- Campaign records are private local Studio data, outside the current draft/schedule backup export; retain private workspace backups.

## v1.6.0-rc.17 — Content Planning & Topic Cluster

- Save blog-scoped topic clusters (one pillar and up to 49 supporting topics), niche, keyword, editorial intent and daily/weekly/monthly target dates (1–5 topics per period). Monthly dates clamp to the last valid day of each month; dates are editorial targets, not a publication scheduler.
- Local Indonesian/English seed templates suggest keywords and estimated intent, without calling any AI/search provider, inventing volume or claiming ranking research. Muse can research externally and create its own clusters through MCP.
- Track local articles, Muse tasks and published URLs. Suggest pillar↔support links; unavailable URLs remain marked planned. Exact local topic-title matching or explicit article IDs are used; URLs from actual locally recorded published articles only, not network verified.
- Send selected planned entries to Muse with optional editorial preset and snapshot of cluster context, intent, related topics, known links and target date. Uses existing task/bulk workflow, skips exact local duplicates, no credit system or automatic publishing. Dispatched topic identity is retained; changing future editorial dates does not change task snapshots. Deleting a plan does not remove tasks or articles.
- Six new MCP planning tools; dashboard editor, list, keyword suggestions and progress. Studio backup export does not include planning records; keep private Studio data backups.

## v1.6.0-rc.16 — Bulk Content Generator

- New Bulk Content workspace: import UTF-8 TXT (one topic per line) or CSV with header `topic,keyword` (optional keyword column), up to 100 entries per batch. Preview accepts blog-scoped editorial presets and language/tone/word overrides. Blank keywords use the topic.
- Exact normalized topic/title duplicate checks against local drafts, Muse tasks and known generation batches/jobs; not a semantic or live Blogger duplicate check. Creation rechecks current state. Only one direct-provider batch runs at a time; existing Muse task capacity is 100 active tasks across the workspace.
- Muse creates local tasks in one group; the connected Muse agent claims and completes them, not automatically invoked by the server. Direct providers use the existing background worker and explicit provider-use confirmation. No credits, no automatic publish, no image generation within this bulk workflow.
- Per-item progress, direct batch cancellation, and queue completed drafts for an existing active blog publication schedule. Failed/interrupted operations are not automatically retried. Queueing follows the existing blog-wide schedule, not an exact time per item.
- Four MCP bulk tools for preview, start, list and queue. Preset settings are snapshotted into tasks or generation batch. The direct batch list retains the latest 50 worker batches; retain a private backup of Studio data for long-term history.

## v1.6.0-rc.15 — Media Hub

- Manage a blog-scoped image gallery: register an authorized external HTTPS image (including assets created by Muse), upload a PNG/JPEG/GIF/WebP up to 5 MB to the configured CDN, or generate using a configured OpenAI GPT Image model and CDN.
- Set alt text, caption, title, style and aspect ratio; compose Markdown, insert into the beginning/end of a local article, edit metadata or remove a gallery record without deleting remote images. Existing publication schedules remain unchanged.
- Seven MCP media tools cover gallery listing, registration, editing, deletion, Markdown composition, article insertion and optional image generation. No credits, no separate Muse image API and no forced paid provider. External URLs are not independently verified or downloaded.
- Generation runs sequentially (1–10 images) with explicit provider-use confirmation and records each successful asset; if a long request times out at the tunnel, check the gallery before repeating. Provider usage can cost money. No live provider calls in tests.

## v1.6.0-rc.14 — Advanced SEO & Research

- Article editor SEO report: heuristic score, focus/secondary keyword frequency and phrase density, title/description presence, suggested metadata/slug, heading hierarchy, image alt text, simple average sentence length, Markdown link audit, same-blog published internal-link suggestions and optional source matches. An optional density target is displayed for comparison, not enforced. The existing Apply button only inserts suggested description and related links into the editable article; the slug is a suggestion, not a Blogger permalink change. Score is not a ranking prediction. Raw HTML links, live link health, actual SERP, search volume and keyword difficulty are not checked.
- SEO & Riset stores per-blog research dossiers with related keywords, outline, notes and up to 20 source URLs, source categories and submitter-reported review flags. No network fetch or automatic verification is performed. Research can be selected in AI Writer or passed as researchId on prepare_editorial_brief / create_writing_tasks. Muse performs its own research with available external tools, then saves findings. Task snapshots preserve the dossier and prompt even if the source document changes or is deleted. Direct-provider generation includes the selected dossier as untrusted source material; no independent web research.
- MCP adds list_research_dossiers, get_research_dossier, save_research_dossier, delete_research_dossier and audit_article_content; analyze_seo retains its previous fields and adds detailed results. No paid SEO subscription or new provider key. Research dossiers live in Studio; existing backup export does not include them. Back up Studio privately.
- Mock/local integration tests do not prove external search ranking, source accuracy, browser/VPS compatibility, or live Muse availability.

## v1.6.0-rc.13 — Advanced AI Writer / Editorial Engine

- AI Writer supports topic, main keyword or text brief, exact-keyword title, secondary keywords, article format, language/tone, audience/country, POV, readability, brand voice, outline, instructions and eight optional structure directives. TXT/Markdown reference input up to 12,000 characters is pasted as unverified source notes, not fetched or fact-checked. Article length is a prompt target, not a guarantee. Direct provider output remains an editable preview; no automatic publication.
- Select an authorized blog to save, load or delete a named preset; presets are isolated by account/blog, contain no provider credentials and remain in Studio storage. A task snapshots the selected settings; deleting or updating a preset never changes existing jobs/tasks. Existing Studio backup export does not include presets or Muse tasks; privately back up Studio data.
- Selecting Muse creates a writing task directly with the full brief and local prompt; no AI API call or dashboard approval. Existing task claim/complete workflow is unchanged. MCP adds list_editorial_presets, save_editorial_preset, delete_editorial_preset, prepare_editorial_brief and create_writing_tasks; refresh the connector tools if cached. Muse can write with its own tools, then separately publish when instructed. Advanced settings also accepted by batch/scheduled generation API; bulk UI expansion is later.
- No SEOwriting subscription, credit system, fixed provider model list or forced editorial approval. Provider usage still follows its API terms. Prompt instructions are not verified SEO results; research/SEO improvements and richer media arrive in later releases.
- Tests use mocked provider responses and local MCP HTTP, not live Muse or internet sources.

## v1.6.0-rc.12 — Universal cumulative upgrade

- Windows launcher defaults to its own application directory, not a fixed drive. For existing separate data workspace use `Start-Dashboard.cmd "D:\YourWorkspace"` (same with Install-and-Start and Enable-AutoStart) or set BP_WORKSPACE. Keep the previous workspace when it holds .env and articles. Home storage and credentials do not move automatically.
- Cumulative source patch builder: `node scripts/build-patch.cjs <new-output-folder>`. Package the generated folder as ZIP. Apply-Patch prompts for the existing installation (detects active Windows server when possible), requires stopped port 1826, checks SHA-256, backs up replaced source and verifies the new files. No .env or home data is included. Verify-Dashboard checks the local server version, assets and unauthenticated API/MCP.
- Restore scheduled jobs only after successful HTTP listen; public status reports actual port, and dashboard assets/status use no-store.
- Automated fixture tests are not Windows VPS or live-provider tests. Back up private workspace/home data separately before upgrade. No new paid service or provider key is required.

## v1.6.0-rc.11 — Analytics, Monitoring & Recovery

- Analytics & Log now has local social operational monitoring: per-blog/account filters, 7/30/90-day trend, current totals, upcoming schedules, native/API publication IDs, Postiz accepted dispatch batches and user-reported manual shares as separate categories. Scheduled native history and its linked publication are deduplicated. The history list is capped at 100 rows; totals use retained records. These are not audience, reach, click or engagement statistics; existing Blogger pageviews are unchanged.
- Shows worker timer/last tick and local token expiration data, not a live provider connectivity check. MCP audit is shared with any authorized MCP client; new events include blog context when inferable. Older unscoped events appear only in global view, and the existing 500-entry activity retention applies. Workspace social connections and worker state are shared, not blog-specific.
- Review failed/missed native jobs and explicitly reschedule. Uncertain sends remain blocked; do not automatically replay. New read-only MCP tool social_monitoring_report supports account/blog and 7/30/90 days. No API key or credentials are included.
- Tests use local fixtures/mocked provider APIs only.

## v1.6.0-rc.10 — Muse Social Integration

- Existing remote MCP endpoint and API key unchanged. Refresh connector tools if cached. The API key grants workspace-wide authorized operations; never share it. Muse can directly schedule via schedule_social_publication (native, Postiz, manual Facebook), publish immediately via publish_social_now (native only), and cancel/reschedule native jobs via change_social_schedule. No separate dashboard approval is required for these direct tools. Set instructions in Muse about targets, timing, reviews and frequency; the server still enforces article ownership, platform restrictions and duplicate/unknown-result protections.
- list_social_destinations, preview_social_content and list_social_publication_status provide account discovery, editable caption input and local status evidence. create_social_proposal/list_social_proposals remain optional review mode; approve/reject proposals on Muse / MCP in the dashboard. Direct schedules are also logged here. Manual Facebook tasks never post automatically. Postiz status is dispatch acceptance, not verified delivery.
- Native publishing requires authorized platform accounts; Instagram requires public HTTPS image URL. No new API provider integration or live Muse/provider testing. Draft/proposal stores remain local, not included in existing backup export.

## v1.6.0-rc.9 — Social Calendar

- Calendar menu displays native scheduled jobs, Postiz scheduled dispatch history (remote acceptance, not delivery status), and Facebook personal manual tasks in Asia/Jakarta (WIB). Postiz schedules remain managed by Postiz; manual tasks remain managed in Social Publisher.
- Native schedules use explicit reviewed article/caption/image/account snapshots and confirmation, one destination per job; select different times/accounts as needed. The server runs a single worker every 15 seconds, processing one publication per tick. Keep the VPS/server running and use one server process per Studio directory. Browser may be closed.
- Pending jobs persist across server restart. After 15 minutes late, a schedule is marked missed rather than automatically posting a backlog. Cancel or manually reschedule pending/missed/validation-failed jobs. The worker revalidates account identity, publish permission, token and source URL before sending. Interrupted/inconclusive sends are marked uncertain, never automatically retried. A recorded native publication ID can confirm recovery. Existing native duplicate protection remains active.
- Native job data lives in the Studio directory; no credential copies are stored. Jobs are not included in the existing backup/restore export. RC9 is tested locally with mocked provider APIs; real provider scheduling remains untested.

## v1.6.0-rc.8 — Content Repurposing

- In Social Publisher, select a published Blogger article and generate editable local templates for Facebook Page/Personal, Instagram, Threads, X, LinkedIn/Page, Bluesky, Mastodon, Telegram, YouTube Community, TikTok and Pinterest. Content uses the existing article title, description or body excerpt and original URL. No AI request, translation or additional API credits are used; the language selector controls CTA language only.
- Choose style, CTA, up to 8 hashtags (a smaller subset for short platforms) and optional public HTTPS image URL. A Markdown image in the article can be suggested. The app never downloads or generates an image here. Character limits are conservative local budgets, not a guarantee of provider validation.
- Save reviewed variants as local drafts (one per article). Reselect the article in the native/Postiz publisher or personal sharing form to load saved captions. Instagram can reuse its saved image URL; other dispatch paths remain text/link only. YouTube Community, TikTok and Pinterest are draft/copy only, not native publishing integrations.
- Drafts are independently persisted in the Studio directory, URL-bound, and not sent automatically or included in current backup export. Native permissions, scheduling and manual posting constraints from RC7 remain. Live provider testing is pending.

## v1.6.0-rc.7 — Native Social Publishing

- In Social Publisher, opt in to publication permission when connecting Meta (pages_manage_posts, instagram_content_publish) or Threads (threads_content_publish). Existing read-only connections remain read-only until reauthorized. The provider may require app review, appropriate roles and permissions. Meta checks granted scopes and CREATE_CONTENT page task; Threads requests publishing scope and the provider enforces it at publish time.
- Native publishing accepts a live Blogger article, explicit destination, reviewed caption containing the article URL, and confirmation. Facebook Page uses the feed endpoint, Threads uses text container + publish, Instagram uses public HTTPS JPEG image URL and media container + publish (URL in caption is not necessarily clickable). Google/YouTube is still read-only. Facebook personal remains assisted-only; other channels can use Postiz.
- Each article/destination combination is reserved durably before API writes. Successful API ID is recorded; failed/unknown outcomes block repeats pending manual inspection. No native automatic scheduling or retries yet; no live OAuth or provider posting tests have been run.
- References: https://developers.facebook.com/docs/graph-api/reference/page/feed/ ; https://www.postman.com/meta/threads/documentation/dht3nzz/threads-api ; https://www.postman.com/meta/instagram/documentation/6yqw8pt/instagram-api.

## v1.6.0-rc.6 — Facebook Personal assisted publishing + Muse handoff

- Social Publisher now has a Facebook Personal queue for published Blogger articles. The user picks a profile label (a reminder only), an explicit time and caption. At the scheduled time the task becomes ready; no worker posts to Facebook. The open dashboard refreshes tasks every 30 seconds. There are no push notifications or background browser actions.
- Copy the caption and link, then open Facebook. If META_CLIENT_ID and HTTPS SOCIAL_OAUTH_ORIGIN are configured, the Facebook Feed Dialog URL is generated with a return URL at the dashboard; register that return URI in your Meta app and verify behavior live. Otherwise the button opens Facebook's homepage for manual sharing. A dialog return is never treated as success.
- After sharing and checking the correct personal profile, the user can mark it as reported-shared; this is self-reported, not verified by Facebook. Duplicate article/profile/time tasks are reused. Cancelling only cancels the local task. The queue persists separately and is not included in the existing backup export.
- Muse can call create_facebook_share_task(articleId, profileLabel, caption, scheduledAt) and list_facebook_share_tasks(accountId, blogId, dueOnly). Use ISO 8601 with timezone, e.g. 2027-01-01T08:00:00+07:00. The existing MCP API key and endpoint are unchanged. Refresh connector tools or reconnect if cached.
- Muse may use an independently authorized official connector for a supported destination when the user has explicitly approved publication. For a personal Facebook profile, use the manual sharing handoff; do not automate profile publication through browser/cookies or mark it successful from a connector response. No new credentials needed for manual sharing. Native Page publishing is available from RC7; Postiz remains optional.
- Tests use mocked Blogger publishing and real local MCP HTTP, not real Facebook accounts.

## v1.6.0-rc.5 — Native OAuth account discovery

Open Social Publisher > Native Social Accounts. Set SOCIAL_OAUTH_ORIGIN to your actual dashboard origin; register exact redirect URLs displayed in the UI. For Google, local HTTP localhost is supported; for Meta and Threads use HTTPS. The OAuth start must happen on the configured origin (e.g. the Cloudflare-protected dashboard). Keep the callback protected by the existing Cloudflare Access policy; do not bypass the dashboard for OAuth.

- Google / YouTube: enable YouTube Data API v3, add /dashboard/oauth/google/callback to the Google OAuth client. Use the existing Blogger OAuth client or a separate GOOGLE_SOCIAL_CLIENT_ID and SECRET pair. No old Blogger tokens are altered. YouTube readonly consent grants channel discovery, not upload.
- Meta: configure the Meta app with Facebook Login and Instagram API with Facebook Login; set META_CLIENT_ID, META_CLIENT_SECRET and META_GRAPH_VERSION. Register /dashboard/oauth/meta/callback. Authorized Pages and linked Instagram professional accounts are discovered together using pages_show_list, pages_read_engagement, instagram_basic. Personal profiles are not supported.
- Threads: configure Threads OAuth app credentials separately (THREADS_CLIENT_ID, THREADS_CLIENT_SECRET), register /dashboard/oauth/threads/callback. Google cannot authorize Meta/Threads. Permissions remain read-only in RC5.
- Tokens are stored only in the server user home Studio directory, with restricted file mode where supported; they are not included in dashboard JSON or existing export. Protect that directory with OS permissions, especially Windows ACLs. Disconnect removes local credentials, not the provider-side grant. Reauthorize expired credentials. Native publishing is introduced in RC7; token refresh jobs and additional platform approvals remain future work. Postiz bridge remains available independently.
- OAuth state is one-use, expires in 10 minutes, bound to the admin session and browser cookie; Google also uses PKCE. Tests use mocked provider endpoints only; real OAuth configuration and callback behavior through Cloudflare require live testing.

## v1.6.0-rc.4 — Social Publisher (Postiz bridge, first phase)

- Use an existing Postiz Cloud or self-hosted instance. Connect personal/authorized social channels in Postiz first. Set its public API base URL ending in /public/v1 and API key in the server workspace .env (do not commit credentials). Restart Blogger Publisher Pro.
- Open Social Publisher, select an already published Blogger article, load connected channels, review the editable per-channel text/link captions and explicitly choose draft or scheduled publication. Date is converted from browser local time to UTC. Postiz handles delivery, so it must remain operational.
- First phase supports text/link posts to Threads, X, Facebook, LinkedIn (personal/page), Bluesky, Mastodon and Telegram, subject to platform/provider authorization and restrictions. No image/video dispatch yet. Other channels are listed but not selectable. No auto-post or auto-generated images. Native OAuth and analytics are not implemented.
- Duplicate overlapping dispatches for the same article/channel/mode/time are blocked; unknown outcomes are retained for manual review in Postiz. Draft is the default. A scheduled response means accepted by Postiz, not delivered. Actual delivery, edits and cancellations are managed in Postiz. Local dispatch history is stored in Studio and not included in existing backup export; back up the Studio directory privately.
- Postiz is an independent service; self-hosting uses separate infrastructure and provider developer apps. See https://docs.postiz.com/public-api and https://docs.postiz.com/self-host/providers/overview. No Postiz source is copied into this MIT repository.
- Automated tests mock the Postiz API; live connection and publication require user's Postiz instance and authorized accounts.

## v1.6.0-rc.3 — Muse / MCP Integration Center

- Muse AI is an external MCP client, not an OpenAI-compatible provider. Select Muse in AI Writer to transfer the brief into the Muse task center; no provider API key needed.
- Create up to 10 writing tasks per batch for an explicitly selected blog; paste the displayed instruction into Muse to fetch and claim them. Claims expire after 30 minutes, failed tasks may be retried, and repeated completion returns the same draft. A completed task never queues or publishes by itself.
- The dashboard displays local MCP activity and drafts created by MCP clients. The shared API key cannot identify which external agent called a tool. Existing older drafts have no source metadata. No direct push to Muse or automatic task polling is provided. Writing tasks are stored in the local Studio directory; existing JSON backup export does not include this queue.
- Refresh or reconnect the custom connector if Muse caches the old tool list. No tunnel, hostname, account credentials, or dependency changes are required.

## Auto Blogging

- Batch generation (maximum 10 topics) and scheduled generation (maximum four specified daily times, one queued topic per run); defaults to reviewable drafts. The optional queue switch authorizes later publishing via a separately enabled publishing schedule. API usage incurs provider charges; no calls are made until user configures and confirms.
- Article import/edit for existing live and draft Blogger posts, bulk draft/publish/queue controls, SEO checks and relevance-based internal links from the same blog. Descriptions are local suggestions, not a guarantee of ranking or remote Blogger meta-tag changes.
- Optional OpenAI GPT Image generation + chosen CDN upload, one image per article. Provider key and quota required. If generation/upload fails, the article stays a draft.
- Backup export/import without credentials; restore as new drafts (duplicates skipped), optional paused schedule definitions. Never shares account tokens.
- Windows watchdog restarts crashes with a bounded retry count. Enable/Disable-AutoStart.cmd controls a per-user Startup shortcut (starts at login, not before login). Check-Update.cmd and Update-From-GitHub.cmd check/download the authorized private repository with GitHub CLI; new version is downloaded side-by-side and requires manual launch.

### Base dashboard

- Multi-account Google Blogger and blog selection.
- Article Studio: per-blog local Markdown drafts, edit, submit to Blogger as draft, or explicitly publish; list remote posts.
- AI Writer: Gemini, OpenAI, Anthropic, and a configurable OpenAI-compatible chat completion endpoint. Model ID and API key are supplied by admin. AI output remains an editable draft.
- Scheduler: cron and timezone; each run publishes one **explicitly queued** article for the selected account and blog. Pause/resume included. Server must remain running; missed jobs are not backfilled.
- Image CDN: Google Drive, ImgBB, Cloudinary, GitHub + jsDelivr; settings and manual public image upload (max 5 MB). Existing environment values take precedence. GitHub CDN requires an authorized public image repository, not this private project.
- Analytics: local operational metrics/log and on-demand Blogger pageviews where available.
- MCP: authenticated, stateless Streamable HTTP POST at /mcp with eighteen multi-account Studio tools. Use Bearer API Key or X-API-Key. Original STDIO CLI can operate with BLOGGER_ACCOUNT_ID set to the specific legacy account.
- API and CLI compatibility preserved. No external account, CDN, AI or Blogger publishing tests have been executed with real credentials.

## Historical upgrade RC2 to RC3 (superseded by RC12)

Stop the old server, back up the application folder, and extract the RC3 patch into the RC2 application directory (for example `C:\BloggerPublisherPro`), replacing matching files. Run `Start-Dashboard.cmd` to restart with your existing admin. No dependency changes; no workspace or home account files are overwritten.

## Windows installation

1. Stop the previous API server with Ctrl+C; keep the whole existing workspace and home account storage.
2. Download the repository ZIP (requires GitHub sign-in), extract to any application directory (keep the original workspace if separate).
3. Double-click `Install-and-Start.cmd` (Node.js 24 recommended). After the first successful installation, use `Start-Dashboard.cmd`. Alternatively, run the commands below in CMD:

```cmd
cd /d "D:\YourApplicationFolder"
scripts\setup-windows.cmd
scripts\start-dashboard.cmd
```

For an existing separate workspace, preserve the previous path via `scripts\start-dashboard.cmd "D:\MyWorkspace"`.

On first launch the Windows launcher prompts for a local admin username and password (12–128 characters, hidden input). Open http://localhost:1826 and sign in with those credentials. Change credentials in Server & Integrasi, or run `Reset-Admin.cmd` locally to reset them. Passwords are salted and hashed with scrypt, stored separately in `%USERPROFILE%\.blogger-publisher\dashboard-admin.json`. All sessions are invalidated after changing credentials. Remember Me uses a persistent cookie for up to 30 days; server restart clears sessions. The existing API key is unchanged and used only for API/MCP access. New Studio data lives in `~/.blogger-publisher/studio`, separate from your current account files. Do not commit or share this directory.

Account addition must be completed in the server computer's local browser with Google OAuth redirect URI `http://localhost:1826/api/accounts/_callback`. Existing .env configuration is read from your chosen workspace. Legacy CLI OAuth uses port 3030 callback; no reauthorization is required for existing authorized accounts.

## MCP & tunnel

Use `http://localhost:1826/mcp` locally, or your Cloudflare Tunnel HTTPS hostname with suffix `/mcp`. Client must support stateless MCP Streamable HTTP and supply `Authorization: Bearer <your server API key>` or `X-API-Key`. This release candidate has not been verified against Muse. If the client requires OAuth, SSE or Cloudflare Access service-token headers, compatibility must be validated.

Before exposing the service remotely configure Cloudflare Access, HTTPS and a client authentication method. Restrict access to the server; do not publish keys or embed them in a URL. Credential configuration and Google OAuth addition are local-browser only.

## Validation and limitations

Run `npm test` after dependency installation. This candidate passed 25 local automated checks, including a real local HTTP handshake with the MCP SDK. Automated tests use fictional credentials and mocked external requests. Real Google OAuth, actual publishing, provider quota/credentials, CDN upload, pageviews and Muse/Cloudflare integration require live testing after installation. Dashboard Studio imports existing live/draft posts for editing; it does not delete remote posts or edit scheduled posts. If an insert's outcome is uncertain (including a server crash during insertion), the article is blocked from automatic retry. Check Blogger, then use **Pulihkan** with the existing post ID; the server verifies the blog and exact title before binding it. If no existing post can be confirmed, the draft remains blocked: investigate before manually creating a replacement. No retry is performed by recovery. Analytics reports actual available pageviews and local Studio counts, not MGID income. Generation automation and publication schedules are disabled until explicitly created. Review drafts before opting into automatic queuing. Live Windows startup, watchdog, and update scripts require user-side validation. GitHub updater checks/downloads but does not silently install or replace an active version.

## License

MIT, original copyright © 2026 @irfnrdh - Irfannur Diah (or respective authors). Baseline imported from upstream commit `9e51b9740b340c96be7aa93159d1c3532906c9f3`. See [LICENSE](LICENSE).


### RC63 — Article headings and remote internal-link index

On publishing, Blogger and WordPress already render the title separately. Matching body H1 is removed, other H1 becomes H2, and skipped heading levels are reduced. Explicit Blogger featured image is moved to the start if standalone, or inserted if absent; mixed inline images are not rearranged. Local Markdown is unchanged. The publish dry-run reports formatting changes. Existing posts are not changed automatically.

In Internal Linking, select the target blog and use **Sinkronkan artikel Blogger**, or call MCP `sync_remote_link_index` then `suggest_internal_links` / `audit_internal_links`. `get_remote_link_index_status` reports timestamp and count. Sync uses authenticated Blogger LIVE metadata, no body import or external URL fetch, up to 5,000 posts/100 pages. Re-sync periodically; failure preserves the previous snapshot. Graph outbound and orphan analysis remain limited to locally stored bodies.

### RC64 — Article Humanizer and FAQ schema

- Content Rewriter / Humanizer: select an article and naturalize mode, use Muse (get_rewrite / save_rewrite_version) or a configured AI provider. Compare saved versions, then explicitly save to a new draft or replace the local original. Naturalize apply requires confirm=true and previewToken returned by comparison. Metrics are advisory, not factual verification or AI detection.
- Content Quality: preview FAQ schema from a visible top-level FAQ section (English/Indonesian heading) and question subheadings with answers. Enable or disable for later Blogger publishing, never modifies an existing remote post automatically. Invalid schema is skipped; raw scripts remain sanitized. CMS may remove JSON-LD and rich results are not guaranteed. WordPress copy workflow does not transfer this setting yet.
- MCP: create_article_humanize, compare_article_humanize, apply_article_humanize, preview_article_faq_schema, set_article_faq_schema.

### RC65 — Featured image and thumbnail presets

- Media Hub: choose a saved article, select **Jadikan featured** on a gallery asset, review URL, alt and placement, then apply. This stores local metadata; the Blogger render inserts or relocates a stand-alone image at publication, fills empty alt when supplied, preserves existing nonempty alt and does not duplicate an existing inline image. Clear featured metadata only; inline body images remain. WordPress/Yield thumbnail mapping is unchanged.
- In upload mode choose browser or optional ImageMagick 7, then a size preset. Center crop/upscale produces an exact preset size; retain ratio mode does not upscale. Preview local result and compare byte sizes before uploading. Animation stays original. No URL fetching.
- Audit includes actual outgoing Blogger markup, missing alt and known upload size (350 KiB advisory). Preview is not verification of remote thumbnail rendering.
- MCP: preview_featured_image, apply_featured_image; optimize_upload_media_asset accepts optimize.preset.

### RC66 — Auto Blogging SEO workflow

Auto Blogging now offers Muse (MCP Connector) batch generation without a direct AI API key, or direct AI API batches/schedules. The application cannot wake or schedule Muse itself; ask Muse to poll and claim jobs. Optional per-run postProcess fields: avoidDuplicate (exact normalized title in same blog local inventory and last complete LIVE index), internalLinks, faqSchema (only if visible FAQ passes validation), featuredImage (direct OpenAI image or scoped Muse imageAssetId from the gallery). New results include a local heuristic SEO generation snapshot. Scores and FAQ warnings are advisory, not Google rank or fact verification. Missing requested image leaves the article as a draft. Explicit queue=true and confirmation authorize the existing Blogger publish queue, which only delivers when its separate publication schedule is active. Old Muse tasks remain draft-only; repeated completion never requeues. If interrupted after local save, draft is recovered without retrying queue automatically.

MCP: create_auto_blog_batch; complete_writing_task now accepts optional imageAssetId for eligible tasks, and create_generation_schedule accepts postProcess for direct providers. No additional WordPress/Yield or indexing API automation was added in RC66.

### RC73 job recovery

See [Job and queue recovery](docs/recovery-rc73.md) for persistent generation receipts, Muse lease renewal, safe pending-batch resume, publication slot history, and restart limitations.

### International News Discovery (RC74)

See [News Discovery](docs/news-discovery-rc74.md) for regional video discovery and Muse-led news research.

### YouTube API key and Muse handoff (RC75)

See [Direct YouTube data for Muse](docs/youtube-rc75.md) for dashboard credential setup, live metadata and compatibility.

### Automatic Blogger domain detection (RC76)

Each authorized, selected blog is checked by Blog ID once every six hours. In **Artikel → Sinkronisasi status Blogger**, choose the blog and use **Periksa domain** or **Sinkronkan permalink** to check sooner. The worker records up to 20 domain transitions, updates the cached URL, reconciles up to 10 known posts per pass and refreshes the remote link index. It never guesses new paths, rewrites manuscripts or republishes posts. Old domain links are withheld from new social publication and internal-link suggestions; cancel/recreate reviewed native schedules and manual tasks whose URLs have changed. Remote Postiz schedules already submitted must be reviewed separately. Search Console binding follows the new prefix, but the new property's ownership and sitemap must be verified and selected by the owner. No direct probes of arbitrary custom domains or claims of redirect/TLS verification.

MCP: `get_blog_domain_status`, `check_blog_domain`, `reconcile_blog_domain`.

### News Intelligence (RC77)

In **News Discovery → News Intelligence**, select a blog and create a candidate. Add source URLs, original publisher and original article link for syndicated pieces, publication date, source role, notes and submitter-reported review status. The assessment groups reviewed reports by original hostname or reported publisher name; MSN/Yahoo without an original source and YouTube videos do not increase the corroboration count. Two groups do not prove independence or accuracy. Save unresolved factual questions and use the candidate for Muse. Muse receives a frozen source snapshot with its own live research instructions; no server scraping, auto fact-check claim, or automatic publication is added.

Use **Cek kemiripan topik** to check local candidates, active/completed writing tasks, articles and the stored LIVE index. Exact duplicate news tasks (event key, story ID, video ID or normalized topic) are rejected unless you intentionally enable the follow-up option; similar headlines are advisory only. The existing draft/explicit queue workflow remains unchanged.

MCP: `list_news_stories`, `get_news_story`, `save_news_story`, `find_news_topic_matches`. Existing `create_news_writing_task` supports `storyId` and `allowFollowUp`. The snapshot is preserved if the source candidate is edited later. Source URLs are not fetched by the server.

### News distribution, automation and editorial review (RC78)

In **News Discovery**, select a saved research candidate and explicitly choose destination blogs and distinct editorial angles. Preview before dispatch. No need to force the same story onto every blog. Each Muse task receives original event/source context and the selected angle. Only local drafts are created. An optional per-blog recurring scheduler can request independent Muse research or use the existing YouTube Data API; if the API is unavailable or no fresh unused seed is returned, use independent Muse research. Intervals are 6–168 hours. Slots are reserved before work, not automatically replayed after interruption. The server must be online, and Muse must claim tasks.

News drafts completed in RC78 (including new drafts produced through their Content Rewriter sessions) require human editorial approval for the exact content revision before local queueing or public Blogger publication. The dashboard review panel allows inspection of the manuscript, source links, local title/phrase similarity, open questions, and explicit human attestations about accuracy, original value, copyright, attribution and sensitive content. Changing the manuscript invalidates approval. Exact titles/bodies and high shared five-word phrase containment hold publication; medium similarity is advisory. The phrase scan is bounded to 500 recent local articles and 8000 words per article, exact comparison covers local stored articles; no live web plagiarism scan, no independent fact verification, and no guarantee of Google AdSense approval. Old articles outside RC78 news workflow and direct external publishing routes are not automatically certified or retroactively protected. Actual website/ad-account compliance remains the owner's responsibility.

MCP: `preview_news_distribution`, `dispatch_news_distribution`, `get_news_automation`, `configure_news_automation`, `audit_news_editorial`. Cross-blog and scheduling tools require full access. The human approval action is available only in the admin dashboard, never an MCP approval tool.

### RC79 integration hardening

Recognizable pre-RC78 news drafts linked to surviving Muse task IDs require the same editorial review. The revision hash includes news metadata and provenance; renew RC78 approvals before queue or publish. Older Studio backups without a news-review marker and articles without task provenance cannot be automatically classified. RC79 Studio backups preserve the review requirement but not approval, remote state or the original research dossier; recheck sources after restoration. This gate applies to Studio publication, not arbitrary external publishing tools. In-flight recurring news discovery is discarded on shutdown or configuration changes, without replay of the reserved slot. Local checks do not certify news accuracy or Google AdSense eligibility.

### RC80 cumulative release
Use the Lite cumulative patch with existing Node.js 24 LTS or the Universal Windows patch with a bundled patch runtime. Use the standalone Windows x64 EXE only for a new or empty directory. Stop the old dashboard (not the Cloudflare tunnel), back up the private home data and workspace, and use the real installation path. Never overwrite credentials or relocate the workspace using the patch. Confirm the runtime version via Verify-Dashboard.cmd. External provider and production acceptance tests remain separate.

### RC93 news media workflow
Muse may inspect permitted source markup with `discover_news_media`, prepare a credited image or official YouTube embed, authorized MP4 or source link using `preview_news_media`, and commit locally using `apply_news_media` with the preview token. Use `validate_article_media` before editorial review. Optional `transfer_authorized_news_video` requires Cloudinary credentials, declared permission, explicit user confirmation of CDN costs and an idempotency key; max 20 MiB direct MP4, no redirects, no YouTube downloads. Transfer returns a candidate Cloudinary JPG poster URL, not a verified or licensed thumbnail; transformation charges may apply. No direct Blogger native upload, HLS download, or automatic license/playback verification. Existing editorial and publication policy remains unchanged.

### RC94 media health
Use `check_news_media_health` (up to eight media, HEAD and YouTube status), `find_news_media_duplicates` (full workspace, exact URL/ID/gallery hash), `rank_news_media_candidates` (lexical metadata), `preview_news_media_fallback` (apply preview intentionally), `verify_published_news_media` (read-only LIVE API/raw HTML, optional), and `optimize_news_featured_image` (explicit rights to modify/reupload, CDN cost, idempotency key, ImageMagick 7). No playback or rights verification, no automatic republish. Network checks use public IPv4 pinned HTTPS, no redirects.

### RC95 media monitoring
The News Discovery dashboard can load a local workspace or single-blog media summary. The scoped MCP tool `get_news_media_monitor` returns the latest sample (50 local articles per blog) and saved evidence from explicit media URL and LIVE checks. Only counts and revision hashes are retained. Evidence becomes stale after 24 hours or article changes. No background fetch, no automatic repair or publication, no claim of factual verification, playback or licensing. Windows standalone and Universal patch builds include app-relative ImageMagick 7; Lite preserves any existing bundled runtime.

### RC96 recurring media checks and repair worklist
Enable independently per authorized blog. Each cycle starts with a due job, then allows 1–10 read-only checks globally serialized across blogs (one scheduled job per minute); interval 6–168 hours between cycles. Optional LIVE verification reads Blogger API and bounded public HTML. Previously checked evidence is refreshed after expiry or content changes. Failures defer the cycle; no automatic download, repair, upload or publication. The derived worklist uses current metadata and evidence and may change when checks expire. MCP tools: `get_news_media_schedule`, `configure_news_media_schedule` (full connector, confirmation for enable), `get_news_media_repair_queue`.

### RC97 news workflow completion

For a claimed news task, pass optional `newsMedia: {image, video}` to `complete_writing_task` with the same rights and embed metadata as `preview_news_media`. Gallery assets, when also provided, must match the structured image URL. A draft is saved only after validation. Existing editorial and queue settings still apply. `get_news_pipeline_status` and the news dashboard show advisory next steps and revision-bound health evidence; they do not certify the facts, rights or monetization eligibility.

### RC98 multi-blog audit performance

Repeated editorial scans reuse only phrase fingerprints (up to 500 entries, 12 million counted characters, 250,000 phrase keys). Content edits invalidate the affected entry immediately. Current exact checks, revision approvals and policy decisions are never cached. Missing legacy manuscripts are reported as incomplete coverage and require editorial review rather than crashing the scan. Task recovery uses a scoped one-pass index; no storage migration needed.

### RC99 final stability audit

Patch validation checks required source files, every file within the declared payload, Windows path aliases, symlinks (including dangling ones), package-lock version, and dashboard news-pipeline marker before writing. Integrity hashes detect damaged payloads but do not independently authenticate a publisher. Persisted media is revalidated before outgoing HTML is rendered; invalid recovered metadata is flagged for repair rather than injected into the article. The Windows executable build, actual OAuth sessions and live provider publication must still pass acceptance testing.

### RC100 release and live acceptance

See [RC100 release guide](docs/release-rc100.md) for upgrade, migration, and Muse/Codex validation. The Windows build workflow produces the full installer and universal ZIP only after build and smoke checks; the Lite ZIP excludes bundled binaries.
