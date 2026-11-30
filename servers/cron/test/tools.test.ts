import { checkServerContract, connect, resultText, type TestConnection } from "@mcpnext/kit/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import server from "../src/server.js";

let conn: TestConnection;
beforeAll(async () => {
  conn = await connect(server);
});
afterAll(async () => conn.close());

interface Run {
  utc: string;
  local: string;
  weekday: string;
  utc_offset: string;
}

describe("cron server", () => {
  it("passes the contract checks", () => {
    expect(checkServerContract(server)).toEqual([]);
  });

  it("lists four read-only tools", async () => {
    const { tools } = await conn.client.listTools();
    expect(tools.map((t) => t.name)).toEqual(["explain_cron", "next_runs", "convert_cron", "find_overlaps"]);
    expect(tools.every((t) => t.annotations?.readOnlyHint === true)).toBe(true);
  });
});

describe("explain_cron", () => {
  it("describes a valid expression and lists equivalents", async () => {
    const out = await conn.callOk<{
      valid: boolean;
      description: string;
      equivalents: Record<string, string>;
    }>("explain_cron", { expression: "30 9 * * 1-5" });
    expect(out.valid).toBe(true);
    expect(out.description).toMatch(/09:30/);
    expect(out.description).toMatch(/Monday through Friday/);
    expect(out.equivalents).toMatchObject({
      unix: "30 9 * * 1-5",
      quartz: "0 30 9 ? * 2-6",
      aws: "30 9 ? * 2-6 *",
    });
  });

  it("returns valid=false instead of failing", async () => {
    const result = await conn.call("explain_cron", { expression: "99 * * * *" });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ valid: false });
    expect(resultText(result)).toMatch(/^Invalid: .*99/);
  });

  it("warns about either/or day matching", async () => {
    const out = await conn.callOk<{ notes: string[] }>("explain_cron", { expression: "0 0 1 * 1" });
    expect(out.notes.join(" ")).toMatch(/EITHER/);
  });
});

describe("next_runs", () => {
  const after = "2026-03-01T00:00:00Z";

  it("lists weekday runs in a time zone", async () => {
    const out = await conn.callOk<{ runs: Run[]; timezone: string }>("next_runs", {
      expression: "30 9 * * 1-5",
      timezone: "Asia/Kolkata",
      count: 3,
      after,
    });
    expect(out.timezone).toBe("Asia/Kolkata");
    expect(out.runs.map((r) => r.local)).toEqual([
      "2026-03-02T09:30:00+05:30",
      "2026-03-03T09:30:00+05:30",
      "2026-03-04T09:30:00+05:30",
    ]);
    expect(out.runs[0]).toMatchObject({ weekday: "Monday", utc: "2026-03-02T04:00:00.000Z" });
  });

  it("follows daylight saving and warns about early-morning runs", async () => {
    const out = await conn.callOk<{ runs: Run[]; notes: string[] }>("next_runs", {
      expression: "30 2 * * *",
      timezone: "America/New_York",
      count: 10,
      after: "2026-03-05T00:00:00Z",
    });
    const offsets = new Set(out.runs.map((r) => r.utc_offset));
    expect(offsets).toEqual(new Set(["-05:00", "-04:00"]));
    expect(out.notes.join(" ")).toMatch(/daylight saving/);
  });

  it("forces UTC for GitHub Actions", async () => {
    const out = await conn.callOk<{ timezone: string; notes: string[] }>("next_runs", {
      expression: "0 6 * * *",
      dialect: "github-actions",
      timezone: "Europe/Berlin",
      after,
    });
    expect(out.timezone).toBe("UTC");
    expect(out.notes.join(" ")).toMatch(/GitHub Actions always runs schedules in UTC/);
  });

  it("supports Quartz nth-weekday and last-day rules", async () => {
    const third = await conn.callOk<{ runs: Run[] }>("next_runs", {
      expression: "0 0 12 ? * 6#3",
      dialect: "quartz",
      count: 2,
      after,
    });
    expect(third.runs.map((r) => r.utc.slice(0, 10))).toEqual(["2026-03-20", "2026-04-17"]);
    const last = await conn.callOk<{ runs: Run[] }>("next_runs", {
      expression: "0 0 0 L * ?",
      dialect: "quartz",
      count: 2,
      after,
    });
    expect(last.runs.map((r) => r.utc.slice(0, 10))).toEqual(["2026-03-31", "2026-04-30"]);
  });

  it("stops at a schedule's final year", async () => {
    const out = await conn.callOk<{ runs: Run[]; notes: string[] }>("next_runs", {
      expression: "0 0 12 1 1 ? 2027",
      dialect: "quartz",
      count: 5,
      after,
    });
    expect(out.runs).toHaveLength(1);
    expect(out.notes.join(" ")).toMatch(/Only 1 run/);
  });

  it("rejects unknown time zones with a usable message", async () => {
    const result = await conn.call("next_runs", { expression: "0 0 * * *", timezone: "Mars/Olympus" });
    expect(result.isError).toBe(true);
    expect(resultText(result)).toMatch(/IANA time zone/);
  });
});

describe("convert_cron", () => {
  it("converts between dialects", async () => {
    const out = await conn.callOk<{ expression: string }>("convert_cron", {
      expression: "0 30 9 ? * MON-FRI",
      from: "quartz",
      to: "unix",
    });
    expect(out.expression).toBe("30 9 * * 1-5");
  });

  it("explains impossible conversions", async () => {
    const result = await conn.call("convert_cron", { expression: "0 0 1 * 1", from: "unix", to: "aws" });
    expect(result.isError).toBe(true);
    expect(resultText(result)).toMatch(/two schedules/);
  });
});

describe("find_overlaps", () => {
  it("finds minutes where schedules collide", async () => {
    const out = await conn.callOk<{
      collision_count: number;
      collisions: { minute: string; labels: string[] }[];
    }>("find_overlaps", {
      schedules: [
        { expression: "0 * * * *", label: "hourly" },
        { expression: "0 */6 * * *", label: "six-hourly" },
        { expression: "15 * * * *", label: "quarter past" },
      ],
      days: 1,
      after: "2026-03-01T00:00:00Z",
    });
    expect(out.collision_count).toBe(4);
    expect(out.collisions[0]).toEqual({
      minute: "2026-03-01T00:00:00+00:00",
      labels: ["hourly", "six-hourly"],
    });
  });

  it("reports no overlaps", async () => {
    const result = await conn.call("find_overlaps", {
      schedules: [{ expression: "0 1 * * *" }, { expression: "0 2 * * *" }],
      days: 2,
      after: "2026-03-01T00:00:00Z",
    });
    expect(resultText(result)).toMatch(/^No overlaps/);
  });
});
