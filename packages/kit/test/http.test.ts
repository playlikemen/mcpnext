import { afterEach, describe, expect, it } from "vitest";
import { createHttpApp as createApp, type HttpOptions } from "../src/http.js";
import { silentLogger } from "../src/log.js";
import { checkServerContract, connect, resultText, type TestConnection } from "../src/testing.js";
import { fixture } from "./fixture-server.js";

/** Adds the Host header that real HTTP requests always carry. */
function createHttpApp(options: HttpOptions) {
  const app = createApp(options);
  return {
    ...app,
    fetch: (r: Request) => {
      const headers = new Headers(r.headers);
      if (!headers.has("host")) headers.set("host", new URL(r.url).host);
      return app.fetch(new Request(r, { headers }));
    },
  };
}

let conn: TestConnection | undefined;
afterEach(async () => {
  await conn?.close();
  conn = undefined;
});

const initBody = JSON.stringify({
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } },
});
const mcpHeaders = { "content-type": "application/json", accept: "application/json, text/event-stream" };

describe("tools over HTTP", () => {
  it("lists tools with derived annotations in definition order", async () => {
    conn = await connect(fixture);
    const { tools } = await conn.client.listTools();
    expect(tools.map((t) => t.name)).toEqual(["echo_text", "save_note", "delete_note", "read_secret_length"]);
    const echo = tools[0]!;
    expect(echo.annotations).toMatchObject({
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
    });
    expect(echo.outputSchema).toBeDefined();
    const del = tools.find((t) => t.name === "delete_note")!;
    expect(del.annotations?.destructiveHint).toBe(true);
    expect(Object.keys((del.inputSchema as { properties: object }).properties)).toContain("confirm");
  });

  it("returns structured content and the custom text rendering", async () => {
    conn = await connect(fixture);
    const result = await conn.call("echo_text", { text: "hello", upper: true });
    expect(result.structuredContent).toEqual({ text: "HELLO" });
    expect(resultText(result)).toBe("HELLO");
  });

  it("turns ToolErrors into readable tool errors with a hint", async () => {
    conn = await connect(fixture);
    const result = await conn.call("echo_text", { text: "bad" });
    expect(result.isError).toBe(true);
    expect(resultText(result)).toContain("The text was bad.");
    expect(resultText(result)).toContain("What to do: Send different text.");
  });

  it("hides internal error details from the client", async () => {
    conn = await connect(fixture);
    const result = await conn.call("echo_text", { text: "crash" });
    expect(result.isError).toBe(true);
    expect(resultText(result)).not.toContain("abc123");
    expect(resultText(result)).not.toContain("secret internal");
  });

  it("requires confirm: true for destructive tools", async () => {
    conn = await connect(fixture);
    await conn.callOk("save_note", { key: "a", value: "1" });
    const refused = await conn.call("delete_note", { key: "a" });
    expect(refused.isError).toBe(true);
    expect(resultText(refused)).toContain("confirmation");
    expect(await conn.callOk("delete_note", { key: "a", confirm: true })).toEqual({ deleted: true });
  });

  it("hides write and destructive tools in read-only mode", async () => {
    conn = await connect(fixture, { env: { MCPNEXT_READ_ONLY: "true" } });
    const { tools } = await conn.client.listTools();
    expect(tools.map((t) => t.name)).toEqual(["echo_text", "read_secret_length"]);
  });

  it("explains a missing credential, and accepts one from env or header", async () => {
    conn = await connect(fixture);
    const missing = await conn.call("read_secret_length");
    expect(resultText(missing)).toContain("FIXTURE_TOKEN");
    expect(resultText(missing)).toContain("X-Fixture-Token");
    await conn.close();

    conn = await connect(fixture, { env: { FIXTURE_TOKEN: "12345" } });
    expect(await conn.callOk("read_secret_length")).toEqual({ length: 5 });
    await conn.close();

    conn = await connect(fixture, { headers: { "X-Fixture-Token": "abc" } });
    expect(await conn.callOk("read_secret_length")).toEqual({ length: 3 });
  });

  it("ignores header credentials when MCPNEXT_UPSTREAM=env", async () => {
    conn = await connect(fixture, {
      env: { MCPNEXT_UPSTREAM: "env" },
      headers: { "X-Fixture-Token": "abc" },
    });
    expect((await conn.call("read_secret_length")).isError).toBe(true);
  });
});

