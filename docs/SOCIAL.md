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

| Tool                                                     | Purpose                                                       | Kind        |
| -------------------------------------------------------- | ------------------------------------------------------------- | ----------- |
| `get_profile`                                            | An account's public profile and counts                        | read        |
| `get_timeline`                                           | The connected account's home feed, or a given account's posts | read        |
| `search_posts`                                           | Search public posts                                           | read        |
| `get_post`                                               | One post with its metrics                                     | read        |
| `get_thread`                                             | A post with its replies                                       | read        |
| `list_notifications`                                     | Mentions, replies, and other notifications                    | read        |
| `get_analytics`                                          | Reach and engagement for the connected account's content      | read        |
| `create_post`                                            | Publish text, with optional media, link, or poll              | write       |
| `reply_to_post`                                          | Reply in a thread                                             | write       |
| `upload_media`                                           | Upload an image or video for use in a post                    | write       |
| `delete_post`                                            | Remove the connected account's own post                       | destructive |
| `connect_account`, `disconnect_account`, `list_accounts` | Manage linked accounts                                        | account     |

Platform-specific concepts get their own tools (for example subreddits, channels, servers, boards, or custom feeds) rather than being forced into this table.

Shared behaviour implemented once in the kit:

- **Composition limits.** Character counts, media counts, sizes, and formats are validated before the API call, with a clear error that says what to shorten.
- **Media upload.** Chunked and resumable flows are hidden behind `upload_media`.
- **Pagination.** Every list tool takes an opaque `cursor` and returns the next one.
- **Rate-limit budgeting.** The server tracks the platform's remaining quota and tells the agent when to stop, instead of failing.
- **Dry run.** Every write tool accepts `dry_run`, which validates and returns exactly what would be sent.

## How credentials work

Each platform falls into one of these patterns. The pattern decides how hard a server is to set up and which [upstream auth modes](AUTH.md) it supports.

| Pattern                  | What the user does                                                                                  | Upstream modes                                                   |
| ------------------------ | --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| **Keyless**              | Nothing                                                                                             | `none`                                                           |
| **Personal token**       | Creates a token, app password, or bot token in the platform's settings and pastes it                | `env`, `header`                                                  |
| **Self-serve OAuth app** | Registers a developer app (minutes, no review) and supplies its client ID and secret                | `env` for the owner's own token, `linked` for many users         |
| **Reviewed OAuth app**   | Registers an app and passes the platform's review or audit before it works for anyone but the owner | `linked`, practical mainly for the app owner until review passes |
| **Business or partner**  | Needs a verified business, a paid plan, or a partner agreement                                      | Case by case                                                     |

## Policy guardrails

Built into every social server:

- **No bulk or unsolicited messaging.** Direct-message tools, where a platform allows them at all, reply only within conversations the user is already part of.
- **No engagement automation.** No tools for mass following, liking, or reposting.
- **No evasion.** Servers identify themselves honestly and never rotate identities or work around rate limits.
- **AI labelling.** Where a platform requires or offers a label for AI-generated or automated content, write tools expose it and default to the compliant setting.
- **No retention beyond the request.** Servers do not build a store of platform content. Caches are short-lived and respect deletion.
- **No model training.** Servers pass content to the calling agent for the user's task and nothing else; several platforms prohibit using API data for training.
- **Minors and sensitive data.** Servers do not offer tools designed to profile individuals.

## The servers

Access facts were checked on **2026-11-30** against each platform's developer documentation. Items marked _(reported)_ come from secondary sources because the official page could not be reached; they are confirmed before that server is built. "Existing MCP servers" describes what was found on GitHub the same day.

### Group 1: open networks

No app review, no fees, and a personal token is enough. These are built first.

