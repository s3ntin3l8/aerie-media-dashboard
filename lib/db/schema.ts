// ============================================================
// AERIE — SQLite schema (Drizzle)
// Stores portal *config* (services, visibility, links, prefs).
// Runtime health/stats are read live from monitoring, never stored.
// ============================================================
import { sqliteTable, text, integer, primaryKey, index, uniqueIndex } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import type { Level, Section } from "../auth/sections";
import type { NotificationKind } from "../notifications/kinds";
import type { FileFacts, LanguageWarning } from "../media/fileFactTypes";
import type { MonitoredBefore, ReplacedFile, ReplacementFileState, ReplacementSource } from "../media/replacementTypes";

// Service registry (config only; status/uptime come from Gatus at runtime).
export const services = sqliteTable("services", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  cat: text("cat").notNull(), // stream | request | automation | monitor | infra
  icon: text("icon").notNull(),
  logoSlug: text("logo_slug"),
  embeddable: integer("embeddable", { mode: "boolean" }).notNull().default(false),
  central: integer("central", { mode: "boolean" }).notNull().default(false),
  centralLabel: text("central_label"),
  host: text("host").notNull(),
  /** public base URL (scheme + host) — used for the iframe embed / launch link (defaults to https://host) */
  baseUrl: text("base_url"),
  /** optional internal/LAN URL the server uses for API calls; falls back to baseUrl when null */
  internalUrl: text("internal_url"),
  version: text("version"),
  note: text("note"),
  sortOrder: integer("sort_order").notNull().default(0),
  monitoringKey: text("monitoring_key"),
  /** optional LogQL stream selector for the admin Loki logs viewer; blank → inferred {container="<id>"} */
  lokiQuery: text("loki_query"),
  /** Docker/Portainer container name for the admin-only restart control; null → not restartable */
  containerName: text("container_name"),
  /** Portainer endpoint (environment) id the container lives on; null → auto-resolve (single endpoint) */
  portainerEndpointId: text("portainer_endpoint_id"),
  /** skip TLS cert verification for this service's server-side API calls (self-signed LAN hosts, e.g. Unraid) */
  insecureTls: integer("insecure_tls", { mode: "boolean" }).notNull().default(false),
  /** false → service is fully disabled: hidden from every end-user surface and never polled (config kept) */
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  /** true → keep this embeddable service's iframe mounted (hidden) after first open, so switching
   *  between services preserves its in-app state instead of reloading. No-op for non-embeddable services. */
  keepAlive: integer("keep_alive", { mode: "boolean" }).notNull().default(false),
});

// Encrypted per-service secrets (API keys/tokens). AES-256-GCM at rest.
export const serviceSecrets = sqliteTable("service_secrets", {
  serviceId: text("service_id")
    .notNull()
    .references(() => services.id, { onDelete: "cascade" }),
  kind: text("kind").notNull().default("apiKey"), // apiKey | token | password
  iv: text("iv").notNull(),
  authTag: text("auth_tag").notNull(),
  ciphertext: text("ciphertext").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
}, (t) => [primaryKey({ columns: [t.serviceId, t.kind] })]);

// Authentik groups mirrored for the visibility matrix.
export const groups = sqliteTable("groups", {
  name: text("name").primaryKey(),
  label: text("label"),
});

// Which group can see which service.
export const serviceVisibility = sqliteTable("service_visibility", {
  serviceId: text("service_id")
    .notNull()
    .references(() => services.id, { onDelete: "cascade" }),
  groupName: text("group_name")
    .notNull()
    .references(() => groups.name, { onDelete: "cascade" }),
  visible: integer("visible", { mode: "boolean" }).notNull().default(true),
}, (t) => [primaryKey({ columns: [t.serviceId, t.groupName] })]);

// Which level (none | read | write) a group has on a section (lib/auth/sections.ts).
export const sectionPermissions = sqliteTable("section_permissions", {
  groupName: text("group_name")
    .notNull()
    .references(() => groups.name, { onDelete: "cascade" }),
  section: text("section").$type<Section>().notNull(),
  level: text("level").$type<Level>().notNull().default("none"),
}, (t) => [primaryKey({ columns: [t.groupName, t.section] })]);

// Portal users. Mirrored from the OIDC provider, or created locally
// (with a password hash) via the first-run admin setup when OIDC is off.
export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  role: text("role").notNull().default("user"),
  /** The groups of the person's last session, as JSON: background work has no session to read them
   *  from. null → not seen since the column exists, which counts as no access (lib/auth/storedViewer.ts). */
  groups: text("groups", { mode: "json" }).$type<string[]>(),
  passwordHash: text("password_hash"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
// Expression index: LOWER(email) matches getUserByEmail()'s WHERE clause so the
// lookup is index-backed even when OIDC emails are stored in mixed case.
}, (t) => [index("users_email_idx").on(sql`lower(${t.email})`)]);

