# International News Discovery — RC74

A new dashboard screen and five full-access MCP tools extend the existing Muse writing workflow. All new blog discovery profiles default to US, English, News & Politics, two days of recent uploads, up to 20 entries. Each blog can override its preferences independently. Existing articles, profiles, non-news writing and schedules are unchanged.

## Discovery modes
- Recent views: official YouTube Data API search.list (type=video, order=viewCount, publishedAfter), then videos.list for metadata and observed lifetime views. Region is the search availability region, not audience/viewer location. The period filters upload timestamps, not the time window of the counts. Results are limited and cannot establish a global top ranking.
- Popular chart: official videos.list chart=mostPopular, optional region/category. The chart does not use the query or recent upload cutoff; supported charts and categories depend on YouTube availability.
- Enable YouTube Data API v3 in Google Cloud and create a restricted API key. Put YOUTUBE_DATA_API_KEY in the app's existing .env in its chosen install directory; restart. No separate YouTube OAuth is needed for public metadata. A key is optional; it is not shown to Muse or in responses. Requests use only the official fixed API endpoint, with timeout/no redirect. Observe quota and applicable provider terms; no video/audio download.
- MSN and Yahoo News are source leads, not server-fetched feeds. Muse uses its own web/research capability if available, locates source stories and original publishers, verifies corroboration, and may use other independent reputable sources. No fabricated URLs, exact metrics, or claims of verified sources. A popular video title is only a topic seed, not proof.

## MCP workflow
1. list_accounts, get_news_discovery_profile / save_news_discovery_profile.
2. discover_youtube_news (optional API key) or research trends directly with Muse.
3. prepare_news_research with a topic and optional official YouTube watch URL. Muse can supply research notes and real source links with save_research_dossier.
4. create_news_writing_task with scoped blog and topic plus optional researchId. Muse may claim/renew/complete using existing task tools, or write and save independently with create_draft. Original headlines, English by default, independent synthesis, sources and dates; do not repeat the title in the body. 
5. Draft by default; if authorized, existing publication/queue tools or queue=true + confirm=true for the writing task. Existing SEO checks and scheduler remain in use. Run recurring discovery from Muse's own scheduling capability if available; this release does not introduce a new unattended news cron.

Source API documentation: https://developers.google.com/youtube/data/reference/rest/v3/search/list and https://developers.google.com/youtube/data/reference/rest/v3/videos/list.

Automated tests use isolated stores and mocked YouTube responses; live key, real MSN/Yahoo browsing and Muse account capabilities are not verified.
