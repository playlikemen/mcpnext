import { checkServerContract, connect, type TestConnection } from "@mcpnext/kit/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import server from "../src/server.js";

let conn: TestConnection;
beforeAll(async () => {
  conn = await connect(server);
});
afterAll(async () => conn.close());

describe("telegram-bot", () => {
  it("passes the contract checks", () => {
    expect(checkServerContract(server)).toEqual([]);
  });
});
