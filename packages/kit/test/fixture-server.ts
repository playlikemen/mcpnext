import { defineServer, defineTool, InputError, z } from "../src/index.js";

const echo = defineTool({
  name: "echo_text",
  title: "Echo text",
  description: "Returns the text it was given, upper-cased when asked. Used to test the kit end to end.",
  kind: "read",
  input: z.object({
    text: z.string().describe("Text to echo"),
    upper: z.boolean().default(false).describe("Upper-case the result"),
  }),
  output: z.object({ text: z.string() }),
  handler: ({ text, upper }) => {
    if (text === "bad") throw new InputError("The text was bad.", "Send different text.");
    if (text === "crash") throw new Error("secret internal detail token=abc123");
    return { text: upper ? text.toUpperCase() : text };
  },
  render: (o) => o.text,
});

const note = defineTool({
  name: "save_note",
  title: "Save note",
  description: "Stores a note under a key in the server's store and returns the stored key.",
  kind: "write",
  input: z.object({ key: z.string().describe("Key"), value: z.string().describe("Value") }),
  output: z.object({ key: z.string() }),
  handler: async ({ key, value }, ctx) => {
    await ctx.store.put(key, value);
    return { key };
  },
});

const wipe = defineTool({
  name: "delete_note",
  title: "Delete note",
  description: "Deletes a stored note permanently and reports whether anything was deleted.",
  kind: "destructive",
  input: z.object({ key: z.string().describe("Key to delete") }),
  output: z.object({ deleted: z.boolean() }),
  handler: async ({ key }, ctx) => {
    const had = (await ctx.store.get(key)) !== null;
    await ctx.store.delete(key);
    return { deleted: had };
  },
});

const secret = defineTool({
  name: "read_secret_length",
  title: "Read secret length",
  description: "Returns the length of the configured FIXTURE_TOKEN credential, to test credential lookup.",
  kind: "read",
  input: z.object({}),
  output: z.object({ length: z.number() }),
  handler: (_input, ctx) => ({ length: ctx.credential("FIXTURE_TOKEN").length }),
});

export const fixture = defineServer({
  name: "fixture",
  title: "Fixture",
  description: "A test server that exercises every kit feature.",
  version: "1.0.0",
  runtime: "edge",
  config: z.object({ GREETING: z.string().default("hi") }),
  credentials: [
    { name: "FIXTURE_TOKEN", header: "X-Fixture-Token", description: "Test token", required: false },
  ],
  tools: [echo, note, wipe, secret],
  skill: {
    name: "mcpnext-fixture",
    files: {
      "SKILL.md":
        "---\nname: mcpnext-fixture\ndescription: Test skill for the fixture server. Use when testing.\n---\n\nCall `echo_text` first.\n",
    },
  },
});
