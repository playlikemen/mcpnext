import { toWorker } from "@mcpnext/kit/workers";
import server from "./server.js";

export default toWorker(server);
