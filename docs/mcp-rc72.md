# RC72 MCP optimization

## Existing clients
Keep the existing /mcp URL, key, access profile and dual text/structured response format. Full-access clients see all 314 tools. No new permissions or provider keys are needed. No new tool name or removal is introduced.

## Optional focused discovery
In Muse Integration Center → Katalog tool MCP, select a focus and optionally the text-only result format. Copy the URL and use it as a connector's Streamable HTTP endpoint, keeping the same authentication headers.
- /mcp?group=blogger
- /mcp?group=content
- /mcp?group=longform&result=text
- Also available: social, wordpress, yield, system.

Focus affects tools/list only, and is not an authorization restriction. Discovery tools (list_tool_groups, get_mcp_capabilities, health_check and list_accounts) are included when permitted. Actual tool execution still uses the RC71 credential and scope checks. Clients may hide tools that are not discovered; use the original URL for unrestricted Muse workflows, multiple categories or if the client does not retain query parameters. Group assignments follow the existing catalog categorization. list_tool_groups({group:"blogger",namesOnly:true}) returns just authorized names in that group, not schemas. Omit namesOnly for full schemas. get_mcp_capabilities continues to return the full catalog for authorized full keys. Unknown focus/result values return an error, not a silent fallback.

Use result=text only if the client consumes JSON text tool results. This omits the duplicate structuredContent payload; errors have an isError flag and JSON text with code/message. Default or result=both retains the prior response contracts. The protocol tools/list response always contains the original complete schemas for each listed tool. The dashboard size estimate measures serialized UTF-8 JSON, not token cost or network compression. In the local test, the original catalog was 170,912 bytes (314 tools) and blogger focus 13,496 bytes (29 tools), approximately 92.1% smaller. Real client context/token reduction depends on the connector and selected group.

## Article lists
Pass view:"summary" with accountId/blogId to list_articles to get paginated IDs, titles, descriptions, labels, statuses, timestamps and remote metadata without body or large content fields. Default limit 25, maximum 100; use nextCursor until null. A summary cursor is scoped to that view and the original account/blog/filter; don't reuse it for the full view. Use get_article for the actual body. Existing unfiltered callers still get the original array. Explicit view:"full" gives the paginated full result.

## Concurrency and timeout behavior
Defaults are 32 simultaneous executing MCP tool calls per process, and 16 per credential ID. Multiple calls using the legacy shared key share its allowance. Configure BP_MCP_MAX_INFLIGHT and BP_MCP_MAX_PER_CONNECTOR as positive integers 1–256 in the server environment and restart to change the limits. Invalid values default to 32/16. Calls over either limit receive SERVER_BUSY before invoking the tool or reserving an idempotency key; wait with backoff and retry the identical request. No waiting backlog is allocated by the gate. Catalog listing and initialization are not execution slots. Accepted operations remain counted until completion/failure even if a client disconnects; no forced timeout or auto-retry is introduced, because a remote publish may have succeeded. For an uncertain or disconnected write, inspect the existing idempotency status and remote record before retrying. This gate does not regulate non-MCP dashboard/background scheduler work or upstream API quotas.

health_check includes mcpRuntime with configured limits, active calls, peak, accepted/rejected/completed/failed calls and mean admitted execution duration. These are aggregate per-process counts only, reset on restart, not proof of platform availability. SERVER_BUSY is not written to the persistent audit log (to avoid disk write amplification under overload); it is counted in aggregate runtime metrics. Authorization failures and accepted operation outcomes still follow existing logging.

No live VPS, Muse or Codex connection tests in this checkpoint. Local HTTP and official SDK test use isolated fixture data. No real publication is executed.
