import { z } from "zod";

/** A flat bag of string settings: `process.env` on Node, bindings on Workers. */
export type Env = Readonly<Record<string, string | undefined>>;

const bool = (fallback: boolean) =>
  z
    .string()
    .optional()
    .transform((v) =>
      v === undefined || v === "" ? fallback : ["1", "true", "yes", "on"].includes(v.toLowerCase()),
    );

const list = z
  .string()
  .optional()
  .transform((v) =>
    (v ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s.length > 0),
  );

/** Settings shared by every server, all prefixed `MCPNEXT_`. */
export const kitConfigSchema = z.object({
  MCPNEXT_AUTH: z.enum(["none", "key", "oauth"]).default("none"),
  MCPNEXT_API_KEYS: list,
  MCPNEXT_OAUTH_ISSUER: z.string().url().optional(),
  MCPNEXT_OAUTH_AUDIENCE: z.string().optional(),
  MCPNEXT_OAUTH_JWKS_URL: z.string().url().optional(),
  MCPNEXT_PUBLIC_URL: z.string().url().optional(),
  MCPNEXT_ALLOWED_HOSTS: list,
  MCPNEXT_ALLOWED_ORIGINS: list,
  /** Which ways a caller may supply upstream credentials. */
  MCPNEXT_UPSTREAM: z.enum(["env", "header", "env+header"]).default("env+header"),
  /** Hides write and destructive tools. Defaults to true over HTTP, false over stdio. */
  MCPNEXT_READ_ONLY: z.string().optional(),
  /** Allows fetching private/loopback addresses. Defaults to true over stdio, false over HTTP. */
  MCPNEXT_ALLOW_PRIVATE_NETWORK: z.string().optional(),
  MCPNEXT_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(0).default(120),
  MCPNEXT_LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  MCPNEXT_DEBUG_TOOL_ARGS: bool(false),
});

export type KitConfig = z.output<typeof kitConfigSchema>;

export interface ResolvedKitConfig extends KitConfig {
  readonly readOnly: boolean;
  readonly allowPrivateNetwork: boolean;
}

export function parseKitConfig(env: Env, transport: "stdio" | "http"): ResolvedKitConfig {
  const parsed = kitConfigSchema.safeParse(env);
  if (!parsed.success) {
    throw new ConfigError("mcpnext", parsed.error);
  }
  const c = parsed.data;
  if (c.MCPNEXT_AUTH === "key" && c.MCPNEXT_API_KEYS.length === 0) {
    throw new Error("MCPNEXT_AUTH=key requires MCPNEXT_API_KEYS to list at least one key.");
  }
  if (c.MCPNEXT_AUTH === "oauth" && !c.MCPNEXT_OAUTH_ISSUER) {
    throw new Error("MCPNEXT_AUTH=oauth requires MCPNEXT_OAUTH_ISSUER.");
  }
  return {
    ...c,
    readOnly: flag(c.MCPNEXT_READ_ONLY, transport === "http"),
    allowPrivateNetwork: flag(c.MCPNEXT_ALLOW_PRIVATE_NETWORK, transport === "stdio"),
  };
}

/** Parses a server's own config schema from the environment, with a readable error. */
export function parseServerConfig<S extends z.ZodObject>(name: string, schema: S, env: Env): z.output<S> {
  const parsed = schema.safeParse(env);
  if (!parsed.success) throw new ConfigError(name, parsed.error);
  return parsed.data;
}

export class ConfigError extends Error {
  constructor(server: string, error: z.ZodError) {
    const lines = error.issues.map((i) => `  ${i.path.join(".") || "(root)"}: ${i.message}`);
    super(`Invalid configuration for ${server}:\n${lines.join("\n")}`);
    this.name = "ConfigError";
  }
}

function flag(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === "") return fallback;
  return ["1", "true", "yes", "on"].includes(value.toLowerCase());
}

/** Keeps only string values, so Worker `env` objects (which also hold bindings) can be parsed as config. */
export function stringEnv(source: Record<string, unknown>): Env {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(source)) {
    if (typeof value === "string") out[key] = value;
  }
  return out;
}
