# Skills

Status: **proposed.** Part of the [architecture plan](ARCHITECTURE.md).

An MCP server gives an agent tools. A skill tells the agent how to use them well. Every mcpnext server ships one skill alongside its code.

## What a companion skill contains

A skill is a folder with a `SKILL.md` file, following the open [Agent Skills specification](https://agentskills.io).

```
servers/mail-auth/skills/mcpnext-mail-auth/
├── SKILL.md
└── references/
    └── dmarc-policy-guide.md
```

```markdown
---

name: mcpnext-mail-auth
description: Audit a domain's email authentication (SPF, DKIM, DMARC, BIMI, MTA-STS) with the mail-auth MCP server and explain how to fix what fails. Use when the user asks why email lands in spam, wants to set up or check DMARC, or mentions SPF or DKIM records.
license: MIT
compatibility: Requires the mcpnext mail-auth MCP server to be connected.
metadata:
server: mail-auth
---
```

Frontmatter rules from the specification:

| Field                                                   | Rule                                                                                                     |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `name`                                                  | Required. 1 to 64 characters, lowercase letters, digits, and single hyphens. Must match the folder name. |
| `description`                                           | Required. Up to 1024 characters. Says what the skill does and when to use it.                            |
| `license`, `compatibility`, `metadata`, `allowed-tools` | Optional. `allowed-tools` is experimental.                                                               |

Writing rules for mcpnext skills:

1. **Teach workflow, not schemas.** Tool names, parameters, and descriptions already reach the agent through MCP. The skill covers which tool to start with, how to chain calls, how to read the results, and what to tell the user.
2. **Name tools exactly** as the server registers them, so the skill test can verify each one exists.
3. **State the limits.** Rate limits, data freshness, what the server cannot do, and when to ask the user before a write.
4. **Keep `SKILL.md` short.** Long reference material goes in `references/` and is loaded only when needed.
5. **One skill per server**, named `mcpnext-<server>`.

## How skills reach agents

### 1. File install

The `skills` CLI installs skills from a GitHub repository into whichever agents are present on the machine (Claude Code, Codex, Cursor, Gemini CLI, GitHub Copilot, and many others).

```bash
npx skills add playlikemen/mcpnext --skill mcpnext-mail-auth
```

The CLI discovers skills declared in `.claude-plugin/marketplace.json`, so skills can live next to their servers instead of in one top-level folder.

### 2. Claude Code plugin marketplace

The repository root is a plugin marketplace with one plugin per server. A plugin bundles the skill and the server's configuration, so installing it connects the server and teaches the agent in one step.

```
/plugin marketplace add playlikemen/mcpnext
/plugin install mail-auth@mcpnext
```

`.claude-plugin/marketplace.json` and each server's `.claude-plugin/plugin.json` and `.mcp.json` are generated from the server definitions. The exact manifest fields are confirmed against the current Claude Code plugin documentation when Phase 3 starts.

### 3. Served by the MCP server itself

The MCP skills extension (`io.modelcontextprotocol/skills`, beta) lets a server publish skills as resources. A client that supports it lists them with `skills/list` and reads each file with `resources/read`, verified against a digest.

Every mcpnext server attaches its own skill this way. On Workers there is no filesystem, so the skill files are embedded at build time and served with the SDK's in-memory skill source. A remote user then gets the skill with no install step.

The extension is beta and the SDK marks its attach API as experimental, so this channel sits behind a build flag until it stabilises.

## Quality checks

Run in CI for every skill:

- Frontmatter validates against the specification. The reference validator, `skills-ref`, is a Python demonstration library that its authors say is not for production, so the check is a small test in the kit written against the specification's rules.
- The name matches the folder and the `mcpnext-<server>` pattern.
- Every tool name mentioned in the skill exists in the server.
- `SKILL.md` stays under a size budget.

Before a server's first stable release, the skill is evaluated by hand: a set of realistic user requests is run with and without the skill, and the skill ships only if it measurably improves tool choice or result quality.

## Listing

[skills.sh](https://skills.sh) is the directory behind the `skills` CLI's `find` command. How a repository gets listed there has not been confirmed yet and is checked in Phase 3. The Claude Code marketplace is reachable by repository name with no submission step.
