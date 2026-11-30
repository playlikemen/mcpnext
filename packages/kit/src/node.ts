import { lookup } from "node:dns/promises";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname } from "node:path";
import { parseArgs } from "node:util";
import { toNodeHandler } from "@modelcontextprotocol/node";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { buildMcpServer } from "./build.js";
import { type Env, parseKitConfig, parseServerConfig } from "./config.js";
import type { ServerDefinition } from "./define.js";
import { createHttpApp, type HttpApp } from "./http.js";
import { createLogger } from "./log.js";
import { createSafeFetch, type HostResolver } from "./safe-fetch.js";
import { MemoryStore, namespacedStore, type Store } from "./store.js";

const USER_AGENT = "mcpnext (+https://github.com/playlikemen/mcpnext)";

/** DNS resolver used by safe fetch to block hostnames that point at private addresses. */
export const nodeResolver: HostResolver = async (hostname) =>
  (await lookup(hostname, { all: true, verbatim: true })).map((a) => a.address);

/** Runs one server over stdio. */
export async function runStdio(def: ServerDefinition, env: Env = process.env): Promise<void> {
  const kit = parseKitConfig(env, "stdio");
  const log = createLogger(kit.MCPNEXT_LOG_LEVEL);
  const config = parseServerConfig(def.name, def.config, env);
  const store = namespacedStore(await defaultNodeStore(env), def.name);
  const server = buildMcpServer(def, {
    kit,
    config,
    caller: undefined,
    transport: "stdio",
    store,
    log,
    env,
    headerCredentials: {},
    makeFetch: (signal) =>
      createSafeFetch({
        userAgent: USER_AGENT,
        allowPrivateNetwork: kit.allowPrivateNetwork,
        resolve: nodeResolver,
        signal,
      }),
  });
  await server.connect(new StdioServerTransport());
  log.info("serving over stdio", { server: def.name, version: def.version });
}

export interface ServeHttpOptions {
  readonly servers: readonly ServerDefinition[];
  readonly port?: number;
  readonly host?: string;
  readonly env?: Env;
  readonly hub?: boolean;
}

/** Serves one or more servers over Streamable HTTP with Node's http module. */
export async function serveHttp(
  options: ServeHttpOptions,
): Promise<{ app: HttpApp; url: string; close(): Promise<void> }> {
  const env = options.env ?? process.env;
  const host = options.host ?? "127.0.0.1";
  const port = options.port ?? 8080;
  const publicUrl = env.MCPNEXT_PUBLIC_URL ?? `http://${host === "0.0.0.0" ? "localhost" : host}:${port}`;
  const app = createHttpApp({
    servers: options.servers,
    env: { ...env, MCPNEXT_PUBLIC_URL: publicUrl },
    resolve: nodeResolver,
    store: await defaultNodeStore(env),
    hub: options.hub,
    userAgent: USER_AGENT,
  });
  const nodeHandler = toNodeHandler({ fetch: (request) => app.fetch(request) });
  const server = createServer((req, res) => void nodeHandler(req, res));
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => resolve());
  });
  const log = createLogger(parseKitConfig(env, "http").MCPNEXT_LOG_LEVEL);
  log.info("serving over http", { url: publicUrl, mounts: app.mounts.map((m) => m.path) });
  return {
    app,
    url: publicUrl,
    async close() {
      await app.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

/**
 * The `bin` entry of every server package:
 *   npx @mcpnext/<name>               stdio (default)
 *   npx @mcpnext/<name> --http        Streamable HTTP on 127.0.0.1:8080
 *   npx @mcpnext/<name> --list-tools  print the tool list and exit
 */
export async function runCli(def: ServerDefinition, argv: string[] = process.argv.slice(2)): Promise<void> {
  const { values } = parseArgs({
    args: argv,
    options: {
      http: { type: "boolean", default: false },
      port: { type: "string" },
      host: { type: "string" },
      "list-tools": { type: "boolean", default: false },
      version: { type: "boolean", short: "v", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
    strict: true,
  });
  const out = (text: string): void => {
    process.stdout.write(`${text}\n`);
  };
  if (values.help) return out(helpText(def));
  if (values.version) return out(def.version);
  if (values["list-tools"]) {
    for (const t of def.tools) out(`${t.name.padEnd(28)} ${t.kind.padEnd(12)} ${t.title}`);
    return;
  }
  try {
    if (values.http) {
      await serveHttp({
        servers: [def],
        port: values.port ? Number(values.port) : Number(process.env.PORT ?? 8080),
        host: values.host ?? process.env.HOST ?? "127.0.0.1",
      });
    } else {
      await runStdio(def);
    }
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  }
}

function helpText(def: ServerDefinition): string {
  const creds = (def.credentials ?? []).map(
    (c) => `  ${c.name}${c.required === false ? " (optional)" : ""}: ${c.description}`,
  );
  return [
    `${def.title} — ${def.description}`,
    "",
    `Usage: npx @mcpnext/${def.name} [--http] [--port 8080] [--host 127.0.0.1] [--list-tools]`,
    "",
    "Without flags the server speaks MCP over stdio.",
    ...(creds.length ? ["", "Credentials:", ...creds] : []),
    "",
    "Docs: https://github.com/playlikemen/mcpnext",
  ].join("\n");
}

/** File-backed store when MCPNEXT_STORE_FILE is set, otherwise in memory. */
export async function defaultNodeStore(env: Env): Promise<Store> {
  const file = env.MCPNEXT_STORE_FILE;
  return file ? FileStore.open(file) : new MemoryStore();
}

/** JSON-file store for single-node deployments. Writes are atomic (write then rename). */
export class FileStore implements Store {
  readonly #path: string;
  #data: Record<string, { v: string; e?: number }>;
  #writing: Promise<void> = Promise.resolve();

  private constructor(path: string, data: Record<string, { v: string; e?: number }>) {
    this.#path = path;
    this.#data = data;
  }

  static async open(path: string): Promise<FileStore> {
    try {
      return new FileStore(path, JSON.parse(await readFile(path, "utf8")));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return new FileStore(path, {});
      throw new Error(`Could not read store file ${path}: ${(error as Error).message}`);
    }
  }

  async get(key: string): Promise<string | null> {
    const entry = this.#data[key];
    if (!entry) return null;
    if (entry.e !== undefined && entry.e <= Date.now()) {
      await this.delete(key);
      return null;
    }
    return entry.v;
  }

  async put(key: string, value: string, options: { ttlSeconds?: number } = {}): Promise<void> {
    const e = options.ttlSeconds === undefined ? undefined : Date.now() + options.ttlSeconds * 1000;
    this.#data = { ...this.#data, [key]: e === undefined ? { v: value } : { v: value, e } };
    await this.#flush();
  }

  async delete(key: string): Promise<void> {
    if (!(key in this.#data)) return;
    const { [key]: _removed, ...rest } = this.#data;
    this.#data = rest;
    await this.#flush();
  }

  #flush(): Promise<void> {
    const snapshot = JSON.stringify(this.#data);
    this.#writing = this.#writing.then(async () => {
      await mkdir(dirname(this.#path), { recursive: true });
      const tmp = `${this.#path}.tmp`;
      await writeFile(tmp, snapshot, { mode: 0o600 });
      await rename(tmp, this.#path);
    });
    return this.#writing;
  }
}
