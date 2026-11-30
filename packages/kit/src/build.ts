import { McpServer, type ToolAnnotations } from "@modelcontextprotocol/server";
import { z } from "zod";
import { callerMayUse } from "./auth.js";
import type { ResolvedKitConfig } from "./config.js";
import type {
  Caller,
  Logger,
  SafeFetch,
  ServerDefinition,
  ToolContext,
  ToolDefinition,
  ToolKind,
} from "./define.js";
import { ConfirmationRequiredError, MissingCredentialError } from "./errors.js";
import { errorResult, renderJson, successResult } from "./result.js";
import type { Store } from "./store.js";

/** Everything needed to build a server instance for one request (HTTP) or one process (stdio). */
export interface BuildContext {
  readonly kit: ResolvedKitConfig;
  readonly config: unknown;
  readonly caller: Caller | undefined;
  readonly transport: "stdio" | "http";
  readonly store: Store;
  readonly log: Logger;
  /** Builds a safe fetch bound to the call's abort signal. */
  readonly makeFetch: (signal: AbortSignal) => SafeFetch;
  /** Credentials supplied in request headers (HTTP only), by credential name. */
  readonly headerCredentials: Readonly<Record<string, string>>;
  readonly env: Readonly<Record<string, string | undefined>>;
}

const CONFIRM_FIELD = "confirm";

export function annotationsFor(tool: ToolDefinition): ToolAnnotations {
  return {
    title: tool.title,
    readOnlyHint: tool.kind === "read",
    destructiveHint: tool.kind === "destructive",
    idempotentHint: tool.annotations?.idempotentHint ?? tool.kind === "read",
    openWorldHint: tool.annotations?.openWorldHint ?? true,
  };
}

/** The tools a given caller can see, honouring read-only mode and scopes. */
export function visibleTools(
  def: ServerDefinition,
  kit: ResolvedKitConfig,
  caller: Caller | undefined,
): ToolDefinition[] {
  return def.tools.filter(
    (tool) => (!kit.readOnly || tool.kind === "read") && callerMayUse(caller, tool.kind, def.name),
  ) as ToolDefinition[];
}

/** Input schema as exposed to clients: destructive tools gain a required-by-behaviour `confirm` flag. */
export function exposedInput(tool: ToolDefinition): z.ZodObject {
  if (tool.kind !== "destructive") return tool.input;
  return tool.input.extend({
    [CONFIRM_FIELD]: z
      .boolean()
      .optional()
      .describe("Must be true. Set it only after the user has explicitly approved this action."),
  });
}

export function buildMcpServer(def: ServerDefinition, ctx: BuildContext): McpServer {
  const server = new McpServer(
    { name: `mcpnext-${def.name}`, title: def.title, version: def.version, description: def.description },
    def.instructions ? { instructions: def.instructions } : undefined,
  );

  for (const tool of visibleTools(def, ctx.kit, ctx.caller)) {
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: describe(tool),
        inputSchema: exposedInput(tool),
        outputSchema: tool.output as z.ZodObject,
        annotations: annotationsFor(tool),
      },
      async (args: Record<string, unknown>, sdkCtx: { mcpReq: { signal: AbortSignal } }) =>
        runTool(def, tool, args, ctx, sdkCtx.mcpReq.signal),
    );
  }
  return server;
}

function describe(tool: ToolDefinition): string {
  if (tool.kind === "destructive") {
    return `${tool.description}\n\nThis action cannot be undone. Ask the user to approve it first, then pass confirm: true.`;
  }
  if (tool.kind === "write") return `${tool.description}\n\nThis changes data outside this conversation.`;
  return tool.description;
}

async function runTool(
  def: ServerDefinition,
  tool: ToolDefinition,
  rawArgs: Record<string, unknown>,
  ctx: BuildContext,
  signal: AbortSignal,
) {
  const started = Date.now();
  try {
    const { [CONFIRM_FIELD]: confirmed, ...args } = rawArgs;
    if (tool.kind === "destructive" && confirmed !== true) {
      throw new ConfirmationRequiredError(tool.title);
    }
    const toolCtx = makeToolContext(def, ctx, signal);
    const raw = await tool.handler(tool.kind === "destructive" ? args : rawArgs, toolCtx);
    const output = tool.output.parse(raw);
    const text = tool.render ? tool.render(output) : renderJson(output);
    logCall(ctx, def, tool, rawArgs, started, "ok");
    return successResult(output, text);
  } catch (error) {
    logCall(ctx, def, tool, rawArgs, started, "error");
    return errorResult(error, (internal) =>
      ctx.log.error("tool failed", { server: def.name, tool: tool.name, error: describeError(internal) }),
    );
  }
}

function makeToolContext(
  def: ServerDefinition,
  ctx: BuildContext,
  signal: AbortSignal,
): ToolContext<unknown> {
  const specs = new Map((def.credentials ?? []).map((c) => [c.name, c]));
  const allowHeader = ctx.kit.MCPNEXT_UPSTREAM !== "env";
  const allowEnv = ctx.kit.MCPNEXT_UPSTREAM !== "header";

  const optionalCredential = (name: string): string | undefined => {
    const fromHeader = allowHeader ? ctx.headerCredentials[name] : undefined;
    if (fromHeader) return fromHeader;
    const fromEnv = allowEnv ? ctx.env[name] : undefined;
    return fromEnv && fromEnv.length > 0 ? fromEnv : undefined;
  };

  return {
    config: ctx.config,
    caller: ctx.caller,
    fetch: ctx.makeFetch(signal),
    store: ctx.store,
    signal,
    log: ctx.log,
    transport: ctx.transport,
    optionalCredential,
    credential(name) {
      const value = optionalCredential(name);
      if (value === undefined)
        throw new MissingCredentialError(name, allowHeader ? specs.get(name)?.header : undefined);
      return value;
    },
  };
}

function logCall(
  ctx: BuildContext,
  def: ServerDefinition,
  tool: ToolDefinition,
  args: Record<string, unknown>,
  started: number,
  outcome: "ok" | "error",
): void {
  const data: Record<string, unknown> = {
    server: def.name,
    tool: tool.name,
    outcome,
    ms: Date.now() - started,
    caller: ctx.caller?.id,
    argNames: Object.keys(args),
  };
  if (ctx.kit.MCPNEXT_DEBUG_TOOL_ARGS) data.args = args;
  ctx.log.debug("tool call", data);
}

function describeError(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}

export type { ToolKind };
