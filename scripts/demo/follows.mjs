/**
 * One series the demo's admin follows, so "Series you follow" has something to show. It is not the
 * one of the `title-series` scene, which shows the button before anyone tapped it.
 */
import { createClient } from "@libsql/client";
import { ADMIN, PARTIAL, tvdbIdOf } from "./catalog.mjs";

/** The database must already be migrated and the admin exist. `now` is the demo's clock. */
export async function createDemoFollows({ databaseUrl, now = Date.now() }) {
  const client = createClient({ url: databaseUrl });
  try {
    // The visual check also runs this demo against the base branch's code, which may lack the table.
    const { rows } = await client.execute("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'series_follows'");
    if (rows.length === 0) return;
    await client.execute({
      sql: "INSERT OR IGNORE INTO series_follows (user_id, tvdb_id, created_at) SELECT id, ?, ? FROM users WHERE lower(email) = lower(?)",
      args: [tvdbIdOf(PARTIAL.tmdbId), Math.floor(now / 1000) - 86_400, ADMIN.email],
    });
  } finally {
    client.close();
  }
}