describe("HTTP app routing", () => {
  const app = (env: Record<string, string> = {}) =>
    createHttpApp({
      servers: [fixture],
      env: { MCPNEXT_PUBLIC_URL: "https://mcp.example.com", ...env },
      logger: silentLogger,
    });

  it("serves health and an index", async () => {
    const a = app();
    const health = await a.fetch(new Request("https://mcp.example.com/healthz"));
    expect(await health.json()).toMatchObject({ status: "ok", servers: [{ name: "fixture", path: "/mcp" }] });
    const index = (await (await a.fetch(new Request("https://mcp.example.com/"))).json()) as {
      servers: unknown[];
    };
    expect(index.servers).toHaveLength(1);
  });

  it("returns 404 for unknown paths", async () => {
    const res = await app().fetch(new Request("https://mcp.example.com/nope"));
    expect(res.status).toBe(404);
  });

  it("mounts several servers under /<name>/mcp", () => {
    const hub = createHttpApp({
      servers: [fixture, { ...fixture, name: "fixture-two" }],
      env: {},
      logger: silentLogger,
    });
    expect(hub.mounts.map((m) => m.path)).toEqual(["/fixture/mcp", "/fixture-two/mcp"]);
  });

  it("rejects requests without a key when MCPNEXT_AUTH=key", async () => {
    const a = app({ MCPNEXT_AUTH: "key", MCPNEXT_API_KEYS: "good-key" });
    const res = await a.fetch(
      new Request("https://mcp.example.com/mcp", { method: "POST", headers: mcpHeaders, body: initBody }),
    );
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toMatch(/^Bearer /);
  });

  it("rejects a wrong key and accepts the right one", async () => {
    const a = app({ MCPNEXT_AUTH: "key", MCPNEXT_API_KEYS: "good-key" });
    const bad = await a.fetch(
      new Request("https://mcp.example.com/mcp", {
        method: "POST",
        headers: { ...mcpHeaders, authorization: "Bearer wrong" },
        body: initBody,
      }),
    );
    expect(bad.status).toBe(401);
    const good = await a.fetch(
      new Request("https://mcp.example.com/mcp", {
        method: "POST",
        headers: { ...mcpHeaders, authorization: "Bearer good-key" },
        body: initBody,
      }),
    );
    expect(good.status).toBe(200);
  });

  it("limits requests per minute", async () => {
    const a = app({ MCPNEXT_RATE_LIMIT_PER_MINUTE: "1" });
    const send = () =>
      a.fetch(
        new Request("https://mcp.example.com/mcp", { method: "POST", headers: mcpHeaders, body: initBody }),
      );
    expect((await send()).status).toBe(200);
    const limited = await send();
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBeTruthy();
  });

  it("blocks foreign Host headers on a loopback deployment", async () => {
    const local = createHttpApp({
      servers: [fixture],
      env: { MCPNEXT_PUBLIC_URL: "http://127.0.0.1:8080" },
      logger: silentLogger,
    });
    const res = await local.fetch(
      new Request("http://evil.example/mcp", { method: "POST", headers: mcpHeaders, body: initBody }),
    );
    expect(res.status).toBe(403);
  });

  it("answers CORS preflight with credential headers allowed", async () => {
    const res = await app().fetch(
      new Request("https://mcp.example.com/mcp", { method: "OPTIONS", headers: { origin: "https://x.dev" } }),
    );
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-headers")).toContain("x-fixture-token");
    expect(res.headers.get("access-control-allow-origin")).toBe("https://x.dev");
  });

  it("serves protected resource metadata in oauth mode", async () => {
    const a = app({ MCPNEXT_AUTH: "oauth", MCPNEXT_OAUTH_ISSUER: "https://auth.example.com" });
    const res = await a.fetch(
      new Request("https://mcp.example.com/.well-known/oauth-protected-resource/mcp"),
    );
    expect(await res.json()).toMatchObject({
      resource: "https://mcp.example.com/mcp",
      authorization_servers: ["https://auth.example.com"],
    });
    const challenge = await a.fetch(
      new Request("https://mcp.example.com/mcp", { method: "POST", headers: mcpHeaders, body: initBody }),
    );
    expect(challenge.status).toBe(401);
    expect(challenge.headers.get("www-authenticate")).toContain(
      'resource_metadata="https://mcp.example.com/.well-known/oauth-protected-resource/mcp"',
    );
  });
});

describe("contract", () => {
  it("the fixture server passes the contract checks", () => {
    expect(checkServerContract(fixture)).toEqual([]);
  });

  it("flags a skill that names a tool the server lacks", () => {
    const broken = {
      ...fixture,
      skill: {
        name: "mcpnext-fixture",
        files: { "SKILL.md": fixture.skill!.files["SKILL.md"]!.replace("echo_text", "make_coffee") },
      },
    };
    expect(checkServerContract(broken)).toContain(
      "skill: mentions `make_coffee`, which is not a tool of this server",
    );
  });
});
