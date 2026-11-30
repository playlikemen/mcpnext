/**
 * Cron dialects and conversion between them.
 *
 * Every expression is parsed into a canonical 7-field form (second, minute, hour,
 * day of month, month, day of week, year) where day-of-week uses Sunday = 0 and
 * names are replaced by numbers. Formatting goes from the canonical form to a dialect.
 */

export const DIALECTS = ["unix", "quartz", "aws", "github-actions", "kubernetes"] as const;
export type Dialect = (typeof DIALECTS)[number];

export interface CronSpec {
  readonly second: string;
  readonly minute: string;
  readonly hour: string;
  readonly dom: string;
  readonly month: string;
  readonly dow: string;
  readonly year: string;
}

export class CronSyntaxError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CronSyntaxError";
  }
}

const MACROS: Readonly<Record<string, string>> = {
  "@yearly": "0 0 1 1 *",
  "@annually": "0 0 1 1 *",
  "@monthly": "0 0 1 * *",
  "@weekly": "0 0 * * 0",
  "@daily": "0 0 * * *",
  "@midnight": "0 0 * * *",
  "@hourly": "0 * * * *",
};

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const DAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

const SIMPLE_FIELD = /^(\*|\d+(-\d+)?)(\/\d+)?(,(\*|\d+(-\d+)?)(\/\d+)?)*$/;

export interface Parsed {
  readonly spec: CronSpec;
  readonly dialect: Dialect;
  /** Notes about how the input was interpreted (e.g. dialect detection). */
  readonly notes: readonly string[];
}

/** Picks a dialect from the shape of the expression. */
export function detectDialect(expression: string): { dialect: Dialect; note?: string } {
  const text = expression.trim();
  if (/^cron\(.*\)$/i.test(text)) return { dialect: "aws" };
  if (text.startsWith("@")) return { dialect: "unix" };
  const fields = text.split(/\s+/);
  if (fields.length === 5) return { dialect: "unix" };
  if (fields.length === 7) return { dialect: "quartz" };
  if (fields.length === 6) {
    const q = fields.indexOf("?");
    if (q === 2 || q === 4)
      return { dialect: "aws", note: "Six fields with ? in that position: read as AWS (minute … year)." };
    return {
      dialect: "quartz",
      note: "Six fields: read as Quartz (second minute hour day month weekday). Pass dialect explicitly if this is AWS.",
    };
  }
  throw new CronSyntaxError(`Expected 5, 6 or 7 fields, found ${fields.length}.`);
}

