import {
  createMcpHandler,
  hostHeaderValidationResponse,
  type McpHttpHandler,
  originValidationResponse,
} from "@modelcontextprotocol/server";
import { memorySkillFiles, SkillsExtension } from "@modelcontextprotocol/server/ext/skills";
import { callerFrom, createGate, type Gate, protectedResourceMetadataUrl } from "./auth.js";
import { buildMcpServer } from "./build.js";
import { type Env, parseKitConfig, parseServerConfig, type ResolvedKitConfig } from "./config.js";
import type { Logger, ServerDefinition } from "./define.js";
import { createLogger } from "./log.js";
import { createRateLimiter, type RateLimiter } from "./rate-limit.js";
import { createSafeFetch, type HostResolver } from "./safe-fetch.js";
import { MemoryStore, namespacedStore, type Store } from "./store.js";

export interface HttpOptions {
  /** One server is mounted at `/mcp`; several are mounted at `/<name>/mcp`. */
  readonly servers: readonly ServerDefinition[];
  readonly env: Env;
  readonly store?: Store;
  readonly resolve?: HostResolver;
  readonly logger?: Logger;
  /** Force hub layout (`/<name>/mcp`) even for a single server. */
  readonly hub?: boolean;
  readonly userAgent?: string;
}

export interface HttpApp {
  fetch(request: Request): Promise<Response>;
  /** Mount paths, e.g. `/mcp` or `/cron/mcp`. */
  readonly mounts: readonly { readonly name: string; readonly path: string }[];
  close(): Promise<void>;
}

interface Mount {
  readonly def: ServerDefinition;
  readonly path: string;
  readonly handler: McpHttpHandler;
  readonly config: unknown;
}

const CORS_ALLOW_HEADERS = [
  "authorization",
  "content-type",
  "accept",
  "mcp-protocol-version",
  "mcp-session-id",
  "mcp-method",
  "mcp-name",
  "last-event-id",
];

/** Builds the web-standard HTTP app used by Node, Docker and Cloudflare Workers alike. */
export function createHttpApp(options: HttpOptions): HttpApp {
  if (options.servers.length === 0) throw new Error("At least one server must be mounted.");
  const kit = parseKitConfig(options.env, "http");
  const log = options.logger ?? createLogger(kit.MCPNEXT_LOG_LEVEL);
  const store = options.store ?? new MemoryStore();
  const gate = createGate(kit);
  const limiter = createRateLimiter(kit.MCPNEXT_RATE_LIMIT_PER_MINUTE);
  const hub = options.hub || options.servers.length > 1;
  const userAgent = options.userAgent ?? "mcpnext (+https://github.com/playlikemen/mcpnext)";

  const mounts: Mount[] = options.servers.map((def) => {
    const config = parseServerConfig(def.name, def.config, options.env);
    const serverStore = namespacedStore(store, def.name);
    const skillCatalog = def.skill ? loadSkill(def, log) : undefined;
    const handler = createMcpHandler(
      async ({ authInfo, requestInfo }) => {
        const server = buildMcpServer(def, {
          kit,
          config,
          caller: callerFrom(authInfo, kit.MCPNEXT_AUTH),
          transport: "http",
          store: serverStore,
          log,
          env: options.env,
          headerCredentials: credentialsFromHeaders(def, requestInfo),
          makeFetch: (signal) =>
            createSafeFetch({
              userAgent,
              allowPrivateNetwork: kit.allowPrivateNetwork,
              resolve: options.resolve,
              signal,
            }),
        });
        const catalog = await skillCatalog;
        catalog?.attach(server);
        return server;
      },
      { onerror: (error) => log.error("mcp handler error", { server: def.name, error: error.message }) },
    );
    return { def, path: hub ? `/${def.name}/mcp` : "/mcp", handler, config };
  });

  const byPath = new Map(mounts.map((m) => [m.path, m]));

  async function route(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const publicBase = kit.MCPNEXT_PUBLIC_URL ? new URL(kit.MCPNEXT_PUBLIC_URL) : new URL(url.origin);

    const guard = validateHostAndOrigin(request, kit, publicBase);
    if (guard) return guard;

    if (request.method === "OPTIONS") return preflight(mounts);
    if (url.pathname === "/healthz") return Response.json(health(mounts));
    if (url.pathname === "/" && request.method === "GET") return Response.json(index(mounts, publicBase));

    if (url.pathname.startsWith("/.well-known/oauth-protected-resource")) {
      const mountPath = url.pathname.slice("/.well-known/oauth-protected-resource".length) || "/mcp";
      const mount = byPath.get(mountPath);
      const doc = mount && gate.protectedResourceMetadata(new URL(mount.path, publicBase));
      return doc ? Response.json(doc, { headers: { "access-control-allow-origin": "*" } }) : notFound();
    }

    const mount = byPath.get(url.pathname.replace(/\/$/, ""));
    if (!mount) return notFound();
    return serveMcp(request, mount, new URL(mount.path, publicBase), gate, limiter);
  }

  return {
    mounts: mounts.map((m) => ({ name: m.def.name, path: m.path })),
    async fetch(request) {
      try {
        return withCors(request, await route(request));
      } catch (error) {
        log.error("request failed", { error: error instanceof Error ? error.message : String(error) });
        return withCors(request, Response.json({ error: "internal_error" }, { status: 500 }));
      }
    },
    async close() {
      await Promise.all(mounts.map((m) => m.handler.close()));
    },
  };
}

