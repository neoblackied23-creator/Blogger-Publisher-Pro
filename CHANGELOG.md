## 1.6.0-rc.100

- Cumulative release candidate covering RC1–RC100, including the RC97–99 media workflow, performance, and release integrity improvements.
- Portable-path upgrade and fresh-install verification, release acceptance guide, and Windows x64 CI build recipe. Real-account acceptance remains pending.

## 1.6.0-rc.99

- Final release-candidate audit: refuse incomplete or ambiguous patch manifests, unlisted files, device paths and dangling symlinks; verify dependency lock and dashboard readiness marker before install.
- Revalidate persisted news media before rendering outgoing HTML; report invalid data and hold automatic editorial publication until repaired.
- Exercise real MCP schema and idempotent structured media completion in integration tests.

## 1.6.0-rc.98

- Bounded in-memory phrase fingerprint reuse for repeated cross-blog editorial audits; no decision caching.
- Missing legacy archive manuscripts no longer crash duplicate review; warn and retain manual review for incomplete comparisons.
- Scoped Muse task recovery uses a one-pass article index instead of repeated scans.

## 1.6.0-rc.97

- Muse news completion accepts validated structured image and video provenance in one draft write.
- Scoped read-only news pipeline status exposes editorial gate, media evidence and next steps via MCP and dashboard. Existing queue policy remains intact.

## 1.6.0-rc.96

- Opt-in per-blog media check scheduler: one background job globally per minute, 6–168h interval, 1–10 checks per cycle. URL checks use existing bounded probes; optional LIVE check uses Blogger API and bounded public HTML. Reserve slots before requests, defer failures, cancel obsolete workers before further requests and evidence persistence.
- Current scoped repair worklist derived from media metadata and fresh evidence. New authenticated dashboard and three MCP tools; scheduling configuration requires full connector and confirmation on enable.
- No automatic repair, CDN upload, media download, publication or editorial-policy changes. Retain up to 4,000 count-only evidence records.

## 1.6.0-rc.95

- News media monitoring: read-only dashboard workspace summary and scoped MCP report, latest 50 local articles per selected blog, up to 100 blogs; separates missing metadata, confirmed URL/markup issues, partial evidence and recheck needs.
- Persist bounded count-only snapshots from explicit URL checks and LIVE verification; invalidate on local revision changes or 24 hours. No remote polling, repairs, publication, or changes to editorial gate.
- Windows installer and Universal patch workflow now include verified portable ImageMagick 7; Lite preserves the existing local runtime.

## 1.6.0-rc.94

- Bounded media HEAD checks with DNS pinning, no redirects and YouTube embeddable status; differentiated unreachable/inconclusive outcomes.
- Exact scoped media URL/YouTube ID and stored image SHA reuse report across up to 1000 articles; lexical candidate ranking.
- Preview-only video source-link or broken-thumbnail fallback, and read-only Blogger LIVE body/public markup inspection.
- Authorized featured image optimization to WebP via existing optional ImageMagick 7 and gallery CDN upload, revision-safe preview, required confirmation and idempotency. Dashboard/Muse access; no auto republish.

## 1.6.0-rc.93

- News media provenance, supplied HTML discovery (OG, video/iframe, VideoObject), scoped draft preview/apply, safe generated YouTube embeds and authorized MP4 players with visible credit and source links. HLS is source-link only.
- Optional VideoObject when sufficient licensed metadata exists; media revision invalidates approval. Muse prompts and dashboard editorial audit include media workflow.
- Authorized direct MP4 to configured Cloudinary, 20 MiB cap, pinned public IPv4 TLS, no redirects, two concurrent transfers, explicit confirmation and required MCP idempotency key. No YouTube download, no native Blogger video upload or live playback verification.

## 1.6.0-rc.92

- Account-aware metadata scheduler: up to 3 concurrent batch jobs, 1 per account, automatic chunks of 10, staggered initial due times, reusable client per batch, persisted cursor and exponential retry with Retry-After/account rate-limit cooldown.
- Retry a failed index refresh without replaying already reconciled manuscripts; obsolete scheduled snapshots cannot commit after stop/reconfigure/migration. Full-index operations have a separate concurrency cap. Avoid redundant unchanged index writes and repeated domain-store reads in internal-link matching.
- 30-blog mocked workload, throttling, recovery and cancellation regression coverage. Manual sync remains read-only; no change to publication policy or per-blog 5,000 LIVE-post index cap.

## 1.6.0-rc.91

- Adapt the supplied Indonesian contributor news-release guide for international editorial writing: factual headline, lead, 5W+1H, inverted pyramid, language and context, source attribution, genuine bylines and authentic authorized visuals.
- News discovery briefs, new and legacy Muse tasks, direct news writing and rewrites receive the guide. News audit presents headline/lead advisory metrics and manual editorial checks without altering publication policy.

## 1.6.0-rc.90

- Advanced Rewrite/Humanizer compare typed numeric expressions in title and visible article text (currencies, units, percentages, scales, signs, ranges and dates). URL paths, image attributes and code are ignored. Conservative comparison, not fact verification.
- News revisions with detected changes require explicit numeric-review acknowledgement, confirmation and the current preview token before local application. Saving versions is never blocked. Non-news retains prior application flow.
- News source-note audit adds typed numeric expression differences; incomplete notes are not proof of factual error. Muse research/writing prompts preserve numerical facts and qualifiers.

## 1.6.0-rc.89

- Shared conservative canonical internal-link ranking for SEO, MCP and dashboard. Ignore generic terms and label-only matches; require topic evidence.
- Automatic draft augmentation is inline-only and may return zero links. SEO recommendations are advisory; the apply button updates only the description. Explicit manual related-section placement remains supported.
- Regression coverage for BYD-like unrelated recommendations, linked targets and protected markup.

## 1.6.0-rc.88

- Cumulative release RC1–RC88. Preserve adjacent explicit caption when moving hero to the front, report inline caption limitations in editorial and gallery audit.
- Regression checks for scoped catalog diagnostics, partial LIVE index and old permalink mapping, news classification, number hints and visible captions.
- Existing installs use the portable cumulative patch; no automatic LIVE changes during installation.

## 1.6.0-rc.87

- MCP catalog diagnostics report server, authorized, advertised counts, bytes, schema fingerprint, version and focus. No claim that a client loaded all advertised tools.
- Capabilities respect the connector's authorization profile; dashboard continues to show full catalog. No extra tools or broadened permissions.
- Catalog guidance explicitly acknowledges editorial policy.

## 1.6.0-rc.86

- Fact hints extract visible article numbers, ignoring URLs and HTML attributes; still not factual verification.
- Preserve explicitly supplied gallery featured caption through Muse completion, featured-image preview/apply, manuscript metadata and news approval digest. Render escaped visible caption once for a standalone hero; existing inline image captions require review. No invented image credit.
- Studio editor and MCP article metadata expose caption.

## 1.6.0-rc.85

