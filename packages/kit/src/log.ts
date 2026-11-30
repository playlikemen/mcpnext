import type { Logger } from "./define.js";
import { redact } from "./errors.js";

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 } as const;
export type LogLevel = keyof typeof LEVELS;

export type LogSink = (line: string) => void;

/**
 * Structured JSON logger. Writes to stderr by default, which is safe on stdio
 * (stdout carries the protocol) and captured by every container and Worker runtime.
 */
export function createLogger(
  level: LogLevel,
  sink: LogSink = defaultSink,
  base: Record<string, unknown> = {},
): Logger {
  const threshold = LEVELS[level];
  const emit = (lvl: LogLevel, message: string, data?: Record<string, unknown>) => {
    if (LEVELS[lvl] < threshold) return;
    const line = JSON.stringify({ time: new Date().toISOString(), level: lvl, message, ...base, ...data });
    sink(redact(line));
  };
  return {
    debug: (m, d) => emit("debug", m, d),
    info: (m, d) => emit("info", m, d),
    warn: (m, d) => emit("warn", m, d),
    error: (m, d) => emit("error", m, d),
  };
}

function defaultSink(line: string): void {
  // stderr: stdout is reserved for the MCP protocol on stdio.
  console.error(line);
}

export const silentLogger: Logger = { debug() {}, info() {}, warn() {}, error() {} };
