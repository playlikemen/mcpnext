# Contributing to mcpnext

Thanks for your interest. The project is in its planning phase: the documents in [`docs/`](docs/) describe what will be built, and there is no code yet. The most useful contributions right now are feedback on the plan and proposals for servers.

## Ways to help today

- **Review the plan.** Open an issue if something in [ARCHITECTURE.md](docs/ARCHITECTURE.md), [AUTH.md](docs/AUTH.md), or [DEPLOYMENT.md](docs/DEPLOYMENT.md) is wrong, risky, or out of date.
- **Propose a server.** Open an issue describing what an agent would use it for, the data source and its terms, whether it needs an API key, and what already exists. Read the selection rules in [CATALOG.md](docs/CATALOG.md) first.
- **Correct a fact.** Platform APIs and the MCP ecosystem change quickly. If something in [RESEARCH.md](docs/RESEARCH.md) or [SOCIAL.md](docs/SOCIAL.md) is stale, a pull request with a link to the primary source is welcome.

## Once code lands

The workflow below is the intended one and takes effect with Phase 1 of the [roadmap](docs/ROADMAP.md).

### Setup

```bash
git clone https://github.com/playlikemen/mcpnext
cd mcpnext
pnpm install
pnpm test
```

Requires Node 22 or newer and pnpm.

### Adding a server

1. Open a proposal issue and wait for a maintainer to agree on scope and tool design. This avoids wasted work.
2. Run `pnpm new-server <name>` to generate the package.
3. Write tests first, using recorded upstream responses. Tests must not call the network.
4. Implement the tools following the tool design standard in ARCHITECTURE.md section 6.
5. Write the companion skill, following [SKILLS.md](docs/SKILLS.md).
6. Run `pnpm gen` to refresh generated files, and `pnpm check` to run lint, types, tests, and the contract suite.
7. Add a changeset with `pnpm changeset`.

### Requirements for every pull request

- Tests pass and coverage stays at or above 80% for the packages you touched.
- The contract suite passes. It checks tool names, descriptions, schemas, annotations, output limits, and read-only behaviour.
- No raw `fetch` in server code. Use the kit's `safeFetch`.
- No secrets, tokens, or personal data in code, fixtures, or logs. Scrub recorded fixtures.
- Only official or openly licensed APIs. No scraping of services that forbid it.
- Generated files are up to date.

### Commit messages

Conventional Commits: `feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `chore:`, `perf:`, `ci:`. Scope with the package name where it helps, for example `feat(cron): add dialect conversion`.

### Review

A maintainer reviews every pull request. Changes that touch auth, outbound requests, token storage, or write tools also get a security review. Expect questions about tool design: fewer, better tools are preferred to complete API coverage.

## Conduct and security

- Everyone taking part is expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md).
- Report vulnerabilities privately, as described in [SECURITY.md](SECURITY.md). Do not open public issues for them.

## License

By contributing you agree that your contributions are licensed under the [MIT License](LICENSE).
