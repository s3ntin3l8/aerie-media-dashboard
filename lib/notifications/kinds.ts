// ============================================================
// AERIE — the kinds of notifications (client-safe)
// Who may choose a kind. The page only shows the ones a person may
// have; the server checks the level again on saving and on sending.
// ============================================================
import { atLeast, type Requirement, type SectionLevels } from "../auth/sections";

export const NOTIFICATION_KINDS = ["requests", "follows", "announcements", "approvals", "system"] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

/** `requires: null` → everyone signed in. */
export const KIND_INFO: Record<NotificationKind, { label: string; requires: Requirement | null }> = {
  requests: { label: "My requests and reports", requires: { section: "requests", level: "write" } },
  follows: { label: "Series I follow", requires: { section: "library", level: "read" } },
  announcements: { label: "Announcements", requires: null },
  approvals: { label: "New requests and reports", requires: { section: "approvals", level: "write" } },
  system: { label: "Services and disks", requires: { section: "system", level: "write" } },
};

export function isNotificationKind(value: unknown): value is NotificationKind {
  return (NOTIFICATION_KINDS as readonly unknown[]).includes(value);
}

export function mayGetKind(levels: Readonly<SectionLevels>, kind: NotificationKind): boolean {
  const { requires } = KIND_INFO[kind];
  return !requires || atLeast(levels, requires.section, requires.level);
}
