# Research notes

Facts the plan depends on, with where each was checked. All checks were made on **2026-11-30** against primary sources: the official GitHub repositories and the npm registry. Anything not verified is listed at the end.

## MCP specification

Source: [`modelcontextprotocol/modelcontextprotocol`](https://github.com/modelcontextprotocol/modelcontextprotocol), `docs/specification/`.

Published revisions: `2024-11-05`, `2025-03-26`, `2025-06-18`, `2025-11-25`, `2026-07-28` (latest), plus a draft.

| Revision     | Changes that matter here                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `2025-03-26` | Streamable HTTP introduced; HTTP+SSE transport deprecated.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `2025-06-18` | Structured tool output. Servers classified as OAuth resource servers with protected resource metadata (RFC 9728). Clients must send resource indicators (RFC 8707). Elicitation. Resource links in results. `title` fields. JSON-RPC batching removed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `2025-11-25` | Client ID Metadata Documents recommended for client registration. Incremental scope consent through `WWW-Authenticate`. URL-mode elicitation. Icons. Tool naming guidance. Experimental tasks. Input validation failures are tool errors, not protocol errors. JSON Schema 2020-12 is the default dialect.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `2026-07-28` | **Stateless protocol.** Sessions and the `Mcp-Session-Id` header removed. The `initialize` handshake removed; each request carries protocol version and client capabilities in `_meta`. New required `server/discover` method. The GET stream and resource subscriptions replaced by `subscriptions/listen`. Server-initiated requests replaced by the multi round-trip pattern: a result with `resultType: "input_required"` and a retry. SSE resumability removed. `ping` and `logging/setLevel` removed. Tasks moved to an extension. Roots, Sampling, and Logging deprecated. Dynamic Client Registration deprecated in favour of Client ID Metadata Documents. Tools should be listed in deterministic order. List results carry `ttlMs` and `cacheScope`. Streamable HTTP requests carry `Mcp-Method` and `Mcp-Name` headers. |

Consequences for mcpnext: design for statelessness from the start, never depend on sessions, use the input-required flow for confirmations and account linking, and do not build on Roots, Sampling, or protocol logging.

## Official TypeScript SDK

Source: [`modelcontextprotocol/typescript-sdk`](https://github.com/modelcontextprotocol/typescript-sdk) README and `docs/`, and npm.

| Package                                  | Version | Notes                                                                                  |
| ---------------------------------------- | ------- | -------------------------------------------------------------------------------------- |
| `@modelcontextprotocol/server`           | 2.4.0   | v2, stable line, implements `2026-07-28`. Node ≥ 20. Apache-2.0.                       |
| `@modelcontextprotocol/client`           | 2.4.0   |                                                                                        |
| `@modelcontextprotocol/node`             | 2.1.2   | Adapter for Node `http`                                                                |
| `@modelcontextprotocol/hono`, `/express` | 2.0.2   | Framework helpers                                                                      |
| `@modelcontextprotocol/sdk`              | 1.32.2  | v1, maintenance only: fixes for at least six months after the v2 release of 2026-07-27 |

Verified API facts:

- Servers are built with `McpServer` and `registerTool(name, { description, inputSchema, ... }, handler)`. Schemas use Standard Schema; the docs use Zod v4.
- stdio: `StdioServerTransport` from `@modelcontextprotocol/server/stdio`.
- HTTP: `createMcpHandler(factory)` returns `{ fetch }`, a web-standard handler. The factory runs once per request and returns a fresh `McpServer`. `export default handler` is the whole deployment on Cloudflare Workers, Deno, and Bun. Node wraps it with `toNodeHandler` from `@modelcontextprotocol/node`.
- The handler does not validate Host, Origin, or tokens. `hostHeaderValidationResponse` and `originValidationResponse` are provided for web-standard runtimes.
- Auth: `requireBearerAuth({ verifier, requiredScopes, expectedResource })` returns either verified `AuthInfo` or a ready challenge response. `oauthMetadataResponse` serves the RFC 9728 document. Per-tool scopes use `scopeChallenge` and `requireScopes`. Handlers read the caller as `ctx.http.authInfo`, which is undefined on stdio.
- Authorization-server helpers from v1 are frozen in `@modelcontextprotocol/server-legacy`; the docs recommend a dedicated identity provider.
- Legacy clients: `createMcpHandler` serves 2025-era clients statelessly by default (`legacy: 'stateless'`); `legacy: 'reject'` makes an endpoint modern-only.
- Skills: `@modelcontextprotocol/server/ext/skills` serves skills from memory (for Workers); `/ext/skills/node` loads them from a folder. The attach API is marked experimental.

## Extensions and related official projects

Source: the [`modelcontextprotocol`](https://github.com/modelcontextprotocol) GitHub organization.

| Project           | State                                                                              | Relevance                                                                                           |
| ----------------- | ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `ext-skills`      | Beta extension `io.modelcontextprotocol/skills`; SEP-2640 final, merged 2026-09-13 | Servers can publish skills as resources                                                             |
| `ext-server-card` | Experimental, not an accepted extension                                            | Static discovery document for remote servers; recommended location `GET <mcp-url>/server-card`      |
| `ext-tasks`       | Extension                                                                          | Long-running work; not needed initially                                                             |
| `ext-apps`        | Extension                                                                          | Interactive UI from servers; out of scope for now                                                   |
| `ext-auth`        | Extension                                                                          | Includes enterprise-managed authorization                                                           |
| `conformance`     | `@modelcontextprotocol/conformance` 0.1.16                                         | `npx @modelcontextprotocol/conformance server --url <url>` tests a server against the specification |
| `inspector`       | `@modelcontextprotocol/inspector` 2.17.0                                           | Manual testing                                                                                      |
| `mcpb`            | Manifest spec 0.3; `@anthropic-ai/mcpb` 2.1.2                                      | One-click desktop bundles with `user_config` prompts                                                |

## MCP Registry

Source: [`modelcontextprotocol/registry`](https://github.com/modelcontextprotocol/registry) `docs/`.

- The registry is **in preview**; breaking changes or data resets may occur.
- It hosts metadata only. Packages must already be published to npm, PyPI, NuGet, Cargo, an OCI registry, or as MCPB.
- Current `server.json` schema: `https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json`.
- One entry can list several `packages` (for example npm and OCI) and `remotes` (`streamable-http`, or the deprecated `sse`). Monorepos set `repository.subfolder`.
- Ownership verification: npm packages need `mcpName` in `package.json` equal to the server name; OCI images need the `io.modelcontextprotocol.server.name` label.
- Namespaces: GitHub authentication grants `io.github.<user>/*`; organization namespaces require the publisher to be an organization owner; GitHub Actions can publish through OIDC. Domain namespaces are proven with a DNS TXT record on the apex or over HTTP.
- Publishing uses the `mcp-publisher` CLI.

## Cloudflare

Source: [`cloudflare/workers-oauth-provider`](https://github.com/cloudflare/workers-oauth-provider) README, npm.

- `@cloudflare/workers-oauth-provider` 1.4.0 implements MCP authorization for `2026-07-28`. It offers split `OAuthAuthorizationServer` and `OAuthResourceServer` roles (recommended) and a combined `OAuthProvider` for a single Worker. It needs a KV namespace bound as `OAUTH_KV`. It supports pre-registered clients, Client ID Metadata Documents, and Dynamic Client Registration, and documents signing in through an upstream provider. Tokens are stored as hashes and grant properties are encrypted.
- `agents` 0.34.1 and `wrangler` 4.169.1 are current.
- A server written against the official SDK runs on Workers without Durable Objects, because `createMcpHandler` is stateless.

## Agent Skills

Sources: [`agentskills/agentskills`](https://github.com/agentskills/agentskills) `docs/specification.mdx`; [`vercel-labs/skills`](https://github.com/vercel-labs/skills) README and `docs/`.

- A skill is a folder containing `SKILL.md` with YAML frontmatter and optional `scripts/`, `references/`, and `assets/`.
- Frontmatter: `name` (required, 1 to 64 characters, lowercase alphanumerics and single hyphens, must match the folder name), `description` (required, up to 1024 characters), and optional `license`, `compatibility` (up to 500 characters), `metadata` (string map), `allowed-tools` (experimental).
- The `skills` CLI (1.9.1, needs Node ≥ 22.20) installs skills from a repository into many agents. `npx skills add <owner>/<repo> --skill <name>`.
- Discovery in a repository: the root, `skills/` up to three levels deep, agent-specific folders such as `.claude/skills/` and `.agents/skills/`, skills declared in `.claude-plugin/marketplace.json` or `.claude-plugin/plugin.json`, and extra container folders listed in a root `skills.sh.json`.
- Install locations vary by agent. Claude Code uses `.claude/skills/`; Codex, Cursor, Gemini CLI, GitHub Copilot, and others use `.agents/skills/` at project level.
- `skills-ref`, the reference validator, is a Python demonstration library that states it is not for production use.

## Tooling versions

From npm on 2026-11-30: Zod 4.6.7, Hono 4.13.23, Turborepo 2.11.13, tsdown 0.23.7, Biome 2.6.9, Vitest 5.1.2, Changesets CLI 3.1.0.

## Prior-art survey for the catalog

Method: for each candidate topic, count entries in the official registry whose name contains the term (`GET https://registry.modelcontextprotocol.io/v0.1/servers?search=<term>`), and search GitHub repositories sorted by stars. The GitHub search was cut short by the search rate limit, so about half the topics have registry counts only.

Limits of this method: the registry search matches substrings of server names, so short terms over-count (`ais`, `tide`, `gst`) and multi-word phrases under-count. The registry is one directory among several. Treat the labels in [CATALOG.md](CATALOG.md) as a first filter.

Selected registry counts: `dns` 92, `whois` 26, `dmarc` 9, `cron` 69 (mostly scheduling services), `regex` 15, `jsonpath` 1, `openapi` 32, `gtfs` 1, `overpass` 5, `astronomy` 7, `metar` 3, `earthquake` 15, `eonet` 3, `openalex` 8, `arxiv` 20, `patent` 42, `courtlistener` 3, `osv` 18, `sbom` 3, `wayback` 11, `rss` 48, `accessibility` 23, `unicode` 8, `chess` 34, `minizinc` 1, `musicbrainz` 5, `midi` 4, `pubchem` 5, `mqtt` 4, `modbus` 1, `kicad` 8, `ifsc` 1, `iban` 18, `exif` 7, `mermaid` 8, `xliff` 1, `caniuse` 1, `rfc` 14, `cve` 34, `epss` 4.

GitHub results where the search completed: Wayback (top result 3 stars), QR codes (6), MusicBrainz (4), Open Food Facts (24), Modbus (4), Indian Railways (12, unofficial data); no results for OPML, WCAG contrast, Unicode, MiniZinc or SAT, OctoPrint or Klipper, IFSC or PIN code, HAR files, satellite tracking.

## Social platforms

Each platform's developer documentation, pricing, and terms were read on 2026-11-30; the results and their confidence levels are in [SOCIAL.md](SOCIAL.md). Findings that shaped the plan:

- Many vendors now publish their own MCP servers (X, WhatsApp Business, Slack, LINE, Teams, WordPress, Hashnode, Product Hunt, Vimeo, Yelp, and every major scheduling tool), so mcpnext does not duplicate them.
- X has no free API tier; access is pay-per-use.
- Strava's API policy, effective 2026-06-01, forbids third parties from operating an MCP server.
- Reddit is reported to be closing its public Data API by March 2027. This comes from press coverage; Reddit's own pages could not be reached.
- Several platforms forbid passing API content to AI models at all (Spotify, SoundCloud, Letterboxd), which rules out an MCP server.
- LinkedIn's API terms prohibit using the API to automate posting, which constrains what a LinkedIn server may offer.
- The open networks (Mastodon-compatible fediverse, Bluesky, Telegram bots, DEV) allow personal tokens or OAuth without pre-registering an app, and have no strong existing MCP servers.

Official pages that could not be reached, so facts are from secondary sources: TikTok, Twitch, Reddit, Stack Exchange, Letterboxd, Behance, Bilibili, Xiaohongshu.

## Not verified

- Whether the `@mcpnext` npm scope is available.
- The current Claude Code plugin and marketplace manifest schemas. The `skills` CLI docs confirm the file locations and that a marketplace can declare skills per plugin; exact fields are to be read from the Claude Code documentation at implementation time.
- How a repository becomes listed on skills.sh.
- Which MCP clients already implement the `2026-07-28` revision, the skills extension, and Client ID Metadata Documents. The official client matrix should be read before Phase 2.
- Whether `@cloudflare/workers-oauth-provider` can run outside Workers. The plan assumes it cannot.
- Deeplink conventions for adding a server to specific editors.
- Social platform facts marked _(reported)_ in [SOCIAL.md](SOCIAL.md), and the exact wording of the LinkedIn automation clause, which needs a careful reading before that server is built.
