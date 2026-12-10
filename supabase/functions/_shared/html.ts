// Prompt 304 — every value that goes into an email passes through one of these.
// No Deno or network use: the tests import this file.

/** For HTML: any value (numbers included) as text that cannot become markup. */
export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** For a plain-text email line or subject: one line, no control characters, no angle brackets. */
export function plainLine(value: unknown, max = 120): string {
  return String(value ?? "")
    // deno-lint-ignore no-control-regex
    .replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ")
    .replace(/[<>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}
