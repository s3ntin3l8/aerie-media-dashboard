// ============================================================
// AERIE — the media servers one person can watch on (server-only)
// What decides whose history somebody sees, so it fails closed:
// whose account is whose follows lib/data/streamOwners.ts (a link by
// hand, else one unambiguous e-mail address, never a name), and what
// can't be read is "unknown", neither an account nor "none".
// ============================================================
import "server-only";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { linkedAccount, matchStreamOwners, sameAccount, selectLinks, type AccountLink, type WatchServer } from "@/lib/data/streamOwners";
import { ensureDb } from "@/lib/db/bootstrap";
import { db, schema } from "@/lib/db/client";
import { cached } from "@/lib/integrations/clients/cache";
import { jellyfinUsers, tautulliCommand } from "@/lib/integrations/clients/surprise";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import type { AppUser, NowPlaying } from "@/lib/types";

/**
 * One media server and this person's account on it. Only `known` may lead to titles or a history:
 * - `known`: `accountId` is theirs. Plex: Tautulli's `user_id`. Jellyfin: the `userId` for its reads.
 * - `none`: the accounts were read, and none that is switched on is certainly theirs.
 * - `unknown`: the accounts, people or links couldn't be read. Say "unavailable", never "no account".
 */
export type ServerAccount =
  | {
      server: WatchServer;
      account: "known";
      accountId: string;
      /** Plex: the ids (`section_id`) of the libraries shared with the account; missing when Tautulli doesn't say, then all count. */
      libraries?: string[];
    }
  | { server: WatchServer; account: "none" | "unknown" };
export type KnownAccount = Extract<ServerAccount, { account: "known" }>;

interface Listed {
  userId?: string;
  email?: string;
  disabled: boolean;
  libraries?: string[];
}

const LIST_TTL = 5 * 60 * 1000;
/** An outdated list is not used while a new one is read: an account may have been switched off since. */
const FRESH = { stale: false };

/** `get_users`, as Tautulli's API reference and its users.py have it: section ids, as strings; empty when nothing is shared. */
interface TautulliAccount {
  user_id?: number | string;
  email?: string | null;
  is_active?: number | string | null;
  shared_libraries?: unknown;
}

const plexAccounts = () =>
  cached("watch:plex:accounts", LIST_TTL, async (): Promise<Listed[]> => {
    const users = await tautulliCommand<TautulliAccount[]>("get_users");
    if (!Array.isArray(users) || users.length === 0) throw new Error("tautulli lists no accounts");
    return users.map((u) => ({
      // 0 is Tautulli's "Local": nobody.
      userId: u.user_id && String(u.user_id) !== "0" ? String(u.user_id) : undefined,
      email: u.email || undefined,
      disabled: u.is_active !== undefined && Number(u.is_active) !== 1,
      libraries: u.shared_libraries === undefined ? undefined : Array.isArray(u.shared_libraries) ? u.shared_libraries.map(String) : [],
    }));
  }, FRESH);

const jellyfinAccounts = () =>
  cached("watch:jellyfin:accounts", LIST_TTL, async (): Promise<Listed[]> => {
    const users = await jellyfinUsers();
    if (!Array.isArray(users) || users.length === 0) throw new Error("jellyfin lists no accounts");
    return users.map((u) => ({ userId: u.Id, disabled: u.Policy?.IsDisabled === true }));
  }, FRESH);

interface People {
  members: { id: string; email: string }[];
  links: AccountLink[];
}

/** Throws when it can't be read: getMembers() would say there is nobody. */
async function readPeople(): Promise<People> {
  await ensureDb();
  const [members, links] = await Promise.all([db.select({ id: schema.users.id, email: schema.users.email }).from(schema.users), selectLinks(db)]);
  return { members, links };
}

/** The account that is certainly this person's. The switched off ones take part in the matching, so they can't hide a doubt. */
function accountOf(userId: string, server: WatchServer, accounts: Listed[], { members, links }: People): ServerAccount {
  const streams = accounts.filter((a) => a.userId).map((a) => ({ src: server, sourceUserId: a.userId }) as NowPlaying);
  const owned = matchStreamOwners(streams, members, accounts, links).filter((s) => s.portalUser === userId);
  const ids = owned.map((s) => s.sourceUserId!).filter((id) => !accounts.some((a) => a.disabled && sameAccount(a.userId ?? "", id)));
  // An older link can name two Plex accounts: then the one Admin → People shows.
  const shown = linkedAccount(links.find((l) => l.portalUserId === userId), server);
  const accountId = ids.find((id) => sameAccount(id, shown ?? "")) ?? ids[0];
  if (!accountId) return { server, account: "none" };
  const libraries = accounts.find((a) => a.userId === accountId)?.libraries;
  return { server, account: "known", accountId, ...(libraries && { libraries }) };
}

/**
 * The media servers that are set up, switched on and visible to this person, Plex first, each with their
 * account on it. One that is missing isn't theirs to know about, so never name it. Plex needs its own entry,
 * which carries the visibility, and Tautulli, which has the accounts. An admin who previews as a member
 * (`viewerFor()`) sees a friend's servers with their own accounts. Throws only when the services can't be listed.
 */
export async function watchServers(user: Pick<AppUser, "id" | "role" | "groups">): Promise<ServerAccount[]> {
  const [sees, configs] = await Promise.all([getServiceAccess(user), getServiceConfigs()]);
  const config = (id: string) => configs.find((c) => c.id === id && c.active);
  const reads = async (id: string) => !!config(id) && (await getServiceSecret(id)) != null;
  const shown = (id: WatchServer) => {
    const c = config(id);
    return !!c && sees(c);
  };
  const [plex, jellyfin] = await Promise.all([shown("plex") && reads("tautulli"), shown("jellyfin") && reads("jellyfin")]);
  const open: [WatchServer, () => Promise<Listed[]>][] = [];
  if (plex) open.push(["plex", plexAccounts]);
  if (jellyfin) open.push(["jellyfin", jellyfinAccounts]);
  if (open.length === 0) return [];

  const people = readPeople();
  return Promise.all(
    open.map(async ([server, list]): Promise<ServerAccount> => {
      try {
        const [accounts, known] = await Promise.all([list(), people]);
        return accountOf(user.id, server, accounts, known);
      } catch (e) {
        console.warn(`[watch] ${server} accounts not readable: ${e instanceof Error ? e.message : String(e)}`);
        return { server, account: "unknown" };
      }
    }),
  );
}
