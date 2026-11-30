import { defineServer, z } from "@mcpnext/kit";
import pkg from "../package.json" with { type: "json" };
import { skill } from "./skill.generated.js";
import { tools } from "./tools.js";

export default defineServer({
  name: "telegram-bot",
  title: "Telegram Bot",
  description: "Operate a Telegram bot through the official Bot API: send messages and media, reply, react, manage chats and read incoming updates.",
  version: pkg.version,
  runtime: "edge",
  config: z.object({}),
  tools,
  skill,
});