export function parseCron(expression: string, dialect: Dialect | "auto" = "auto"): Parsed {
  const notes: string[] = [];
  let resolved: Dialect;
  if (dialect === "auto") {
    const detected = detectDialect(expression);
    resolved = detected.dialect;
    if (detected.note) notes.push(detected.note);
  } else {
    resolved = dialect;
  }
  let text = expression.trim();
  if (resolved === "aws") text = text.replace(/^cron\((.*)\)$/i, "$1").trim();
  if (text.toLowerCase() === "@reboot")
    throw new CronSyntaxError("@reboot runs at startup, not on a schedule.");
  if (/^rate\(/i.test(text))
    throw new CronSyntaxError("rate() expressions are not cron; this server handles cron() only.");

  if (text.startsWith("@")) {
    if (resolved === "quartz" || resolved === "aws") {
      throw new CronSyntaxError(`${resolved} does not support macros such as ${text}.`);
    }
    if (resolved === "github-actions")
      throw new CronSyntaxError("GitHub Actions does not support macros such as @daily.");
    const macro = MACROS[text.toLowerCase()];
    if (!macro) throw new CronSyntaxError(`Unknown macro ${text}.`);
    notes.push(`${text} means "${macro}".`);
    text = macro;
  }

  const f = text.split(/\s+/);
  const spec = toSpec(f, resolved);
  validateSpec(spec, resolved);
  return { spec, dialect: resolved, notes };
}

function toSpec(f: string[], dialect: Dialect): CronSpec {
  const need = (n: number[], label: string) => {
    if (!n.includes(f.length))
      throw new CronSyntaxError(`${label} expects ${n.join(" or ")} fields, found ${f.length}.`);
  };
  switch (dialect) {
    case "unix":
    case "github-actions":
    case "kubernetes": {
      need([5], dialect);
      const [minute, hour, dom, month, dow] = f as [string, string, string, string, string];
      if (dom === "?" || dow === "?") throw new CronSyntaxError(`? is not valid in ${dialect} cron; use *.`);
      return {
        second: "0",
        minute,
        hour,
        dom,
        month: monthNames(month),
        dow: dowToCanonical(dow, "unix"),
        year: "*",
      };
    }
    case "quartz": {
      need([6, 7], "Quartz");
      const [second, minute, hour, dom, month, dow, year = "*"] = f as string[] as [
        string,
        string,
        string,
        string,
        string,
        string,
        string?,
      ];
      return {
        second,
        minute,
        hour,
        dom,
        month: monthNames(month),
        dow: dowToCanonical(dow, "quartz"),
        year,
      };
    }
    case "aws": {
      need([6], "AWS");
      const [minute, hour, dom, month, dow, year] = f as [string, string, string, string, string, string];
      return {
        second: "0",
        minute,
        hour,
        dom,
        month: monthNames(month),
        dow: dowToCanonical(dow, "quartz"),
        year,
      };
    }
  }
}

function validateSpec(spec: CronSpec, dialect: Dialect): void {
  const isQuartzLike = dialect === "quartz" || dialect === "aws";
  if (isQuartzLike) {
    const marks = [spec.dom, spec.dow].filter((x) => x === "?").length;
    if (marks !== 1) {
      throw new CronSyntaxError(
        `${dialect === "aws" ? "AWS" : "Quartz"} requires ? in exactly one of day-of-month and day-of-week.`,
      );
    }
  } else {
    for (const [name, value] of [
      ["day of month", spec.dom],
      ["day of week", spec.dow],
    ] as const) {
      if (/[LW#]/.test(value))
        throw new CronSyntaxError(`${dialect} cron does not support L, W or # (in ${name}).`);
    }
  }
  checkRange("second", spec.second, 0, 59);
  checkRange("minute", spec.minute, 0, 59);
  checkRange("hour", spec.hour, 0, 23);
  checkRange("month", spec.month, 1, 12);
  if (!/[LW?]/.test(spec.dom)) checkRange("day of month", spec.dom, 1, 31);
  if (!/[L#?]/.test(spec.dow)) checkRange("day of week", spec.dow, 0, 6);
  if (spec.year !== "*") checkRange("year", spec.year, 1970, 2199);
}

function checkRange(name: string, field: string, min: number, max: number): void {
  if (!SIMPLE_FIELD.test(field)) throw new CronSyntaxError(`The ${name} field "${field}" is not valid.`);
  for (const part of field.split(",")) {
    const [range = "", step] = part.split("/");
    if (step !== undefined && Number(step) === 0)
      throw new CronSyntaxError(`The ${name} field has a step of 0.`);
    if (range === "*") continue;
    const [a, b] = range.split("-").map(Number) as [number, number | undefined];
    for (const n of [a, b]) {
      if (n !== undefined && (n < min || n > max)) {
        throw new CronSyntaxError(`The ${name} value ${n} is outside ${min}-${max}.`);
      }
    }
    if (b !== undefined && b < a) throw new CronSyntaxError(`The ${name} range ${range} runs backwards.`);
  }
}

function monthNames(field: string): string {
  return field.toUpperCase().replace(/[A-Z]{3}/g, (m) => {
    const i = MONTHS.indexOf(m);
    if (i < 0) throw new CronSyntaxError(`Unknown month name ${m}.`);
    return String(i + 1);
  });
}

/** Converts a day-of-week field to Sunday = 0 numbering. */
function dowToCanonical(field: string, numbering: "unix" | "quartz"): string {
  if (field === "*" || field === "?") return field;
  const upper = field.toUpperCase();
  if (numbering === "quartz" && upper === "L") return "6";
  return upper
    .split(",")
    .map((item) => mapDowItem(item, numbering))
    .join(",");
}

function mapDowItem(item: string, numbering: "unix" | "quartz"): string {
  const toNum = (token: string): number => {
    const name = DAYS.indexOf(token);
    if (name >= 0) return name;
    if (!/^\d+$/.test(token)) throw new CronSyntaxError(`Unknown day of week "${token}".`);
    const n = Number(token);
    if (numbering === "quartz") {
      if (n < 1 || n > 7) throw new CronSyntaxError(`Day of week ${n} is outside 1-7 (1 = Sunday).`);
      return n - 1;
    }
    if (n > 7) throw new CronSyntaxError(`Day of week ${n} is outside 0-7.`);
    return n === 7 ? 0 : n;
  };
  let m = item.match(/^([A-Z0-9]+)#([1-5])$/);
  if (m) return `${toNum(m[1]!)}#${m[2]}`;
  m = item.match(/^([A-Z0-9]+)L$/);
  if (m) return `${toNum(m[1]!)}L`;
  m = item.match(/^(\*|[A-Z0-9]+)(?:-([A-Z0-9]+))?(?:\/(\d+))?$/);
  if (!m) throw new CronSyntaxError(`Day of week "${item}" is not valid.`);
  const [, start = "", end, step] = m;
  const suffix = step ? `/${step}` : "";
  if (start === "*") return `*${suffix}`;
  const a = toNum(start);
  if (end === undefined) return `${a}${suffix}`;
  const rawEnd = numbering === "unix" && end === "7" ? 7 : toNum(end);
  if (rawEnd === 7 && !step) return a === 0 ? "0-6" : `${a}-6,0`;
  if (rawEnd === 7) {
    const includesSunday = (7 - a) % Number(step) === 0;
    return `${a}-6${suffix}${includesSunday ? ",0" : ""}`;
  }
  return `${a}-${rawEnd}${suffix}`;
}

/** Shifts a canonical (Sunday = 0) day-of-week field to Quartz numbering (Sunday = 1). */
function dowToQuartz(field: string): string {
  if (field === "*" || field === "?") return field;
  const shift = (n: string) => String(Number(n) + 1);
  return field
    .split(",")
    .map((item) => {
      if (item.startsWith("*")) return item;
      const nth = item.match(/^(\d+)#(\d)$/);
      if (nth) return `${shift(nth[1]!)}#${nth[2]}`;
      const last = item.match(/^(\d+)L$/);
      if (last) return `${shift(last[1]!)}L`;
      const m = item.match(/^(\d+)(?:-(\d+))?(\/\d+)?$/);
      if (!m) return item;
      return `${shift(m[1]!)}${m[2] ? `-${shift(m[2])}` : ""}${m[3] ?? ""}`;
    })
    .join(",");
}

export interface Formatted {
  readonly expression: string;
  readonly notes: readonly string[];
}

/** Formats a canonical spec for a dialect, or throws if the dialect cannot express it. */
export function formatCron(spec: CronSpec, dialect: Dialect): Formatted {
  const notes: string[] = [];
  const quartzLike = dialect === "quartz" || dialect === "aws";
  if (dialect !== "quartz" && spec.second !== "0") {
    throw new CronSyntaxError(`${dialect} cannot run at a specific second (second field "${spec.second}").`);
  }
  if (!quartzLike && spec.year !== "*") {
    throw new CronSyntaxError(`${dialect} has no year field, so year "${spec.year}" cannot be expressed.`);
  }

  let dom = spec.dom;
  let dow = spec.dow;
  if (quartzLike) {
    if (dom !== "?" && dow !== "?") {
      if (dow === "*") dow = "?";
      else if (dom === "*") dom = "?";
      else {
        throw new CronSyntaxError(
          "This schedule restricts both day of month and day of week, which unix cron treats as either/or. " +
            `${dialect} cannot express that; split it into two schedules.`,
        );
      }
    }
    dow = dowToQuartz(dow);
  } else {
    if (/[LW#]/.test(dom) || /[LW#]/.test(dow)) {
      throw new CronSyntaxError(`${dialect} does not support L, W or # (last, weekday, nth weekday).`);
    }
    dom = dom === "?" ? "*" : dom;
    dow = dow === "?" ? "*" : dow;
  }

  switch (dialect) {
    case "unix":
    case "kubernetes":
    case "github-actions": {
      if (dialect === "github-actions") {
        notes.push(
          "GitHub Actions schedules run in UTC and may be delayed under load; the shortest interval is 5 minutes.",
        );
        if (minuteInterval(spec.minute) < 5)
          notes.push("This runs more often than every 5 minutes, which GitHub does not allow.");
      }
      if (dialect === "kubernetes")
        notes.push("Set the time zone with .spec.timeZone; CRON_TZ in the schedule is not supported.");
      return { expression: [spec.minute, spec.hour, dom, spec.month, dow].join(" "), notes };
    }
    case "quartz": {
      const fields = [spec.second, spec.minute, spec.hour, dom, spec.month, dow];
      if (spec.year !== "*") fields.push(spec.year);
      return { expression: fields.join(" "), notes };
    }
    case "aws": {
      notes.push(
        "EventBridge also accepts this wrapped as cron(...). Schedules run in UTC unless the scheduler sets a time zone.",
      );
      return { expression: [spec.minute, spec.hour, dom, spec.month, dow, spec.year].join(" "), notes };
    }
  }
}

/** Smallest gap in minutes between runs within an hour, for a minute field. 60 when it runs once an hour. */
export function minuteInterval(minuteField: string): number {
  const minutes = new Set<number>();
  for (const part of minuteField.split(",")) {
    const [range = "", stepText] = part.split("/");
    const step = stepText ? Number(stepText) : 1;
    const [a, b] = range === "*" ? [0, 59] : (range.split("-").map(Number) as [number, number?]);
    const end = b ?? (stepText ? 59 : a);
    for (let m = a; m <= end; m += step) minutes.add(m);
  }
  const sorted = [...minutes].sort((x, y) => x - y);
  if (sorted.length <= 1) return 60;
  let gap = 60 - sorted[sorted.length - 1]! + sorted[0]!;
  for (let i = 1; i < sorted.length; i++) gap = Math.min(gap, sorted[i]! - sorted[i - 1]!);
  return gap;
}

/** The canonical spec as a 7-part pattern for croner (Sunday = 0, no ?). */
export function toCronerPattern(spec: CronSpec): string {
  const q = (v: string) => (v === "?" ? "*" : v);
  return [spec.second, spec.minute, spec.hour, q(spec.dom), spec.month, q(spec.dow), spec.year].join(" ");
}

/** The canonical spec as input for cronstrue (seconds first, year last, Sunday = 0). */
export function toDescribable(spec: CronSpec): string {
  const fields = [spec.second, spec.minute, spec.hour, spec.dom, spec.month, spec.dow];
  if (spec.year !== "*") fields.push(spec.year);
  return fields.join(" ");
}
