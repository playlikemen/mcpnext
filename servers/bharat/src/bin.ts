#!/usr/bin/env node
import { runCli } from "@mcpnext/kit/node";
import server from "./server.js";

await runCli(server);
