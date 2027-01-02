/**
 * The demo's other members, so Admin → People has people to choose for. A member normally appears by
 * signing in, which the demo can't do for them, so they are written straight into the scratch database.
 * None of them can sign in (no password).
 */
import { createClient } from "@libsql/client";
import { USERS } from "./catalog.mjs";
import { JELLYFIN_ACCOUNTS } from "./jellyfin.mjs";

// In the order Admin → People lists them.
const MEMBERS = ["noah", "cleo", "milo", "ada", "jonas"];

/** The database must already be migrated, which it is once the admin exists. */
export async function createDemoMembers({ databaseUrl }) {
  const client = createClient({ url: databaseUrl });
  try {
    const members = MEMBERS.map((name) => USERS.find((u) => u.username === name));
    await client.batch(
      [
        ...members.map((u, i) => ({
          sql: "INSERT OR IGNORE INTO users (id, name, email, role, created_at) VALUES (?, ?, ?, 'user', ?)",
          // Fixed join dates, so the list keeps its order.
          args: [u.email, u.name, u.email, 1_750_000_000 + i],
        })),
        ...JELLYFIN_ACCOUNTS.map((a) => ({
          sql: "INSERT OR IGNORE INTO account_links (portal_user_id, jellyfin_user_id, linked) VALUES (?, ?, 0)",
          args: [members.find((u) => u.username === a.username).email, a.id],
        })),
      ],
      "write",
    );
  } finally {
    client.close();
  }
}
