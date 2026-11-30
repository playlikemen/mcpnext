#!/usr/bin/env node
// Starts a server's Worker in local workerd and checks it answers MCP in both
// protocol eras. Usage: node scripts/smoke-worker.mjs servers/<name>
import { join } from "node:path";
import { unstable_startWorker } from "wrangler";

const dir = process.argv[2];
if (!dir) {
  process.stderr.write("usage: node scripts/smoke-worker.mjs servers/<name>\n");
  process.exit(2);
}
const META = {
  "io.modelcontextprotocol/protocolVersion": "2026-07-28",
  "io.modelcontextprotocol/clientCapabilities": {},
};
const base = { "content-type": "application/json", accept: "application/json, text/event-stream" };
const parse = async (res) => {
  const text = await res.text();
  const json = text.startsWith("event:") ? text.split("\ndata: ")[1] : text;
  return JSON.parse(json);
};

const worker = await unstable_startWorker({
  config: join(dir, "wrangler.jsonc"),
  dev: { server: { port: 0 }, inspector: false },
});
let failed = false;
try {
  await worker.ready;
  const legacy = await worker.fetch("http://localhost/mcp", {
    method: "POST",
    headers: base,
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "smoke", version: "1" },
      },
    }),
  });
  const init = await parse(legacy);
  process.stdout.write(`legacy initialize: ${legacy.status} ${init.result?.serverInfo?.name}\n`);
  const modern = await worker.fetch("http://localhost/mcp", {
    method: "POST",
    headers: { ...base, "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/list" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: { _meta: META } }),
  });
  const list = await parse(modern);
  const tools = list.result?.tools?.map((t) => t.name) ?? [];
  process.stdout.write(`modern tools/list: ${modern.status} [${tools.join(", ")}]\n`);
  failed = legacy.status !== 200 || modern.status !== 200 || tools.length === 0;
} catch (error) {
  process.stderr.write(`${error?.stack ?? error}\n`);
  failed = true;
} finally {
  await worker.dispose();
}
process.exit(failed ? 1 : 0);
