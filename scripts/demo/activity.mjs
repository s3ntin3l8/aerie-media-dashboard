/**
 * What the demo's people changed, for Admin → Activity. Aerie keeps this log itself, so it goes into
 * the scratch database. The entries have the shape the app records them in (see runOperation()).
 */
import { createClient } from "@libsql/client";
import { ADMIN, USERS, titleById } from "./catalog.mjs";

const person = (username) => USERS.find((u) => u.username === username);
const title = (tmdbId) => titleById(tmdbId).title;

/** Newest first. `minutesAgo` counts back from the demo's clock: at 10:00 the newest day ends 09:42. */
export const ACTIVITY = [
  { minutesAgo: 18, who: ADMIN, action: "Remove download", serviceId: "radarr", target: title(9103) },
  { minutesAgo: 20, who: ADMIN, action: "Search for another release", serviceId: "radarr", target: title(9103) },
  { minutesAgo: 105, who: ADMIN, action: "Restart container", serviceId: "bazarr", error: "The container “bazarr” doesn’t exist." },
  { minutesAgo: 237, who: person("noah"), action: "Report problem", serviceId: "overseerr", target: `${title(9201)}, Season 2` },
  { minutesAgo: 750, who: ADMIN, action: "approve request", serviceId: "overseerr", target: title(9209) },
  { minutesAgo: 888, who: ADMIN, action: "Stop stream", serviceId: "plex", target: `${person("cleo").username}: ${title(9206)}` },
  { minutesAgo: 913, who: ADMIN, action: "Replace file", serviceId: "radarr", target: title(9104) },
  { minutesAgo: 1480, who: person("cleo"), action: "Report problem", serviceId: "overseerr", target: title(9109) },
];

/** The database must already be migrated, which it is once the admin exists. */
export async function createDemoActivity({ databaseUrl, now = Date.now() }) {
  const client = createClient({ url: databaseUrl });
  try {
    // The admin's own id, so that what they really do in the demo counts as the same person.
    const { rows } = await client.execute({ sql: "SELECT id FROM users WHERE email = ?", args: [ADMIN.email] });
    const idOf = (who) => (who === ADMIN ? (rows[0]?.id ?? ADMIN.email) : who.email);
    await client.batch(
      // Oldest first: the log is listed by id.
      [...ACTIVITY].reverse().map((e) => ({
        sql: "INSERT INTO action_log (at, user_id, user_name, action, service_id, target, ok, error) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        args: [Math.floor(now / 1000) - e.minutesAgo * 60, idOf(e.who), e.who.name, e.action, e.serviceId, e.target ?? null, e.error ? 0 : 1, e.error ?? null],
      })),
      "write",
    );
  } finally {
    client.close();
  }
}
