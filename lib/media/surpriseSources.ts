// ============================================================
// AERIE — "Surprise me": the library and one person's history
// (server-only). Plex through Tautulli, or Jellyfin. Whose
// account is whose is decided as for streams: an account link,
// else one unambiguous e-mail address, never a name. When that
// is uncertain the history counts as unreadable.
// ============================================================
import "server-only";
import { serviceClient } from "@/lib/integrations/serviceClient";
import { cached } from "@/lib/integrations/clients/cache";
import { tautulliUsers } from "@/lib/integrations/clients";
import { getMembers } from "@/lib/integrations/registry";
import { withStreamOwners } from "@/lib/data/streamOwners";
import type { SurpriseKind, SurpriseTitle } from "@/lib/media/surpriseTypes";
import type { NowPlaying } from "@/lib/types";

const PAGE = 1000;
const HISTORY_MAX = 10_000;
const LIST_TTL = 10 * 60 * 1000;
const HISTORY_TTL = 5 * 60 * 1000;
const DETAIL_TTL = 60 * 60 * 1000;
/** How many of the latest watched titles say what somebody likes at the moment. */
const RECENT = 5;

export interface Candidate {
  /** the library's own id */
  key: string;
  genres?: string[];
}
export interface SurpriseHistory {
  watched: Set<string>;
  /** false when there is more history than was read */
  complete: boolean;
  genres(): Promise<string[]>;
}
export interface SurpriseLibrary {
  /** what the browser may know a title as */
  publicId(key: string): string;
  history: SurpriseHistory | null;
  pages(): Promise<(() => Promise<Candidate[]>)[]>;
  /** null when it can't be watched */
  details(key: string): Promise<(SurpriseTitle & { genres: string[] }) | null>;
}

/** The person's ids on a media server, from that server's list of accounts. */
async function accountsOf(userId: string, src: "plex" | "jellyfin", accounts: { userId?: string; email?: string }[]): Promise<string[]> {
  const streams = accounts.filter((a) => a.userId).map((a) => ({ src, sourceUserId: a.userId }) as NowPlaying);
  const owned = await withStreamOwners(streams, await getMembers(), accounts);
  return owned.filter((s) => s.portalUser === userId).map((s) => s.sourceUserId!);
}

// ── Plex, through Tautulli ──────────────────────────────────

async function tautulli<T>(cmd: string, params: Record<string, string | number> = {}): Promise<T> {
  const { apiKey, json } = await serviceClient("tautulli");
  const query = new URLSearchParams({ apikey: apiKey, cmd, ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])) });
  const reply = await json<{ response: { result?: string; data?: T } }>(`/api/v2?${query}`, { timeoutMs: 10_000 });
  if (reply.response?.result === "error" || reply.response?.data == null) throw new Error(`tautulli ${cmd} failed`);
  return reply.response.data;
}

interface PlayRow {
  rating_key?: number | string;
  grandparent_rating_key?: number | string;
  watched_status?: number;
  date?: number;
}

/** One person's plays: a movie counts when (nearly) finished, a series once any episode was played. */
function plays(account: string, kind: SurpriseKind) {
  return cached(`surprise:tautulli:history:${account}:${kind}`, HISTORY_TTL, async () => {
    const data = await tautulli<{ recordsFiltered?: number; data?: PlayRow[] }>("get_history", {
      user_id: account,
      media_type: kind === "movie" ? "movie" : "episode",
      length: HISTORY_MAX,
      order_column: "date",
      order_dir: "desc",
    });
    const rows = (data.data ?? []).flatMap((r) => {
      const key = kind === "movie" ? r.rating_key : r.grandparent_rating_key;
      return key && (kind === "series" || (r.watched_status ?? 0) >= 0.75) ? [{ key: String(key), at: r.date ?? 0 }] : [];
    });
    return { rows, complete: (data.recordsFiltered ?? 0) <= HISTORY_MAX };
  });
}

interface Metadata {
  rating_key?: string | number;
  title?: string;
  year?: string | number;
  summary?: string;
  duration?: string | number;
  genres?: string[];
  thumb?: string;
  art?: string;
}
const metadata = (key: string) => cached(`surprise:tautulli:meta:${key}`, DETAIL_TTL, () => tautulli<Metadata>("get_metadata", { rating_key: key }));

