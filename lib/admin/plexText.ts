// ============================================================
// AERIE — what Plex's numbers say in words (pure, client-safe)
// ============================================================

/** `days` is Plex's `/butler` interval: a count of days, not seconds. */
export function howOften(days: number, enabled: boolean): string {
  if (!enabled) return "Turned off in Plex";
  if (days < 1) return "Not scheduled";
  if (days === 1) return "Daily";
  if (days === 7) return "Weekly";
  return days % 7 === 0 ? `Every ${days / 7} weeks` : `Every ${days} days`;
}

const ago = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"} ago`;

/** `scannedAt` is epoch seconds, absent when Plex never said. */
export function lastScan(scannedAt: number | undefined, now = Date.now()): string {
  if (!scannedAt) return "Never";
  const minutes = Math.floor((now / 1000 - scannedAt) / 60);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return ago(minutes, "minute");
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return ago(hours, "hour");
  return hours < 48 ? "Yesterday" : ago(Math.floor(hours / 24), "day");
}

const KINDS: Record<string, string> = { movie: "Movies", show: "Series", artist: "Music", photo: "Photos" };
export const libraryKind = (type: string): string => KINDS[type] ?? "Library";