| Server         | Covers                                                                                                                         | Credentials                                                                                               | What it can do                                                                          | Limits and rules                                                                                                  | Existing MCP servers                                        | Class |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ----- |
| `fediverse`    | Mastodon and software that implements its client API: Pixelfed, GoToSocial, Akkoma, Pleroma, and partly Sharkey and Friendica  | Personal access token from the instance, or OAuth with an app registered at runtime (no pre-registration) | Timelines, search, post text, media, and polls, reply, native scheduling, notifications | 300 requests per 5 minutes on Mastodon; set the bot flag on automated accounts; each instance has its own rules   | Small and unmaintained                                      | edge  |
| `bluesky`      | Bluesky, plus generic record access for other AT Protocol apps                                                                 | App password, or AT Protocol OAuth where the client ID is a metadata URL (no pre-registration, no secret) | Timeline, search, post text, images, and video, reply, custom feeds, direct messages    | 5,000 write points per hour; bots should self-label and interact only where invited                               | Small and stale                                             | edge  |
| `telegram-bot` | Telegram bots                                                                                                                  | Bot token from BotFather                                                                                  | Send messages and media, reply, react, moderate groups, receive updates by webhook      | Roughly 30 messages per second; bots cannot read history or search; privacy mode limits what a bot sees in groups | Bot API servers are small; user-account servers are crowded | edge  |
| `devto`        | DEV and other Forem communities                                                                                                | API key                                                                                                   | Read and search articles, publish and update articles, reactions, own analytics         | Comments are read-only; writes limited to about one per second                                                    | Small                                                       | edge  |
| `feeds`        | Any site with RSS, Atom, or JSON Feed, including Mastodon, Bluesky, YouTube channels, Tumblr, Substack, Ghost, and Hacker News | None                                                                                                      | Discover a site's feed, read and filter entries, import and export OPML                 | Read-only by nature                                                                                               | Some                                                        | edge  |
| `hackernews`   | Hacker News                                                                                                                    | None                                                                                                      | Front page, stories, comment threads, user profiles, full-text search                   | Read-only; there is no write API                                                                                  | Many small ones                                             | edge  |

### Group 2: mainstream platforms with self-serve developer apps

The person running the server registers a developer application. It works immediately for their own accounts; serving other people usually needs the platform's review.

| Server           | Covers                          | Credentials                                                                                              | What it can do                                                                                      | Limits and rules                                                                                                                                                                                                                                                                                                 | Existing MCP servers                                                                   | Class                   |
| ---------------- | ------------------------------- | -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ----------------------- |
| `threads`        | Threads                         | Meta app; 60-day refreshable token                                                                       | Own posts, mentions, post text, images, video, carousels, and polls, replies, insights              | 250 posts and 1,000 replies per day; media must be at a public URL; no home feed or direct messages; app review to serve non-testers                                                                                                                                                                             | Small. Meta's docs list an official one that could not be inspected                    | edge                    |
| `instagram`      | Instagram professional accounts | Meta app; 60-day refreshable token                                                                       | Own media, hashtag search, publish images, video, Reels, Stories, and carousels, comments, insights | Business and creator accounts only; about 100 published posts per day; AI-generated content must be flagged; app review and business verification to serve others                                                                                                                                                | Small                                                                                  | edge                    |
| `facebook-pages` | Facebook Pages                  | Meta app; Page token with no fixed expiry                                                                | Page feed, post text, links, and photos, comments, insights, native scheduling                      | Pages only, not personal profiles or groups; app review to serve others                                                                                                                                                                                                                                          | Small                                                                                  | edge                    |
| `kick`           | Kick                            | OAuth 2.1 app with PKCE                                                                                  | Channels, livestreams, send and moderate chat, webhooks for chat and follows                        | No direct messages; rate limits unpublished                                                                                                                                                                                                                                                                      | None of substance                                                                      | edge                    |
| `twitch`         | Twitch                          | OAuth app; device code flow supported _(reported)_                                                       | Streams, channels, search, send chat, moderation, event webhooks                                    | Reading live chat by WebSocket needs a long-lived connection, so that part is local class                                                                                                                                                                                                                        | Small and stale                                                                        | edge, with local extras |
| `youtube`        | YouTube                         | API key for public reads; Google OAuth for uploads and private data, using your own Google Cloud project | Search, channels, videos, comments, upload, analytics, live-chat moderation                         | 10,000 quota units per day, with search and uploads each limited to 100 calls per day; stored data must be refreshed or deleted within 30 days; a synthetic-media flag exists                                                                                                                                    | Crowded for reading; thin for upload and analytics, which is where this server focuses | edge                    |
| `tumblr`         | Tumblr                          | OAuth app                                                                                                | Dashboard, tagged search, post text, images, and video, reblog, queue, drafts                       | 1,000 calls per hour; 250 posts per day; no automating follows, likes, or reblogs                                                                                                                                                                                                                                | Almost none                                                                            | edge                    |
| `linkedin`       | LinkedIn member posting         | OAuth app linked to a LinkedIn Page; 60-day token                                                        | Post text, articles, images, and video as yourself; comment                                         | No feed reading, search, or messaging. Company pages need a separately approved product. **LinkedIn's API terms prohibit using the API to automate posting**, so this server only posts on an explicit, confirmed user instruction and offers no scheduling or bulk tools. The terms are re-read before building | Popular servers rely on scraping; compliant ones are small                             | edge                    |