// Maps a portal user to their identity in each upstream (keyed by upstream
// user IDs, NOT email — see plan §Identity linking).
export const accountLinks = sqliteTable("account_links", {
  portalUserId: text("portal_user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  plexUserId: text("plex_user_id"),
  jellyfinUserId: text("jellyfin_user_id"),
  overseerrUserId: text("overseerr_user_id"),
  tautulliUserId: text("tautulli_user_id"),
  linked: integer("linked", { mode: "boolean" }).notNull().default(false),
});

// Per-user UI preferences.
export const preferences = sqliteTable("preferences", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  theme: text("theme").notNull().default("dark"),
  favorites: text("favorites"), // JSON array of service ids
  dashboards: text("dashboards"), // JSON { admin: Tile[], user: Tile[] } — modular homescreen layout per role
  hiddenAnnouncements: text("hidden_announcements"), // JSON array of announcement ids hidden on Discover
  dismissedProblems: text("dismissed_problems"), // JSON Dismissal[] (lib/dismissals.ts): System's problems this person put away
});

// Deployment-wide key-value settings (not per-user).
export const deploymentSettings = sqliteTable("deployment_settings", {
  key:   text("key").primaryKey(),
  value: text("value").notNull(),
});

// Operations that changed another service, and who ran them. No foreign keys, so entries
// outlive deleted users and services. Trimmed to the newest 1000 rows on write.
export const actionLog = sqliteTable("action_log", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  at: integer("at", { mode: "timestamp" }).notNull(),
  userId: text("user_id").notNull(),
  userName: text("user_name").notNull(),
  action: text("action").notNull(),
  serviceId: text("service_id").notNull(),
  target: text("target"),
  ok: integer("ok", { mode: "boolean" }).notNull(),
  error: text("error"),
});

// The latest decision on a media request, with the reason its requester gets to read. `requestId`
// is the request's number in Overseerr. No foreign key, so a decision outlives a deleted user.
export const requestDecisions = sqliteTable("request_decisions", {
  requestId: integer("request_id").primaryKey(),
  decision: text("decision").$type<"approved" | "declined">().notNull(),
  reason: text("reason"),
  byUserId: text("by_user_id").notNull(),
  at: integer("at", { mode: "timestamp" }).notNull(),
});

// Messages to everyone, and planned maintenance. Times are UTC; without an end one stays until
// it is removed. No foreign key, as above.
export const announcements = sqliteTable("announcements", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  text: text("text").notNull(), // at most 280 characters, checked by the action
  startsAt: integer("starts_at", { mode: "timestamp" }).notNull(),
  endsAt: integer("ends_at", { mode: "timestamp" }),
  maintenance: integer("maintenance", { mode: "boolean" }).notNull().default(false),
  /** Also sent to people's devices, once, when it starts. */
  notify: integer("notify", { mode: "boolean" }).notNull().default(false),
  createdBy: text("created_by").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

// Browsers that get notifications. `endpoint` and `keys` come from the browser: the endpoint is
// checked before every request to it, and neither is logged or sent to anyone else.
export const pushDevices = sqliteTable("push_devices", {
  id: text("id").primaryKey(), // random, the only thing the browser gets to name a device by
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  endpoint: text("endpoint").notNull(),
  keys: text("keys", { mode: "json" }).$type<{ p256dh: string; auth: string }>().notNull(),
  name: text("name").notNull(),
  kinds: text("kinds", { mode: "json" }).$type<NotificationKind[]>().notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  lastOkAt: integer("last_ok_at", { mode: "timestamp" }),
}, (t) => [uniqueIndex("push_devices_endpoint_idx").on(t.endpoint), index("push_devices_user_idx").on(t.userId)]);

// What the background jobs (lib/background/) have seen and already reported, so that a restart
// repeats nothing. Keys start with the job's name.
export const backgroundState = sqliteTable("background_state", {
  key: text("key").primaryKey(),
  value: text("value", { mode: "json" }).$type<unknown>().notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

// Who wants to hear about new episodes of a series.
export const seriesFollows = sqliteTable("series_follows", {
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  tvdbId: integer("tvdb_id").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.tvdbId] }), index("series_follows_tvdb_idx").on(t.tvdbId)]);

