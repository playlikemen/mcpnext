import { InputError, toolsFor, z } from "@mcpnext/kit";
import {
  CronSyntaxError,
  DIALECTS,
  type Dialect,
  formatCron,
  minuteInterval,
  type Parsed,
  parseCron,
} from "./dialects.js";
import {
  assertTimeZone,
  describe,
  localTime,
  nextRuns,
  observesDst,
  runsBetween,
  scheduledHours,
} from "./schedule.js";

export interface CronConfig {
  readonly DEFAULT_TIMEZONE: string;
}

const tool = toolsFor<CronConfig>();

const dialectInput = z
  .enum(["auto", ...DIALECTS])
  .default("auto")
  .describe(
    "Cron dialect. auto detects from the field count. unix = 5 fields; quartz = seconds first, 1 = Sunday; aws = EventBridge (minute … year); github-actions and kubernetes are 5-field.",
  );

const expressionInput = z.string().min(1).max(200).describe("The cron expression, e.g. '30 9 * * 1-5'");

const runSchema = z.object({
  utc: z.string(),
  local: z.string(),
  weekday: z.string(),
  utc_offset: z.string(),
});

function parse(expression: string, dialect: Dialect | "auto"): Parsed {
  try {
    return parseCron(expression, dialect);
  } catch (error) {
    if (error instanceof CronSyntaxError) throw new InputError(error.message);
    throw error;
  }
}

function zoneFor(requested: string | undefined, dialect: Dialect, fallback: string, notes: string[]): string {
  let zone = requested ?? fallback;
  if (dialect === "github-actions" && zone !== "UTC") {
    notes.push("GitHub Actions always runs schedules in UTC, so UTC is used.");
    zone = "UTC";
  }
  try {
    assertTimeZone(zone);
  } catch (error) {
    throw new InputError((error as Error).message);
  }
  return zone;
}

function dstWarnings(parsed: Parsed, zone: string): string[] {
  if (!observesDst(zone)) return [];
  const hours = scheduledHours(parsed.spec);
  if (hours && hours.some((h) => h >= 0 && h <= 3)) {
    return [
      `${zone} observes daylight saving time. A run between 00:00 and 03:59 local time can be skipped or happen twice on the night the clocks change.`,
    ];
  }
  return [];
}

export const explainCron = tool({
  name: "explain_cron",
  title: "Explain or validate a cron expression",
  description:
    "Checks whether a cron expression is valid in a dialect and describes in plain English when it runs. Use it before suggesting or changing a schedule. Returns valid=false with the reason instead of failing, plus the expression in every dialect that can express it.",
  kind: "read",
  annotations: { openWorldHint: false },
  input: z.object({ expression: expressionInput, dialect: dialectInput }),
  output: z.object({
    valid: z.boolean(),
    dialect: z.string().optional(),
    description: z.string().optional(),
    error: z.string().optional(),
    fields: z.record(z.string(), z.string()).optional(),
    equivalents: z.record(z.string(), z.string()).optional(),
    notes: z.array(z.string()),
  }),
  handler: ({ expression, dialect }) => {
    let parsed: Parsed;
    try {
      parsed = parseCron(expression, dialect);
    } catch (error) {
      if (error instanceof CronSyntaxError) return { valid: false, error: error.message, notes: [] };
      throw error;
    }
    const { spec } = parsed;
    const equivalents: Record<string, string> = {};
    for (const target of DIALECTS) {
      try {
        equivalents[target] = formatCron(spec, target).expression;
      } catch {
        // not expressible in this dialect
      }
    }
    const notes = [...parsed.notes];
    if (parsed.dialect === "github-actions" && minuteInterval(spec.minute) < 5) {
      notes.push("GitHub Actions does not run schedules more often than every 5 minutes.");
    }
    if (spec.dom !== "*" && spec.dom !== "?" && spec.dow !== "*" && spec.dow !== "?") {
      notes.push("Both day of month and day of week are set: it runs when EITHER matches, not both.");
    }
    return {
      valid: true,
      dialect: parsed.dialect,
      description: describe(spec),
      fields: {
        second: spec.second,
        minute: spec.minute,
        hour: spec.hour,
        day_of_month: spec.dom,
        month: spec.month,
        day_of_week: `${spec.dow} (0 = Sunday)`,
        year: spec.year,
      },
      equivalents,
      notes,
    };
  },
  render: (o) =>
    o.valid
      ? [`${o.description} (${o.dialect})`, ...o.notes.map((n) => `Note: ${n}`)].join("\n")
      : `Invalid: ${o.error}`,
});

export const nextRunsTool = tool({
  name: "next_runs",
  title: "List upcoming run times",
  description:
    "Lists the next run times of a cron expression in a time zone, handling daylight saving changes. Use it to confirm a schedule does what the user expects. Returns each run in UTC and local time with the weekday.",
  kind: "read",
  annotations: { openWorldHint: false },
  input: z.object({
    expression: expressionInput,
    dialect: dialectInput,
    timezone: z
      .string()
      .optional()
      .describe("IANA time zone such as Asia/Kolkata. Defaults to the server's default (UTC)."),
    count: z.number().int().min(1).max(50).default(5).describe("How many runs to list (1-50)"),
    after: z
      .string()
      .datetime({ offset: true })
      .optional()
      .describe("Start listing after this ISO 8601 time; defaults to now"),
  }),
  output: z.object({
    dialect: z.string(),
    timezone: z.string(),
    description: z.string(),
    runs: z.array(runSchema),
    notes: z.array(z.string()),
  }),
  handler: ({ expression, dialect, timezone, count, after }, ctx) => {
    const parsed = parse(expression, dialect);
    const notes = [...parsed.notes];
    const zone = zoneFor(timezone, parsed.dialect, ctx.config.DEFAULT_TIMEZONE, notes);
    const runs = nextRuns(parsed.spec, zone, count, after ? new Date(after) : new Date());
    if (runs.length < count) notes.push(`Only ${runs.length} run(s) remain for this schedule.`);
    notes.push(...dstWarnings(parsed, zone));
    return {
      dialect: parsed.dialect,
      timezone: zone,
      description: describe(parsed.spec),
      runs: runs.map((d) => localTime(d, zone)),
      notes,
    };
  },
  render: (o) =>
    [
      `${o.description} — ${o.timezone}`,
      ...o.runs.map((r) => `${r.local} (${r.weekday})`),
      ...o.notes.map((n) => `Note: ${n}`),
    ].join("\n"),
});

