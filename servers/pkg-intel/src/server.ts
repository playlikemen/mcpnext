import { defineServer, z } from "@mcpnext/kit";
import pkg from "../package.json" with { type: "json" };
import { skill } from "./skill.generated.js";
import { tools } from "./tools.js";

export default defineServer({
  name: "pkg-intel",
  title: "Package Intel",
  description: "Judge whether to depend on a package across npm, PyPI, crates.io, Go and Maven: versions, deprecation, license, vulnerabilities, maintenance and typosquat risk.",
  version: pkg.version,
  runtime: "edge",
  config: z.object({}),
  tools,
  skill,
});
