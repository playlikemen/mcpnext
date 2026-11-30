# Social media servers

Status: **proposed.** Part of the [architecture plan](ARCHITECTURE.md). Platform API terms change often; the access facts below were checked on the date shown in each section and are re-checked when a server's build starts.

mcpnext plans one MCP server per social platform that offers an official API. This document lists them, explains how access works on each, and sets the rules every social server follows.

## Principles

1. **Official APIs only.** No scraping, no private or reverse-engineered endpoints, no automation of a logged-in browser session. Platforms with no usable official API are listed at the end and are not built.
2. **Your account, your developer app.** mcpnext ships code, not credentials. Whoever runs a server supplies their own token or registers their own developer application with the platform. The project does not operate a shared app.
3. **Read by default, write on purpose.** Servers start in read-only mode. Posting, replying, and deleting are separate tools that must be enabled, and each asks for confirmation where the client supports it.
4. **The platform's rules are the server's rules.** Rate limits, automation policies, labelling requirements, and data-retention limits are enforced in tool behaviour and documented in each server's README.
5. **Content from other people is untrusted.** Posts, comments, and messages are returned marked as third-party content, because they can contain text written to manipulate an agent.

## One vocabulary across platforms

Social servers use the same tool names wherever the concept exists, so an agent that has learned one server can use the next. A server only registers the tools its platform supports.

| Tool | Purpose | Kind |
|---|---|---|
| `get_profile` | An account's public profile and counts | read |
| `get_timeline` | The connected account's home feed, or a given account's posts | read |
| `search_posts` | Search public posts | read |
| `get_post` | One post with its metrics | read |
| `get_thread` | A post with its replies | read |
| `list_notifications` | Mentions, replies, and other notifications | read |
| `get_analytics` | Reach and engagement for the connected account's content | read |
| `create_post` | Publish text, with optional media, link, or poll | write |
| `reply_to_post` | Reply in a thread | write |
| `upload_media` | Upload an image or video for use in a post | write |
| `delete_post` | Remove the connected account's own post | destructive |
| `connect_account`, `disconnect_account`, `list_accounts` | Manage linked accounts | account |

Platform-specific concepts get their own tools (for example subreddits, channels, servers, boards, or custom feeds) rather than being forced into this table.

Shared behaviour implemented once in the kit:

- **Composition limits.** Character counts, media counts, sizes, and formats are validated before the API call, with a clear error that says what to shorten.
- **Media upload.** Chunked and resumable flows are hidden behind `upload_media`.
- **Pagination.** Every list tool takes an opaque `cursor` and returns the next one.
- **Rate-limit budgeting.** The server tracks the platform's remaining quota and tells the agent when to stop, instead of failing.
- **Dry run.** Every write tool accepts `dry_run`, which validates and returns exactly what would be sent.

## How credentials work

Each platform falls into one of these patterns. The pattern decides how hard a server is to set up and which [upstream auth modes](AUTH.md) it supports.

| Pattern | What the user does | Upstream modes |
|---|---|---|
| **Keyless** | Nothing | `none` |
| **Personal token** | Creates a token, app password, or bot token in the platform's settings and pastes it | `env`, `header` |
| **Self-serve OAuth app** | Registers a developer app (minutes, no review) and supplies its client ID and secret | `env` for the owner's own token, `linked` for many users |
| **Reviewed OAuth app** | Registers an app and passes the platform's review or audit before it works for anyone but the owner | `linked`, practical mainly for the app owner until review passes |
| **Business or partner** | Needs a verified business, a paid plan, or a partner agreement | Case by case |

## Policy guardrails

Built into every social server:

- **No bulk or unsolicited messaging.** Direct-message tools, where a platform allows them at all, reply only within conversations the user is already part of.
- **No engagement automation.** No tools for mass following, liking, or reposting.
- **No evasion.** Servers identify themselves honestly and never rotate identities or work around rate limits.
- **AI labelling.** Where a platform requires or offers a label for AI-generated or automated content, write tools expose it and default to the compliant setting.
- **No retention beyond the request.** Servers do not build a store of platform content. Caches are short-lived and respect deletion.
- **No model training.** Servers pass content to the calling agent for the user's task and nothing else; several platforms prohibit using API data for training.
- **Minors and sensitive data.** Servers do not offer tools designed to profile individuals.
