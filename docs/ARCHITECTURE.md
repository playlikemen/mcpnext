# Architecture

Status: **proposed, not yet implemented.** This document is the plan the code will be built against. Facts about the MCP ecosystem cited here were checked on 2026-11-30; sources are in [RESEARCH.md](RESEARCH.md).

## 1. Goals

1. **One definition, every delivery channel.** A server is written once and ships as an npm package (stdio), a Cloudflare Worker, a Docker image, and a registry entry, with no per-channel logic in the server's own code.
2. **Auth is configuration, not code.** The same server runs with no auth, static API keys, or OAuth by changing environment variables.
3. **Many servers, one standard.** Every server follows the same tool-design rules, passes the same contract tests, and is documented and released the same way, so the fiftieth server is as trustworthy as the first.
4. **Agents can use the servers well.** Each server ships a companion skill that teaches an agent when and how to call its tools.
5. **Cheap to self-host.** Edge-class servers run inside Cloudflare's free tier with no database.

Non-goals: building an MCP client, building a hosted SaaS with accounts and billing, wrapping platforms that have no official API (see [SOCIAL.md](SOCIAL.md) for the exclusion list).

## 2. Decisions

| #   | Decision             | Choice                                                                                                                          | Why                                                                                                                                                                                |
| --- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | Protocol target      | MCP `2026-07-28`, with 2025-era clients served through the SDK's stateless legacy mode                                          | `2026-07-28` removed sessions and the `initialize` handshake, which makes every server horizontally scalable with no shared state. The SDK serves both eras from one handler.      |
| D2  | SDK                  | `@modelcontextprotocol/server` v2 (2.4.x)                                                                                       | It is the stable line implementing `2026-07-28`. v1 (`@modelcontextprotocol/sdk`) is in maintenance.                                                                               |
| D3  | HTTP surface         | `createMcpHandler(factory)`, a web-standard `fetch(Request) → Response`                                                         | One handler runs unchanged on Workers, Bun, Deno, and Node (through `@modelcontextprotocol/node`). No Durable Objects are needed.                                                  |
| D4  | Language and runtime | TypeScript, ESM only, Node ≥ 22                                                                                                 | The SDK requires Node ≥ 20; Node 20 is past end of life, so 22 is the floor.                                                                                                       |
| D5  | Schemas              | Zod v4                                                                                                                          | The SDK accepts any Standard Schema library; Zod v4 is what its docs use and gives us one schema for validation, JSON Schema, and generated docs.                                  |
| D6  | Monorepo tooling     | pnpm workspaces, Turborepo, tsdown, Biome, Vitest, Changesets                                                                   | Standard, fast, and all work on Windows, macOS, and Linux.                                                                                                                         |
| D7  | Shared code          | One package, `@mcpnext/kit`, with subpath exports                                                                               | A single dependency for server authors. Node-only code sits behind `@mcpnext/kit/node` so edge bundles stay clean.                                                                 |
| D8  | State                | A small key-value interface with memory, file, and Cloudflare KV adapters                                                       | Most servers need none. The few that do (OAuth token storage, caches, rate limits) need only get/put/delete with TTL.                                                              |
| D9  | Runtime classes      | Every server declares `edge` or `local`                                                                                         | `edge` servers use only fetch, pure JS, or WASM and must build for Workers. `local` servers may use the filesystem, native binaries, or hardware, and ship as npm and Docker only. |
| D10 | Generated metadata   | `server.json`, tool reference docs, MCPB manifest, plugin manifest, and env var tables are generated from the server definition | One source of truth; CI fails if generated files are stale.                                                                                                                        |
| D11 | License              | MIT                                                                                                                             | Simple and conventional for MCP servers. The MCP SDK itself uses Apache-2.0 for new code; switching is easy before outside contributions arrive.                                   |

## 3. System overview

```mermaid
flowchart TB
  subgraph Clients
    C1[Desktop and IDE agents<br/>stdio]
    C2[Remote MCP clients<br/>Streamable HTTP]
  end

  subgraph Delivery["Delivery channels (generated per server)"]
    S1[npm bin<br/>npx @mcpnext/name]
    S2[Cloudflare Worker<br/>export default fetch]
    S3[Docker image<br/>Node HTTP]
  end

  subgraph Kit["@mcpnext/kit"]
    K1[Server definition<br/>tools, config, skills]
    K2[Inbound auth<br/>none, key, oauth]
    K3[Upstream credentials<br/>env, header, linked account]
    K4[Safe fetch<br/>SSRF guard, limits, cache]
    K5[Key-value store<br/>memory, file, KV]
  end

  U[Upstream APIs and pure computation]

  C1 --> S1
  C2 --> S2
  C2 --> S3
  S1 --> K1
  S2 --> K2
  S3 --> K2
  K2 --> K1
  K1 --> K3
  K1 --> K4
  K3 --> K5
  K4 --> U
```

