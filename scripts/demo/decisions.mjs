/**
 * Why the demo's declined requests were declined: the person who asked reads it on their own
 * page. Aerie keeps this itself (Overseerr has no reason), so it goes into the scratch database.
 */
import { createClient } from "@libsql/client";
import { ADMIN, REQUESTS } from "./catalog.mjs";
import { LONG_AGO, LONG_AGO_DECISIONS } from "./history.mjs";

/** By request id, see REQUESTS in ./catalog.mjs: the admin's Paper Harbour and the friend's Glasswing. */
const REASONS = {
  29: "Eleven seasons is a lot of space. How about starting with the first one?",
  42: "We had it once and nobody finished it. Tell me if you really want to.",
};

/**
 * The database must already be migrated, which it is once the admin exists. `now` is the demo's
 * clock: a declined request is only shown for a while after it was decided.
 *
 * The visual check also runs this demo against the base branch's code (`baseHarness` in
 * visual/scenes.json). A base from before the table existed has no reasons to show, so they are skipped.
 */
export async function createDemoDecisions({ databaseUrl, now = Date.now() }) {
  /** Decided half way between asking and now. */
  const decidedAt = (id) => Math.floor(now / 1000 - ([...REQUESTS, ...LONG_AGO].find((r) => r.id === id).ageHours * 3600) / 2);
  const client = createClient({ url: databaseUrl });
  try {
    const { rows } = await client.execute("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'request_decisions'");
    if (rows.length === 0) return;
    await client.batch(
      [...Object.entries(REASONS).map(([id, reason]) => ({ id: Number(id), decision: "declined", reason })), ...LONG_AGO_DECISIONS].map((d) => ({
        sql: "INSERT OR IGNORE INTO request_decisions (request_id, decision, reason, by_user_id, at) VALUES (?, ?, ?, ?, ?)",
        args: [d.id, d.decision, d.reason ?? null, ADMIN.email, decidedAt(d.id)],
      })),
      "write",
    );
  } finally {
    client.close();
  }
}