export const convertCron = tool({
  name: "convert_cron",
  title: "Convert between cron dialects",
  description:
    "Rewrites a cron expression from one dialect to another (unix, Quartz, AWS EventBridge, GitHub Actions, Kubernetes), fixing weekday numbering and the ? rules. Use it when moving a schedule between systems. Fails with the reason when the target cannot express the schedule.",
  kind: "read",
  annotations: { openWorldHint: false },
  input: z.object({
    expression: expressionInput,
    from: dialectInput,
    to: z.enum(DIALECTS).describe("Target dialect"),
  }),
  output: z.object({ expression: z.string(), from: z.string(), to: z.string(), notes: z.array(z.string()) }),
  handler: ({ expression, from, to }) => {
    const parsed = parse(expression, from);
    try {
      const out = formatCron(parsed.spec, to);
      return { expression: out.expression, from: parsed.dialect, to, notes: [...parsed.notes, ...out.notes] };
    } catch (error) {
      if (error instanceof CronSyntaxError) throw new InputError(error.message);
      throw error;
    }
  },
  render: (o) => [o.expression, ...o.notes.map((n) => `Note: ${n}`)].join("\n"),
});

const MAX_WINDOW_DAYS = 31;

export const findOverlaps = tool({
  name: "find_overlaps",
  title: "Find overlapping schedules",
  description:
    "Finds the moments when two or more cron schedules fire at the same minute within a time window, and the busiest minutes. Use it to spread out jobs that compete for the same resource. Returns collisions with the schedules involved.",
  kind: "read",
  annotations: { openWorldHint: false },
  input: z.object({
    schedules: z
      .array(
        z.object({
          expression: expressionInput,
          dialect: dialectInput,
          label: z.string().max(80).optional().describe("Name to show for this schedule"),
        }),
      )
      .min(2)
      .max(20)
      .describe("Two to twenty schedules to compare"),
    timezone: z.string().optional().describe("IANA time zone; defaults to the server's default (UTC)"),
    days: z
      .number()
      .int()
      .min(1)
      .max(MAX_WINDOW_DAYS)
      .default(7)
      .describe("How many days ahead to check (1-31)"),
    after: z
      .string()
      .datetime({ offset: true })
      .optional()
      .describe("Window start as ISO 8601; defaults to now"),
  }),
  output: z.object({
    timezone: z.string(),
    window: z.object({ start: z.string(), end: z.string() }),
    runs_per_schedule: z.array(z.object({ label: z.string(), runs: z.number(), capped: z.boolean() })),
    collision_count: z.number(),
    collisions: z.array(z.object({ minute: z.string(), labels: z.array(z.string()) })),
    notes: z.array(z.string()),
  }),
  handler: ({ schedules, timezone, days, after }, ctx) => {
    const notes: string[] = [];
    const zone = zoneFor(timezone, "unix", ctx.config.DEFAULT_TIMEZONE, notes);
    const start = after ? new Date(after) : new Date();
    const end = new Date(start.getTime() + days * 86_400_000);
    const byMinute = new Map<number, Set<string>>();
    const perSchedule = schedules.map((s, i) => {
      const label = s.label ?? `#${i + 1} ${s.expression}`;
      const parsed = parse(s.expression, s.dialect);
      const { runs, capped } = runsBetween(parsed.spec, zone, start, end);
      for (const run of runs) {
        const minute = Math.floor(run.getTime() / 60_000);
        const set = byMinute.get(minute) ?? new Set<string>();
        set.add(label);
        byMinute.set(minute, set);
      }
      if (capped) notes.push(`${label} runs very often; only its first runs were compared.`);
      return { label, runs: runs.length, capped };
    });
    const collisions = [...byMinute.entries()]
      .filter(([, labels]) => labels.size > 1)
      .sort(([a], [b]) => a - b)
      .map(([minute, labels]) => ({
        minute: localTime(new Date(minute * 60_000), zone).local,
        labels: [...labels],
      }));
    if (collisions.length > 50) notes.push(`Showing the first 50 of ${collisions.length} collisions.`);
    return {
      timezone: zone,
      window: { start: start.toISOString(), end: end.toISOString() },
      runs_per_schedule: perSchedule,
      collision_count: collisions.length,
      collisions: collisions.slice(0, 50),
      notes,
    };
  },
  render: (o) =>
    o.collision_count === 0
      ? `No overlaps in ${o.timezone} between ${o.window.start} and ${o.window.end}.`
      : [
          `${o.collision_count} overlapping minute(s):`,
          ...o.collisions.map((c) => `${c.minute}: ${c.labels.join(", ")}`),
          ...o.notes.map((n) => `Note: ${n}`),
        ].join("\n"),
});
