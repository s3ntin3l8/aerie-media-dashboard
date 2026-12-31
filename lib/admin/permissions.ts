// ============================================================
// AERIE — Admin → Permissions: shared types and wording (client-safe)
// ============================================================
import { LEVELS, type Level, type Section, type SectionLevels } from "@/lib/auth/sections";

export interface PermissionGroup {
  /** compared exactly with the OIDC groups claim */
  name: string;
  label: string | null;
  builtin: boolean;
  levels: SectionLevels;
}

export interface PermissionsData {
  /** every listed group except the admin group */
  groups: PermissionGroup[];
  fallbackGroup: string | null;
}

/** The order groups are listed in (never the admin group): Friends, then the groups an admin added,
 *  then Guests, the most usual access first. */
export function byUsualAccess(a: { name: string }, b: { name: string }): number {
  const rank = (name: string) => (name === "friends" ? 0 : name === "guests" ? 2 : 1);
  return rank(a.name) - rank(b.name) || a.name.localeCompare(b.name);
}

export type SaveResult = { ok: true } | { ok: false; error: string };

/** `streams` has nothing to change, so it stops at `read`. */
export function allowedLevels(section: Section): readonly Level[] {
  return section === "streams" ? LEVELS.filter((l) => l !== "write") : LEVELS;
}

export const LEVEL_LABELS: Record<Level, string> = { none: "None", read: "Read", write: "Write" };

/** What `read` shows, and what `write` adds to it. `streams` has no `write`. */
export const SECTION_INFO: Record<Section, { label: string; read: string; write?: string }> = {
  requests: { label: "Requests", read: "See their own requests", write: "Ask for titles and report problems" },
  approvals: { label: "Approvals", read: "See everyone’s requests and reports", write: "Approve, decline and answer them" },
  library: { label: "Library", read: "See what’s here and in which quality", write: "Add, replace and delete titles" },
  downloads: { label: "Downloads", read: "See the queue", write: "Pause, remove, block and import" },
  streams: { label: "Streams", read: "See who’s watching what" },
  system: { label: "System", read: "See if everything works", write: "See every service, restart, write announcements" },
};
