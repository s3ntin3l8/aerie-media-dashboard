/**
 * The demo's Jellyfin: accounts and nothing else, so Admin → People has a second server to choose from.
 * Two members (see ./members.mjs) are linked to theirs; one account is switched off.
 */
import { createClient } from "@libsql/client";
import { USERS } from "./catalog.mjs";

const idOf = (n) => `de30000000000000000000000000000${n}`;

const account = (username, n) => ({ username, id: idOf(n) });

/** The members with an account here, by their username in the catalogue. */
export const JELLYFIN_ACCOUNTS = USERS.filter((u) => ["cleo", "milo"].includes(u.username)).map((u) => account(u.username, u.id));

const SWITCHED_OFF = account("guest", 9);

/** `GET` answers; undefined for what this server doesn't know. */
export function jellyfin(method, path) {
  if (method !== "GET") return undefined;
  if (path === "Users") {
    return [...JELLYFIN_ACCOUNTS, SWITCHED_OFF].map((a) => ({ Id: a.id, Name: a.username, Policy: { IsDisabled: a === SWITCHED_OFF } }));
  }
  if (path === "Sessions") return [];
  if (path === "Items") return { Items: [], TotalRecordCount: 0 };
  if (path === "System/Info") return { Version: "10.10.6" };
  return undefined;
}

/**
 * Switches one of the demo's services on or off in its database, as Admin → Services does. True when that
 * changed something; the app then notices within its 5 s registry cache.
 */
export async function switchDemoService({ databaseUrl, id, on }) {
  const client = createClient({ url: databaseUrl });
  try {
    const { rowsAffected } = await client.execute({ sql: "UPDATE services SET active = ? WHERE id = ? AND active <> ?", args: [on ? 1 : 0, id, on ? 1 : 0] });
    return rowsAffected > 0;
  } finally {
    client.close();
  }
}