async function tautulliHistory(userId: string, kind: SurpriseKind): Promise<SurpriseHistory | null> {
  try {
    const accounts = await accountsOf(userId, "plex", await tautulliUsers());
    if (accounts.length === 0) return null;
    // What was watched lately is of both kinds: it says what somebody is in the mood for.
    const read = await Promise.all(accounts.flatMap((a) => [plays(a, "movie"), plays(a, "series")]));
    const own = await Promise.all(accounts.map((a) => plays(a, kind)));
    return {
      watched: new Set(own.flatMap((p) => p.rows.map((r) => r.key))),
      complete: own.every((p) => p.complete),
      async genres() {
        const latest = read.flatMap((p) => p.rows).sort((a, b) => b.at - a.at);
        const keys = [...new Set(latest.map((r) => r.key))].slice(0, RECENT);
        const found = await Promise.all(keys.map((k) => metadata(k).catch(() => null)));
        return found.flatMap((m) => m?.genres ?? []);
      },
    };
  } catch {
    return null;
  }
}

export async function tautulliSurprise(userId: string, kind: SurpriseKind): Promise<SurpriseLibrary> {
  const server = await cached("surprise:tautulli:server", DETAIL_TTL, async () => {
    const info = await tautulli<{ pms_identifier?: string }>("get_server_info");
    if (!info.pms_identifier) throw new Error("tautulli knows no server id");
    return info.pms_identifier;
  });
  const picture = (ref: string | undefined, extra = "") => (ref ? `/api/artwork?svc=tautulli${extra}&ref=${encodeURIComponent(ref)}` : undefined);
  return {
    publicId: (key) => `a-${key}`,
    history: await tautulliHistory(userId, kind),
    async pages() {
      const sections = await cached("surprise:tautulli:sections", LIST_TTL, () =>
        tautulli<{ section_id?: string | number; section_type?: string; count?: string | number }[]>("get_libraries"),
      );
      return sections
        .filter((s) => s.section_type === (kind === "movie" ? "movie" : "show") && s.section_id != null)
        .flatMap((s) =>
          Array.from({ length: Math.ceil(Number(s.count ?? 0) / PAGE) }, (_, i) => () =>
            cached(`surprise:tautulli:list:${s.section_id}:${i}`, LIST_TTL, async () => {
              const data = await tautulli<{ data?: { rating_key?: string | number }[] }>("get_library_media_info", {
                section_id: s.section_id!,
                start: i * PAGE,
                length: PAGE,
                order_column: "added_at",
                order_dir: "desc",
              });
              return (data.data ?? []).filter((r) => r.rating_key).map((r): Candidate => ({ key: String(r.rating_key) }));
            }),
          ),
        );
    },
    async details(key) {
      const m = await metadata(key);
      if (!m.title) return null;
      return {
        id: `a-${key}`,
        kind,
        title: m.title,
        year: Number(m.year) || undefined,
        runtime: Math.round(Number(m.duration) / 60_000) || undefined,
        overview: m.summary || undefined,
        genres: m.genres ?? [],
        art: picture(m.thumb),
        backdrop: picture(m.art, "&kind=backdrop"),
        plexUrl: `https://app.plex.tv/desktop#!/server/${encodeURIComponent(server)}/details?key=${encodeURIComponent(`/library/metadata/${key}`)}`,
      };
    },
  };
}

// ── Jellyfin ────────────────────────────────────────────────

interface Item {
  Id: string;
  Name?: string;
  ProductionYear?: number;
  RunTimeTicks?: number;
  Overview?: string;
  Genres?: string[];
  SeriesId?: string;
  UserData?: { Played?: boolean; PlayedPercentage?: number; PlaybackPositionTicks?: number; LastPlayedDate?: string };
}

async function items(params: Record<string, string | number>): Promise<{ Items?: Item[]; TotalRecordCount?: number }> {
  const { apiKey, json } = await serviceClient("jellyfin");
  const query = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
  return json(`/Items?${query}`, { headers: { Authorization: `MediaBrowser Token="${apiKey}"` }, timeoutMs: 10_000 });
}

