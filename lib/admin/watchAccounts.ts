// ============================================================
// AERIE — with which accounts a person watches (server-only)
// Read and written for Admin → People; the caller checks that it is
// an admin. Whose account is whose follows lib/data/streamOwners.ts.
// ============================================================
import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import { safeErrorText } from "@/lib/admin/operations";
import type { PersonAccounts, ServerAccount, WatchAccounts, WatchAccountsChange, WatchServer } from "@/lib/admin/watchAccountTypes";
import { linkedAccount, otherOwner, plexAccountByEmail, sameAccount, selectLinks } from "@/lib/data/streamOwners";
import { serviceOn } from "@/lib/follows/library";
import { jellyfinUsers, tautulliUsers, type PlexUserAvatar } from "@/lib/integrations/clients";
import { logText } from "@/lib/logText";

/** A refusal whose text is meant for the admin. */
export class WatchAccountError extends Error {}

/** The first of these names that isn't an e-mail address; a Plex account without a name has its address as one. */
function accountName(id: string, ...names: (string | undefined)[]): string {
  return names.map((n) => n?.trim()).find((n) => n && !n.includes("@")) ?? `Account ${id.slice(0, 8)}`;
}

const plexAccounts = (users: PlexUserAvatar[]): ServerAccount[] =>
  users.flatMap((u) => (u.userId ? [{ id: u.userId, name: accountName(u.userId, u.username, u.friendlyName), disabled: false }] : []));

const jellyfinAccounts = async (): Promise<ServerAccount[]> =>
  (await jellyfinUsers()).map((u) => ({ id: u.Id, name: accountName(u.Id, u.Name), disabled: u.Policy?.IsDisabled === true }));

const byName = (a: ServerAccount, b: ServerAccount) => a.name.localeCompare(b.name);

/** Missing when the service isn't set up, `null` when it can't be read. */
async function readServer<T>(service: "tautulli" | "jellyfin", read: () => Promise<T>): Promise<T | null | undefined> {
  if (!(await serviceOn(service))) return undefined;
  try {
    return await read();
  } catch (e) {
    console.warn(`[accounts] ${service} not read: ${logText(safeErrorText(e))}`);
    return null;
  }
}

export async function getWatchAccounts(): Promise<WatchAccounts> {
  await ensureDb();
  const [plexUsers, jellyfin, members, links] = await Promise.all([
    readServer("tautulli", tautulliUsers),
    readServer("jellyfin", jellyfinAccounts),
    db.select({ id: schema.users.id, email: schema.users.email }).from(schema.users),
    selectLinks(db),
  ]);
  const plex = plexUsers && plexAccounts(plexUsers);

  // The id as the server writes it, so that it is the one in the list.
  const chosen = (memberId: string, src: WatchServer, accounts: ServerAccount[] | null | undefined) => {
    const id = linkedAccount(links.find((l) => l.portalUserId === memberId), src);
    return id && (accounts?.find((a) => sameAccount(a.id, id))?.id ?? id);
  };
  const people = members.map(({ id }): [string, PersonAccounts] => {
    const found = plexUsers ? plexAccountByEmail(id, members, plexUsers, links) : undefined;
    return [
      id,
      {
        plex: chosen(id, "plex", plex),
        jellyfin: chosen(id, "jellyfin", jellyfin),
        plexByEmail: plex?.find((a) => a.id === found)?.name ?? null,
      },
    ];
  });
  return {
    servers: {
      ...(plex !== undefined && { plex: plex && [...plex].sort(byName) }),
      ...(jellyfin !== undefined && { jellyfin: jellyfin && [...jellyfin].sort(byName) }),
    },
    people: Object.fromEntries(people),
  };
}

const unread = (service: string) => new WatchAccountError(`${service}'s accounts couldn't be read, so nothing was changed. Try again.`);

/** The id as the server itself writes it, or a refusal. */
function known(accounts: ServerAccount[], id: string): string {
  const found = accounts.find((a) => sameAccount(a.id, id));
  if (!found) throw new WatchAccountError("The server doesn't have this account any more. Reload to see its accounts.");
  return found.id;
}

/** Throws a `WatchAccountError` for what the admin can act on. */
export async function saveWatchAccounts({ userId, plex, jellyfin }: WatchAccountsChange): Promise<void> {
  // The servers first: nothing slow may happen while the transaction is open.
  let plexUsers: PlexUserAvatar[] = [];
  const set: Partial<typeof schema.accountLinks.$inferInsert> = {};
  if (plex !== undefined) {
    if (plex !== null) {
      plexUsers = await tautulliUsers().catch(() => Promise.reject(unread("Tautulli")));
    }
    set.tautulliUserId = plex === null ? null : known(plexAccounts(plexUsers), plex);
    // It names a Plex account as well: left behind, the person would keep that one too.
    set.plexUserId = null;
  }
  if (jellyfin !== undefined) {
    set.jellyfinUserId = jellyfin === null ? null : known(await jellyfinAccounts().catch(() => Promise.reject(unread("Jellyfin"))), jellyfin);
  }

  await db.transaction(async (tx) => {
    const members = await tx.select({ id: schema.users.id, name: schema.users.name, email: schema.users.email }).from(schema.users);
    if (!members.some((m) => m.id === userId)) throw new WatchAccountError("That person no longer exists.");
    const links = await selectLinks(tx);
    for (const [src, id] of [["plex", set.tautulliUserId], ["jellyfin", set.jellyfinUserId]] as const) {
      const owner = id && otherOwner(src, id, userId, members, plexUsers, links);
      if (owner) throw new WatchAccountError(`This account already belongs to ${members.find((m) => m.id === owner)?.name ?? "someone else"}.`);
    }
    if (links.some((l) => l.portalUserId === userId)) await tx.update(schema.accountLinks).set(set).where(eq(schema.accountLinks.portalUserId, userId));
    else await tx.insert(schema.accountLinks).values({ portalUserId: userId, ...set });
  });
}
