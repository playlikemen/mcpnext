import { describe, expect, it } from "vitest";
import { detectDialect, formatCron, minuteInterval, parseCron } from "../src/dialects.js";

const convert = (expr: string, from: Parameters<typeof parseCron>[1], to: Parameters<typeof formatCron>[1]) =>
  formatCron(parseCron(expr, from).spec, to).expression;

describe("detectDialect", () => {
  it.each([
    ["30 9 * * 1-5", "unix"],
    ["@daily", "unix"],
    ["0 30 9 ? * MON-FRI", "quartz"],
    ["0 30 9 ? * 2-6 2027", "quartz"],
    ["30 9 ? * 2-6 *", "aws"],
    ["30 9 1 * ? *", "aws"],
    ["cron(0 12 * * ? *)", "aws"],
  ])("%s → %s", (expr, dialect) => expect(detectDialect(expr).dialect).toBe(dialect));

  it("rejects the wrong number of fields", () => {
    expect(() => detectDialect("* * *")).toThrow(/5, 6 or 7 fields/);
  });
});

describe("parseCron", () => {
  it("normalises names and Sunday = 7", () => {
    expect(parseCron("0 0 * JAN,DEC SUN", "unix").spec).toMatchObject({ month: "1,12", dow: "0" });
    expect(parseCron("0 0 * * 7", "unix").spec.dow).toBe("0");
    expect(parseCron("0 0 * * 5-7", "unix").spec.dow).toBe("5-6,0");
    expect(parseCron("0 0 * * 1-7/2", "unix").spec.dow).toBe("1-6/2,0");
  });

  it("shifts Quartz and AWS weekdays to Sunday = 0", () => {
    expect(parseCron("0 0 12 ? * 2-6", "quartz").spec.dow).toBe("1-5");
    expect(parseCron("0 12 ? * 1 *", "aws").spec.dow).toBe("0");
    expect(parseCron("0 0 12 ? * 6#3", "quartz").spec.dow).toBe("5#3");
    expect(parseCron("0 0 12 ? * 6L", "quartz").spec.dow).toBe("5L");
    expect(parseCron("0 0 12 ? * L", "quartz").spec.dow).toBe("6");
  });

  it("expands macros and notes them", () => {
    const p = parseCron("@weekly", "auto");
    expect(p.spec).toMatchObject({ minute: "0", hour: "0", dow: "0" });
    expect(p.notes[0]).toContain("@weekly");
  });

  it.each([
    ["61 * * * *", "unix", /minute value 61/],
    ["0 0 * * ?", "unix", /\? is not valid/],
    ["0 0 L * *", "unix", /does not support L/],
    ["0 0 12 * * MON", "quartz", /exactly one/],
    ["0 0 12 ? * ?", "quartz", /exactly one/],
    ["@reboot", "unix", /startup/],
    ["@daily", "quartz", /macros/],
    ["@daily", "github-actions", /macros/],
    ["*/0 * * * *", "unix", /step of 0/],
    ["5-1 * * * *", "unix", /backwards/],
    ["0 0 * * FUNDAY", "unix", /Unknown day/],
    ["0 0 1 FOO *", "unix", /Unknown month/],
    ["rate(5 minutes)", "aws", /rate\(\)/],
    ["0 0 12 ? * 8", "quartz", /outside 1-7/],
  ] as const)("rejects %s (%s)", (expr, dialect, message) => {
    expect(() => parseCron(expr, dialect)).toThrow(message);
  });
});

describe("formatCron conversions", () => {
  it("unix weekdays to Quartz and AWS", () => {
    expect(convert("30 9 * * 1-5", "unix", "quartz")).toBe("0 30 9 ? * 2-6");
    expect(convert("30 9 * * 1-5", "unix", "aws")).toBe("30 9 ? * 2-6 *");
    expect(convert("0 12 15 * *", "unix", "aws")).toBe("0 12 15 * ? *");
  });

  it("Quartz and AWS back to unix", () => {
    expect(convert("0 30 9 ? * MON-FRI", "quartz", "unix")).toBe("30 9 * * 1-5");
    expect(convert("cron(0 12 ? * 1 *)", "aws", "unix")).toBe("0 12 * * 0");
    expect(convert("0 0 12 ? * 6#3", "quartz", "aws")).toBe("0 12 ? * 6#3 *");
  });

  it("round-trips through every dialect", () => {
    const original = "15 6 * * 1,3,5";
    const quartz = convert(original, "unix", "quartz");
    const aws = convert(quartz, "quartz", "aws");
    expect(convert(aws, "aws", "unix")).toBe(original);
  });

  it("refuses what the target cannot express", () => {
    expect(() => convert("0 0 1 * 1", "unix", "quartz")).toThrow(/split it into two/);
    expect(() => convert("30 0 0 ? * *", "quartz", "unix")).toThrow(/specific second/);
    expect(() => convert("0 0 0 ? * * 2027", "quartz", "unix")).toThrow(/no year field/);
    expect(() => convert("0 0 0 L * ?", "quartz", "unix")).toThrow(/does not support L/);
  });

  it("adds platform notes", () => {
    const gh = formatCron(parseCron("*/2 * * * *", "unix").spec, "github-actions");
    expect(gh.notes.join(" ")).toMatch(/UTC/);
    expect(gh.notes.join(" ")).toMatch(/more often than every 5 minutes/);
    expect(formatCron(parseCron("0 0 * * *", "unix").spec, "kubernetes").notes[0]).toMatch(/timeZone/);
    expect(convert("0 0 0 ? * * 2027", "quartz", "quartz")).toBe("0 0 0 ? * * 2027");
  });
});

describe("minuteInterval", () => {
  it.each([
    ["*", 1],
    ["*/5", 5],
    ["0,30", 30],
    ["0", 60],
    ["10-20/5", 5],
    ["0,59", 1],
  ])("%s → %i", (field, gap) => expect(minuteInterval(field)).toBe(gap));
});
