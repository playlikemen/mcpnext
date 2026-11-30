import { defineServer, z } from "@mcpnext/kit";
import pkg from "../package.json" with { type: "json" };
import { skill } from "./skill.generated.js";
import { tools } from "./tools.js";

export default defineServer({
  name: "devto",
  title: "DEV",
  description: "Read, search and publish articles on DEV and other Forem communities, and see article analytics.",
  version: pkg.version,
  runtime: "edge",
  config: z.object({}),
  tools,
  skill,
});
