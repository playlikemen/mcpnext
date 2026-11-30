# Security policy

## Reporting a vulnerability

Please report security problems privately through GitHub:
[Report a vulnerability](https://github.com/playlikemen/mcpnext/security/advisories/new).

Do not open a public issue, discussion, or pull request for a suspected vulnerability.

Include what you found, how to reproduce it, which server or package is affected, and the impact you expect. You will get an acknowledgement, and a fix or mitigation plan once the report is confirmed. Reporters are credited in the advisory unless they ask not to be.

## Scope

In scope:

- Code in this repository: the kit, the hub, the CLI, and every server.
- Published artifacts: npm packages under the project's scope and the project's Docker images.
- Project-operated demo instances, if any exist.

Out of scope:

- Vulnerabilities in upstream APIs or platforms that a server calls. Report those to the platform.
- Instances operated by third parties. Report those to their operators.
- Behaviour that requires the user to install a malicious MCP client or deliberately paste secrets into a prompt.

## What we consider a vulnerability

- Server-side request forgery, or any bypass of the outbound request guard.
- Authentication or authorization bypass, including audience or scope checks.
- Leakage of credentials or tokens through logs, errors, tool results, or storage.
- One user reaching another user's linked account or stored data.
- A write or destructive tool running while the server is in read-only mode, or without the required confirmation.
- Injection through tool arguments into commands, queries, or file paths.

Prompt injection through third-party content is a known property of systems that give language models tools. Reports are welcome where a server makes it materially worse than necessary, for example by returning untrusted content without marking it or by exposing a write tool that should require confirmation.

## Supported versions

The project has not made a release yet. After the first stable release, security fixes will be provided for the latest major version of each package.

## For people running a server

- Use `key` or `oauth` inbound auth for anything reachable from the internet. See [docs/AUTH.md](docs/AUTH.md).
- Keep read-only mode on unless you need write tools.
- Supply secrets through environment variables or platform secret stores, never in configuration files committed to a repository.
- Set an encryption key before enabling linked accounts.
