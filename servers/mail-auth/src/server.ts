import { defineServer, z } from "@mcpnext/kit";
import pkg from "../package.json" with { type: "json" };
import { skill } from "./skill.generated.js";
import { tools } from "./tools.js";

export default defineServer({
  name: "mail-auth",
  title: "Mail Auth",
  description: "Audit a domain's email authentication (SPF, DKIM, DMARC, BIMI, MTA-STS, TLS-RPT) and explain how to fix what fails.",
  version: pkg.version,
  runtime: "edge",
  config: z.object({}),
  tools,
  skill,
});
