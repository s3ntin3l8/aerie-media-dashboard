// ============================================================
// AERIE — whose stream is it? (server-only)
// A stream carries the upstream account's id. It becomes a portal member's
// only through account_links, or (Plex) through the e-mail address Tautulli
// has for that id. Names are never compared, and anything uncertain stays
// unowned: nobody may be shown someone else's stream as their own.
// ============================================================
import "server-only";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import type { NowPlaying, StreamHistoryItem } from "@/lib/types";

export interface AccountLink {
  portalUserId: string;
  plexUserId: string | null;
  tautulliUserId: string | null;
  jellyfinUserId: string | null;
}
export type WatchServer = "plex" | "jellyfin";
type Member = { id: string; email: string };
type PlexUser = { userId?: string; email?: string };

const clean = (value: string | null | undefined) => value?.trim().toLowerCase() ?? "";

/** Tautulli's `user_id` is the Plex account's id, so both columns name a Plex session's account. */
const idsOf = (link: AccountLink, src: string): string[] =>
  (src === "plex" ? [link.tautulliUserId, link.plexUserId] : src === "jellyfin" ? [link.jellyfinUserId] : [])
    .map(clean)
    .filter(Boolean);

function ownerOf(stream: Pick<NowPlaying, "src" | "sourceUserId">, members: Member[], plexUsers: PlexUser[], links: AccountLink[]): string | undefined {
  const id = clean(stream.sourceUserId);
  if (!id) return undefined;
  const linked = new Set(links.filter((l) => idsOf(l, stream.src).includes(id)).map((l) => l.portalUserId));
  // Two accounts linked to one id: say nothing rather than pick.
  if (linked.size > 0) return linked.size === 1 ? [...linked][0] : undefined;
  if (stream.src !== "plex") return undefined;

  const emails = new Set(plexUsers.filter((u) => clean(u.userId) === id).map((u) => clean(u.email)));
  const [email] = emails;
  if (emails.size !== 1 || !email) return undefined;
  if (plexUsers.some((u) => clean(u.email) === email && clean(u.userId) !== id)) return undefined;
  const matches = members.filter((m) => clean(m.email) === email);
  if (matches.length !== 1) return undefined;
  // A link by hand wins: someone linked to another Plex account is not matched here too.
  return links.some((l) => l.portalUserId === matches[0].id && idsOf(l, "plex").length > 0) ? undefined : matches[0].id;
}

const without = (links: AccountLink[], memberId: string) => links.filter((l) => l.portalUserId !== memberId);

/** The member, other than `memberId`, this account belongs to: linked to it by hand, or (Plex) found by e-mail. */
export function otherOwner(src: WatchServer, accountId: string, memberId: string, members: Member[], plexUsers: PlexUser[], links: AccountLink[]): string | undefined {
  const others = without(links, memberId);
  const linked = others.find((l) => idsOf(l, src).includes(clean(accountId)));
  if (linked) return linked.portalUserId;
  const owner = ownerOf({ src, sourceUserId: accountId }, members, plexUsers, others);
  return owner === memberId ? undefined : owner;
}

/** The id of the Plex account that is a member's by e-mail while none is linked to them by hand. */
export function plexAccountByEmail(memberId: string, members: Member[], plexUsers: PlexUser[], links: AccountLink[]): string | undefined {
  const others = without(links, memberId);
  return plexUsers.find((u) => ownerOf({ src: "plex", sourceUserId: u.userId }, members, plexUsers, others) === memberId)?.userId;
}

/** The account linked by hand, as it is stored. */
export const linkedAccount = (link: AccountLink | undefined, src: WatchServer): string | null =>
  (src === "plex" ? link?.tautulliUserId?.trim() || link?.plexUserId?.trim() : link?.jellyfinUserId?.trim()) || null;

export const sameAccount = (a: string, b: string) => clean(a) !== "" && clean(a) === clean(b);

/** `links` is null when they could not be read: an e-mail match might then overrule one, so there is none. */
export function matchStreamOwners(
  streams: NowPlaying[],
  members: Member[],
  plexUsers: PlexUser[],
  links: AccountLink[] | null,
): NowPlaying[] {
  return streams.map((stream) => {
    const portalUser = links ? ownerOf(stream, members, plexUsers, links) : undefined;
    return portalUser ? { ...stream, portalUser } : stream;
  });
}

/** Every account link, read from the database or within a transaction. Throws when it can't. */
export async function selectLinks(from: Pick<typeof db, "select">): Promise<AccountLink[]> {
  return from
    .select({
      portalUserId: schema.accountLinks.portalUserId,
      plexUserId: schema.accountLinks.plexUserId,
      tautulliUserId: schema.accountLinks.tautulliUserId,
      jellyfinUserId: schema.accountLinks.jellyfinUserId,
    })
    .from(schema.accountLinks);
}

async function readLinks(): Promise<AccountLink[] | null> {
  try {
    await ensureDb();
    return await selectLinks(db);
  } catch {
    return null;
  }
}

/** The streams with `portalUser` set where the account is certain. */
export async function withStreamOwners(streams: NowPlaying[], members: Member[], plexUsers: PlexUser[]): Promise<NowPlaying[]> {
  if (!streams.some((s) => s.sourceUserId)) return streams;
  return matchStreamOwners(streams, members, plexUsers, await readLinks());
}

/**
 * The history entries that are certainly this member's, by the same rules as a live
 * stream (Tautulli's `user_id` is a Plex account's id). `links` as in matchStreamOwners.
 */
function ownedBy(
  history: StreamHistoryItem[],
  memberId: string,
  members: Member[],
  plexUsers: PlexUser[],
  links: AccountLink[] | null,
): StreamHistoryItem[] {
  if (!links) return [];
  return history.filter(
    // 0 is Tautulli's anonymous "Local" user: nobody, as for a live stream.
    (h) => !!h.userId && ownerOf({ src: "plex", sourceUserId: String(h.userId) }, members, plexUsers, links) === memberId,
  );
}

/** `plexUsers` is null when Tautulli's user list could not be read: nothing is anyone's then. */
export async function ownHistory(
  history: StreamHistoryItem[],
  memberId: string,
  members: Member[],
  plexUsers: PlexUser[] | null,
): Promise<StreamHistoryItem[]> {
  if (!plexUsers) return [];
  return ownedBy(history, memberId, members, plexUsers, await readLinks());
}
