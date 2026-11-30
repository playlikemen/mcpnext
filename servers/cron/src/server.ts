import { defineServer, z } from "@mcpnext/kit";
import pkg from "../package.json" with { type: "json" };
import { skill } from "./skill.generated.js";
import { convertCron, explainCron, findOverlaps, nextRunsTool } from "./tools.js";

export default defineServer({
  name: "cron",
  title: "Cron",
  description:
    "Explain, validate, convert and schedule cron expressions across unix, Quartz, AWS EventBridge, GitHub Actions and Kubernetes, with time zones and daylight saving.",
  version: pkg.version,
  runtime: "edge",
  config: z.object({
    DEFAULT_TIMEZONE: z.string().default("UTC").describe("Time zone used when a call does not name one"),
  }),
  tools: [explainCron, nextRunsTool, convertCron, findOverlaps],
  skill,
  instructions:
    "Use these tools instead of reasoning about cron timing yourself. Pass the dialect when you know the target system, and the user's time zone for next_runs.",
});