- Incremental known LIVE post index updated after confirmed Blogger publication, import, recovery, and metadata sync; partial indexes remain distinct from complete snapshots.
- Preserve up to ten observed permalink aliases per remote post ID, report stale links and current replacements without rewriting LIVE articles or assuming redirects.
- News automatic internal links require stronger relevance and natural anchor placement; no automatic related section.

## 1.6.0-rc.84

- Apply upload age filter to both YouTube discovery modes; bounded 50-item sample, no stale backfill. Prefer, strict metadata-match, or any source language; report evidence and title hints, not speech or factual verification.
- Optional whole-blog news classification, explicit newsArticle flag, and unambiguous news labels. News provenance survives edits; existing ordinary blogs retain unclassified scope. High-risk news remains blocked in all modes.
- No remote writes or automatic publication caused by upgrading.

## 1.6.0-rc.83

- Global/per-blog news editorial modes: manual (default), assisted audit, and opt-in Auto Publish. Original local risk gates and explicit publish/queue authorization remain.
- News scheduled tasks can opt into queue-on-completion; distribution remains draft-only. Local checks are not factual, rights or AdSense verification.
- Muse news prompts omit generic related-news sections; newly generated Markdown removes named redundant sections, preserving other headings and source sections. Existing live posts are not changed.
- Stop supervisor restart loop on BP_LOCKED; bundle conservative lock recovery CMD.

## 1.6.0-rc.82
- Blogger Studio publication formatting: default justified prose, centered standalone images, responsive image and table markup, paragraph spacing and line height. Authenticated global defaults and per-blog override in Server & Integrasi. Existing posts are unchanged until explicitly updated. WordPress, Yield, legacy and book export unchanged.
- Includes RC81 news featured image workflow.

## 1.6.0-rc.81
- News Discovery requests a featured image by default for manual, scheduled and distributed Muse news tasks. Legacy pending tasks gain image instructions on claim.
- Muse can supply an authorized same-blog gallery image during completion; featured URL and alt text render once in the Blogger article. Missing media remains a local draft and is flagged in editorial review.
- No paid image generation without authorization, no automatic image scraping, and no automatic public updates.

## 1.6.0-rc.80
- Cumulative RC1–RC80 release packaging, including international news workflows, editorial review, blog-domain detection, MCP and storage hardening.
- Portable patch validation, fresh installation guard, source backups, version-aware dashboard checks and Windows x64 standalone CI build.
- Existing installations should use the patch; the standalone setup is limited to new/empty directories. RC80 is still a release candidate, pending live-account acceptance testing.

## 1.6.0-rc.79
- Recognize older Muse news drafts with surviving task provenance; preserve review requirements during edits and rewrites.
- Studio draft backups retain the news-review requirement, never approval or remote publication state. Old backups without provenance cannot be automatically classified.
- Approval state validates all editorial attestations; review revision now includes provenance. RC78 approvals must be renewed.
- Discard in-flight recurring news discovery after shutdown, disable or reconfiguration; do not automatically replay a reserved slot.
- Regression checks for MCP permissions, publication gate and portable cumulative upgrades. No new MCP tools.

## 1.6.0-rc.78
- Preview and explicitly dispatch different editorial angles from one candidate to up to 30 selected Blogger blogs (draft-only Muse tasks).
- Opt-in recurring per-blog research, with optional official YouTube seed and independent Muse fallback. Slot reservation prevents automatic replay after interruption.
- New news tasks require dashboard editorial review tied to the exact article revision before queueing or public Blogger publishing. Rewrites retain the review requirement.
- Local cross-blog exact and phrase-similarity audit, external source-link check, open questions and manual fact/value/rights/sensitive-content review. This is not a Google AdSense certification or external fact/plagiarism check.
- Five MCP tools; human approval is deliberately dashboard-only.

## 1.6.0-rc.77
- Blog-scoped international news candidate board with source provenance, reported publisher grouping, primary-source flags, and unresolved factual questions.
- Topic similarity against stored candidates, Muse tasks, local articles and cached LIVE titles. Duplicate news writing tasks detect exact event, candidate or video identities; deliberate follow-ups remain available.
- Muse receives a frozen research snapshot, separate from source instructions, with explicit independent research and factual verification guidance.
- Four MCP tools and dashboard controls. No external MSN/Yahoo crawler or automatic truth/independence certification.

## 1.6.0-rc.76
- Detect custom domain changes using the authenticated Blogger Blog ID every six hours, or manually.
- Keep domain history and reconcile known Post IDs and the remote link index without republishing or replacing local content.
- Prevent stale domain links from being used by social publication and internal-link suggestions; old reviewed schedules require review.
- Add dashboard domain controls and three scoped MCP discovery tools. Search Console property ownership and redirects require separate verification.

## 1.6.0-rc.75

- Admin-only write-only YouTube API key setup, connection test, current view/like/comment metadata and live Muse claim enrichment by video ID. No persistent API statistic snapshots; failures preserve valid Muse lease. One new MCP tool (323 total); see docs/youtube-rc75.md.

## 1.6.0-rc.74

- International News Discovery: per-blog region/language preferences, optional official YouTube Data API recent-view search and popular chart, MSN/Yahoo News research leads, and original Muse news writing tasks with optional research dossier. Five new MCP tools (322 total). See docs/news-discovery-rc74.md.

## 1.6.0-rc.73

- Persistent generation receipts, pending-only batch resume, bounded renewable Muse leases, atomic queue failure state, and one persistent Studio scheduled Blogger publication slot per blog/minute. Recovery does not replay uncertain remote writes or paid AI requests. Three new MCP tools (317 total); see docs/recovery-rc73.md.

## 1.6.0-rc.72

- Optional focused MCP discovery by group; prebuilt per-permission catalogs, exact schemas, optional text-only result format and article summary pagination. Existing clients retain 314 tools and original response format.
- Process-local tool call admission guard, configurable global/per-connector limits and aggregate runtime metrics; no automatic retry or forced interruption of accepted writes. Muse dashboard builds optional connector URLs with measured schema size. See docs/mcp-rc72.md.

## 1.6.0-rc.71

- Admin-managed named MCP keys with hashed storage, explicit optional scopes, filtered tool catalog, expiry, revocation, connector audit ID and separate idempotency namespace. Legacy key remains active by default; 314 tools unchanged for full access.
- Exact MCP origin check; stricter local OAuth callback checks; PKCE for legacy HTTP Blogger flow; respect explicit blog selection. File-based REST publishing and scheduler enforce approved content roots and disable Markdown-triggered deletion. No installation directory hardcoding. See docs/security-rc71.md.

## 1.6.0-rc.70

- Atomic, validated private JSON storage; preserve one previous generation of article and longform collections, explicit offline recovery export. Never auto-restore publication history.
- Transactional article compare-and-swap, persistent publish intent, longform revision checks and legacy schedule mutation; one new MCP integrity tool (314 total). Startup suppresses automatic workers on detected storage issues. See docs/storage-rc70.md.

