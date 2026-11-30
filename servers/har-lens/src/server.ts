import { defineServer, z } from "@mcpnext/kit";
import pkg from "../package.json" with { type: "json" };
import { skill } from "./skill.generated.js";
import { tools } from "./tools.js";

export default defineServer({
  name: "har-lens",
  title: "HAR Lens",
  description: "Analyze HTTP Archive (HAR) files: slow and failed requests, waterfall summary, third-party weight, caching and security findings, with secrets redacted.",
  version: pkg.version,
  runtime: "edge",
  config: z.object({}),
  tools,
  skill,
});
