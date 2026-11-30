import type { AuthInfo } from "@modelcontextprotocol/server";
import { createRemoteJWKSet, type JWTPayload, jwtVerify } from "jose";
import type { ResolvedKitConfig } from "./config.js";
import type { Caller } from "./define.js";

/** Result of the inbound gate: an identity (possibly anonymous) or a ready HTTP response. */
export type GateResult = { readonly authInfo: AuthInfo | undefined } | { readonly response: Response };

export interface Gate {
  check(request: Request, resourceUrl: URL): Promise<GateResult>;
  /** RFC 9728 metadata for a protected endpoint, or undefined when OAuth is off. */
  protectedResourceMetadata(resourceUrl: URL): Record<string, unknown> | undefined;
}

export function createGate(config: ResolvedKitConfig): Gate {
  switch (config.MCPNEXT_AUTH) {
    case "none":
      return { check: async () => ({ authInfo: undefined }), protectedResourceMetadata: () => undefined };
    case "key":
      return createKeyGate(config.MCPNEXT_API_KEYS);
    case "oauth":
      return createOAuthGate(config);
  }
}

// ---------------------------------------------------------------- API keys

interface KeyEntry {
  readonly label: string;
  readonly digest: Uint8Array;
  readonly scopes: readonly string[];
}

/**
 * Key entry format: `[label=]secret[#scope+scope]`, where secret is a plain key or `sha256:<hex>`.
 * Examples: `s3cret`, `ci=sha256:9f86…#read`, `me=s3cret#*`.
 */
export async function parseKeyEntries(entries: readonly string[]): Promise<KeyEntry[]> {
  return Promise.all(
    entries.map(async (raw, index) => {
      const [main = "", scopePart] = raw.split("#", 2);
      const eq = main.indexOf("=");
      const label = eq > 0 ? main.slice(0, eq) : `key-${index + 1}`;
      const secret = eq > 0 ? main.slice(eq + 1) : main;
      if (!secret) throw new Error(`MCPNEXT_API_KEYS entry ${index + 1} is empty.`);
      const digest = secret.startsWith("sha256:") ? hexToBytes(secret.slice(7)) : await sha256(secret);
      const scopes = scopePart ? scopePart.split("+").filter(Boolean) : ["*"];
      return { label, digest, scopes };
    }),
  );
}

function createKeyGate(rawEntries: readonly string[]): Gate {
  const entriesPromise = parseKeyEntries(rawEntries);
  return {
    async check(request) {
      const token = bearerToken(request);
      if (!token) return { response: challenge(401, "invalid_token", "Missing bearer token.") };
      const presented = await sha256(token);
      const entries = await entriesPromise;
      let match: KeyEntry | undefined;
      for (const entry of entries) {
        // Compare every entry so timing does not reveal which one matched.
        if (constantTimeEqual(presented, entry.digest)) match = entry;
      }
      if (!match) return { response: challenge(401, "invalid_token", "Invalid API key.") };
      return {
        authInfo: { token, clientId: match.label, scopes: [...match.scopes], expiresAt: farFuture() },
      };
    },
    protectedResourceMetadata: () => undefined,
  };
}

// ---------------------------------------------------------------- OAuth

function createOAuthGate(config: ResolvedKitConfig): Gate {
  const issuer = config.MCPNEXT_OAUTH_ISSUER!;
  let jwks: ReturnType<typeof createRemoteJWKSet> | undefined;

  async function keySet(): Promise<ReturnType<typeof createRemoteJWKSet>> {
    if (jwks) return jwks;
    const url = config.MCPNEXT_OAUTH_JWKS_URL ?? (await discoverJwksUri(issuer));
    jwks = createRemoteJWKSet(new URL(url));
    return jwks;
  }

  return {
    async check(request, resourceUrl) {
      const metadataUrl = protectedResourceMetadataUrl(resourceUrl).href;
      const token = bearerToken(request);
      if (!token) return { response: challenge(401, "invalid_token", "Missing bearer token.", metadataUrl) };
      const audience = config.MCPNEXT_OAUTH_AUDIENCE ?? resourceUrl.href;
      let payload: JWTPayload;
      try {
        ({ payload } = await jwtVerify(token, await keySet(), {
          issuer,
          audience: audienceVariants(audience),
        }));
      } catch {
        return {
          response: challenge(401, "invalid_token", "The access token is invalid or expired.", metadataUrl),
        };
      }
      if (typeof payload.exp !== "number") {
        return { response: challenge(401, "invalid_token", "The access token has no expiry.", metadataUrl) };
      }
      return {
        authInfo: {
          token,
          clientId: String(payload.client_id ?? payload.azp ?? payload.sub ?? "unknown"),
          scopes: scopesOf(payload),
          expiresAt: payload.exp,
          resource: resourceUrl,
          resourceMetadataUrl: metadataUrl,
        },
      };
    },
    protectedResourceMetadata(resourceUrl) {
      return {
        resource: resourceUrl.href,
        authorization_servers: [issuer],
        bearer_methods_supported: ["header"],
        scopes_supported: ["mcp:read", "mcp:write", "mcp:admin"],
      };
    },
  };
}

