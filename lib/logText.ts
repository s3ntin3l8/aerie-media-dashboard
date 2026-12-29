// ============================================================
// AERIE — text for a log line
// ============================================================

/**
 * An error (or any text) on one line. Messages can repeat what a person sent, and a line break in
 * them would let that pass for a log entry of its own; other control characters could hide or color it.
 */
export function logText(e: unknown): string {
  const raw = e instanceof Error ? e.message : String(e);
  return raw
    .replace(/[\p{Cc}\u2028\u2029]+/gu, " ")
    // Nothing is left to match: CodeQL (js/log-injection) only recognizes this form.
    .replace(/\n|\r/g, "");
}
