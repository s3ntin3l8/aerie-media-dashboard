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
  adminGroup: { name: string; label: string | null };
  /** every listed group except the admin group */
  groups: PermissionGroup[];
  fallbackGroup: string | null;
}

export type SaveResult = { ok: true } | { ok: false; error: string };

/** `streams` has nothing to change, so it stops at `read`. */
export function allowedLevels(section: Section): readonly Level[] {
  return section === "streams" ? LEVELS.filter((l) => l !== "write") : LEVELS;
}

export const LEVEL_LABELS: Record<Level, string> = { none: "None", read: "Read", write: "Write" };

export const SECTION_INFO: Record<Section, { label: string; text: string }> = {
  requests: { label: "Requests", text: "Read shows their own requests; Write also lets them ask for titles, change or cancel those requests and report problems." },
  approvals: { label: "Approvals", text: "Read shows everyone's requests and reports; Write also lets them approve, decline and answer reports." },
  library: { label: "Library", text: "Read shows what's here and in which quality; Write also lets them monitor, search, replace, add and delete titles." },
  downloads: { label: "Downloads", text: "Read shows the queue; Write also lets them pause, remove, block and import." },
  streams: { label: "Streams", text: "Read shows who's watching what; there is nothing to write." },
  system: { label: "System", text: "Read shows the simple status; Write also shows every service and the server, and lets them restart services and write announcements." },
};
