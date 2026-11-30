import type { ToolAnnotations } from "@modelcontextprotocol/server";
import type { z } from "zod";
import type { Store } from "./store.js";

/** `edge` servers run anywhere, including Cloudflare Workers. `local` servers need Node. */
export type RuntimeClass = "edge" | "local";

/** How a tool affects the outside world. Drives annotations and read-only mode. */
export type ToolKind = "read" | "write" | "destructive";

/** A credential the server needs for an upstream API. */
export interface CredentialSpec {
  /** Environment variable / Worker secret name, e.g. `MASTODON_TOKEN`. */
  readonly name: string;
  /** Request header a remote caller may use to supply their own value, e.g. `X-Mastodon-Token`. */
  readonly header?: string;
  readonly description: string;
  /** When false the server works without it, with reduced functionality. */
  readonly required?: boolean;
}

/** Who is calling, when the server is reached over HTTP with auth enabled. */
export interface Caller {
  readonly id: string;
  readonly scopes: readonly string[];
  readonly via: "key" | "oauth" | "none";
}

export interface Logger {
  debug(message: string, data?: Record<string, unknown>): void;
  info(message: string, data?: Record<string, unknown>): void;
  warn(message: string, data?: Record<string, unknown>): void;
  error(message: string, data?: Record<string, unknown>): void;
}

export type SafeFetch = (url: string | URL, init?: SafeFetchInit) => Promise<Response>;

export interface SafeFetchInit extends RequestInit {
  /** Overrides the default timeout (ms). */
  timeoutMs?: number;
  /** Overrides the default maximum response size (bytes). Enforced when reading via readText/fetchJson. */
  maxBytes?: number;
}

/** Everything a tool handler gets, identical on every transport. */
export interface ToolContext<Config> {
  readonly config: Config;
  readonly caller: Caller | undefined;
  readonly fetch: SafeFetch;
  readonly store: Store;
  readonly signal: AbortSignal;
  readonly log: Logger;
  /** The transport this call arrived on. */
  readonly transport: "stdio" | "http";
  /** Returns a configured upstream credential, or throws a MissingCredentialError the model can act on. */
  credential(name: string): string;
  /** Returns a configured upstream credential, or undefined. */
  optionalCredential(name: string): string | undefined;
}

export interface ToolDefinition<
  Config = unknown,
  In extends z.ZodObject = z.ZodObject,
  Out extends z.ZodType = z.ZodType,
> {
  /** snake_case, starts with a verb, unique within the server. */
  readonly name: string;
  readonly title: string;
  /** When to use the tool and what it returns. */
  readonly description: string;
  readonly kind: ToolKind;
  readonly input: In;
  readonly output: Out;
  /** Annotations beyond the ones derived from `kind`. */
  readonly annotations?: Pick<ToolAnnotations, "idempotentHint" | "openWorldHint">;
  /** Renders the structured result as compact text for clients that ignore structuredContent. */
  readonly render?: (output: z.output<Out>) => string;
  /** Declared as a method so definitions stay assignable across config types. */
  handler(input: z.output<In>, ctx: ToolContext<Config>): Promise<z.input<Out>> | z.input<Out>;
}

export interface ServerDefinition<ConfigSchema extends z.ZodObject = z.ZodObject> {
  /** Short kebab-case name; the npm package is `@mcpnext/<name>`. */
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly version: string;
  readonly runtime: RuntimeClass;
  /** Server-specific configuration, read from environment variables or Worker bindings. */
  readonly config: ConfigSchema;
  readonly credentials?: readonly CredentialSpec[];
  // biome-ignore lint/suspicious/noExplicitAny: tool tuples are heterogeneous by design
  readonly tools: readonly ToolDefinition<z.output<ConfigSchema>, any, any>[];
  /** Embedded companion skill files, keyed by path inside the skill folder (e.g. `SKILL.md`). */
  readonly skill?: { readonly name: string; readonly files: Readonly<Record<string, string>> };
  /** Instructions sent to clients in the server's metadata. Keep it to a few sentences. */
  readonly instructions?: string;
}

/** Identity helper that keeps full type inference for a tool. */
export function defineTool<Config, In extends z.ZodObject, Out extends z.ZodType>(
  tool: ToolDefinition<Config, In, Out>,
): ToolDefinition<Config, In, Out> {
  return tool;
}

/**
 * Returns a defineTool bound to a server's config type, so tools get typed `ctx.config`
 * while input and output types are still inferred:
 *   const tool = toolsFor<MyConfig>();
 *   export const search = tool({ ... });
 */
export function toolsFor<Config>() {
  return function define<In extends z.ZodObject, Out extends z.ZodType>(
    tool: ToolDefinition<Config, In, Out>,
  ): ToolDefinition<Config, In, Out> {
    return tool;
  };
}

/** Identity helper that keeps full type inference for a server, with basic validation. */
export function defineServer<ConfigSchema extends z.ZodObject>(
  server: ServerDefinition<ConfigSchema>,
): ServerDefinition<ConfigSchema> {
  assertValidServer(server);
  return server;
}

const SERVER_NAME = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const TOOL_NAME = /^[a-z][a-z0-9]*(_[a-z0-9]+)*$/;

function assertValidServer(server: ServerDefinition): void {
  if (!SERVER_NAME.test(server.name)) {
    throw new Error(`Server name "${server.name}" must be lowercase kebab-case.`);
  }
  const seen = new Set<string>();
  for (const tool of server.tools) {
    if (!TOOL_NAME.test(tool.name)) {
      throw new Error(`Tool name "${tool.name}" in ${server.name} must be snake_case.`);
    }
    if (seen.has(tool.name)) {
      throw new Error(`Duplicate tool name "${tool.name}" in ${server.name}.`);
    }
    seen.add(tool.name);
  }
}
