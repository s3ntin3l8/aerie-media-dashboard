// ============================================================
// AERIE — job `requests`: who is who (server-only)
// An Overseerr account is the portal user linked to it, else the one
// person with its e-mail address. Two people for one account means
// nobody.
// ============================================================
import "server-only";
import { storedViewers } from "@/lib/auth/storedViewer";
import { db, schema } from "@/lib/db/client";
import { overseerrUsers, type OverseerrUser } from "@/lib/integrations/clients/overseerr";
import type { AppUser } from "@/lib/types";

export interface People {
  all: AppUser[];
  byId: Map<string, AppUser>;
  /** The portal user of an Overseerr account; undefined without one match. */
  of(account: number | undefined): AppUser | undefined;
  /** Everyone who might be that account, to leave them out. */
  maybe(account: number | undefined): string[];
}

const email = (value: string | undefined) => value?.trim().toLowerCase() || undefined;

export function matchPeople(users: AppUser[], accounts: OverseerrUser[], links: ReadonlyMap<string, number>): People {
  const emails = new Map<string, number[]>();
  for (const a of accounts) {
    const key = email(a.email);
    if (key) emails.set(key, [...(emails.get(key) ?? []), a.id]);
  }
  const linked = new Map<number, string[]>();
  const guessed = new Map<number, string[]>();
  for (const user of users) {
    const link = links.get(user.id);
    const found = link ? [link] : (emails.get(email(user.email) ?? "") ?? []);
    const into = link ? linked : guessed;
    for (const account of found) into.set(account, [...(into.get(account) ?? []), user.id]);
  }
  const byId = new Map(users.map((u) => [u.id, u]));
  // An address two accounts share doesn't say which one the person is.
  const clear = (account: number) => {
    const key = email(accounts.find((a) => a.id === account)?.email);
    return key !== undefined && emails.get(key)!.length === 1;
  };
  return {
    all: users,
    byId,
    of(account) {
      if (account === undefined) return undefined;
      const own = linked.get(account);
      if (own) return own.length === 1 ? byId.get(own[0]) : undefined;
      const guess = guessed.get(account);
      return guess?.length === 1 && clear(account) ? byId.get(guess[0]) : undefined;
    },
    maybe(account) {
      if (account === undefined) return [];
      return [...(linked.get(account) ?? []), ...(guessed.get(account) ?? [])];
    },
  };
}

/** Throws when anything can't be read: an e-mail match must not stand in for an unread link. */
export async function readPeople(): Promise<People> {
  const [users, accounts, rows] = await Promise.all([storedViewers(), overseerrUsers(), db.select().from(schema.accountLinks)]);
  const links = new Map(rows.flatMap((r) => (Number(r.overseerrUserId) > 0 ? [[r.portalUserId, Number(r.overseerrUserId)] as const] : [])));
  return matchPeople(users, accounts, links);
}
