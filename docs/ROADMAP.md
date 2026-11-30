# Roadmap

Status: **Phase 0 (planning) in progress.** No code exists yet.

Each phase ends with something a user can run. A phase is done when its exit criteria pass, not when its tasks are ticked.

## Phase 0: Plan

- [x] Research the current MCP specification, SDK, registry, and skills ecosystem ([RESEARCH.md](RESEARCH.md))
- [x] Architecture ([ARCHITECTURE.md](ARCHITECTURE.md)), auth ([AUTH.md](AUTH.md)), deployment ([DEPLOYMENT.md](DEPLOYMENT.md)), skills ([SKILLS.md](SKILLS.md))
- [x] Server catalog ([CATALOG.md](CATALOG.md), [SOCIAL.md](SOCIAL.md))
- [ ] Maintainer review of the open decisions in ARCHITECTURE.md section 14
- [ ] Create the npm organization and confirm the package scope

**Exit:** the maintainer approves the plan.

## Phase 1: Foundation

Build the kit and prove it with one trivial server on every channel.

1. Workspace: pnpm, Turborepo, TypeScript, Biome, Vitest, Changesets, CI on Linux, macOS, and Windows.
2. `@mcpnext/kit` core: `defineServer`, `defineTool`, config parsing, result helpers, error types.
3. Entrypoints: `runStdio`, `serveHttp` (Node), `toWorker` (Workers), with Host and Origin validation.
4. `safeFetch` with SSRF protection, limits, and cache.
5. Store interface with memory and file adapters.
6. Test harness and the contract suite.
7. `cron` as the reference server (pure computation, no network, no auth).
8. Generators for `server.json`, README tool tables, and environment tables.

**Exit:** `cron` answers `tools/list` and a tool call over stdio, over Node HTTP, and inside workerd; the official conformance suite passes against it; contract tests pass; coverage is at least 80%.

**Risks:** the v2 SDK is a few months old and its edge cases are less documented than v1's. Mitigation: build the kit as a thin layer and keep SDK calls in one module.

## Phase 2: Auth

1. Inbound `key` mode with hashed keys, labels, and scopes.
2. Inbound `oauth` resource-server mode: JWT verification, audience check, protected resource metadata, scope challenges.
3. Cloudflare KV store adapter.
4. Built-in authorization server on Workers with `@cloudflare/workers-oauth-provider`, signing in through GitHub.
5. Upstream `env` and `header` modes.
6. Read-only mode and `ctx.confirm`.
7. Rate limiting per caller and per IP.

**Exit:** the auth test matrix passes (missing, malformed, expired, wrong audience, insufficient scope) on Node and in workerd; a real MCP client completes the OAuth flow against a deployed Worker.

**Risks:** OAuth client behaviour differs between MCP clients, especially during the move from Dynamic Client Registration to Client ID Metadata Documents. Mitigation: test against at least three clients and enable both registration methods.

## Phase 3: Distribution

1. Release workflow: Changesets, npm trusted publishing with provenance.
2. Docker image with the hub, published to GHCR for amd64 and arm64.
3. `@mcpnext/hub` for Workers and Node.
4. MCP Registry publishing from CI.
5. MCPB bundle generation.
6. Claude Code marketplace and plugin manifests; skills embedded and served over the MCP skills extension.
7. `mcpnext` CLI: `list`, `run`, `add`.
8. Contributor generator: `pnpm new-server <name>`.

**Exit:** `cron` is installable from npm, Docker, the registry, an MCPB bundle, and the plugin marketplace, each verified from a clean machine.

## Phase 4: Wave 1 servers

Build the launch set from [CATALOG.md](CATALOG.md): `mail-auth`, `web-audit`, `pkg-intel`, `unicode`, `har-lens`, `sky`, `bharat`, `mcp-doctor` (with `cron` already done).

Each server follows the same steps:

1. Prior-art check: search the registry and GitHub properly; adopt or contribute upstream if a good server exists.
2. Tool design reviewed against the tool standard before any code.
3. Tests first, with recorded upstream fixtures.
4. Implementation.
5. Skill written and evaluated.
6. README, generated metadata, changeset.
7. Code review and security review.

**Exit:** nine servers published at 1.0 on every channel; public launch.

## Phase 5: Social foundation

1. Upstream `linked` mode: per-user OAuth with a platform, encrypted token storage, refresh, disconnect.
2. Shared social primitives in the kit: post composition limits, media upload flow, pagination, rate-limit budgeting, platform policy guards.
3. First social servers, starting with the open networks that need no app review. Order is in [SOCIAL.md](SOCIAL.md).

**Exit:** a user can connect their own account to a self-hosted social server through OAuth and read and post through an MCP client, with write tools gated by confirmation.

## Phase 6: Waves 2 to 4 and the remaining social servers

Continuous delivery from the catalog, a few servers per release. Priorities are adjusted by issue votes.

## Phase 7: Project maturity

- Documentation site.
- Optional public demo instances of keyless edge servers.
- Contributor programme: server proposals through an issue template, a review checklist, and recognized maintainers per server.
- Server Card support once the extension stabilises.

## Working agreements

- No server ships without tests, a skill, and a security review.
- A server that loses its upstream API is deprecated openly, not left to rot.
- Breaking changes to tool names or schemas require a major version of that server.
