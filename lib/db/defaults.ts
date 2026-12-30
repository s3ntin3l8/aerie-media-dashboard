// ============================================================
// AERIE — minimal structural defaults seeded on first boot.
// (Not mock data — just the visibility groups the Admin UI needs.
// Services and users come from the YAML config + the Admin UI.)
// ============================================================
import type { SectionLevels } from "../auth/sections";

/** The admin group's name. Read on each call, so scripts/seed.ts gets it without lib/env. */
export const adminGroupName = (): string => process.env.AERIE_ADMIN_GROUP?.trim() || "admins";

/** The built-in groups: the admin group under its configured name, and the two member groups. */
export const defaultGroups = (): [string, string][] => [
  [adminGroupName(), "Admins"],
  ["friends", "Friends"],
  ["guests", "Guests"],
];

/** Section levels of the built-in member groups on a new installation. Admins always have
 *  `write` everywhere, so they have no rows. */
export const DEFAULT_SECTION_LEVELS: Record<"friends" | "guests", SectionLevels> = {
  friends: { requests: "write", approvals: "none", library: "read", downloads: "none", streams: "none", system: "read" },
  guests: { requests: "none", approvals: "none", library: "none", downloads: "none", streams: "none", system: "none" },
};

/** Deployment setting: the group that people in no listed group count as. Unset → no access. */
export const FALLBACK_GROUP_SETTING = "fallbackGroup";
