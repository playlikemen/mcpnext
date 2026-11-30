# Deployment and distribution

Status: **proposed.** Commands below describe the intended user experience; none of them work until the corresponding roadmap phase ships. Part of the [architecture plan](ARCHITECTURE.md).

Every server is reachable through the same set of channels. Edge-class servers support all of them; local-class servers skip Cloudflare Workers.

## 1. npm, over stdio

The default for desktop and IDE agents.

```json
{
  "mcpServers": {
    "cron": { "command": "npx", "args": ["-y", "@mcpnext/cron"] }
  }
}
```

Configuration is passed as environment variables in the client's `env` block. The same binary serves HTTP when asked:

```bash
npx @mcpnext/cron --http --port 8080
```

Local HTTP binds to `127.0.0.1` and validates Host and Origin headers to block DNS rebinding.

## 2. Cloudflare Workers

Each edge server has a `wrangler.jsonc` and a deploy button in its README.

```bash
cd servers/cron
pnpm wrangler deploy
```

- The Worker's default export is the SDK's fetch handler wrapped with the kit's host validation and auth gate. No Durable Objects.
- Secrets are set with `wrangler secret put`. Servers that store state bind one KV namespace.
- The stateless design fits the free tier: no per-session memory and no long-lived connections for ordinary tool calls.

To run several servers under one Worker, deploy the hub with a list of servers to mount. Each is served at `/<name>/mcp`.

## 3. Docker

One multi-architecture image contains every server and runs the hub.

```bash
docker run -p 8080:8080 \
  -e MCPNEXT_SERVERS=cron,mail-auth \
  -e MCPNEXT_AUTH=key \
  -e MCPNEXT_API_KEYS=change-me \
  ghcr.io/playlikemen/mcpnext
```

- Runs as a non-root user on a slim Node base image, with a `/healthz` endpoint.
- Works on any container host: a VPS with Compose, Fly.io, Railway, Render, Kubernetes, Cloud Run.
- TLS is terminated by the platform or a reverse proxy; `MCPNEXT_PUBLIC_URL` tells the server its external address.
- State defaults to a JSON file on a mounted volume. Single-node deployments need nothing else.

Local-class servers that depend on native tools get dedicated image tags that include those tools.

## 4. MCP Registry

Each server is published to the official registry as `io.github.playlikemen/<name>`. One `server.json` lists every way to get the server:

```json
{
  "$schema": "https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json",
  "name": "io.github.playlikemen/cron",
  "title": "Cron",
  "description": "Explain, validate, and schedule cron expressions across dialects.",
  "version": "1.0.0",
  "repository": {
    "url": "https://github.com/playlikemen/mcpnext",
    "source": "github",
    "subfolder": "servers/cron"
  },
  "packages": [
    {
      "registryType": "npm",
      "identifier": "@mcpnext/cron",
      "version": "1.0.0",
      "transport": { "type": "stdio" }
    },
    {
      "registryType": "oci",
      "identifier": "ghcr.io/playlikemen/mcpnext:1.0.0",
      "transport": { "type": "streamable-http" }
    }
  ],
  "remotes": [{ "type": "streamable-http", "url": "https://cron.example.com/mcp" }]
}
```

- The file is generated from the server definition. The example shows the intended shape; exact fields follow the schema version current at implementation time, since the registry is still in preview.
- The registry verifies ownership. The npm package's `package.json` must carry `"mcpName": "io.github.playlikemen/cron"`, and the Docker image must carry the label `io.modelcontextprotocol.server.name` with the same value.
- Publishing runs from GitHub Actions with `mcp-publisher`, authenticated by OIDC. Publishing under an organization namespace requires the publisher to be an organization owner.
- `remotes` is only present for servers with a public hosted instance.

## 5. One-click installs

- **MCPB bundles.** Each release attaches a `.mcpb` file per server. The manifest's `user_config` section is generated from the server's config schema, so desktop hosts prompt for API keys and store them securely.
- **Claude Code plugin.** `/plugin marketplace add playlikemen/mcpnext`, then `/plugin install <name>@mcpnext`. A plugin bundles the server's stdio configuration and its skill. See [SKILLS.md](SKILLS.md).
- **Client configuration.** `npx mcpnext add <name> --client <client>` writes the right config block for common clients.

## 6. Choosing a channel

| You want                                      | Use                                         |
| --------------------------------------------- | ------------------------------------------- |
| A tool on your own machine                    | npm over stdio, or an MCPB bundle           |
| Your own always-on instance, lowest effort    | Cloudflare Workers                          |
| Several servers on your own infrastructure    | Docker with the hub                         |
| A local-class server (hardware, native tools) | npm over stdio, or its Docker tag           |
| To offer a server to other people             | Workers or Docker with `oauth` inbound auth |

## 7. Operations

- **Health:** `GET /healthz` returns the mounted servers and their versions.
- **Logs:** structured JSON to stderr. Tool arguments are logged by name only, never by value, unless debug logging is switched on.
- **Tracing:** OpenTelemetry trace context is propagated from request `_meta`, per the `2026-07-28` conventions.
- **Rate limiting:** per caller and per IP, with separate budgets per upstream so one noisy user cannot exhaust a shared API key.
- **Upgrades:** servers are stateless between requests, so rolling upgrades need no draining.