const jellyfinUsers = () =>
  cached("surprise:jellyfin:users", LIST_TTL, async () => {
    const { apiKey, json } = await serviceClient("jellyfin");
    const users = await json<{ Id: string }[]>("/Users", { headers: { Authorization: `MediaBrowser Token="${apiKey}"` } });
    return users.map((u) => ({ userId: u.Id }));
  });

/** A movie once played; a series once anything of it was. */
const seen = (kind: SurpriseKind, d: Item["UserData"]) =>
  !!d?.Played || (kind === "series" && !!(d?.PlayedPercentage || d?.LastPlayedDate || d?.PlaybackPositionTicks));

/** The account whose history counts, and what it played lately. Null when that can't be told. */
async function jellyfinHistory(userId: string): Promise<{ account: string; latest: Item[] } | null> {
  try {
    const [account, ...more] = await accountsOf(userId, "jellyfin", await jellyfinUsers());
    if (!account || more.length > 0) return null;
    const latest = await cached(`surprise:jellyfin:recent:${account}`, HISTORY_TTL, async () => {
      const data = await items({ userId: account, Filters: "IsPlayed", IncludeItemTypes: "Movie,Episode", Recursive: "true", SortBy: "DatePlayed", SortOrder: "Descending", Limit: 200, Fields: "Genres" });
      return data.Items ?? [];
    });
    return { account, latest };
  } catch {
    return null;
  }
}

export async function jellyfinSurprise(userId: string, kind: SurpriseKind): Promise<SurpriseLibrary> {
  const person = await jellyfinHistory(userId);
  const account: Record<string, string> = person ? { userId: person.account } : {};
  const type = { IncludeItemTypes: kind === "movie" ? "Movie" : "Series", Recursive: "true" };
  const watched = new Set<string>(kind === "series" ? person?.latest.flatMap((i) => (i.SeriesId ? [i.SeriesId] : [])) : []);
  const known = new Map<string, Item>();

  return {
    publicId: (key) => `b-${key}`,
    history: person && {
      watched,
      complete: true,
      async genres() {
        // Episodes rarely carry genres: their series does.
        const latest = person.latest.slice(0, RECENT);
        const series = [...new Set(latest.flatMap((i) => (!i.Genres?.length && i.SeriesId ? [i.SeriesId] : [])))];
        const shows = series.length ? ((await items({ ...account, Ids: series.join(","), Fields: "Genres" })).Items ?? []) : [];
        return [...latest, ...shows].flatMap((i) => i.Genres ?? []);
      },
    },
    async pages() {
      const { TotalRecordCount = 0 } = await cached(`surprise:jellyfin:count:${kind}`, LIST_TTL, () => items({ ...type, Limit: 0 }));
      return Array.from({ length: Math.ceil(TotalRecordCount / PAGE) }, (_, i) => async () => {
        const key = `surprise:jellyfin:list:${person?.account ?? ""}:${kind}:${i}`;
        const rows = await cached(key, HISTORY_TTL, async () => (await items({ ...account, ...type, SortBy: "SortName", StartIndex: i * PAGE, Limit: PAGE, Fields: "Genres,Overview" })).Items ?? []);
        return rows.map((item): Candidate => {
          known.set(item.Id, item);
          if (seen(kind, item.UserData)) watched.add(item.Id);
          return { key: item.Id, genres: item.Genres ?? [] };
        });
      });
    },
    async details(key) {
      const item = known.get(key);
      if (!item?.Name) return null;
      const ref = encodeURIComponent(item.Id);
      return {
        id: `b-${item.Id}`,
        kind,
        title: item.Name,
        year: item.ProductionYear,
        runtime: Math.round((item.RunTimeTicks ?? 0) / 600_000_000) || undefined,
        overview: item.Overview || undefined,
        genres: item.Genres ?? [],
        art: `/api/artwork?svc=jellyfin&ref=${ref}`,
        backdrop: `/api/artwork?svc=jellyfin&kind=backdrop&ref=${ref}`,
        jellyfinItemId: item.Id,
      };
    },
  };
}
