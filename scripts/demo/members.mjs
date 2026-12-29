/**
 * The demo's other members, so Admin → Members has people to choose for. A member normally appears by
 * signing in, which the demo can't do for them, so they are written straight into the scratch database.
 * None of them can sign in (no password).
 */
import { createClient } from "@libsql/client";
import { USERS } from "./catalog.mjs";

const MEMBERS = ["ada", "milo", "cleo"];

/** The database must already be migrated, which it is once the admin exists. */
export async function createDemoMembers({ databaseUrl }) {
  const client = createClient({ url: databaseUrl });
  try {
    await client.batch(
      USERS.filter((u) => MEMBERS.includes(u.username)).map((u) => ({
        sql: "INSERT OR IGNORE INTO users (id, name, email, role, created_at) VALUES (?, ?, ?, 'user', ?)",
        // Fixed join dates, so the list keeps its order.
        args: [u.email, u.name, u.email, 1_750_000_000 + u.id],
      })),
      "write",
    );
  } finally {
    client.close();
  }
}
