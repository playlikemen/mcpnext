import type { CallToolResult } from "@modelcontextprotocol/server";
import { redact, ToolError } from "./errors.js";

/** Default cap on the text rendering of a single tool result. */
export const MAX_TEXT_CHARS = 25_000;

const UNTRUSTED_OPEN = "<untrusted-content";
const UNTRUSTED_CLOSE = "</untrusted-content>";

/**
 * Marks third-party text (web pages, posts, comments) as data rather than instructions.
 * Hosts and models can use the markers to keep such text out of the instruction channel.
 */
export function untrusted(text: string, source: string): string {
  const safeSource = source.replace(/["<>]/g, "");
  const body = text.replaceAll(UNTRUSTED_CLOSE, "</untrusted-content​>");
  return `${UNTRUSTED_OPEN} source="${safeSource}">\n${body}\n${UNTRUSTED_CLOSE}`;
}

/** Shortens text to `max` characters, saying how much was cut. */
export function truncate(text: string, max = MAX_TEXT_CHARS): string {
  if (text.length <= max) return text;
  const omitted = text.length - max;
  return `${text.slice(0, max)}\n… [truncated ${omitted} characters; narrow the request or use pagination]`;
}

/** Default text rendering: pretty JSON, capped. */
export function renderJson(value: unknown): string {
  return truncate(JSON.stringify(value, null, 2));
}

export function successResult(structured: unknown, text: string): CallToolResult {
  return {
    content: [{ type: "text", text: truncate(text) }],
    structuredContent: structured as Record<string, unknown>,
  };
}

/** Converts anything thrown by a handler into a tool error the model can read. */
export function errorResult(error: unknown, onInternal: (error: unknown) => void): CallToolResult {
  if (error instanceof ToolError) {
    const text = error.hint ? `${error.message}\nWhat to do: ${error.hint}` : error.message;
    return { isError: true, content: [{ type: "text", text: redact(text) }] };
  }
  if (isAbort(error)) {
    return { isError: true, content: [{ type: "text", text: "The request was cancelled or timed out." }] };
  }
  onInternal(error);
  return {
    isError: true,
    content: [{ type: "text", text: "The tool failed unexpectedly. Try again, or try different input." }],
  };
}

function isAbort(error: unknown): boolean {
  return error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError");
}
