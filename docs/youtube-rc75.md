# RC75 — Direct YouTube data for Muse

## Setup (once per server)
In Google Cloud, enable YouTube Data API v3, create a restricted API key for the API, and enter it in **News Discovery → YouTube Data API v3 → Simpan API key**. Test connection using the official i18nRegions endpoint. The browser never retrieves saved key values. Credentials remain in the app's existing private workspace JSON storage (same protected-file model as other provider credentials, not separately encrypted at rest). Protect the workspace and use encrypted migration backups; never put keys in Git. Key saved via dashboard takes precedence over YOUTUBE_DATA_API_KEY from the environment. Removing the dashboard key restores environment fallback, if one exists. No restart required. Existing installations that previously used environment configuration keep working.

## Discovery and Muse handoff
- Search and chart modes return public metadata: title, channel, video ID/link, upload timestamp, current view, like and comment counts when available, and observation time. Missing counts are null, including hidden statistics. Counts are lifetime totals, not audience demographics or proof of a story.
- Select video for research and send the task to Muse, or use the existing discover_youtube_news and create_news_writing_task MCP tools. The saved writing task carries the selected video identity. When Muse calls claim_writing_task, the application queries the official API for current metadata and attaches it to the claim response as youtubeDiscovery. No stats are saved with the task or draft. The chosen editorial topic remains recorded.
- New get_youtube_video_details MCP tool can refresh metadata by video ID from a selected authorized blog, even when Muse cannot access YouTube itself. No key is exposed. No direct platform login, video or comment text download. Metadata is for transient topic discovery; don't publish raw API statistics or present popularity as verified news.
- Failure to retrieve metadata does not invalidate an already acquired Muse lease. The response indicates unavailability and Muse may continue research or retry the explicit read tool. Non-news tasks do not make API calls. No unattended crawler or extra scheduler was introduced.
- MSN and Yahoo News remain research leads for Muse; independently corroborate reporting and use genuine links, not copied headlines.

Full-access catalog: 323 tools. Existing scoped permissions unchanged. All tests mock upstream calls; real credentials and Muse integration still need production testing.

References: https://developers.google.com/youtube/data/reference/rest/v3/videos and https://developers.google.com/youtube/terms/developer-policies/ and https://developers.google.com/youtube/data/reference/rest/v3/i18nRegions/list.