A request flows the same way on every channel: transport → host and origin validation → inbound auth → per-request server factory → tool handler → upstream call through the safe fetch layer → shaped result.

## 4. Repository layout

```
mcpnext/
├── packages/
│   ├── kit/              @mcpnext/kit: definition API, auth, safe fetch, store, test harness
│   ├── hub/              @mcpnext/hub: mounts many servers behind one Worker or one Node process
│   └── cli/              mcpnext: run, list, and configure servers; repo generators
├── servers/
│   └── <name>/           one directory per server, published as @mcpnext/<name>
├── .claude-plugin/
│   └── marketplace.json  generated: one plugin per server
├── docker/
│   └── Dockerfile        one multi-arch image containing every server
├── docs/
└── .github/workflows/
```

### Anatomy of a server

```
servers/<name>/
├── src/
│   ├── server.ts         the definition: metadata, config schema, tools
│   ├── tools/*.ts        one file per tool
│   ├── upstream/*.ts     typed clients for external APIs
│   ├── bin.ts            npm entry: stdio by default, --http for Node HTTP
│   └── worker.ts         Workers entry (edge class only)
├── skills/mcpnext-<name>/SKILL.md
├── test/                 unit tests, recorded upstream fixtures
├── .claude-plugin/plugin.json   generated
├── .mcp.json                    generated
├── server.json                  generated, for the MCP Registry
├── wrangler.jsonc               edge class only
├── README.md                    tool tables generated, prose hand-written
└── package.json
```

`bin.ts` and `worker.ts` are three or four lines each. They import the definition and hand it to the kit.

## 5. The kit

`@mcpnext/kit` is the only thing a server author needs to learn. Its surface, by subpath:

| Export                 | Purpose                                                          |
| ---------------------- | ---------------------------------------------------------------- |
| `@mcpnext/kit`         | `defineServer`, `defineTool`, result helpers, error types        |
| `@mcpnext/kit/auth`    | Inbound auth strategies and upstream credential resolvers        |
| `@mcpnext/kit/http`    | `safeFetch`, response cache, retry and backoff, rate limiter     |
| `@mcpnext/kit/store`   | Key-value interface and adapters                                 |
| `@mcpnext/kit/workers` | `toWorker(definition)`                                           |
| `@mcpnext/kit/node`    | `runStdio(definition)`, `serveHttp(definition)`                  |
| `@mcpnext/kit/testing` | In-process client harness, contract test suite, fixture recorder |

### Server definition (proposed shape)

The definition is plain data plus handlers. It never touches a transport.

```ts
export default defineServer({
  name: "cron",
  title: "Cron",
  description: "Explain, validate, and schedule cron expressions across dialects.",
  runtime: "edge",
  config: z.object({ DEFAULT_TIMEZONE: z.string().default("UTC") }),
  tools: [explainCron, nextRuns, convertDialect],
});
```

```ts
export const nextRuns = defineTool({
  name: "next_runs",
  title: "Next run times",
  description: "List upcoming run times for a cron expression in a given timezone.",
  input: z.object({
    expression: z.string(),
    timezone: z.string().optional(),
    count: z.number().int().max(50).default(5),
  }),
  output: z.object({ runs: z.array(z.string()) }),
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    /* ... */
  },
});
```

The kit turns a definition into an SDK `McpServer` inside the per-request factory that `createMcpHandler` calls. Because the factory runs once per request and holds no state, anything expensive (caches, upstream clients) is created at module scope.

### Handler context

Every tool handler receives the same `ctx` on every channel:

| Field                  | Meaning                                                                                                              |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `ctx.config`           | Parsed, validated configuration from environment variables or Worker bindings                                        |
| `ctx.caller`           | Who is calling: `undefined` on stdio, otherwise the verified identity and scopes                                     |
| `ctx.upstream`         | The credential for the upstream API, already resolved for this caller                                                |
| `ctx.fetch`            | `safeFetch` bound to this server's limits                                                                            |
| `ctx.store`            | Key-value store, namespaced to the server                                                                            |
| `ctx.signal`           | Abort signal for cancellation                                                                                        |
| `ctx.confirm(message)` | Asks the user to confirm a destructive action, using the protocol's input-required flow where the client supports it |

