import { defineServer, z } from "@mcpnext/kit";
import pkg from "../package.json" with { type: "json" };
import { skill } from "./skill.generated.js";
import { tools } from "./tools.js";

export default defineServer({
  name: "unicode",
  title: "Unicode",
  description: "Inspect text at the Unicode level: code points, normalization, graphemes, confusable and mixed-script strings, and invisible or bidirectional control characters.",
  version: pkg.version,
  runtime: "edge",
  config: z.object({}),
  tools,
  skill,
});