## 1.6.0-rc.69

- Reconcile known Blogger Post IDs and LIVE permalinks without remote writes or replacing local manuscripts. Scoped single/batch checks, optional periodic metadata sync, conservative queue holds and 404 handling. Four new MCP tools (313 total).
- Protect last complete LIVE link index from invalid metadata and >25% shrink without explicit confirmation. Prefer newer scoped status. See docs/blogger-sync-rc69.md.

## 1.6.0-rc.68

- Legacy Markdown publication now records persistent insert intent and remote ID before optional slug patch; unresolved attempts must be reconciled explicitly. SDK file locks, server private-data singleton lock, same-blog legacy scheduler overlap guard, bounded remote requests, and verified legacy status transitions.
- Studio activity log failures no longer convert confirmed provider writes into failure; reject mismatched blog identity on insert. Backup success tracking and explicit verified rotation opt-in; runtime locks excluded from new backups.
- See docs/stability-rc68.md for stale lock and manual recovery procedures. No live posting tested.

## 1.6.0-rc.67

- Cumulative release of RC63–RC66: article title normalization, scoped LIVE internal links, humanizer, FAQ schema, feature image presets, Muse Auto Blogging and generation reports.
- Universal patch supports RC1–RC67, including RC62 direct upgrade; tests cover custom Unicode/spaced paths, source backup, private data preservation, and corrupt payload rejection. Windows standalone build runs regression and installed-dashboard checks before GitHub release.
- Real-account UAT and Windows installer workflow completion remain separate release checks.

## 1.6.0-rc.66

- Auto Blogging adds Muse MCP batches alongside direct providers, optional scoped featured image from authorized gallery, FAQ schema, internal links, local/LIVE snapshot title deduplication, and per-article advisory SEO report. Explicit queue opt-in only; missing requested image leaves draft. Existing Muse writing tasks and schedules unchanged.
- New create_auto_blog_batch MCP tool (309 total); existing direct schedules may opt into post-processing. Muse polling remains external.

## 1.6.0-rc.65

- Select scoped Media Hub asset as Blogger featured image with preview token, explicit confirmation, editable alt metadata, no source changes and no duplicate insertion. Clear selection without deleting images already in the article.
- Center-crop presets for 1200×630, 1280×720, 1080×1080 and 1080×1350, browser and optional ImageMagick server optimization, local output image preview, richer publication image audit. Two MCP tools (308 total).

## 1.6.0-rc.64

- Article Humanizer uses existing revision sessions, comparison of numeric tokens, repeated phrases, sentence length and links, with explicit preview and confirmation before local application.
- Optional draft FAQPage JSON-LD preview and enable/disable for Blogger publishing. Generated only from visible FAQ pairs; sanitized raw content, invalid FAQs skipped. Five new MCP tools (306 total).

## 1.6.0-rc.63

- Normalize article publication HTML for Blogger and WordPress, remove matching body H1, demote remaining H1, repair skipped heading levels; move or insert explicit Blogger featured image without duplicating it. Stored source and existing remote posts are untouched until explicit publication.
- Add scoped, paginated LIVE Blogger metadata index for internal-link suggestions, audit and local insertion; dashboard sync and two MCP tools. No remote writes; failed sync retains prior complete snapshot.

## 1.6.0-rc.62

- Add encrypted workspace/private-data migration, verification, guarded offline restore and explicit cutover lock.
- Add dashboard backup download, verify and optional encrypted Google Drive upload.
- Add opt-in daily local snapshots and migration runbook.

## 1.6.0-rc.61

- Remote Google Blogger OAuth account onboarding, verified email, automatic blog discovery, selection before saving; legacy OAuth retained. Credential-specific refresh client and selection filtering. Dashboard admin login remains unchanged.

## 1.6.0-rc.60

- RC56–60 cumulative: local diagnostics, private encrypted backup/staged restore, publication dry-run and persistent queue holds, local SEO audit, CSV reporting, optional Telegram alerts and lighter patch. Adds 10 MCP tools (299 total). Remote UAT pending.

## 1.6.0-rc.55 — Muse inspection follow-up

- RC51: durable optional MCP idempotency keys for draft creation, Blogger sending/publishing and social direct schedule/send/proposals, plus status lookup.
- RC52: compact health check, structured results/error codes, filtered tool groups, opt-in list pagination; original text protocol maintained.
- RC53: validated local article metadata with dashboard editing and earliest queued publish time.
- RC54: scoped Blogger + social workflow tracker across months, with explicit delivery limitations.
- RC55: cumulative patch and Windows installer build/verification; live accounts remain untested.

## 1.6.0-rc.50 — Integrated release candidate

- Resolve Publishing Center/Brand profile DOM ID collisions; add direct handoff from Novel/Book Studio.
- Reconcile legacy and Publishing Center reported publication status by newest record; preserve existing APIs.
- Universal cumulative upgrade and optional fresh source installer for arbitrary empty folders, manifest integrity checks, all dashboard assets checked by live verifier.
- Regression tests for complete navigation/asset loading, portable paths, file backup and protected data. No direct new external publishing API.

## 1.6.0-rc.49 — Publishing Center

- Destination-specific readiness, metadata and separate local status for KDP, Google Play Books, QuarterFull including per-chapter status.
- Targeted embedded EPUB cover, KDP DOCX, local export package, print-to-PDF workflow, QuarterFull chapter text.
- KDP Select and AI disclosure reminders, manual upload only; five authenticated Muse tools.

## 1.6.0-rc.48 — Series Manager

- Book and novel series, shared bible, existing or new projects as ordered volumes; status, goal and reviewed revision-bound recaps.
- Bounded cross-volume context for new outline, writing and continuity tasks. Stale recaps and future volume manuscripts excluded, research optionally excluded.
- Separate series metadata in publishing preflight and ZIP; no remote publication.

## 1.6.0-rc.47 — Market & Keyword Research

- Independent article/book/novel market dossiers with research prompts, original candidate ideas, comparable works and source/date/region-backed submitted observations.
- Same-dataset metric grouping; no live volumes or invented sales estimates. Transfer selected ideas to Book/Novel Studio, blog keyword banks or article research dossiers.
- Google Play Books publishing preparation added to RC49 roadmap (no direct upload implemented).

## 1.6.0-rc.46 — Illustration Studio

- Per-project visual direction, chapter-specific prompts, authorized PNG/JPEG versions, OpenAI Image API generation or externally created images through dashboard/MCP.
- Select one image per chapter start/end, caption and alt text, AI provenance, bounded verified file storage.
- Embed selected assets in EPUB, DOCX and print HTML, include assets and placement manifest in ZIP. Standalone Markdown remains text-only.

## 1.6.0-rc.45 — Language Settings & Prompt Library

- English default for new content, Indonesian second, BCP 47 language overrides. Existing projects and queued briefs preserved.
- Reusable prompt, skill and workflow instruction profiles, scoped selection, revisioned snapshots, dashboard and MCP tools.
- Project-language-aware longform generation and task-specific output language. Local caption and disclaimer templates remain English/Indonesian.

