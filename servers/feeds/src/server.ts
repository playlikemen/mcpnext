import { defineServer, z } from "@mcpnext/kit";
import pkg from "../package.json" with { type: "json" };
import { skill } from "./skill.generated.js";
import { tools } from "./tools.js";

export default defineServer({
  name: "feeds",
  title: "Feeds",
  description: "Discover, read and filter RSS, Atom and JSON Feed sources from any website, and import or export OPML subscription lists.",
  version: pkg.version,
  runtime: "edge",
  config: z.object({}),
  tools,
  skill,
});
