/**
 * Why the demo's declined requests were declined: the person who asked reads it on their own
 * page. Aerie keeps this itself (Overseerr has no reason), so it goes into the scratch database.
 */
import { createClient } from "@libsql/client";
import { ADMIN } from "./catalog.mjs";

/** By request id, see REQUESTS in ./catalog.mjs: the admin's Paper Harbour and the friend's Glasswing. */
const REASONS = {
  29: "Eleven seasons is a lot of space. How about starting with the first one?",
  42: "We had it once and nobody finished it. Tell me if you really want to.",
};

/** The database must already be migrated, which it is once the admin exists. */
export async function createDemoDecisions({ databaseUrl }) {
  const client = createClient({ url: databaseUrl });
  try {
    await client.batch(
      Object.entries(REASONS).map(([id, reason]) => ({
        sql: "INSERT OR IGNORE INTO request_decisions (request_id, decision, reason, by_user_id, at) VALUES (?, 'declined', ?, ?, ?)",
        args: [Number(id), reason, ADMIN.email, 1_750_000_000],
      })),
      "write",
    );
  } finally {
    client.close();
  }
}
