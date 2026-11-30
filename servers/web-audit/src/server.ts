import { defineServer, z } from "@mcpnext/kit";
import pkg from "../package.json" with { type: "json" };
import { skill } from "./skill.generated.js";
import { tools } from "./tools.js";

export default defineServer({
  name: "web-audit",
  title: "Web Audit",
  description: "Review a URL's security posture: response headers, Content-Security-Policy, cookies, HSTS, redirects, security.txt and robots.txt.",
  version: pkg.version,
  runtime: "edge",
  config: z.object({}),
  tools,
  skill,
});
