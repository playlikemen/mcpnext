import { defineServer, z } from "@mcpnext/kit";
import pkg from "../package.json" with { type: "json" };
import { skill } from "./skill.generated.js";
import { tools } from "./tools.js";

export default defineServer({
  name: "fediverse",
  title: "Fediverse",
  description: "Read and post on Mastodon and other servers that implement the Mastodon client API: timelines, search, posts, replies, polls, scheduling and notifications.",
  version: pkg.version,
  runtime: "edge",
  config: z.object({}),
  tools,
  skill,
});
