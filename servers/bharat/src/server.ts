import { defineServer, z } from "@mcpnext/kit";
import pkg from "../package.json" with { type: "json" };
import { skill } from "./skill.generated.js";
import { tools } from "./tools.js";

export default defineServer({
  name: "bharat",
  title: "Bharat",
  description: "Indian public reference data and validators: bank branches by IFSC, PIN codes, GSTIN and PAN checks, UPI ID format and public holidays.",
  version: pkg.version,
  runtime: "edge",
  config: z.object({}),
  tools,
  skill,
});