## 1.6.0-rc.44 — Research Library & Disclaimer Generator
- Revision-scoped manuscript research library: source/fact/quote/note entries, URLs, author, excerpts, notes, tags, chapter scope, pin/archive, submitter-review label and opt-in bibliography. Local lexical search, up to 150 entries/project; selected sources from an authorized blog research dossier can be copied without changing the blog. Article research dossiers now have local keyword search; existing AI Writer dossier selection remains supported.
- Relevant chapter sources enter existing Muse/direct-provider writing context with bounded manifests (up to eight selected entries, approximately 4,000 characters of source records). Exclude Research removes the library; archive and chapter scopes are respected. Sources are user/agent supplied, not externally fetched or verified; no semantic research claims.
- Editable Indonesian/English disclaimer templates for fiction, general, educational, health, financial and legal subject matter; optional recorded AI-origin note. Full disclaimer front/end, optional 120-character DOCX page footer and HTML print margin-box footer (browser support varies). EPUB uses reflowable disclaimer page; Markdown/ZIP include disclaimer and selected reference entries. No legal assurance or AI disclosure exemption.
- Six new MCP tools (243 total). Existing Muse authentication, providers and portable installation unchanged; no final cumulative patch.

## 1.6.0-rc.43 — Manuscript Import Studio
- Authenticated Novel/Book Studio file import for UTF-8 TXT, Markdown, DOCX and EPUB. Preview normalized text and editable chapter titles; select chapters and explicitly confirm source rights and origin. Heuristic Bab/Chapter/heading recognition, single-chapter option, EPUB spine order and metadata suggestions.
- New project or append at current revision, one atomic project save; existing text, chapter IDs and history unchanged. Same file hash cannot be appended twice to one project. Imported chapter IDs, source hash and origin recorded; chapters work with existing editing, AI and memory workflows.
- Local text extraction only; no AI calls, remote fetch, disk extraction, execution of embedded content or publication. ZIP store/deflate validation, CRC, size/path bounds; 4 MiB file, 20 MiB aggregate expanded archive, 200 chapters, 100k characters per chapter, 1M total characters. Unsupported encryption/DRM, DTD/entity declarations and ZIP64 rejected. DOCX/EPUB layout, images, notes, hyperlinks and complex formatting are not retained; keep original file for comparison.
- Two MCP tools for text import (100k characters per request; binary files via dashboard). No new dependencies, API key, credits or cumulative patch.

## 1.6.0-rc.42 — AI Quality Review & Auto Revision
- Whole saved chapter/scene quality review up to 12,000 characters per request. Seven subjective dimensions (clarity, flow, voice, structure, continuity, dialogue, language; N/A allowed), up to 20 structured findings with severity and a validated exact source excerpt. Review is advisory and does not alter text or verify external facts.
- Generate a complete proposed revision from selected finding IDs, using the existing Muse claim/complete/apply flow or configured direct AI provider. Only current source revision can be revised/applied; original versions and AI provenance preserved. Heuristic comparison flags repetition, missing links and changed numeric tokens.
- Opt-in Quality Review and one-pass Auto Revision in batch/Director: after writing/humanize, before memory and continuity review. No revision request if no findings; skips oversized or changed source. Explicit retry/skip on failed tasks. Additional provider calls may incur costs; no unbounded loop or publication.
- Three new MCP tools (235 total), unchanged existing authorization and Muse connector. No final cumulative patch.

## 1.6.0-rc.41 — Author Voice and Natural Editing
- Reusable revision-checked writing style profiles. Bind a snapshot to a novel or book, or choose a profile per article revision or long-form writing/edit task. Voice, tone, perspective, dialogue, pace, rhythm, preferred/avoided wording and instructions. Existing project style snapshots remain unchanged when global profiles are updated.
- Humanize chapter/scene suggestions compare the complete original and revised text (source limit 12,000 characters); advisory word/sentence counts, repeating phrases, missing URL and numeric token changes. Not factual verification or AI detection. Preserve source versions, AI provenance, language, facts and plot instructions.
- Opt-in sequential natural editing of up to 40 existing chapters with explicit confirmation and revision checks; optionally humanize new batch/Director drafts before memory and review. Long or changed chapters are skipped; failures pause with retry/skip. Extra AI calls may incur provider costs.
- Four new MCP tools (232 total), existing Muse connection and workspace authorization unchanged. No new credits, final patch or platform publication.

## 1.6.0-rc.40 — Dynamic Memory Bank
- Project-scoped chapter memory snapshots: summary, events/facts, character states, relationships, world rules, timeline, and open/resolved plot threads. Manual editing or advisory AI/Muse extraction from saved chapter text; previous five snapshots retained. Revisions and source SHA-256 identify stale records, which are excluded from writing context. No manuscript alteration.
- Bounded memory context (up to approximately 4,000 characters) prioritizes unresolved prior threads and recent fresh chapter memories. Explicit coverage/manifest, no future memory; exact normalized label matching, no semantic resolution guarantee. All memory is advisory, not canon verification; older details can be omitted by budget.
- Extraction uses full saved text up to 24,000 characters, otherwise marked first/last excerpts. Muse uses existing claim/complete/apply; direct configured provider may cost API usage. Opt-in batch/Director memory stage persistently generates and applies memory before the next chapter, with explicit retry or skip on failure. Additional AI call per written chapter; no automatic publication. Old records remain available for review.
- Three additional MCP tools (228 total). Existing endpoint, login and API key unchanged. No final cumulative patch.

## 1.6.0-rc.39 — AI Creative Director
- Durable original novel/book workflow using the existing Muse MCP task claim/complete contract or configured direct AI provider. Two modes: review the outline before append, or automatically append and write the expressly confirmed finite scope of 1–40 new chapters.
- Director stages: structure planning, outline approval (review mode), write new chapters with existing batch worker, optional per-chapter continuity review, readiness summary. Existing chapters are not rewritten; scenes are plans, not separately generated drafts. User instructions guide generation. No automatic research fetching, humanize, artwork generation, formatting change or publication in this release.
- Persistent project-scoped director and task/batch IDs, one active director per project, existing standalone batch conflict guard, pause/resume/cancel, explicit retry for failed/interrupted/stale outlines, existing batch controls for chapter failures. Existing revision checks and claim leases protect against inadvertent duplicate work. Multiple Muse connectors can use the same endpoint and existing API authentication; no new Muse login or account-specific permissions.
- Four MCP tools (225 total); no extra server, tunnel, credits or final cumulative patch. Direct provider charges may apply; Muse must poll and complete tasks and server must run for progress.

