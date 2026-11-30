import { stringEnv } from "./config.js";
import type { ServerDefinition } from "./define.js";
import { createHttpApp, type HttpApp } from "./http.js";
import { MemoryStore, type Store } from "./store.js";

/** The subset of a Cloudflare KV namespace binding the store needs. */
export interface KVNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
}

/** Store backed by Cloudflare KV. KV requires TTLs of at least 60 seconds. */
export function kvStore(kv: KVNamespaceLike): Store {
  return {
    get: (key) => kv.get(key),
    put: (key, value, options) =>
      kv.put(
        key,
        value,
        options?.ttlSeconds === undefined ? undefined : { expirationTtl: Math.max(60, options.ttlSeconds) },
      ),
    delete: (key) => kv.delete(key),
  };
}

export interface WorkerOptions {
  /** Force hub layout (`/<name>/mcp`) even for a single server. */
  readonly hub?: boolean;
}

export interface WorkerHandler {
  fetch(request: Request, env: Record<string, unknown>): Promise<Response>;
}

/**
 * Turns server definitions into a Cloudflare Worker default export.
 * Bind a KV namespace as `MCPNEXT_KV` to persist caches and state across isolates.
 */
export function toWorker(
  servers: ServerDefinition | readonly ServerDefinition[],
  options: WorkerOptions = {},
): WorkerHandler {
  const list = Array.isArray(servers) ? servers : [servers as ServerDefinition];
  const local = list.filter((s) => s.runtime !== "edge");
  if (local.length > 0) {
    throw new Error(
      `These servers need Node and cannot run on Workers: ${local.map((s) => s.name).join(", ")}`,
    );
  }
  let cached: { env: unknown; app: HttpApp } | undefined;

  return {
    async fetch(request, env) {
      if (!cached || cached.env !== env) {
        const kv = env.MCPNEXT_KV as KVNamespaceLike | undefined;
        const strings = stringEnv(env);
        cached = {
          env,
          app: createHttpApp({
            servers: list,
            env: strings,
            store: kv ? kvStore(kv) : new MemoryStore(),
            hub: options.hub,
          }),
        };
      }
      return cached.app.fetch(request);
    },
  };
}
