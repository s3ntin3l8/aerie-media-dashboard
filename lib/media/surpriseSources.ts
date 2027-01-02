// ============================================================
// AERIE — "Surprise me": the library and one person's history
// (server-only). Plex through Tautulli, or Jellyfin. Both take
// the person's own account, from ./watchAccounts.ts: without
// one nothing is read here.
// ============================================================
import "server-only";
import { cached } from "@/lib/integrations/clients/cache";
import { jellyfinItems as items, tautulliCommand as tautulli, type JellyfinLibraryItem as Item } from "@/lib/integrations/clients/surprise";
import { tmdbFromGuids } from "@/lib/integrations/clients/ui-helpers";
import { LIST_PAGE, tautulliListPage, tautulliSections } from "@/lib/media/tautulliLibrary";
import type { SurpriseKind, SurpriseTitle } from "@/lib/media/surpriseTypes";
import type { KnownAccount } from "@/lib/media/watchAccounts";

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
  /** when something was last watched on this server, of either kind, in ms; 0 when never or not told */
  lastAt: number;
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

// ── Plex, through Tautulli ──────────────────────────────────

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
  guids?: string[];
}
const metadata = (key: string) => cached(`surprise:tautulli:meta:${key}`, DETAIL_TTL, () => tautulli<Metadata>("get_metadata", { rating_key: key }));

async function tautulliHistory(account: string, kind: SurpriseKind): Promise<SurpriseHistory | null> {
  try {
    // What was watched lately is of both kinds: it says what somebody is in the mood for.
    const [movies, series] = await Promise.all([plays(account, "movie"), plays(account, "series")]);
    const own = kind === "movie" ? movies : series;
    const latest = [...movies.rows, ...series.rows].sort((a, b) => b.at - a.at);
    return {
      watched: new Set(own.rows.map((r) => r.key)),
      complete: own.complete,
      lastAt: (latest[0]?.at ?? 0) * 1000,
      async genres() {
        const keys = [...new Set(latest.map((r) => r.key))].slice(0, RECENT);
        const found = await Promise.all(keys.map((k) => metadata(k).catch(() => null)));
        return found.flatMap((m) => m?.genres ?? []);
      },
    };
  } catch {
    return null;
  }
}

/** The Plex server's own id, which a link into Plex's web app names. */
export const plexServerId = () =>
  cached("surprise:tautulli:server", DETAIL_TTL, async () => {
    const info = await tautulli<{ pms_identifier?: string }>("get_server_info");
    if (!info.pms_identifier) throw new Error("tautulli knows no server id");
    return info.pms_identifier;
  });

export const plexWebUrl = (server: string, key: string) =>
  `https://app.plex.tv/desktop#!/server/${encodeURIComponent(server)}/details?key=${encodeURIComponent(`/library/metadata/${key}`)}`;

export async function tautulliSurprise({ accountId, libraries }: KnownAccount, kind: SurpriseKind): Promise<SurpriseLibrary> {
  const server = await plexServerId();
  const picture = (ref: string | undefined, extra = "") => (ref ? `/api/artwork?svc=tautulli${extra}&ref=${encodeURIComponent(ref)}` : undefined);
  return {
    publicId: (key) => `a-${key}`,
    history: await tautulliHistory(accountId, kind),
    async pages() {
      const sections = await tautulliSections(LIST_TTL);
      return sections
        .filter((s) => s.section_type === (kind === "movie" ? "movie" : "show") && s.section_id != null)
        .filter((s) => !libraries || libraries.includes(String(s.section_id)))
        .flatMap((s) =>
          Array.from({ length: Math.ceil(Number(s.count ?? 0) / LIST_PAGE) }, (_, i) => async () => {
            const { rows } = await tautulliListPage(s.section_id!, i, LIST_TTL);
            return rows.filter((r) => r.rating_key).map((r): Candidate => ({ key: String(r.rating_key) }));
          }),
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
        tmdbId: tmdbFromGuids(m.guids),
        genres: m.genres ?? [],
        art: picture(m.thumb),
        backdrop: picture(m.art, "&kind=backdrop"),
        plexUrl: plexWebUrl(server, key),
      };
    },
  };
}

// ── Jellyfin ────────────────────────────────────────────────

/** A movie once played; a series once anything of it was. */
const seen = (kind: SurpriseKind, d: Item["UserData"]) =>
  !!d?.Played || (kind === "series" && !!(d?.PlayedPercentage || d?.LastPlayedDate || d?.PlaybackPositionTicks));

/** What this account played lately, newest first. */
const jellyfinRecent = (account: string) =>
  cached(`surprise:jellyfin:recent:${account}`, HISTORY_TTL, async () => {
    const data = await items({ userId: account, Filters: "IsPlayed", IncludeItemTypes: "Movie,Episode", Recursive: "true", SortBy: "DatePlayed", SortOrder: "Descending", Limit: 200, Fields: "Genres" });
    return data.Items ?? [];
  });

/** Every read names the account, so Jellyfin itself leaves out what it may not see. */
export async function jellyfinSurprise({ accountId: userId }: KnownAccount, kind: SurpriseKind): Promise<SurpriseLibrary> {
  const recent = await jellyfinRecent(userId).catch(() => null);
  const type = { IncludeItemTypes: kind === "movie" ? "Movie" : "Series", Recursive: "true" };
  const watched = new Set<string>(kind === "series" ? recent?.flatMap((i) => (i.SeriesId ? [i.SeriesId] : [])) : []);
  const known = new Map<string, Item>();

  return {
    publicId: (key) => `b-${key}`,
    history: {
      // The list itself says what was played; only for series the latest episodes add to it.
      watched,
      complete: recent !== null,
      lastAt: Date.parse(recent?.[0]?.UserData?.LastPlayedDate ?? "") || 0,
      async genres() {
        // Episodes rarely carry genres: their series does.
        const latest = (recent ?? []).slice(0, RECENT);
        const series = [...new Set(latest.flatMap((i) => (!i.Genres?.length && i.SeriesId ? [i.SeriesId] : [])))];
        const shows = series.length ? ((await items({ userId, Ids: series.join(","), Fields: "Genres" })).Items ?? []) : [];
        return [...latest, ...shows].flatMap((i) => i.Genres ?? []);
      },
    },
    async pages() {
      const { TotalRecordCount = 0 } = await cached(`surprise:jellyfin:count:${userId}:${kind}`, LIST_TTL, () => items({ userId, ...type, Limit: 0 }));
      return Array.from({ length: Math.ceil(TotalRecordCount / PAGE) }, (_, i) => async () => {
        const key = `surprise:jellyfin:list:${userId}:${kind}:${i}`;
        const rows = await cached(key, HISTORY_TTL, async () => (await items({ userId, ...type, SortBy: "SortName", StartIndex: i * PAGE, Limit: PAGE, Fields: "Genres,Overview,ProviderIds" })).Items ?? []);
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
        tmdbId: Number(item.ProviderIds?.Tmdb) || undefined,
        genres: item.Genres ?? [],
        art: `/api/artwork?svc=jellyfin&ref=${ref}`,
        backdrop: `/api/artwork?svc=jellyfin&kind=backdrop&ref=${ref}`,
        jellyfinItemId: item.Id,
      };
    },
  };
}
