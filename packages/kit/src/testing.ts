import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import type { CallToolResult } from "@modelcontextprotocol/server";
import { annotationsFor } from "./build.js";
import type { Env } from "./config.js";
import type { ServerDefinition } from "./define.js";
import { createHttpApp, type HttpApp } from "./http.js";
import { silentLogger } from "./log.js";
import { MemoryStore } from "./store.js";

export interface TestConnection {
  readonly client: Client;
  readonly app: HttpApp;
  /** Calls a tool and returns the raw result. */
  call(name: string, args?: Record<string, unknown>): Promise<CallToolResult>;
  /** Calls a tool, fails on a tool error, and returns its structured content. */
  callOk<T = Record<string, unknown>>(name: string, args?: Record<string, unknown>): Promise<T>;
  close(): Promise<void>;
}

export interface ConnectOptions {
  /** Environment for the server; defaults to auth off and read-only off. */
  readonly env?: Env;
  /** Replaces global fetch for upstream calls (use to serve fixtures). */
  readonly fetch?: typeof fetch;
  /** Headers sent on every MCP request (auth, credentials). */
  readonly headers?: Record<string, string>;
}

/**
 * Connects a real MCP client to a server over the real HTTP handler, in process.
 * This exercises routing, auth, the SDK and the tool code exactly as production does.
 */
export async function connect(def: ServerDefinition, options: ConnectOptions = {}): Promise<TestConnection> {
  const env: Env = {
    MCPNEXT_READ_ONLY: "false",
    MCPNEXT_PUBLIC_URL: "http://localhost",
    MCPNEXT_RATE_LIMIT_PER_MINUTE: "0",
    MCPNEXT_ALLOW_PRIVATE_NETWORK: "true",
    ...options.env,
  };
  const originalFetch = globalThis.fetch;
  const upstream = options.fetch;
  const app = createHttpApp({ servers: [def], env, logger: silentLogger, store: new MemoryStore() });
  if (upstream) globalThis.fetch = upstream;

  const client = new Client({ name: "mcpnext-test", version: "0.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL("http://localhost/mcp"), {
    fetch: (input, init) => app.fetch(withHost(new Request(input, init))),
    requestInit: options.headers ? { headers: options.headers } : undefined,
  });
  await client.connect(transport);

  const call = async (name: string, args: Record<string, unknown> = {}) =>
    (await client.callTool({ name, arguments: args })) as CallToolResult;

  return {
    client,
    app,
    call,
    async callOk<T>(name: string, args: Record<string, unknown> = {}) {
      const result = await call(name, args);
      if (result.isError) {
        const text = result.content.map((c) => (c.type === "text" ? c.text : "")).join("\n");
        throw new Error(`Tool ${name} failed: ${text}`);
      }
      return result.structuredContent as T;
    },
    async close() {
      await client.close();
      await app.close();
      globalThis.fetch = originalFetch;
    },
  };
}

/** In-process requests have no Host header; real HTTP always sends one. */
function withHost(request: Request): Request {
  if (request.headers.has("host")) return request;
  const headers = new Headers(request.headers);
  headers.set("host", new URL(request.url).host);
  return new Request(request, { headers });
}

/** Text of a tool result's content blocks. */
export function resultText(result: CallToolResult): string {
  return result.content.map((c) => (c.type === "text" ? c.text : "")).join("\n");
}

/**
 * Static checks every server must pass (the tool design standard).
 * Returns a list of problems; an empty list means the server conforms.
 */
export function checkServerContract(def: ServerDefinition): string[] {
  const problems: string[] = [];
  if (!/^\d+\.\d+\.\d+/.test(def.version)) problems.push(`version "${def.version}" is not semver`);
  if (def.description.length < 20) problems.push("server description is too short");
  if (def.tools.length === 0) problems.push("server has no tools");
  if (def.tools.length > 20) problems.push(`server has ${def.tools.length} tools; keep it under 20`);

  for (const tool of def.tools) {
    const where = `tool ${tool.name}`;
    if (!/^[a-z]+(_[a-z0-9]+)*$/.test(tool.name)) problems.push(`${where}: name must be snake_case`);
    if (tool.name.startsWith(`${def.name.replace(/-/g, "_")}_`))
      problems.push(`${where}: do not repeat the server name`);
    if (!tool.title || tool.title.length < 3) problems.push(`${where}: missing title`);
    if (tool.description.length < 40)
      problems.push(`${where}: description should say when to use it and what it returns`);
    if (tool.description.length > 1200) problems.push(`${where}: description is too long`);
    const shape = tool.input.shape as Record<string, { description?: string }>;
    for (const [field, schema] of Object.entries(shape)) {
      if (!schema.description) problems.push(`${where}: input field "${field}" has no description`);
    }
    const ann = annotationsFor(tool as never);
    if (ann.readOnlyHint === undefined || ann.destructiveHint === undefined)
      problems.push(`${where}: missing annotations`);
    if (!("_zod" in tool.output)) problems.push(`${where}: output must be a Zod schema`);
  }

  if (def.skill) {
    const md = def.skill.files["SKILL.md"];
    if (!md) problems.push("skill: SKILL.md missing");
    else {
      problems.push(...checkSkill(def.skill.name, md));
      for (const match of md.matchAll(/`([a-z]+(?:_[a-z0-9]+)+)`/g)) {
        const name = match[1]!;
        if (!def.tools.some((t) => t.name === name) && !KNOWN_NON_TOOL_WORDS.has(name)) {
          problems.push(`skill: mentions \`${name}\`, which is not a tool of this server`);
        }
      }
    }
  }
  return problems;
}

/** Snake-case identifiers skills may mention that are not tool names (parameters, fields). */
const KNOWN_NON_TOOL_WORDS = new Set(["dry_run", "next_cursor", "max_results", "time_zone"]);

/** Validates SKILL.md frontmatter against the Agent Skills specification. */
export function checkSkill(folderName: string, markdown: string): string[] {
  const problems: string[] = [];
  const fm = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!fm?.[1]) return ["skill: missing YAML frontmatter"];
  const fields = new Map<string, string>();
  for (const line of fm[1].split(/\r?\n/)) {
    const m = line.match(/^([a-z-]+):\s*(.*)$/);
    if (m?.[1]) fields.set(m[1], (m[2] ?? "").replace(/^["']|["']$/g, ""));
  }
  const name = fields.get("name") ?? "";
  const description = fields.get("description") ?? "";
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name) || name.length > 64)
    problems.push(`skill: invalid name "${name}"`);
  if (name !== folderName) problems.push(`skill: name "${name}" must match folder "${folderName}"`);
  if (description.length === 0 || description.length > 1024)
    problems.push("skill: description must be 1-1024 characters");
  const compatibility = fields.get("compatibility");
  if (compatibility !== undefined && compatibility.length > 500)
    problems.push("skill: compatibility over 500 characters");
  if (markdown.length > 20_000) problems.push("skill: SKILL.md is too long; move detail into references/");
  return problems;
}

export { MemoryStore };
