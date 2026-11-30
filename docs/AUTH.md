# Authentication and authorization

Status: **proposed.** Part of the [architecture plan](ARCHITECTURE.md).

A server answers two independent questions. Mixing them up is the most common source of security bugs in remote MCP servers, so mcpnext keeps them in separate layers with separate configuration.

|              | Question                                                          | Configured by      |
| ------------ | ----------------------------------------------------------------- | ------------------ |
| **Inbound**  | Who is allowed to call this MCP server?                           | `MCPNEXT_AUTH`     |
| **Upstream** | Which credential does the server use against the third-party API? | `MCPNEXT_UPSTREAM` |

A token accepted on the inbound side is never forwarded upstream. The MCP security guidance calls that token passthrough and forbids it.

## Inbound modes

### `none`

No check. This is the only mode on stdio, where the caller is whoever launched the process. Over HTTP it is meant for local development and for public, keyless, read-only servers; in that case requests are rate limited by IP address.

### `key`

Static bearer keys, for a person or team running their own instance.

```
Authorization: Bearer <key>
```

- Keys come from `MCPNEXT_API_KEYS` (comma-separated). Each entry may be a plain key or a `sha256:<hex>` digest so the plain key need not sit in the environment.
- Comparison is constant-time. A key may carry a label and a scope list (`ci:read`, `me:read+write`) so one deployment can hand out read-only keys.
- A missing or wrong key returns `401` with a `WWW-Authenticate: Bearer` challenge.

API keys are outside the MCP authorization specification, which only defines OAuth. They are still the right tool for single-tenant self-hosting, and every major client can send a static header.

### `oauth`

The server is an OAuth 2.1 **resource server**, as the MCP specification requires for protected remote servers. It validates access tokens; it does not issue them.

What the kit implements, using the SDK's `requireBearerAuth` and `oauthMetadataResponse`:

- Verifies the bearer token (signature via JWKS, issuer, expiry) or calls an introspection endpoint.
- Checks the token's audience against this server's URL (RFC 8707 resource indicators).
- Serves protected resource metadata (RFC 9728) at `/.well-known/oauth-protected-resource/<path>`, and points to it from the `401` challenge.
- Enforces endpoint-level scopes, and per-tool scopes through the SDK's `scopeChallenge`, which returns `403 insufficient_scope` so clients can step up.

The authorization server can be:

| Option                         | When to use                                          | Notes                                                                                                                                                                                                                                                                                       |
| ------------------------------ | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **External identity provider** | Docker, any server, or Workers                       | Any provider that issues JWTs with an audience and publishes OAuth metadata. Configure issuer, audience, and JWKS URL. Works on every runtime.                                                                                                                                              |
| **Built-in, on Cloudflare**    | Workers deployments that want no external dependency | `@cloudflare/workers-oauth-provider` with a KV namespace. Supports pre-registered clients, Client ID Metadata Documents, and Dynamic Client Registration (deprecated in the spec, kept for older clients). Sign-in is delegated to GitHub, Google, or the social platform the server wraps. |

The built-in option exists only on Workers. The MCP TypeScript SDK froze its own authorization-server helpers in v2 and recommends a dedicated identity provider, so Docker deployments use an external one.

## Upstream modes

### `none`

The server needs no credential: pure computation, or keyless public APIs.

### `env`

One credential for the whole deployment, read from an environment variable or Worker secret. Every caller acts as the same upstream account. Right for stdio, for personal Docker deployments, and for operator-owned API keys on read-only data APIs.

### `header`

The caller supplies their own upstream credential on each request in a dedicated header, for example `X-Bluesky-App-Password`. The server holds nothing. Right for stateless multi-user hosting of platforms that issue personal tokens.

- The header name is declared in the server definition and published in `server.json`, so clients can prompt for it.
- It is never the `Authorization` header, which belongs to inbound auth.
- The value is never logged, cached, or stored.
- Operators can disable this mode.

### `linked`

Per-user OAuth with the platform. The server is an OAuth **client** of the platform and stores each user's tokens.

```mermaid
sequenceDiagram
  participant C as MCP client
  participant S as mcpnext server
  participant P as Platform (e.g. Reddit)
  C->>S: tools/call (authenticated as user U)
  S-->>C: input required: open this URL to connect your account
  C->>P: user signs in and consents (browser)
  P->>S: redirect with authorization code
  S->>P: exchange code (PKCE) for tokens
  S->>S: encrypt and store tokens under U
  C->>S: retry tools/call
  S->>P: API call with U's token
  S-->>C: result
```

- Requires inbound `key` or `oauth`, so there is a stable caller identity to store tokens under. On stdio the identity is the local user and the callback is a loopback redirect.
- The operator registers a developer application with the platform and supplies its client ID and secret. Platforms do not let an open-source project share one application across unknown deployments.
- Tokens are encrypted at rest with `MCPNEXT_ENCRYPTION_KEY`, refreshed before expiry, and deletable by the user through a `disconnect_account` tool.
- On Workers with the built-in authorization server, platform sign-in can double as MCP sign-in: the user authorizes once and the platform token is stored in the grant's encrypted properties.

## Which combinations make sense

| Deployment               | Inbound             | Upstream             | Example                                        |
| ------------------------ | ------------------- | -------------------- | ---------------------------------------------- |
| Local, any server        | `none` (stdio)      | `none` or `env`      | `npx @mcpnext/cron`                            |
| Public keyless utility   | `none` + rate limit | `none`               | Hosted `mail-auth`                             |
| Personal remote instance | `key`               | `env`                | Your Mastodon account on your own Worker       |
| Team instance            | `key` or `oauth`    | `env` or `linked`    | Shared `pkg-intel`; per-person social accounts |
| Multi-user hosted        | `oauth`             | `linked` or `header` | A community-run Bluesky server                 |

## Scopes

Each server defines at most three scopes:

- `<name>:read` for tools with `readOnlyHint`.
- `<name>:write` for tools that create or change things.
- `<name>:admin` for destructive or account-level tools.

A deployment in read-only mode never registers write or admin tools, regardless of the caller's scopes.

## Configuration reference (planned)

| Variable                                           | Purpose                                                          |
| -------------------------------------------------- | ---------------------------------------------------------------- |
| `MCPNEXT_AUTH`                                     | `none`, `key`, or `oauth`                                        |
| `MCPNEXT_API_KEYS`                                 | Keys for `key` mode                                              |
| `MCPNEXT_OAUTH_ISSUER`                             | Authorization server issuer URL                                  |
| `MCPNEXT_OAUTH_AUDIENCE`                           | Expected audience; defaults to the server's public URL           |
| `MCPNEXT_OAUTH_JWKS_URL`                           | Override when not discoverable from the issuer                   |
| `MCPNEXT_PUBLIC_URL`                               | The server's canonical URL, used in metadata and audience checks |
| `MCPNEXT_ALLOWED_HOSTS`, `MCPNEXT_ALLOWED_ORIGINS` | Host and Origin allow-lists                                      |
| `MCPNEXT_UPSTREAM`                                 | `none`, `env`, `header`, or `linked`                             |
| `MCPNEXT_ENCRYPTION_KEY`                           | Encrypts stored upstream tokens                                  |
| `MCPNEXT_READ_ONLY`                                | `true` hides every write tool; default `true` over HTTP          |

Server-specific variables (API keys, client IDs) are declared in each server's config schema and documented in its README.
