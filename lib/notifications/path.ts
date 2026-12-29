// ============================================================
// AERIE — the address a notification may open (client-safe)
// A path inside Aerie and nothing else. public/sw.js repeats this
// check (it can't import modules), keep the two alike.
// ============================================================
export function isAppPath(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 1000) return false;
  // "//host" and "/\host" are read by browsers as another origin; control characters are dropped.
  if (!value.startsWith("/") || value.startsWith("//") || /[\\\p{Cc}]/u.test(value)) return false;
  const base = "https://aerie.invalid";
  return new URL(value, base).origin === base;
}
