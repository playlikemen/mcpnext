import { defineServer, z } from "@mcpnext/kit";
import pkg from "../package.json" with { type: "json" };
import { skill } from "./skill.generated.js";
import { tools } from "./tools.js";

export default defineServer({
  name: "bluesky",
  title: "Bluesky",
  description: "Read and post on Bluesky through the AT Protocol: timelines, search, threads, posts with images, replies, custom feeds and profiles.",
  version: pkg.version,
  runtime: "edge",
  config: z.object({}),
  tools,
  skill,
});