## 1.6.0-rc.38 — Manuscript Formatting Studio
- Per-project revision-checked interior layout and front/back matter: title/subtitle, copyright, dedication, preface, acknowledgments and author biography; selectable visual contents, five trim sizes, font, point size, line height, symmetric margin, alignment, indentation, chapter breaks and page numbering.
- EPUB navigation always available, reflowable CSS and optional visible contents, Markdown heading/bold/italic and scene break support. DOCX includes page dimensions, margins, heading styles, static contents list (no computed page numbers), optional PAGE footer and front/back matter. Unsupported Markdown remains plain text; no remote image fetching or embedding.
- Authenticated, script-free print HTML preview plus HTML file download and KDP ZIP interior HTML. Use browser print to save PDF (no new server browser dependency), turn off browser default headers/footers and inspect final trim, margins, page count, fonts and KDP Previewer. No bleed, symmetric margins, no certified print-ready PDF or platform upload.
- Two new MCP tools for get/save formatting (221 total). Existing chapters untouched; uses current project revision. Cumulative patch deferred.

## 1.6.0-rc.37 — Cover Studio, Humanize & Cross-platform Publishing
- Novel and book projects can independently track both Amazon KDP and QuarterFull, and export destination-specific ZIP packages. KDP package includes separate cover (if selected), EPUB, DOCX, Markdown and metadata. Upload is manual; no platform publishing API is assumed.
- Create original portrait covers with Canvas typography, imported authorized JPEG/PNG artwork or optional configured OpenAI Image API (explicit confirmation, possible provider charges). KDP eBook preset 1600×2560; QuarterFull portrait preset 1200×1800 is not an official specification. Verify platform rules and KDP Select exclusivity.
- Store cover versions locally with origin, source lineage, integrity hash and independent destination selection; protect downloads via dashboard auth. Review typography and rights manually. Cover files are not included in the legacy article backup; back up the application data directory.
- Humanize edits a full saved chapter or scene (up to 12,000 characters per request) for natural voice, rhythm and clarity via Muse or configured direct provider. Preview and explicitly apply; keep previous version and AI provenance. No detector guarantee or disclosure evasion.
- Five additional MCP tools (219 total); no final cumulative patch yet.

## 1.6.0-rc.36 — Auto Novel & Book Writer
- Durable sequential per-project batch (1–40 selected chapters), approximate target words, Muse or direct AI with explicit draft auto-save. Existing chapter or scene text skipped.
- Worker dispatches one chapter at a time; latest prior chapter excerpts prioritized. Optional AI continuity review between chapters and local canon audit count. Review is advisory, not a publishing or editing gate.
- Pause, resume, cancel, explicit retry or skip review. Persisted attempt IDs, revision checks and atomic manuscript marker prevent blind replay or overwrite. In-flight results can finish while paused; no automatic paid retry on interrupted requests.
- Four additional MCP tools (214 total). No final cumulative patch yet.

## 1.6.0-rc.35 — Character Bible, Knowledge Base & Continuity
- Structured project canon: characters, relationships, world, timeline, terminology, facts and sources (kind availability depends on project type). Scoped IDs, archive/restore, pinning and chapter association.
- Relevant canon included in bounded chapter AI context; title/alias matching and relationship connections, explicit manifest. No semantic retrieval guarantee.
- Local audit checks missing chapter references, ambiguous aliases, inactive relationship endpoints, unsourced facts and timeline order for review.
- Read-only AI/Muse continuity review of 1–8 selected chapter excerpts. No automatic edits, independent fact verification or source fetching. Six new tools (210 total). No cumulative patch yet.

## 1.6.0-rc.34 — AI Outline Generator & Story Architecture
- Independent project-level architecture generator works before a chapter exists, with fiction and nonfiction structure presets and bounded context preview.
- Structured, validated act/part/chapter/scene JSON with exact requested counts; Muse queue and existing direct AI settings. Preview, apply, reject or manually append a plan.
- Atomic append preserves existing chapters, rejects duplicate chapter names and stale AI proposals, and creates editable scene cards. Architecture context follows its chapters. Planning does not mark text as AI-generated manuscript.
- Three additional MCP tools (204 total). No cumulative patch yet.

## 1.6.0-rc.33 — Scene & section writing
- Novel scenes and book sections have independent plan, POV, setting/topic, goal, manuscript, version history and ordering.
- Existing AI/Muse writing task can target a specific scene rather than whole chapter, with bounded relevant context and revision checks.
- Explicit chapter assembly preserves old chapter versions; only assembled chapter text goes into manuscript exports. Five additional MCP tools (201 total).
- No change to existing provider credentials or publishing integrations. Cumulative patch still deferred.

## 1.6.0-rc.32 — Novel and Book Studio foundation
- Independent projects, metadata, story/research hub, chapter outline and scene planning notes, chapter editor, progress, 30 revisions per chapter, and bounded context manifest.
- Muse MCP writing task lease and completion, configured direct AI providers, suggested draft/continuation/rewrite/translation and editorial critique/summary/brainstorm. Explicit application with revision checks; AI origin tracking.
- Basic text reflowable EPUB and DOCX, Markdown, and per-chapter TXT ZIP with metadata and manual publishing preflight. No platform publishing API, cover generator, PDF, print formatting, or advanced scene editor yet.
- 16 new MCP tools (196 total). Final cumulative patch deferred until feature scope complete.

## 1.6.0-rc.31 — Google Index Monitor
- Separate optional Google sitemap OAuth consent and verified property/prefix/sitemap binding, with existing read-only Search Console and Blogger authorization preserved.
- Automatic discovery of confirmed published Blogger/WordPress/approved Yield URLs, only register absent sitemap, bounded Google URL Inspection and review queue, no direct Indexing API abuse or instant-index promise.
- Eight MCP tools (180 total); dashboard and mocked integration tests. Final cumulative release planned for RC32.

## 1.6.0-rc.30 — WordPress publishing foundation
- Multi-site self-hosted WordPress REST connector, public HTTPS Application Password authentication, local credential configuration and scoped permission checks.
- AI Writer / Muse tasks, local and remote drafts, scheduled publish, Blogger copy, categories, tags and featured media selection, durable queue, recovery and draft promotion.
- Sixteen MCP tools on the existing gateway, dashboard and patch compatibility updated. Actual remote WordPress and Windows install untested; final cumulative patch planned for RC32.

## 1.6.0-rc.29 — Muse Yield Studio REST bridge
- Eleven Muse-compatible named REST tools on the existing MCP gateway; live status, language discovery, default-draft queue, remote read/list/update, media re-host and cache purge.
- Optional slug, SEO title, citations, custom fields and publication time; returned canonical and short URLs, timestamps and moderation. GET-only limited retry, scoped remote changes, correlation marker preservation, and redacted audit context.
- Dashboard test connection; no new tunnel or credentials for Muse. Final cumulative release planned for RC32; actual Yield Studio credentials and publish not exercised.

## 1.6.0-rc.28 — Yield Studio Publisher
- Independent multi-token accounts and authorized domain selection, AI Writer platform selector and shared direct AI/Muse editorial workflow.
- Local/remote drafts, finite scheduled generation/publication, Blogger copy, category/author/featured image and moderation-aware sync.
- Local job durability, correlation marker, conservative recovery, fifteen MCP tools. Live API not tested; final integration moved to RC29.

