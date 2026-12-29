/**
 * The demo's second account, a "friend": a local member that is not an admin, so a preview can show
 * what a friend really gets (the admin's "Preview as member" only changes the display).
 *
 * The app has no way to create a local member, so unlike the admin this is written straight into the
 * scratch database. It is in no group itself (local accounts carry none) and counts as the fallback
 * group, which is set to `friends` here: a fresh installation has none.
 */
import { randomBytes, scryptSync } from "node:crypto";
import { createClient } from "@libsql/client";

/** The format of lib/auth/password.ts, which is server-only TypeScript and can't be imported here. */
export function demoPasswordHash(plain) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("base64")}$${scryptSync(plain, salt, 64).toString("base64")}`;
}

/**
 * The database must already be migrated and seeded, which it is once the admin exists.
 *
 * @param {{ databaseUrl: string, login: { name: string, email: string, password: string } }} options
 */
export async function createDemoFriend({ databaseUrl, login }) {
  const client = createClient({ url: databaseUrl });
  try {
    await client.batch(
      [
        {
          sql: "INSERT INTO users (id, name, email, role, password_hash, created_at) VALUES (?, ?, ?, 'user', ?, ?)",
          args: [login.email, login.name, login.email, demoPasswordHash(login.password), Math.floor(Date.now() / 1000)],
        },
        { sql: "INSERT INTO account_links (portal_user_id, linked) VALUES (?, 0)", args: [login.email] },
        "INSERT OR REPLACE INTO deployment_settings (key, value) VALUES ('fallbackGroup', 'friends')",
      ],
      "write",
    );
  } finally {
    client.close();
  }
}