The three Meta servers share one auth module and can run from one Meta app.

### Group 3: the federated long tail

Each has its own API. Demand is smaller, competition is close to zero.

| Server     | Covers                    | Credentials                                                                            | What it can do                                                  | Notes                                                                       | Class                   |
| ---------- | ------------------------- | -------------------------------------------------------------------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------- | ----------------------- |
| `lemmy`    | Lemmy, and largely PieFed | Username and password exchanged for a session token (the platform offers nothing else) | Feeds, search, posts, comments, votes, moderation               | Stable releases use API v3; v4 arrives with Lemmy 1.0                       | edge                    |
| `peertube` | PeerTube instances        | Username and password through the instance's own OAuth client                          | Search, upload or import video, comments, scheduled publication | Large uploads are impractical on Workers                                    | edge                    |
| `misskey`  | Misskey and Sharkey       | Access token, or MiAuth                                                                | Timelines, notes, reactions, search                             | Not Mastodon-compatible                                                     | edge                    |
| `matrix`   | Matrix homeservers        | Access token                                                                           | Room history, search, send, threads, moderation                 | End-to-end encrypted rooms need local key storage, so those are local class | edge, with local extras |
| `nostr`    | The Nostr network         | Key pair, or a remote signer                                                           | Read feeds, post, reply, search on relays that support it       | WebSocket-only, and events are permanent once published                     | local                   |

### Group 4: reviewed or restricted access

Buildable, but each needs an approval step before it is useful, so they come last.

| Server            | Covers                                           | What blocks casual use                                                                                        | Class |
| ----------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- | ----- |
| `pinterest`       | Pins, boards, analytics                          | Trial access is sandbox-only; standard access needs a demo video even for one user. Business account required | edge  |
| `tiktok`          | Posting video and photos; own profile and videos | Until the app passes TikTok's audit, posts are private-only _(reported)_                                      | edge  |
| `google-business` | Reviews, replies, local posts, performance       | API quota is zero until Google approves an access request                                                     | edge  |
| `discord`         | Bot messaging and moderation over HTTP           | Not blocked, but well served already; worth building only as a Workers-hosted variant                         | edge  |
| `farcaster`       | Casts through a hosted API provider              | The network's ownership changed twice in 2026 _(reported)_; wait for it to settle                             | edge  |

### Considered, low priority

Official APIs exist, but the audience for an MCP server is narrow: Dailymotion, Dribbble (own content only), Flickr (keys for Pro members), Giphy (paid production keys), Lens, and Micropub for IndieWeb sites. These are open to contributors.

## Use the vendor's own server

These platforms now publish an official MCP server, or have a dominant maintained one. mcpnext does not duplicate them.

| Platform                                             | Notes                                                                                                                                                                                   |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| X                                                    | Official hosted server. The API is pay-per-use with no free tier (for example, about half a US cent per post read and one and a half cents per post created)                            |
| WhatsApp Business                                    | Official server. Messaging is billed per message, and the terms restrict general-purpose AI assistants                                                                                  |
| Slack, Microsoft Teams, LINE                         | Official servers                                                                                                                                                                        |
| GitHub Discussions, Stack Overflow                   | Covered by the vendors' servers                                                                                                                                                         |
| WordPress, Ghost, Hashnode, Product Hunt             | Official servers or tools                                                                                                                                                               |
| Vimeo, Yelp                                          | Official servers                                                                                                                                                                        |
| Buffer, Hootsuite, Ayrshare, Postiz, Mixpost, Publer | Every major scheduler ships its own. For cross-posting to many networks at once, Postiz (open source, self-hosted) and Buffer (free plan includes API access) are the practical choices |
| Telegram user accounts                               | A widely used community server exists                                                                                                                                                   |