## 1.6.0-rc.27 — Search Console & Monitoring
- Separate opt-in read-only Google OAuth grant, existing localhost redirect and per-blog property matching.
- Official web performance reports, bounded queries, cached snapshots, optional local CTR alert, and URL Inspection for known published articles.
- Dashboard and seven MCP tools. No indexing requests, external notifications or mandatory approval.

## 1.6.0-rc.26 — Content Quality & Auto Formatting
- Per-blog advisory policies and local Markdown quality audit for saved/proposed content.
- Explicit formatting preview/apply with render equivalence checks and revision protection; optional metadata completion.
- Dashboard Content Quality and five MCP tools; no additional provider cost or publication gate.

## 1.6.0-rc.25 — Advanced Image Processing

- Bounded structural image validation, measured metadata and per-blog duplicate hashes; browser Canvas and optional ImageMagick 7 optimization.
- Audit local image markup and preview/apply cover, end or heading-based placement with stale/queue protection.
- Seven MCP tools and cumulative patch verification; no new npm dependency.

## 1.6.0-rc.24 — Advanced Internal Linking

- Scoped known-publication candidate ranking, natural plain-paragraph anchors, related links and stale-safe local preview/apply.
- Markdown and HTML link audit, sitemap-only hints and bounded local link graph with orphan candidates.
- Integrate with explicit auto-generation link option; five MCP tools and dashboard checks.

## 1.6.0-rc.23 — Keyword Research, Trends & Sitemap

- Blog-scoped keyword banks with source-attributed, submitter-reported relative interest.
- Import authorized XML/TXT sitemap snapshots, same hostname only, with no server fetch or external entities; inspect sitemap indexes without importing child pages automatically.
- Local duplicate and sitemap-slug hints, topic preparation and dashboard bulk handoff.
- Seven MCP tools and universal patch asset checks.

## 1.6.0-rc.22 — Content Rewriter & Rework

- Add scoped rewrite sessions, five editing modes, original snapshots, immutable version history and heuristic comparison.
- Muse MCP direct writing workflow or explicitly authorized direct AI calls; interrupted attempts require explicit retry.
- Apply as new draft or update unchanged local source, without immediate remote publication or queueing.
- Add seven MCP tools, dashboard and universal patch checks.

## 1.6.0-rc.21 — Muse MCP Integration Audit

- Extended connector to 92 tools, searchable catalog, blog-scoped read/update and queue/schedule management.
- Enforce advertised nested JSON schemas, redact generic remote errors, and verify known-ID publication recovery.
- Document execution and authentication boundaries; update cumulative patch verifier.

## 1.6.0-rc.20 — Brand Voice & Multi-Blog

- Blog-specific brand profiles and inherited editorial settings, labels and image preferences.
- Profile snapshots for Muse, campaign and background jobs; explicit instructions and presets take precedence.
- Three MCP tools, dashboard profile editor and cumulative patch verifier.

## 1.6.0-rc.19 — Super Page & Landing Page

- Structured responsive landing page, product showcase and link collection editor with scoped media assets, preview and HTML export.
- Blogger Pages publication with known-ID updates, uncertain-write recovery, affiliate disclosure and isolated preview.
- Seven MCP tools and universal cumulative patch verification.

## 1.6.0-rc.18 — Campaign Workflow

- Unified blog-scoped campaign brief, writing job, article, selected assets and campaign-specific captions.
- Explicit Blogger publication and authorized native/Postiz/manual distribution through existing routes; linked delivery state and duplicate protection.
- Eleven MCP campaign tools and updated portable cumulative patch verifier.

## 1.6.0-rc.17 — Content Planning & Topic Cluster

- Blog-scoped pillar/support clusters with keyword intent, editorial dates and locally generated topic suggestions.
- Muse task dispatch with cluster context, article status and published-link suggestions.
- Six new planning MCP tools; cumulative portable patch verifier updated.

## 1.6.0-rc.16 — Bulk Content Generator

- Import up to 100 topics with optional per-topic keywords, preview local duplicates and apply blog editorial presets.
- Grouped Muse tasks or background direct-provider drafts; item progress and existing blog queue integration.
- Four bulk MCP tools and portable cumulative patch verification.

## 1.6.0-rc.15 — Media Hub

- Account/blog-scoped image gallery, authorized HTTPS assets, CDN upload and optional GPT Image generation.
- Editable metadata, Markdown composition, duplicate-safe insertion into local articles and seven media MCP tools.
- Updated portable cumulative patch verifier; generation failures retain successful assets.

## 1.6.0-rc.14 — Advanced SEO & Research

- Detailed local on-page audit, keyword density, metadata suggestions, heading/alt text/link checks and source matching.
- Blog-scoped research dossiers; source URLs, notes, keyword list, and outline; attach immutable snapshots to Muse tasks.
- Five research/audit MCP tools, expanded existing SEO tool, and dashboard research workspace. No network fetch or ranking claim.

## 1.6.0-rc.13 — Editorial Engine

- Advanced single-article brief, structure directives, outline, text reference attachment and preview.
- Account/blog-specific editable editorial presets; snapshot brief into Muse writing tasks.
- Five MCP editorial tools and shared provider prompt preparation; no credits or new service dependency.

## 1.6.0-rc.12 — Universal cumulative upgrade

- Portable launcher and autostart; preserve explicit previous workspace.
- Source-only cumulative patch, integrity manifest, backups, local version/asset/API/MCP verification.
- Restore workers after successful bind; no-store dashboard assets and accurate status port.
- SEO roadmap expanded; no credit system or new provider requirement.

## 1.6.0-rc.11 — Analytics & Monitoring

- Operational monitoring dashboard with account/blog filters, timeline, destination summaries, upcoming and attention lists.
- Native history deduplication, separate Postiz acceptance and manual statuses; local worker and token health.
- Blog-context MCP audit and read-only report tool; explicit rescheduling of safely failed/missed jobs.

## 1.6.0-rc.10 — Muse Social Integration

- MCP direct scheduling, immediate native publishing, native cancellation/rescheduling, social discovery, caption previews and status.
- Optional reviewed proposal queue with dashboard approval; direct actions require no extra dashboard approval.
- Scope validation, redacted credentials, duplicate guards and conservative interrupted result handling.

## 1.6.0-rc.9 — Social Calendar

- WIB monthly calendar, per-account native publication schedule, unified Postiz scheduling history and manual Facebook tasks.
- Durable scheduler with explicit confirmation, cancellation/rescheduling, 15-minute missed-job guard and conservative restart recovery.
- Native validation and duplicate protection at creation and dispatch.

## 1.6.0-rc.8 — Content Repurposing

