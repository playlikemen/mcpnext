#!/usr/bin/env node
// Scaffolds a new server package under servers/<name>.
// Usage: node scripts/new-server.mjs <name> "<Title>" "<one-sentence description>" [edge|local]
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const [name, title, description, runtime = "edge"] = process.argv.slice(2);
if (!name || !title || !description) {
  process.stderr.write('usage: node scripts/new-server.mjs <name> "<Title>" "<description>" [edge|local]\n');
  process.exit(2);
}
if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(name)) throw new Error("name must be lowercase kebab-case");
if (!["edge", "local"].includes(runtime)) throw new Error("runtime must be edge or local");

const root = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const dir = join(root, "servers", name);
if (existsSync(dir)) throw new Error(`servers/${name} already exists`);

const files = {
  "package.json": `${JSON.stringify(
    {
      name: `@mcpnext/${name}`,
      version: "0.1.0",
      description: `MCP server: ${description}`,
      mcpName: `io.github.playlikemen/${name}`,
      license: "MIT",
      type: "module",
      repository: { type: "git", url: "git+https://github.com/playlikemen/mcpnext.git", directory: `servers/${name}` },
      homepage: `https://github.com/playlikemen/mcpnext/tree/main/servers/${name}`,
      keywords: ["mcp", "mcp-server", name],
      engines: { node: ">=22" },
      bin: { [`mcpnext-${name}`]: "./dist/src/bin.js" },
      exports: { ".": { types: "./dist/src/server.d.ts", default: "./dist/src/server.js" }, "./package.json": "./package.json" },
      files: ["dist", "skills", "README.md", "server.json"],
      scripts: {
        build: "tsc -p tsconfig.build.json",
        typecheck: "tsc --noEmit",
        test: "vitest run",
        ...(runtime === "edge" ? { "dev:worker": "wrangler dev", "deploy:worker": "wrangler deploy" } : {}),
      },
      dependencies: { "@mcpnext/kit": "workspace:*" },
      publishConfig: { access: "public", provenance: true },
    },
    null,
    2,
  )}\n`,
  "tsconfig.json": `{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": { "rootDir": ".", "noEmit": true },
  "include": ["src", "test", "package.json"]
}
`,
  "tsconfig.build.json": `{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": { "rootDir": ".", "outDir": "dist" },
  "include": ["src", "package.json"]
}
`,
  "src/server.ts": `import { defineServer, z } from "@mcpnext/kit";
import pkg from "../package.json" with { type: "json" };
import { skill } from "./skill.generated.js";
import { tools } from "./tools.js";

export default defineServer({
  name: "${name}",
  title: "${title}",
  description: ${JSON.stringify(description)},
  version: pkg.version,
  runtime: "${runtime}",
  config: z.object({}),
  tools,
  skill,
});
`,
  "src/tools.ts": `import { toolsFor, z } from "@mcpnext/kit";

// biome-ignore lint/complexity/noBannedTypes: no server-specific config yet
type Config = {};
const tool = toolsFor<Config>();

export const exampleTool = tool({
  name: "replace_me",
  title: "Replace me",
  description: "Placeholder created by the generator. Replace it with real tools before publishing.",
  kind: "read",
  input: z.object({ text: z.string().describe("Any text") }),
  output: z.object({ text: z.string() }),
  handler: ({ text }) => ({ text }),
});

export const tools = [exampleTool];
`,
  "src/bin.ts": `#!/usr/bin/env node
import { runCli } from "@mcpnext/kit/node";
import server from "./server.js";

await runCli(server);
`,
  ...(runtime === "edge"
    ? {
        "src/worker.ts": `import { toWorker } from "@mcpnext/kit/workers";
import server from "./server.js";

export default toWorker(server);
`,
        "wrangler.jsonc": `{
  "$schema": "../../node_modules/wrangler/config-schema.json",
  "name": "mcpnext-${name}",
  "main": "src/worker.ts",
  "compatibility_date": "2026-11-01",
  "compatibility_flags": ["nodejs_compat"],
  "observability": { "enabled": true },
  "vars": {
    "MCPNEXT_AUTH": "none",
    "MCPNEXT_READ_ONLY": "true"
  }
}
`,
      }
    : {}),
  [`skills/mcpnext-${name}/SKILL.md`]: `---
name: mcpnext-${name}
description: ${description} Use with the mcpnext ${name} MCP server.
license: MIT
compatibility: Requires the mcpnext ${name} MCP server (npx @mcpnext/${name}) to be connected.
metadata:
  server: ${name}
---

# ${title}

Replace this with guidance on which tool to call first, how to chain tools, and what to tell the user.
`,
  "test/tools.test.ts": `import { checkServerContract, connect, type TestConnection } from "@mcpnext/kit/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import server from "../src/server.js";

let conn: TestConnection;
beforeAll(async () => {
  conn = await connect(server);
});
afterAll(async () => conn.close());

describe("${name}", () => {
  it("passes the contract checks", () => {
    expect(checkServerContract(server)).toEqual([]);
  });
});
`,
};

for (const [path, content] of Object.entries(files)) {
  const full = join(dir, path);
  await mkdir(join(full, ".."), { recursive: true });
  await writeFile(full, content);
}
process.stdout.write(`created servers/${name}\n`);