### Safe fetch

Every outbound request goes through one function, because hosted servers that fetch user-supplied URLs are an SSRF target.

- Resolves the hostname and refuses private, loopback, link-local, and metadata addresses, on every redirect hop.
- Enforces a timeout, a maximum response size, and an allowed set of schemes and ports.
- Sends an identifying `User-Agent` and honours upstream rate-limit headers with bounded retry.
- Optional response cache keyed by URL, with TTL, backed by the store.
- Redacts credentials from any error it throws.

On stdio the private-address block can be relaxed by configuration, since the user is fetching from their own machine.

### Store

```ts
interface Store {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, opts?: { ttlSeconds?: number }): Promise<void>;
  delete(key: string): Promise<void>;
}
```

Adapters: in-memory (default, tests), JSON file (stdio and single-node Docker), Cloudflare KV (Workers). A Redis adapter is added when a multi-node Docker deployment needs it. Secrets written to the store are encrypted with a key supplied by the operator.

## 6. Tool design standard

These rules are enforced by the contract test suite, so they are requirements, not advice.

1. **Few tools, shaped around tasks.** A server has roughly 4 to 15 tools. Tools model what an agent wants to accomplish, not the upstream API's endpoint list.
2. **Names** are `snake_case`, start with a verb, and are unique within the server. The server name is not repeated in the tool name.
3. **Every tool has** a `title`, a description that says when to use it and what it returns, described input fields, an `output` schema, and annotations (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`).
4. **Results carry both** `structuredContent` matching the output schema and a compact text rendering.
5. **Bounded output.** Results are capped (default 25,000 characters). Lists paginate with opaque cursors. Tools that can return large records take a `detail` parameter.
6. **Errors the model can act on.** Bad input and upstream failures return tool errors (`isError: true`) that say what went wrong and what to try. Stack traces and credentials never appear.
7. **Third-party text is marked as untrusted.** Content fetched from the internet or written by other people is delimited so a host can treat it as data.
8. **Writes are opt-in.** Tools that change something are hidden when the server runs in read-only mode, which is the default for hosted deployments. Destructive tools call `ctx.confirm`.
9. **Deterministic listing.** Tools are returned in a stable order, as the `2026-07-28` spec recommends, so clients can cache them.

## 7. Auth

Two separate questions, answered independently. Full design in [AUTH.md](AUTH.md).

| Question                                                    | Options                                                                                                                                                                   |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Inbound:** who may call this server?                      | `none`, `key` (static bearer keys), `oauth` (OAuth 2.1 resource server with an external or built-in authorization server)                                                 |
| **Upstream:** whose credential reaches the third-party API? | `none`, `env` (one operator-level credential), `header` (the caller supplies their own per request), `linked` (per-user OAuth with the platform, tokens stored encrypted) |

stdio always has inbound `none`, because the operating system process boundary is the trust boundary.

## 8. Delivery channels

Details and exact commands in [DEPLOYMENT.md](DEPLOYMENT.md).

| Channel            | Artifact                       | Transport                                                       | Classes     |
| ------------------ | ------------------------------ | --------------------------------------------------------------- | ----------- |
| npm                | `@mcpnext/<name>`              | stdio, or `--http`                                              | edge, local |
| Cloudflare Workers | per-server Worker, or the hub  | Streamable HTTP                                                 | edge        |
| Docker             | `ghcr.io/playlikemen/mcpnext`  | Streamable HTTP                                                 | edge, local |
| MCP Registry       | `io.github.playlikemen/<name>` | lists the npm package, the OCI image, and any public remote URL | all         |
| MCPB bundle        | `.mcpb` on GitHub Releases     | stdio, one-click install in desktop hosts                       | all         |
| Claude Code plugin | marketplace entry              | bundles the skill and the server config                         | all         |

### The hub

Running fifty Workers or fifty containers is tedious. `@mcpnext/hub` mounts any subset of servers under one origin:

```
https://mcp.example.com/cron/mcp
https://mcp.example.com/mail-auth/mcp
```

Each mounted server keeps its own auth configuration, protected-resource metadata, and tool list. The hub is what the Docker image runs (`MCPNEXT_SERVERS=cron,mail-auth`), and it is also deployable as a single Worker. Servers are never merged into one tool list, because a client that connects to one path should see one server's tools.

## 9. Skills

Each server ships one skill, `mcpnext-<name>`, following the Agent Skills specification. The skill does not repeat tool schemas; it teaches workflow: which tool to start with, how to chain them, what the limits are, and how to present results. Skills reach agents three ways (file install, Claude Code plugin, and served by the server itself over the MCP skills extension). See [SKILLS.md](SKILLS.md).

## 10. Testing

| Layer    | What it checks                                                                                                                  | Runs                  |
| -------- | ------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| Unit     | Tool logic and upstream clients against recorded fixtures. No live network.                                                     | every PR              |
| Contract | Every server, automatically: the tool design standard in section 6, config schema, read-only mode, generated files up to date   | every PR              |
| Protocol | In-process MCP client drives `handler.fetch` in both protocol eras; the official conformance suite runs against the HTTP server | every PR              |
| Edge     | The Worker bundle builds and answers `tools/list` inside workerd                                                                | every PR, edge class  |
| Auth     | Key and OAuth gates: missing, malformed, expired, wrong audience, insufficient scope                                            | every PR              |
| Canary   | A small set of live calls per server against real upstream APIs, to detect upstream drift                                       | nightly, non-blocking |
| Skill    | `SKILL.md` frontmatter validates; every tool the skill names exists                                                             | every PR              |

Coverage floor is 80% per package.

## 11. Release pipeline

```mermaid
flowchart LR
  PR[Pull request<br/>with changeset] --> CI[Lint, typecheck, test,<br/>contract, edge build]
  CI --> M[Merge to main]
  M --> V[Version PR<br/>from Changesets]
  V --> N[npm publish<br/>with provenance]
  N --> D[Docker image<br/>to GHCR]
  N --> R[MCP Registry<br/>publish]
  N --> B[MCPB bundles<br/>on GitHub Release]
  N --> W[Worker deploy<br/>demo instances]
```

- Packages are versioned independently with Changesets.
- npm publishing uses trusted publishing (OIDC) so no long-lived npm token is stored, and packages carry provenance.
- Registry publishing uses `mcp-publisher` with GitHub Actions OIDC. Each `package.json` carries the matching `mcpName`, and the Docker image carries the `io.modelcontextprotocol.server.name` label, because the registry verifies both.

## 12. Security model

| Threat                                   | Mitigation                                                                                                                     |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| SSRF through URL-taking tools            | `safeFetch` address filtering on every hop; no raw `fetch` in server code (lint rule)                                          |
| DNS rebinding against local HTTP servers | Host and Origin validation in front of the handler; local HTTP binds to loopback                                               |
| Prompt injection through fetched content | Untrusted-content delimiting; write tools off by default; confirmation on destructive tools                                    |
| Token passthrough and confused deputy    | Inbound tokens are validated for this server's audience and never forwarded upstream; upstream tokens are separate credentials |
| Credential leakage                       | Secrets only from environment or bindings; redaction in logs and errors; encrypted at rest in the store                        |
| Abuse of public endpoints                | Per-caller and per-IP rate limits; response caps; hosted demo limited to keyless read-only servers                             |
| Supply chain                             | Pinned dependencies, provenance on publish, minimal dependency count per server, dependency review in CI                       |
| Platform terms of service                | Official APIs only; per-platform restrictions documented and enforced in tool behaviour                                        |

Reporting process and supported versions are in [SECURITY.md](../SECURITY.md).

## 13. Watch list

Things that are moving and may change the design:

- **MCP Registry is still in preview.** The `server.json` schema may change; generation from the definition keeps the blast radius to one template.
- **Server Cards** (a static discovery document for remote servers) are an experimental extension. We add `GET <mcp-url>/server-card` when it stabilises.
- **Skills over MCP** is a beta extension, and the SDK's `attach` API is marked experimental.
- **Dynamic Client Registration is deprecated** in favour of Client ID Metadata Documents. The built-in authorization server enables both during the transition.
- **Legacy clients.** Many clients still speak 2025-era MCP. The stateless legacy mode covers them; we revisit when the SDK drops it.

## 14. Open decisions for the maintainer

1. **npm scope.** The plan assumes the `@mcpnext` scope. Creating the npm organization is a maintainer action and confirms the name is available.
2. **Hosted demo.** Whether to run public instances of the keyless edge servers, and on which domain.
3. **Domain namespace.** Registry names start as `io.github.playlikemen/*`. Owning a domain allows a cleaner reverse-DNS namespace later.
4. **First wave.** [CATALOG.md](CATALOG.md) proposes a first wave; the order is a recommendation.
