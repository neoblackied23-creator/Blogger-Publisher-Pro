# Muse MCP RC51–RC55
The existing authenticated /mcp endpoint remains unchanged. There are 289 tools. Refresh discovery and update the Muse connector allowlist if required.

## Reliability
For create_draft, send_draft, publish_article, create_social_proposal, schedule_social_publication and publish_social_now, supply a unique idempotencyKey (1–128 ASCII letters/digits, dot, underscore, colon or hyphen). Reuse the exact key and arguments for the same logical operation. A successful result is replayed without invoking the provider. Different arguments using the same key/tool return IDEMPOTENCY_CONFLICT. Concurrent calls return REQUEST_IN_PROGRESS. Interrupted operations are uncertain; inspect get_idempotency_status and remote records before any new key. Failed requests are retained; never rotate the key just to retry a possibly delivered write. Keys are optional for legacy compatibility, unique per tool across the shared workspace, and persisted in the existing private studio directory. No automatic expiration. Back up this directory along with all workspace data. Single server instance per workspace is supported.

## Read tools
- health_check: local disk write/read/delete probe, uptime, accounts, configured destinations and queue counts. Postiz destination count is null until a separate provider call. No provider connectivity test.
- list_tool_groups: pass group blogger, social, yield, wordpress, longform, content or system to get matching definitions. No group restriction on execution.
- list_articles: legacy array without filters. With status/query/limit/cursor returns {articles,total,limit,nextCursor}; default limit 25, maximum 100, search in title/description/labels. Use nextCursor until null; snapshot is not frozen during edits.
- get_publishing_workflow_status: supply accountId, blogId, articleId; shows local Blogger and social records, not independent delivery verification.
- All tool successes preserve the original JSON text and also return structuredContent {ok:true,data:...}. Errors preserve the text and return {ok:false,error:{code,message}}.

## Metadata
create_draft and update_article support slug, featuredImageUrl, affiliateLinks [{url,label}], affiliateDisclosure, scheduledAt. These are stored locally; Blogger's actual permalink and image are not forced by these fields. Include desired image, affiliate disclosure and links in the Markdown body separately. scheduledAt specifies earliest eligibility for an explicitly queued draft at the next configured cron tick. Merely setting it does not enqueue, and explicit publish now overrides it. Use ISO 8601 with offset.

## Testing
Use a local draft and review first. Only send to a real Blogger account after connecting it, and publish only on explicit instructions. Social destinations must be configured independently; Facebook personal remains manual. Postiz acceptance is not proof of delivery. No live Google, social, Yield, WordPress, or book platform test is implied by mock regression tests.
