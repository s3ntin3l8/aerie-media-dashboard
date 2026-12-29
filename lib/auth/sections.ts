// ============================================================
// AERIE — sections and permission levels (pure, client-safe)
// The vocabulary shared by the server checks and the UI. A level in
// the browser only decides what to show; the server checks every
// route and action itself (lib/auth/permissions.ts).
// ============================================================

export const SECTIONS = ["requests", "approvals", "library", "downloads", "streams", "system"] as const;
export type Section = (typeof SECTIONS)[number];

/** Lowest to highest. */
export const LEVELS = ["none", "read", "write"] as const;
export type Level = (typeof LEVELS)[number];

export type SectionLevels = Record<Section, Level>;

const everywhere = (level: Level): SectionLevels => ({
  requests: level,
  approvals: level,
  library: level,
  downloads: level,
  streams: level,
  system: level,
});

/** No access to any section. */
export const NO_LEVELS: Readonly<SectionLevels> = Object.freeze(everywhere("none"));
/** What an admin always has. */
export const ADMIN_LEVELS: Readonly<SectionLevels> = Object.freeze(everywhere("write"));

export function isSection(value: unknown): value is Section {
  return (SECTIONS as readonly unknown[]).includes(value);
}

export function isLevel(value: unknown): value is Level {
  return (LEVELS as readonly unknown[]).includes(value);
}

/** A section level that opens something. */
export interface Requirement {
  section: Section;
  level: Level;
}

/** True when `levels` grants at least `level` on `section`. */
export function atLeast(levels: Readonly<SectionLevels>, section: Section, level: Level): boolean {
  return LEVELS.indexOf(levels[section]) >= LEVELS.indexOf(level);
}

/** True when `levels` meets at least one of `needs`. */
export function meetsAny(levels: Readonly<SectionLevels>, needs: readonly Requirement[]): boolean {
  return needs.some((n) => atLeast(levels, n.section, n.level));
}
