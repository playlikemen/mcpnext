import { defineServer, z } from "@mcpnext/kit";
import pkg from "../package.json" with { type: "json" };
import { skill } from "./skill.generated.js";
import { tools } from "./tools.js";

export default defineServer({
  name: "mcp-doctor",
  title: "MCP Doctor",
  description: "Search the official MCP Registry, lint server.json files, probe remote MCP servers for protocol and auth problems, and review tool definitions and SKILL.md files.",
  version: pkg.version,
  runtime: "edge",
  config: z.object({}),
  tools,
  skill,
});