- Local editable per-platform captions, CTA presets, custom hashtags, optional image URL suggestions and character budgets.
- Persistent article-bound drafts, reusable in native, Postiz and assisted manual workflows; manual-only caption variants for unsupported destinations.
- No external AI usage or automatic publication.

## 1.6.0-rc.7 — Native Social Publishing

- Opt-in publishing OAuth for Facebook Pages, linked Instagram professional accounts and Threads.
- Reviewed article caption + explicit confirmation, official provider API dispatch, per-target durable duplicate protection and publication history.
- Google/YouTube remains read-only; no live provider tests or native scheduling yet.

## 1.6.0-rc.6 — Facebook Personal Assisted Publishing

- Scheduled local sharing tasks, manual Facebook handoff and explicit self-reported confirmation.
- Two MCP tools for Muse to create and list sharing tasks; no Facebook publication or cookie access.

## 1.6.0-rc.5 — Native Social OAuth

- Read-only Google/YouTube, Meta Page + linked Instagram and separate Threads OAuth account discovery.
- Browser-bound one-time state, Google PKCE, token-safe dashboard and local disconnect.
- Native scheduling/publishing is not enabled until publish permissions and live tests are implemented.

## 1.6.0-rc.4 — Social Publisher

- Postiz API bridge for user-reviewed article captions, text/link drafts and multi-channel schedules.
- Persistent dispatch history, duplicate suppression, no automatic publication after Blogger publishing.
- Media platforms and real Postiz credentials require further testing.

# v1.6.0-rc.3 — Muse / MCP Integration Center

- AI Writer includes Muse task handoff, per-blog writing queue, claim leases, cancellation and retry.
- MCP tools list, claim, complete and fail writing tasks. Completion saves local drafts only and is idempotent.
- Dashboard shows actual MCP tool activity and source-tagged drafts. No direct call to Muse or automatic agent polling.

# v1.6.0-rc.2 — Admin login

- Replaced dashboard API key login with local username/password, salted scrypt hashes and cookie sessions.
- Interactive first-run admin setup and local reset; settings credential change invalidates sessions.
- Optional Remember Me for 30 days while server remains running; API/MCP key and Blogger data unchanged.

# v1.6.0-rc.1 — Integration candidate

- Durable uncertain state before Blogger insert, preventing automatic duplicate insertion on interruption.
- Manual recovery by verified existing Blogger post ID, account, blog and matching title.
- Real local HTTP MCP SDK handshake and draft creation integration checks.

# v1.6.0-beta.1 — Auto Blogging

- Added bounded bulk and scheduled AI generation per account/blog, draft-first workflow and optional queue authorization.
- SEO checks, same-blog internal link suggestions, existing live/draft import/edit, bulk publication and HTML sanitization.
- Optional OpenAI image generation with selected CDN; handles image failure by leaving article as draft.
- Non-secret backup export and duplicate-safe draft restore with optional paused schedules.
- Windows startup shortcut, bounded crash supervisor, GitHub check and side-by-side update download.
- Expanded MCP tools; live Muse and provider integrations not tested.

# v1.5.0-beta.1 — Studio integration

- Added article editor, per-account drafts and publication controls.
- Added AI Writer provider settings, generation, manual review.
- Added timezone-aware publishing queues and persistent schedules.
- Added CDN settings, safe image upload, dashboard analytics and activity log.
- Added authenticated stateless Streamable HTTP MCP tools.
- Added Windows setup and start scripts; retained legacy workspace and API.
- Fixed missing CLI credential setter/getter and CDN config readers.
- 14 automated checks with mocked external services; live Windows, Google and Muse testing pending.

# v1.4.0 — Blogger Publisher Pro dashboard

- New dashboard on port 1826: status, multi-account and cached blog list, account filter, search, schedule overview.
- Login with existing server key; HttpOnly session cookie with expiry, logout, key rotation invalidation, attempt limit.
- Local Google account authorization initiation, per-account blog refresh. OAuth state is random, expires, and is single-use.
- Fixed missing fs import in interactive workspace scaffolding. Tightened local CORS and OAuth callback authentication exception.
- Preserved existing CLI, workspace and account store. No AI writer, editor, schedule editing or remote MCP in this release.

# Changelog

All notable changes to this project will be documented in this file.

## [1.3.4] - 2026-07-18

### Added
- **Multi-Account Native (Pro Foundation)**: Arsitektur inti kini mendukung multi-akun Google tanpa konflik. Semua kredensial disimpan rapi per-akun di `~/.blogger-publisher/accounts/`.
- **Local API Server (Port 1826)**: Menambahkan *headless mode* dengan REST API dan Server-Sent Events (SSE) via `blogger-publisher serve`. Sangat ideal untuk integrasi dengan SaaS Dashboard kustom (Next.js/React).
- **Background Scheduler**: Mesin Cron internal (*built-in*) pada Local API Server untuk menjadwalkan publikasi artikel di latar belakang.
- **Unified Smart TUI**: Terminal UI dirombak total. Kini mendukung flow login multi-akun dan *dropdown* interaktif untuk memilih akun dan blog target secara elegan, layaknya Vercel CLI.
- **New CLI Flags**: Menambahkan opsi `--account <id>` atau `-a <id>` pada command `publish` dan `pull` untuk eksekusi non-interaktif (*power users/cron jobs*).

### Changed
- **Deprecated `.env` REFRESH_TOKEN**: File `.env` untuk menyimpan token tunggal kini sudah ditinggalkan (*deprecated*). `blogger-publisher auth` kini wajib menggunakan parameter `accountId` dan menyimpan ke konfigurasi global multi-akun.

### Fixed
- **SECURITY (Secrets Leak)**: Corrected `.npmignore` to properly exclude `.env` and `*.json` credentials from being packaged into NPM tarballs.
- **SECURITY (Path Traversal / Symlink Bypass)**: Memperbaiki celah keamanan eksekusi path lokal pada `validatePath` dengan menggunakan `fs.realpathSync` sehingga *symlink* berbahaya yang mengarah ke `/etc/passwd` akan diblokir.
- **SECURITY (Timing Attacks)**: Menggunakan `crypto.timingSafeEqual` pada perbandingan API Key untuk mencegah pembocoran kunci lewat pengujian *latency*.
- **OAuth Callback Router**: Memperbaiki rute `/api/accounts/_callback` yang sebelumnya terblokir oleh otentikasi API Key (*401 Unauthorized*).

## [1.3.3] - 2026-07-18

### Added
- **Official Obsidian Plugin (`obsidian-blogger-publisher`)**: Native Obsidian integration for 1-click publishing directly from your vault! Includes Ribbon Icon, Command Palette support, Settings Tab, and `child_process` execution.
- **Obsidian Setup Guide**: Added `docs/OBSIDIAN.md` with instructions for Shell Commands integration and a ready-to-use Frontmatter template.