async function serveMcp(
  request: Request,
  mount: Mount,
  resourceUrl: URL,
  gate: Gate,
  limiter: RateLimiter,
): Promise<Response> {
  const result = await gate.check(request, resourceUrl);
  if ("response" in result) return result.response;
  const key = result.authInfo ? `caller:${result.authInfo.clientId}` : `ip:${clientIp(request)}`;
  const limit = limiter.take(key);
  if (!limit.allowed) {
    return Response.json(
      { error: "rate_limited", error_description: "Too many requests. Retry later." },
      { status: 429, headers: { "retry-after": String(limit.retryAfterSeconds) } },
    );
  }
  return mount.handler.fetch(request, { authInfo: result.authInfo });
}

function validateHostAndOrigin(
  request: Request,
  kit: ResolvedKitConfig,
  publicBase: URL,
): Response | undefined {
  const allowedHosts =
    kit.MCPNEXT_ALLOWED_HOSTS.length > 0
      ? kit.MCPNEXT_ALLOWED_HOSTS
      : isLoopback(publicBase.hostname)
        ? ["localhost", "127.0.0.1", "[::1]", "::1"]
        : undefined;
  if (allowedHosts) {
    const rejected = hostHeaderValidationResponse(request, allowedHosts);
    if (rejected) return rejected;
  }
  const allowedOrigins =
    kit.MCPNEXT_ALLOWED_ORIGINS.length > 0
      ? kit.MCPNEXT_ALLOWED_ORIGINS
      : isLoopback(publicBase.hostname)
        ? ["localhost", "127.0.0.1"]
        : undefined;
  if (allowedOrigins) {
    const rejected = originValidationResponse(request, allowedOrigins);
    if (rejected) return rejected;
  }
  return undefined;
}

function isLoopback(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]" || hostname === "::1";
}

function credentialsFromHeaders(def: ServerDefinition, request: Request | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!request) return out;
  for (const spec of def.credentials ?? []) {
    if (!spec.header) continue;
    const value = request.headers.get(spec.header);
    if (value) out[spec.name] = value;
  }
  return out;
}

function clientIp(request: Request): string {
  return request.headers.get("cf-connecting-ip") ?? "unknown";
}

function preflight(mounts: readonly Mount[]): Response {
  const credentialHeaders = mounts.flatMap((m) =>
    (m.def.credentials ?? []).flatMap((c) => (c.header ? [c.header] : [])),
  );
  return new Response(null, {
    status: 204,
    headers: {
      "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
      "access-control-allow-headers": [
        ...CORS_ALLOW_HEADERS,
        ...credentialHeaders.map((h) => h.toLowerCase()),
      ].join(", "),
      "access-control-max-age": "600",
    },
  });
}

function withCors(request: Request, response: Response): Response {
  const origin = request.headers.get("origin");
  if (!origin) return response;
  const headers = new Headers(response.headers);
  headers.set("access-control-allow-origin", origin);
  headers.set("vary", "origin");
  headers.set("access-control-expose-headers", "www-authenticate, mcp-session-id, mcp-protocol-version");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function health(mounts: readonly Mount[]) {
  return {
    status: "ok",
    servers: mounts.map((m) => ({ name: m.def.name, version: m.def.version, path: m.path })),
  };
}

function index(mounts: readonly Mount[], base: URL) {
  return {
    name: "mcpnext",
    docs: "https://github.com/playlikemen/mcpnext",
    servers: mounts.map((m) => ({
      name: m.def.name,
      title: m.def.title,
      description: m.def.description,
      version: m.def.version,
      url: new URL(m.path, base).href,
      tools: m.def.tools.map((t) => t.name),
    })),
  };
}

function notFound(): Response {
  return Response.json({ error: "not_found" }, { status: 404 });
}

async function loadSkill(def: ServerDefinition, log: Logger) {
  const skill = def.skill!;
  const files: Record<string, string> = {};
  for (const [path, content] of Object.entries(skill.files)) files[`${skill.name}/${path}`] = content;
  try {
    return await SkillsExtension.load(memorySkillFiles(files));
  } catch (error) {
    log.warn("skill not served", {
      server: def.name,
      error: error instanceof Error ? error.message : String(error),
    });
    return undefined;
  }
}

export { protectedResourceMetadataUrl };