async function discoverJwksUri(issuer: string): Promise<string> {
  const base = issuer.replace(/\/$/, "");
  for (const path of ["/.well-known/oauth-authorization-server", "/.well-known/openid-configuration"]) {
    try {
      const res = await fetch(base + path, { signal: AbortSignal.timeout(10_000) });
      if (!res.ok) continue;
      const doc = (await res.json()) as { jwks_uri?: string };
      if (doc.jwks_uri) return doc.jwks_uri;
    } catch {
      // try the next well-known location
    }
  }
  throw new Error(`Could not discover jwks_uri for ${issuer}; set MCPNEXT_OAUTH_JWKS_URL.`);
}

function audienceVariants(audience: string): string[] {
  const trimmed = audience.replace(/\/$/, "");
  return [trimmed, `${trimmed}/`];
}

function scopesOf(payload: JWTPayload): string[] {
  const raw = payload.scope ?? payload.scp;
  if (typeof raw === "string") return raw.split(" ").filter(Boolean);
  if (Array.isArray(raw)) return raw.map(String);
  return [];
}

export function protectedResourceMetadataUrl(resourceUrl: URL): URL {
  const path = resourceUrl.pathname === "/" ? "" : resourceUrl.pathname;
  return new URL(`/.well-known/oauth-protected-resource${path}`, resourceUrl.origin);
}

// ---------------------------------------------------------------- shared

export function callerFrom(
  authInfo: AuthInfo | undefined,
  mode: ResolvedKitConfig["MCPNEXT_AUTH"],
): Caller | undefined {
  if (!authInfo) return undefined;
  return { id: authInfo.clientId, scopes: authInfo.scopes, via: mode === "oauth" ? "oauth" : "key" };
}

/**
 * Whether a caller may use a tool of the given kind on the given server.
 * Unauthenticated callers (stdio, or auth disabled) are governed only by read-only mode.
 */
export function callerMayUse(
  caller: Caller | undefined,
  kind: "read" | "write" | "destructive",
  server: string,
): boolean {
  if (!caller) return true;
  const s = new Set(caller.scopes);
  if (s.has("*")) return true;
  if (kind === "read") {
    return (
      s.size === 0 || ["read", "write", "admin", "mcp", "mcp:read", `${server}:read`].some((x) => s.has(x))
    );
  }
  if (kind === "write")
    return ["write", "admin", "mcp:write", "mcp:admin", `${server}:write`, `${server}:admin`].some((x) =>
      s.has(x),
    );
  return ["admin", "mcp:admin", `${server}:admin`].some((x) => s.has(x));
}

function bearerToken(request: Request): string | undefined {
  const header = request.headers.get("authorization");
  const match = header?.match(/^Bearer\s+(\S+)\s*$/i);
  return match?.[1];
}

function challenge(
  status: 401 | 403,
  error: string,
  description: string,
  resourceMetadata?: string,
): Response {
  const parts = [`error="${error}"`, `error_description="${description}"`];
  if (resourceMetadata) parts.push(`resource_metadata="${resourceMetadata}"`);
  return Response.json(
    { error, error_description: description },
    { status, headers: { "www-authenticate": `Bearer ${parts.join(", ")}` } },
  );
}

async function sha256(text: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

function hexToBytes(hex: string): Uint8Array {
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error("sha256: key digests must be 64 hex characters.");
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!;
  return diff === 0;
}

function farFuture(): number {
  return Math.floor(Date.now() / 1000) + 3600;
}
