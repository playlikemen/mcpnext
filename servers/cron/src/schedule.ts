import { Cron } from "croner";
import cronstrue from "cronstrue";
import { type CronSpec, toCronerPattern, toDescribable } from "./dialects.js";

export const MAX_SCAN_RUNS = 5_000;

/** Throws a readable error for an unknown IANA time zone. */
export function assertTimeZone(timeZone: string): void {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
  } catch {
    throw new RangeError(
      `"${timeZone}" is not a known IANA time zone (for example Europe/Berlin or Asia/Kolkata).`,
    );
  }
}

function cronFor(spec: CronSpec, timeZone: string): Cron {
  return new Cron(toCronerPattern(spec), {
    timezone: timeZone,
    mode: "7-part",
    domAndDow: false,
    paused: true,
  });
}

/** The next `count` run times after `after`. Fewer are returned if the schedule ends (for example a past year). */
export function nextRuns(spec: CronSpec, timeZone: string, count: number, after: Date): Date[] {
  return cronFor(spec, timeZone).nextRuns(count, after);
}

/** All run times in [start, end), capped at MAX_SCAN_RUNS. */
export function runsBetween(
  spec: CronSpec,
  timeZone: string,
  start: Date,
  end: Date,
): { runs: Date[]; capped: boolean } {
  const cron = cronFor(spec, timeZone);
  const runs: Date[] = [];
  let cursor: Date | null = new Date(start.getTime() - 1);
  while (runs.length < MAX_SCAN_RUNS) {
    cursor = cron.nextRun(cursor);
    if (!cursor || cursor >= end) return { runs, capped: false };
    runs.push(cursor);
  }
  return { runs, capped: true };
}

export function describe(spec: CronSpec): string {
  return cronstrue.toString(toDescribable(spec), {
    use24HourTimeFormat: true,
    verbose: false,
    dayOfWeekStartIndexZero: true,
    throwExceptionOnParseError: true,
  });
}

export interface LocalTime {
  readonly utc: string;
  readonly local: string;
  readonly weekday: string;
  readonly utc_offset: string;
}

/** Formats an instant in a time zone, with its weekday and UTC offset. */
export function localTime(date: Date, timeZone: string): LocalTime {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      weekday: "long",
      hourCycle: "h23",
      timeZoneName: "longOffset",
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  const offset = parts.timeZoneName === "GMT" ? "+00:00" : (parts.timeZoneName ?? "").replace("GMT", "");
  return {
    utc: date.toISOString(),
    local: `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}${offset}`,
    weekday: parts.weekday ?? "",
    utc_offset: offset,
  };
}

/** True when the zone's UTC offset changes during the year (it observes daylight saving). */
export function observesDst(timeZone: string, year = new Date().getUTCFullYear()): boolean {
  const jan = localTime(new Date(Date.UTC(year, 0, 1)), timeZone).utc_offset;
  const jul = localTime(new Date(Date.UTC(year, 6, 1)), timeZone).utc_offset;
  return jan !== jul;
}

/** Hours (local) a schedule can fire at, or undefined when the hour field is a wildcard. */
export function scheduledHours(spec: CronSpec): number[] | undefined {
  if (spec.hour === "*") return undefined;
  const hours = new Set<number>();
  for (const part of spec.hour.split(",")) {
    const [range = "", stepText] = part.split("/");
    const step = stepText ? Number(stepText) : 1;
    const [a, b] = range === "*" ? [0, 23] : (range.split("-").map(Number) as [number, number?]);
    for (let h = a; h <= (b ?? (stepText ? 23 : a)); h += step) hours.add(h);
  }
  return [...hours];
}