### Fixed
- **SECURITY (Path Traversal)**: Fixed a medium-risk vulnerability in `lib/publisher.js` where malicious markdown files could exfiltrate sensitive files outside the current working directory during image uploads.
- **SECURITY (Supply Chain Risk)**: Removed automatic `execSync('npm install...')` from the auto-updater to mitigate potential supply chain attacks. The updater now only notifies users via console logs.
- **Command Injection**: Fixed a command injection vulnerability in the Obsidian plugin by replacing `child_process.exec` with the safer `child_process.execFile`.
- **Bulk Publisher Reliability**: Wrapped `fs.unlinkSync` and `fs.readFileSync` with `try...catch` in the core publisher logic to prevent the entire batch process from crashing when encountering locked or unreadable files.
- **MCP Server Stability**: Fixed Unhandled Promise Rejections in the MCP Server (`read_resource` and `get_prompt`) by properly wrapping them in `try...catch`.
- **Image URL Parsing**: `decodeURIComponent()` is now applied to local image paths, correctly handling files with spaces (e.g. `image%20name.png`). Uploads for Base64 Data URIs (`data:image/...`) are correctly bypassed.
- **Frontmatter Regex**: Improved regex patterns (using multiline start anchors) to safely update `updated_at` and `content_hash` without corrupting other markdown elements.
- **CLI Error Handling**: Improved error parsing with Optional Chaining (`?.`) to prevent crashes during unknown Axios error responses.

## [1.3.2] - 2026-07-18

### Added
- **MCP Server (25 Tools!)**: `blogger-publisher` kini juga menjadi **MCP Server** lengkap. Setelah install, binary `mcp-blogger-server` tersedia secara otomatis. Daftarkan di `mcp_config.json` Anda dan AI agent apa pun bisa mengelola blog Anda via percakapan natural.
  - **Blogs**: `list_blogs`, `get_blog`, `get_blog_by_url`, `get_blog_info`
  - **Posts**: `list_posts`, `get_post`, `get_post_by_path`, `search_posts`, `create_post`, `update_post`, `publish_post`, `revert_post`, `delete_post`
  - **Pages**: `list_pages`, `get_page`, `create_page`, `update_page`, `publish_page`, `delete_page`
  - **Comments**: `list_comments`, `list_all_comments`, `get_comment`, `approve_comment`, `mark_comment_spam`, `delete_comment`
- **MCP Resources**: `blogger://blogs`, `blogger://config`
- **MCP Prompts**: `create_seo_post`, `moderate_comments`, `blog_audit`

### Added
- **Global Configuration**: Pengguna kini menyimpan kredensial di `~/.blogger-publisher/config.json`. Anda cukup melakukan otentikasi sekali seumur hidup dan bisa nge-blog dari *folder* mana saja tanpa memikirkan `.env`.
- **Frontmatter Zod Validation**: Menambahkan sistem keamanan ekstra untuk mencegah `blogger-publisher` *crash* saat ada salah ketik (*typo*) pada metadata artikel.
- **Auto Updater**: Menambahkan sistem pemeriksa pembaruan versi NPM secara *real-time*.
- **Magic Bytes Image Detection**: Meningkatkan keandalan pengunggah gambar (*uploader*) dengan langsung membaca *binary header* ketimbang hanya mengandalkan ekstensi `.jpg` atau `.png`.
- **Stdin Pipeline Support**: Penambahan fitur `publish -` untuk mempublikasikan artikel secara langsung dari *pipeline* terminal (cocok untuk integrasi dengan CLI/bot AI lain).

### Changed
- Perbaikan struktur logika penanganan error (*Unified Error Handling*) sehingga terminal kini lebih rapi tanpa tumpukan pesan *stack trace* panjang.

## [1.3.0] - 2026-07-18

### Added
- **Interactive TUI**: Developer Experience (DX) kelas atas menggunakan `@clack/prompts` dan `picocolors`.
- **Project Scaffolding**: Menjalankan `blogger-publisher` (tanpa argumen) sekarang meluncurkan menu interaktif. Menu "Init Workspace" akan memandu pengguna membuat `.env`, `.gitignore`, kerangka folder `articles/` dan `images/`, membuat artikel Markdown sampel perdana, serta menginjeksi `AGENT.md` secara otomatis ke dalam ruang kerja.

### Changed
- **CLI Default Action**: Menjalankan `blogger-publisher` tanpa perintah spesifik kini meluncurkan TUI alih-alih menampilkan menu *help* bawaan.

## [1.2.0] - 2026-07-18

### Added
- **Multi-CDN Image Uploads**: Arsitektur modular di `lib/uploaders` yang mendukung `drive`, `imgbb`, `cloudinary`, dan `github`. Kini bebas limit *bandwidth*!
- **Fitur Pull (2-Way Sync)**: Command baru `blogger-publisher pull` untuk menyedot (download) artikel lama dari Blogger dan mengonversinya menjadi Markdown menggunakan `turndown`.
- **Multi-Blog / Multi-Niche Support**: Tambahan flag `--blog <id>` dan meta `blog_id` pada Frontmatter untuk mem-publish ke blog yang berbeda dari satu script yang sama.
- **Fitur Delete & Revert**: Penggunaan meta `status: "deleted"` untuk menghapus postingan secara permanen dari server Google, dan `status: "draft"` untuk me-revert postingan yang sudah tayang kembali ke draft.

### Changed
- Pemisahan logika upload gambar ke modul terpisah (`lib/uploader.js`).
- Migrasi *dependencies* dengan penambahan `turndown`, `axios`, dan `cloudinary`.

## [1.1.0] - 2026-07-17

### Added
- **NPM CLI Support**: Perintah `node publisher.js` sekarang digantikan oleh perintah global `blogger-publisher publish` via paket `commander`.
- **Auto Image Upload**: Otomatis mendeteksi markdown link untuk gambar lokal, meng-upload-nya ke Google Drive via API (`/thumbnail` endpoint), dan mengganti link markdown sebelum tayang.
- **Custom URL Slug**: Kemampuan memanipulasi Blogger API untuk menerapkan permalink kustom yang ramah SEO.
- **Search Description**: Menyisipkan meta deskripsi SEO (`customMetaData`) secara programatik.
- **Smart Hashing (`content_hash`)**: Script menggunakan Hash MD5 untuk membandingkan konten lokal dan cloud. Artikel yang tidak berubah (Hash sama) tidak akan diproses (Menghemat kuota API Google dan mempercepat performa *batching*).
- **AI Agent Support**: Menambahkan `AGENT.md` dan `.agents/skills/autoblogging/SKILL.md` untuk mengajari AI Agent bagaimana cara memproduksi dan mem-publish tulisan secara *autopilot*.

### Changed
- Refaktor folder dan struktur dari skrip kotor (root) menjadi struktur *library* standar NPM (`/bin`, `/lib`).
- Pembersihan file script `publish.js` dan `get-token.js` yang lama.

## [1.0.0] - 2026-07-17
### Added
- Rilis inisial! Fitur inti mem-publish dan me-*replace* (Update) artikel markdown menggunakan YAML Frontmatter ke Blogger API v3.