## Not building

### No official API for this purpose

| Platform                                                                       | Situation                                                                               |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| Quora, Signal, BeReal, Clubhouse, ShareChat, Moj, Josh, Later                  | No public API                                                                           |
| Koo                                                                            | Shut down in 2024                                                                       |
| Medium                                                                         | No new API integrations are accepted                                                    |
| Goodreads                                                                      | No new API keys since 2020                                                              |
| Behance, Imgur                                                                 | Closed to new developers _(Behance reported)_                                           |
| Snapchat (organic posting), Nextdoor, MeWe, Viber                              | Allowlist, closed beta, or paid partner contract                                        |
| Truth Social                                                                   | Only a paid licensed data feed, and its terms ban bots                                  |
| Gab                                                                            | No developer API found                                                                  |
| Substack                                                                       | No publishing API; the official server offers read-only statistics to some publications |
| Xiaohongshu, Douyin                                                            | No headless publishing API for general developers                                       |
| Rumble                                                                         | Only a read-only livestream feed for creators                                           |
| Personal WhatsApp, personal WeChat, Instagram personal accounts, LinkedIn feed | Reachable only by unofficial means                                                      |

### The platform's terms rule it out

| Platform                        | Situation                                                                                                                                                                                                                                                                                               |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reddit                          | _(Reported)_ The public Data API is being wound down: RSS ended in November 2026, unregistered apps lose access in January 2027, and the public API is due to close in March 2027. Reddit's own pages could not be reached to confirm, so this is re-checked, but nothing is built against it meanwhile |
| Strava                          | The API policy effective June 2026 forbids third parties from operating an MCP server; Strava runs its own                                                                                                                                                                                              |
| Spotify, SoundCloud, Letterboxd | Terms prohibit passing content to AI models, which is what an MCP server does                                                                                                                                                                                                                           |

### Regional platforms with entity requirements

VK, Weibo, WeChat Official Accounts, Bilibili, Kakao, and Naver have official APIs, but they need local business verification, impose heavy restrictions (Weibo posts must link to a domain bound to the app), or were not verifiable from official pages. They are not planned. A contributor with legitimate access is welcome to propose one.

## Open standards

| Standard                     | Verdict                                                                                                                                |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Mastodon client API          | The practical standard for the fediverse. One server, `fediverse`, covers every compatible platform by detecting features per instance |
| AT Protocol                  | One server, `bluesky`, with a generic record layer for other apps on the protocol                                                      |
| RSS, Atom, JSON Feed         | One read-only server, `feeds`, reaches more platforms than any single API                                                              |
| Nostr                        | One server covers the whole network                                                                                                    |
| Micropub and IndieAuth       | Niche; optional                                                                                                                        |
| ActivityPub client-to-server | Not implemented by Mastodon and still at draft stage; not usable yet                                                                   |
| oEmbed, WebSub               | Too narrow for a server; possible helper tools                                                                                         |

## Build order

1. `fediverse`
2. `bluesky`
3. `telegram-bot`
4. `devto`
5. `feeds` and `hackernews`
6. `threads`, `instagram`, `facebook-pages` (shared Meta module)
7. `kick`, then `twitch`
8. `youtube`
9. `linkedin`, after the terms review
10. `lemmy`, `peertube`, `misskey`, `matrix`, `nostr`
11. `tumblr`, `pinterest`, `google-business`, `tiktok`
12. `discord`, `farcaster`, and the low-priority list, on demand

The order weighs how many people would use the server, how easy the platform makes access, and how poorly served it is today.

## Summary

| Status                                                       | Count        |
| ------------------------------------------------------------ | ------------ |
| Planned servers                                              | 24           |
| Low priority, open to contributors                           | 6            |
| Covered by a vendor or dominant server, not duplicated       | 20           |
| Not building: no usable API, terms, or regional restrictions | 34 platforms |
