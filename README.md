# mcpnext

A collection of [Model Context Protocol](https://modelcontextprotocol.io) servers that are uncommon, well made, and easy to run anywhere.

> **Status: planning.** The architecture and catalog are written and open for review. No server is published yet. Follow the [roadmap](docs/ROADMAP.md) for progress.

## What this project is

Most MCP servers wrap the same dozen products. mcpnext focuses on the gaps: things an AI agent needs but cannot get from memory, such as whether a domain's email authentication is set up correctly, whether a package is safe to depend on, when a cron expression next fires in a given timezone, or when a satellite passes overhead. It also covers social platforms through their official APIs.

Every server is written once and delivered every way people want to run it.

| Run it as              | How                                  |
| ---------------------- | ------------------------------------ |
| A local tool           | `npx @mcpnext/<name>` over stdio     |
| Your own remote server | Deploy to Cloudflare Workers         |
| A container            | One Docker image for any host        |
| A one-click install    | MCPB bundle, or a Claude Code plugin |
| A registry entry       | Listed in the official MCP Registry  |

And every server supports the same access control, chosen by configuration:

- **No auth** for local use and public read-only tools.
- **API keys** for a personal or team instance.
- **OAuth 2.1** for multi-user deployments, following the MCP authorization specification.

Each server ships with a companion [agent skill](docs/SKILLS.md) that teaches an agent how to use its tools well.

## Planned servers

The launch set:

| Server       | Purpose                                                      |
| ------------ | ------------------------------------------------------------ |
| `mail-auth`  | Audit SPF, DKIM, DMARC, BIMI, and MTA-STS for a domain       |
| `web-audit`  | Review a URL's security headers, CSP, cookies, and redirects |
| `pkg-intel`  | Judge a package across npm, PyPI, crates.io, Go, and Maven   |
| `cron`       | Explain, validate, convert, and schedule cron expressions    |
| `unicode`    | Inspect text: code points, confusables, hidden characters    |
| `har-lens`   | Analyze HTTP Archive files                                   |
| `sky`        | Sun, moon, planets, satellite passes, space weather          |
| `bharat`     | Indian reference data: IFSC, PIN codes, GSTIN, and more      |
| `mcp-doctor` | Search the MCP Registry and diagnose MCP servers             |

A further 34 servers are planned across developer tools, open data, science, and hardware, plus 24 social media servers built on official platform APIs. See the full lists:

- **[Server catalog](docs/CATALOG.md)**
- **[Social media servers](docs/SOCIAL.md)**

## Documentation

| Document                             | Contents                                                                                              |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| [Architecture](docs/ARCHITECTURE.md) | Design decisions, repository layout, the shared kit, tool standard, testing, releases, security model |
| [Auth](docs/AUTH.md)                 | Inbound access control and upstream credentials                                                       |
| [Deployment](docs/DEPLOYMENT.md)     | npm, Cloudflare Workers, Docker, the MCP Registry, one-click installs                                 |
| [Skills](docs/SKILLS.md)             | Companion skills and how they reach agents                                                            |
| [Catalog](docs/CATALOG.md)           | Every planned server, with rationale and build order                                                  |
| [Social](docs/SOCIAL.md)             | Social platform servers, API access, and policy limits                                                |
| [Roadmap](docs/ROADMAP.md)           | Phases and exit criteria                                                                              |
| [Research](docs/RESEARCH.md)         | The verified facts the plan is built on, with sources                                                 |

## Built on

- MCP specification revision `2026-07-28`, with support for older clients
- The official TypeScript SDK, `@modelcontextprotocol/server` v2
- TypeScript, Node 22+, pnpm

## Contributing

Feedback on the plan and proposals for servers are welcome now. See [CONTRIBUTING.md](CONTRIBUTING.md). Report security issues privately as described in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
