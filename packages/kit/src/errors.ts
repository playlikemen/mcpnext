/**
 * Errors a tool handler throws to tell the model what went wrong.
 *
 * Anything that is not a ToolError is treated as an internal failure: the model
 * sees a generic message and the details go to the server log only, so stack
 * traces and credentials never reach a client.
 */
export class ToolError extends Error {
  readonly hint: string | undefined;

  constructor(message: string, hint?: string) {
    super(message);
    this.name = "ToolError";
    this.hint = hint;
  }
}

/** The caller's input was valid JSON but makes no sense (bad domain, unknown id). */
export class InputError extends ToolError {
  constructor(message: string, hint?: string) {
    super(message, hint);
    this.name = "InputError";
  }
}

/** An upstream API failed or returned something unusable. */
export class UpstreamError extends ToolError {
  readonly status: number | undefined;

  constructor(message: string, options: { status?: number; hint?: string } = {}) {
    super(message, options.hint);
    this.name = "UpstreamError";
    this.status = options.status;
  }
}

/** A credential the tool needs is not configured. */
export class MissingCredentialError extends ToolError {
  constructor(name: string, header?: string) {
    const via = header
      ? `Set the ${name} environment variable, or send it in the ${header} request header.`
      : `Set the ${name} environment variable.`;
    super(`This tool needs ${name}, which is not configured.`, via);
    this.name = "MissingCredentialError";
  }
}

/** A write tool was called without the explicit confirmation it requires. */
export class ConfirmationRequiredError extends ToolError {
  constructor(action: string) {
    super(
      `Not done: ${action} needs explicit confirmation.`,
      "Show the user exactly what will happen, ask them to approve it, then call the tool again with confirm set to true.",
    );
    this.name = "ConfirmationRequiredError";
  }
}

const SECRET_PATTERNS: RegExp[] = [
  /(authorization|api[-_]?key|token|secret|password|passwd|bearer)(["'\s:=]+)([^\s"',;&]+)/gi,
  /([?&](?:key|token|access_token|api_key|apikey|secret)=)[^&\s]+/gi,
];

/** Removes things that look like credentials from a message before it is logged or returned. */
export function redact(text: string): string {
  let out = text;
  out = out.replace(SECRET_PATTERNS[0]!, (_m, k: string, sep: string) => `${k}${sep}[redacted]`);
  out = out.replace(SECRET_PATTERNS[1]!, (_m, k: string) => `${k}[redacted]`);
  return out;
}
