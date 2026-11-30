import { defineServer, z } from "@mcpnext/kit";
import pkg from "../package.json" with { type: "json" };
import { skill } from "./skill.generated.js";
import { tools } from "./tools.js";

export default defineServer({
  name: "sky",
  title: "Sky",
  description: "Sun and moon rise and set, twilight, moon phases, planet positions, eclipses, satellite passes and space weather for any place and time.",
  version: pkg.version,
  runtime: "edge",
  config: z.object({}),
  tools,
  skill,
});