// Files replaced with a hand-picked release (or brought back), followed by a background job. Written
// before anything is sent, so a restart sees what may already have happened. Titles go by their
// public id: `externalId` is the TMDB id of a movie, the TVDB id of a series. No foreign key.
export const replacements = sqliteTable("replacements", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  source: text("source").$type<ReplacementSource>().notNull().default("release"),
  /** With source `restore`: the replacement whose old file is brought back. */
  restoreOf: integer("restore_of"),
  kind: text("kind").$type<"movie" | "series">().notNull(),
  externalId: integer("external_id").notNull(),
  title: text("title").notNull(),
  /** Series only. */
  season: integer("season"),
  /** Episode numbers, when it isn't the whole season. */
  episodes: text("episodes", { mode: "json" }).$type<number[]>(),
  serviceId: text("service_id").$type<"radarr" | "sonarr">().notNull(),
  /** The movie's or series' id in Radarr or Sonarr. */
  recordId: integer("record_id").notNull(),
  /** The files it replaces, as they were. */
  oldFiles: text("old_files", { mode: "json" }).$type<ReplacedFile[]>().notNull(),
  releaseTitle: text("release_title").notNull(),
  releaseSize: integer("release_size").notNull(),
  releaseScore: integer("release_score"),
  /** What the person confirmed about the languages at the start; null when there was nothing. */
  languageWarnings: text("language_warnings", { mode: "json" }).$type<LanguageWarning>(),
  /** The files that came instead, read after the import. */
  newFiles: text("new_files", { mode: "json" }).$type<{ fileId: number; facts: FileFacts }[]>(),
  /** The newest history record before the grab: the grab is newer. */
  historyAfter: integer("history_after"),
  downloadId: text("download_id"),
  /** Set before the import is sent, so a restart doesn't send it twice. */
  importSentAt: integer("import_sent_at", { mode: "timestamp" }),
  importCommandId: integer("import_command_id"),
  state: text("state").$type<ReplacementFileState>().notNull(),
  reason: text("reason"),
  /** Whether there was a recycle bin at the start; null when that couldn't be read. */
  recycleBin: integer("recycle_bin", { mode: "boolean" }),
  monitoredBefore: text("monitored_before", { mode: "json" }).$type<MonitoredBefore>().notNull(),
  /** "Keep this version": false once upgrades are allowed again. */
  keep: integer("keep", { mode: "boolean" }).notNull().default(true),
  byUserId: text("by_user_id").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  finishedAt: integer("finished_at", { mode: "timestamp" }),
}, (t) => [index("replacements_title_idx").on(t.kind, t.externalId), index("replacements_state_idx").on(t.state)]);

// How full each disk was, once a day (UTC, "2026-12-30"), for 180 days. `disk` is the key the job
// `disks` knows it by, which stays the same when a source names the disk differently.
export const diskHistory = sqliteTable("disk_history", {
  disk: text("disk").notNull(),
  day: text("day").notNull(),
  usedBytes: integer("used_bytes").notNull(),
  totalBytes: integer("total_bytes").notNull(),
}, (t) => [primaryKey({ columns: [t.disk, t.day] })]);

// Titles announced as leaving soon. Nothing is removed when `until` is over: someone has to confirm it.
export const leavingTitles = sqliteTable("leaving_titles", {
  kind: text("kind").$type<"movie" | "series">().notNull(),
  externalId: integer("external_id").notNull(),
  title: text("title").notNull(),
  markedBy: text("marked_by").notNull(),
  markedAt: integer("marked_at", { mode: "timestamp" }).notNull(),
  until: integer("until", { mode: "timestamp" }).notNull(),
}, (t) => [primaryKey({ columns: [t.kind, t.externalId] })]);

// Titles someone asked to keep. Protected until `until`; one person per title.
export const keptTitles = sqliteTable("kept_titles", {
  kind: text("kind").$type<"movie" | "series">().notNull(),
  externalId: integer("external_id").notNull(),
  title: text("title").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  keptAt: integer("kept_at", { mode: "timestamp" }).notNull(),
  until: integer("until", { mode: "timestamp" }).notNull(),
}, (t) => [primaryKey({ columns: [t.kind, t.externalId] }), index("kept_titles_user_idx").on(t.userId)]);

// Requests whose title was removed through Aerie. Overseerr deletes them with the title's media
// entry, and "Earlier" still lists them (lib/media/removedRequests.ts). Never an e-mail address.
export const removedRequests = sqliteTable("removed_requests", {
  /** The request's number in Overseerr. */
  requestId: integer("request_id").primaryKey(),
  kind: text("kind").$type<"movie" | "series">().notNull(),
  tmdbId: integer("tmdb_id").notNull(),
  title: text("title").notNull(),
  year: integer("year"),
  seasons: text("seasons", { mode: "json" }).$type<number[]>(),
  /** The requester in Overseerr. */
  userId: integer("user_id"),
  userName: text("user_name"),
  askedAt: integer("asked_at", { mode: "timestamp_ms" }),
  removedAt: integer("removed_at", { mode: "timestamp" }).notNull(),
});

export type RemovedRequestRow = typeof removedRequests.$inferSelect;
export type ReplacementRow = typeof replacements.$inferSelect;
export type DiskHistoryRow = typeof diskHistory.$inferSelect;
export type LeavingTitleRow = typeof leavingTitles.$inferSelect;
export type KeptTitleRow = typeof keptTitles.$inferSelect;
export type RequestDecisionRow = typeof requestDecisions.$inferSelect;
export type AnnouncementRow = typeof announcements.$inferSelect;
export type ServiceRow = typeof services.$inferSelect;
export type UserRow = typeof users.$inferSelect;
export type AccountLinkRow = typeof accountLinks.$inferSelect;
export type DeploymentSettingRow = typeof deploymentSettings.$inferSelect;
