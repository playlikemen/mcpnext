import { toolsFor, z } from "@mcpnext/kit";

// biome-ignore lint/complexity/noBannedTypes: no server-specific config yet
type Config = {};
const tool = toolsFor<Config>();

export const exampleTool = tool({
  name: "replace_me",
  title: "Replace me",
  description: "Placeholder created by the generator. Replace it with real tools before publishing.",
  kind: "read",
  input: z.object({ text: z.string().describe("Any text") }),
  output: z.object({ text: z.string() }),
  handler: ({ text }) => ({ text }),
});

export const tools = [exampleTool];
