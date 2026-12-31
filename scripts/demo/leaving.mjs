/**
 * "Leaving soon" and "Please keep" in the demo: the admin has marked a movie and a series, another was
 * marked long enough ago that nobody asked to keep it, and one of the members protects one. The
 * Cartographer's Daughter stays unmarked, so marking can be tried. Aerie keeps all of this itself, so it goes into
 * the scratch database. `now` is the demo's clock.
 *
 * The visual check also runs this demo against the base branch's code (`baseHarness` in
 * visual/scenes.json), which may not have the tables, see ./decisions.mjs.
 */
import { createClient } from "@libsql/client";
import { ADMIN, USERS, tvdbIdOf } from "./catalog.mjs";

const DAY = 86_400;

/**
 * Winter Signal is also one the admin asked for, long ago, so it shows on their Requests page. Only the
 * full list of requests has it (like the other old ones in ./space.mjs); someone else asked first, so
 * nothing about who asked changes.
 */
export const leavingRequests = () => [{ id: 15, tmdbId: 9111, userId: ADMIN.id, status: 2, mediaStatus: 5, ageHours: 12_500 }];

/** Days from now until each leaves; the last one is past. */
const MARKED = [
  { kind: "movie", id: 9111, title: "Winter Signal", days: 9 },
  { kind: "series", id: tvdbIdOf(9210), title: "The Understudies", days: 12 },
  { kind: "movie", id: 9108, title: "The Far Quay", days: -2 },
];

export async function createDemoLeaving({ databaseUrl, now = Date.now() }) {
  const at = Math.floor(now / 1000);
  const keeper = USERS.find((u) => u.username === "ada");
  const client = createClient({ url: databaseUrl });
  try {
    const { rows } = await client.execute("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'leaving_titles'");
    if (rows.length === 0) return;
    await client.batch(
      [
        ...MARKED.map(({ kind, id, title, days }) => ({
          sql: "INSERT OR IGNORE INTO leaving_titles (kind, external_id, title, marked_by, marked_at, until) VALUES (?, ?, ?, ?, ?, ?)",
          args: [kind, id, title, ADMIN.email, at + (days - 14) * DAY, at + days * DAY],
        })),
        {
          sql: "INSERT OR IGNORE INTO kept_titles (kind, external_id, title, user_id, kept_at, until) VALUES ('movie', 9105, 'Second Harvest', ?, ?, ?)",
          args: [keeper.email, at - 30 * DAY, at + 335 * DAY],
        },
      ],
      "write",
    );
  } finally {
    client.close();
  }
}
