/**
 * The demo's groups for Admin → Permissions: Helpers, added by the admin, beside the built-in Friends
 * and Guests, and the apps each of them sees. Friends and Guests keep their default levels, and Friends
 * the default apps, so the friend of a branch preview (./friend.mjs) sees what they saw before.
 */
import { createClient } from "@libsql/client";

const HELPERS = "media-helpers";

const LEVELS = { requests: "write", approvals: "write", library: "read", downloads: "write", streams: "read", system: "write" };

/** Services a group doesn't get although their category is shown to members by default. */
const HIDDEN = [
  [HELPERS, "audiobookshelf"],
  [HELPERS, "jellyfin"],
  ["guests", "audiobookshelf"],
  ["guests", "overseerr"],
  ["guests", "jellyfin"],
];

/** The database must already be migrated and seeded, which it is once the admin exists. */
export async function createDemoGroups({ databaseUrl }) {
  const client = createClient({ url: databaseUrl });
  try {
    await client.batch(
      [
        { sql: "INSERT OR IGNORE INTO groups (name, label) VALUES (?, 'Helpers')", args: [HELPERS] },
        ...Object.entries(LEVELS).map(([section, level]) => ({
          sql: "INSERT OR REPLACE INTO section_permissions (group_name, section, level) VALUES (?, ?, ?)",
          args: [HELPERS, section, level],
        })),
        ...HIDDEN.map(([group, service]) => ({
          sql: "INSERT OR REPLACE INTO service_visibility (service_id, group_name, visible) VALUES (?, ?, 0)",
          args: [service, group],
        })),
      ],
      "write",
    );
  } finally {
    client.close();
  }
}
