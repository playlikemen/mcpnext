import type { SafeFetch, SafeFetchInit } from "./define.js";
import { InputError, UpstreamError } from "./errors.js";

export const DEFAULT_TIMEOUT_MS = 15_000;
export const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const ALLOWED_PORTS = new Set(["", "80", "443", "8080", "8443"]);

/** Resolves a hostname to IP addresses. Supplied by the Node runtime; absent on Workers. */
export type HostResolver = (hostname: string) => Promise<string[]>;

export interface SafeFetchOptions {
  readonly userAgent: string;
  readonly allowPrivateNetwork: boolean;
  readonly resolve?: HostResolver;
  readonly fetchImpl?: typeof fetch;
  readonly signal?: AbortSignal;
}

/**
 * Builds the only fetch servers are allowed to use. It refuses private, loopback,
 * link-local and metadata addresses on every redirect hop, enforces a timeout,
 * and never forwards credentials across origins.
 */
export function createSafeFetch(options: SafeFetchOptions): SafeFetch {
  const fetchImpl = options.fetchImpl ?? fetch;

  return async function safeFetch(input: string | URL, init: SafeFetchInit = {}): Promise<Response> {
    const { timeoutMs = DEFAULT_TIMEOUT_MS, maxBytes: _maxBytes, ...rest } = init;
    const allowPrivateHere = options.allowPrivateNetwork;
    const timeout = AbortSignal.timeout(timeoutMs);
    const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
    const headers = new Headers(rest.headers);
    if (!headers.has("user-agent")) headers.set("user-agent", options.userAgent);

    let url = parseUrl(input);
    const origin = url.origin;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      await assertAllowedUrl(url, allowPrivateHere, options.resolve);
      const hopHeaders = new Headers(headers);
      if (url.origin !== origin) {
        hopHeaders.delete("authorization");
        hopHeaders.delete("cookie");
      }
      const response = await fetchImpl(url, { ...rest, headers: hopHeaders, signal, redirect: "manual" });
      const location = response.headers.get("location");
      if (response.status >= 300 && response.status < 400 && location) {
        url = new URL(location, url);
        continue;
      }
      return response;
    }
    throw new UpstreamError(`Too many redirects (more than ${MAX_REDIRECTS}).`);
  };
}

function parseUrl(input: string | URL): URL {
  try {
    return input instanceof URL ? input : new URL(input);
  } catch {
    throw new InputError(`"${String(input)}" is not a valid URL.`, "Pass an absolute http or https URL.");
  }
}

export async function assertAllowedUrl(
  url: URL,
  allowPrivate: boolean,
  resolve?: HostResolver,
): Promise<void> {
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new InputError(`Only http and https URLs are allowed, not ${url.protocol}`);
  }
  if (url.username || url.password) {
    throw new InputError("URLs with embedded credentials are not allowed.");
  }
  if (allowPrivate) return;
  if (!ALLOWED_PORTS.has(url.port)) {
    throw new InputError(
      `Port ${url.port} is not allowed.`,
      "Use a standard web port (80, 443, 8080, 8443).",
    );
  }
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (isBlockedHostname(host) || isPrivateAddress(host)) {
    throw new InputError(`The address ${host} is private or internal and cannot be fetched.`);
  }
  if (resolve && !isIpLiteral(host)) {
    let addresses: string[];
    try {
      addresses = await resolve(host);
    } catch {
      throw new UpstreamError(`Could not resolve ${host}.`, { hint: "Check the domain name is correct." });
    }
    const blocked = addresses.find(isPrivateAddress);
    if (blocked) {
      throw new InputError(`${host} resolves to a private address (${blocked}) and cannot be fetched.`);
    }
  }
}

function isBlockedHostname(host: string): boolean {
  return (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".home.arpa") ||
    host === "metadata.google.internal" ||
    (!host.includes(".") && !isIpLiteral(host))
  );
}

export function isIpLiteral(host: string): boolean {
  return parseIPv4(host) !== undefined || host.includes(":");
}

function parseIPv4(host: string): number[] | undefined {
  const parts = host.split(".");
  if (parts.length !== 4) return undefined;
  const nums = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : Number.NaN));
  return nums.every((n) => n >= 0 && n <= 255) ? nums : undefined;
}

/** True for loopback, private, link-local, CGNAT, multicast, reserved and metadata addresses. */
export function isPrivateAddress(address: string): boolean {
  const host = address.replace(/^\[|\]$/g, "").toLowerCase();
  const v4 = parseIPv4(host);
  if (v4) return isPrivateV4(v4);
  if (!host.includes(":")) return false;

  const mapped = host.match(/^(?:0*:)*:?ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped?.[1]) {
    const inner = parseIPv4(mapped[1]);
    return inner ? isPrivateV4(inner) : true;
  }
  if (host === "::" || host === "::1") return true;
  const first = Number.parseInt(host.split(":")[0] || "0", 16);
  return (
    (first & 0xfe00) === 0xfc00 || // fc00::/7 unique local
    (first & 0xffc0) === 0xfe80 || // fe80::/10 link local
    (first & 0xff00) === 0xff00 || // ff00::/8 multicast
    host.startsWith("64:ff9b:") || // NAT64
    host.startsWith("2001:db8:") // documentation
  );
}

function isPrivateV4([a, b]: number[]): boolean {
  if (a === undefined || b === undefined) return true;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

/** Reads a response body as text, refusing bodies larger than `maxBytes`. */
export async function readText(response: Response, maxBytes = DEFAULT_MAX_BYTES): Promise<string> {
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new UpstreamError(`Response is too large (${declared} bytes; limit ${maxBytes}).`);
  }
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new UpstreamError(`Response is too large (over ${maxBytes} bytes).`);
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(merged);
}

/** Fetches JSON from an upstream API with consistent error messages. */
export async function fetchJson<T = unknown>(
  fetcher: SafeFetch,
  url: string | URL,
  init: SafeFetchInit & { service?: string } = {},
): Promise<T> {
  const { service = new URL(url).hostname, ...rest } = init;
  const headers = new Headers(rest.headers);
  if (!headers.has("accept")) headers.set("accept", "application/json");
  const response = await fetcher(url, { ...rest, headers });
  const body = await readText(response, rest.maxBytes);
  if (!response.ok) {
    throw new UpstreamError(`${service} returned HTTP ${response.status}${summarize(body)}`, {
      status: response.status,
      hint:
        response.status === 429 ? "The upstream service is rate limiting. Wait and retry later." : undefined,
    });
  }
  try {
    return JSON.parse(body) as T;
  } catch {
    throw new UpstreamError(`${service} returned a response that is not valid JSON.`);
  }
}

function summarize(body: string): string {
  const trimmed = body.replace(/\s+/g, " ").trim().slice(0, 200);
  return trimmed ? `: ${trimmed}` : ".";
}
