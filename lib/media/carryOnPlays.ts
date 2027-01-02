// ============================================================
// AERIE — "Carry on watching": one account's plays (server-only)
// What one server says this account started, finished and is
// playing. Every read names the account (from
// ./watchAccounts.ts); ./carryOn.ts puts the servers together.
// ============================================================
import "server-only";
import { cached } from "@/lib/integrations/clients/cache";
import { jellyfinGet, jellyfinItems, tautulliCommand, type JellyfinLibraryItem } from "@/lib/integrations/clients/surprise";
import { tmdbFromGuids } from "@/lib/integrations/clients/ui-helpers";
import { sameAccount, type WatchServer } from "@/lib/data/streamOwners";
import { plexServerId, plexWebUrl } from "@/lib/media/surpriseSources";
import { unescaped } from "@/lib/media/watchHistory";
import type { CarryOnItem } from "@/lib/media/carryOnTypes";
import type { KnownAccount } from "@/lib/media/watchAccounts";

const DAYS = 30;
const DAY_MS = 86_400_000;
const TTL_MS = 60_000;
/** Below this it was only tried. */
const STARTED_PERCENT = 5;
/** More unfinished titles than this are not looked up: six are shown. */
const LOOKUPS = 12;
const HISTORY_ROWS = 1000;

/** A movie or a series somebody played: finished, playing, or (with `item`) stopped halfway. */
export interface Play {
  server: WatchServer;
  kind: "movie" | "series";
  /** the server's own id of the movie or the series */
  key: string;
  name: string;
  /** of a movie */
  year?: number;
  tmdbId?: number;
  /** when, in ms */
  at: number;
  item?: CarryOnItem;
}

const since = () => Date.now() - DAYS * DAY_MS;

/** The newest of each `keyOf`, from rows that are already newest first. */
function newest<T>(rows: T[], keyOf: (row: T) => string): T[] {
  const seen = new Set<string>();
  return rows.filter((r) => !seen.has(keyOf(r)) && !!seen.add(keyOf(r)));
}

const minutesLeft = (lengthMs: number, percent: number) => Math.max(1, Math.round((lengthMs * (100 - percent)) / 100 / 60_000));

// ── Plex, through Tautulli ──────────────────────────────────

/**
 * `get_history`: `percent_complete` is where playback stopped, as a share of the title's length;
 * `watched_status` is 1 once Tautulli calls it watched (its percentage, or the credits marker), else a fraction.
 */
interface Row {
  user_id?: number | string;
  media_type?: string;
  rating_key?: number | string;
  grandparent_rating_key?: number | string;
  title?: string;
  grandparent_title?: string;
  year?: number | string;
  media_index?: number | string;
  parent_media_index?: number | string;
  percent_complete?: number | string;
  watched_status?: number | string;
  date?: number;
}

interface Metadata {
  title?: string;
  duration?: number | string;
  section_id?: number | string;
  thumb?: string;
  guids?: string[];
}
const metadata = (key: string) =>
  cached(`carryon:tautulli:meta:${key}`, 60 * 60_000, () => tautulliCommand<Metadata>("get_metadata", { rating_key: key }));

const tvdbFromGuids = (guids: string[] | undefined) => Number(guids?.find((g) => g.startsWith("tvdb://"))?.slice(7)) || undefined;

async function plexRows(account: string): Promise<Row[]> {
  // Tautulli takes the day in its own time zone, so one more is asked for and cut off here.
  const after = new Date(since() - DAY_MS).toISOString().slice(0, 10);
  const read = async (type: "movie" | "episode") =>
    (await tautulliCommand<{ data?: Row[] }>("get_history", {
      user_id: account,
      media_type: type,
      after,
      // Every play by itself: a grouped row's percentage is the furthest of them, not the latest.
      grouping: 0,
      include_activity: 0,
      order_column: "date",
      order_dir: "desc",
      length: HISTORY_ROWS,
    })).data ?? [];
  const rows = (await Promise.all([read("movie"), read("episode")])).flat();
  return rows
    // Nobody else's play is passed on, whatever Tautulli answers.
    .filter((r) => sameAccount(String(r.user_id ?? ""), account) && r.rating_key && (r.date ?? 0) * 1000 >= since())
    .sort((a, b) => b.date! - a.date!);
}

async function plexPlay(row: Row, play: Play, percent: number, libraries: string[] | undefined): Promise<Play | null> {
  const key = String(row.rating_key);
  const own = await metadata(key);
  if (libraries && own.section_id != null && !libraries.includes(String(own.section_id))) return null;
  const title = play.kind === "movie" ? own : await metadata(play.key);
  const length = Number(own.duration);
  if (!title.title || !length) return null;
  const name = unescaped(title.title);
  const tmdbId = tmdbFromGuids(title.guids);
  return {
    ...play,
    name,
    tmdbId,
    item: {
      id: `plex-${key}`,
      kind: play.kind,
      title: name,
      ...(play.kind === "movie"
        ? { year: play.year, tmdbId }
        : { season: Number(row.parent_media_index) || 0, episode: Number(row.media_index) || undefined, tvdbId: tvdbFromGuids(title.guids), tmdbId }),
      art: title.thumb ? `/api/artwork?svc=tautulli&ref=${encodeURIComponent(title.thumb)}` : undefined,
      percent,
      minutesLeft: minutesLeft(length, percent),
      plexUrl: plexWebUrl(await plexServerId(), key),
    },
  };
}

async function plexPlays({ accountId, libraries }: KnownAccount): Promise<Play[]> {
  // The latest play of each movie and episode says how far it is.
  const latest = newest(await plexRows(accountId), (r) => String(r.rating_key))
    .map((row) => ({ row, percent: Number(row.percent_complete) || 0, done: Number(row.watched_status) === 1 }))
    .filter((p) => p.done || p.percent >= STARTED_PERCENT);
  const titles = newest(
    latest.map(({ row, percent, done }) => {
      const kind = row.media_type === "movie" ? ("movie" as const) : ("series" as const);
      const play: Play = {
        server: "plex",
        kind,
        key: String(kind === "movie" ? row.rating_key : row.grandparent_rating_key),
        name: unescaped((kind === "movie" ? row.title : row.grandparent_title) ?? ""),
        year: kind === "movie" ? Number(row.year) || undefined : undefined,
        at: row.date! * 1000,
      };
      return { row, percent, done, play };
    }),
    (p) => `${p.play.kind}:${p.play.key}`,
  );
  let lookups = 0;
  const plays = await Promise.all(
    titles.map(({ row, percent, done, play }) => {
      if (done) return play;
      if (lookups++ >= LOOKUPS) return null;
      // A title that is gone or can't be read is left out, the others stay.
      return plexPlay(row, play, percent, libraries).catch(() => null);
    }),
  );
  return plays.filter((p) => p !== null);
}

interface Session {
  user_id?: number | string;
  media_type?: string;
  rating_key?: number | string;
  grandparent_rating_key?: number | string;
  title?: string;
  grandparent_title?: string;
  year?: number | string;
  guids?: string[];
}

async function plexPlaying({ accountId }: KnownAccount): Promise<Play[]> {
  const data = await tautulliCommand<{ sessions?: Session[] }>("get_activity");
  return (data.sessions ?? [])
    .filter((s) => sameAccount(String(s.user_id ?? ""), accountId) && (s.media_type === "movie" || s.media_type === "episode"))
    .map((s) => {
      const movie = s.media_type === "movie";
      return {
        server: "plex",
        kind: movie ? "movie" : "series",
        key: String(movie ? s.rating_key : s.grandparent_rating_key),
        name: unescaped((movie ? s.title : s.grandparent_title) ?? ""),
        year: movie ? Number(s.year) || undefined : undefined,
        tmdbId: movie ? tmdbFromGuids(s.guids) : undefined,
        at: Infinity,
      };
    });
}

// ── Jellyfin ────────────────────────────────────────────────

const LIST = { IncludeItemTypes: "Movie,Episode", Recursive: "true", SortBy: "DatePlayed", SortOrder: "Descending", Fields: "ProviderIds" };
const playedAt = (i: JellyfinLibraryItem) => Date.parse(i.UserData?.LastPlayedDate ?? "") || 0;
const titleKeyOf = (i: JellyfinLibraryItem) => (i.Type === "Episode" ? (i.SeriesId ?? i.Id) : i.Id);

function jellyfinPlay(i: JellyfinLibraryItem, series: Map<string, JellyfinLibraryItem>): Play {
  const movie = i.Type !== "Episode";
  const show = movie ? undefined : series.get(titleKeyOf(i));
  return {
    server: "jellyfin",
    kind: movie ? "movie" : "series",
    key: titleKeyOf(i),
    name: (movie ? i.Name : (show?.Name ?? i.SeriesName)) ?? "",
    year: movie ? i.ProductionYear : undefined,
    tmdbId: Number((movie ? i : show)?.ProviderIds?.Tmdb) || undefined,
    at: playedAt(i),
  };
}

async function jellyfinPlays({ accountId: userId }: KnownAccount): Promise<Play[]> {
  const [resumable, played] = await Promise.all([
    jellyfinItems({ userId, ...LIST, Filters: "IsResumable", Limit: 100 }),
    jellyfinItems({ userId, ...LIST, Filters: "IsPlayed", Limit: 200 }),
  ]);
  const recent = (items: JellyfinLibraryItem[] | undefined) => (items ?? []).filter((i) => playedAt(i) >= since());
  const open = recent(resumable.Items).filter((i) => (i.UserData?.PlayedPercentage ?? 0) >= STARTED_PERCENT && i.RunTimeTicks);
  // One that is being watched again counts as stopped halfway, not as finished.
  const openIds = new Set((resumable.Items ?? []).map((i) => i.Id));
  const done = recent(played.Items).filter((i) => !openIds.has(i.Id));

  // The finished ones too: the other server may call the series by another name.
  const ids = [...new Set([...open, ...done].filter((i) => i.Type === "Episode" && i.SeriesId).map((i) => i.SeriesId!))];
  const shows = ids.length ? ((await jellyfinItems({ userId, Ids: ids.join(","), Fields: "ProviderIds" })).Items ?? []) : [];
  const series = new Map(shows.map((s) => [s.Id, s]));

  const stopped = open.map((i): Play => {
    const play = jellyfinPlay(i, series);
    const percent = Math.round(i.UserData!.PlayedPercentage!);
    const art = `/api/artwork?svc=jellyfin&ref=${encodeURIComponent(play.key)}`;
    return {
      ...play,
      item: {
        id: `jellyfin-${i.Id}`,
        kind: play.kind,
        title: play.name,
        ...(play.kind === "movie" ? { year: play.year } : { season: i.ParentIndexNumber ?? 0, episode: i.IndexNumber }),
        tmdbId: play.tmdbId,
        art,
        percent,
        // Ticks are 100 ns.
        minutesLeft: minutesLeft(i.RunTimeTicks! / 10_000, percent),
        jellyfinItemId: i.Id,
      },
    };
  });
  return [...stopped, ...done.map((i) => jellyfinPlay(i, series))];
}

interface JellyfinSession {
  UserId?: string;
  NowPlayingItem?: JellyfinLibraryItem;
}

async function jellyfinPlaying({ accountId }: KnownAccount): Promise<Play[]> {
  const sessions = await jellyfinGet<JellyfinSession[]>("/Sessions");
  return sessions
    .filter((s) => s.NowPlayingItem && sameAccount(s.UserId ?? "", accountId))
    .map((s) => ({ ...jellyfinPlay(s.NowPlayingItem!, new Map()), at: Infinity }));
}

// ── Either ──────────────────────────────────────────────────

/** Finished and unfinished plays of the last 30 days, kept for a minute, and what is playing now. Throws when either can't be read. */
export async function accountPlays(account: KnownAccount): Promise<Play[]> {
  const plex = account.server === "plex";
  const key = `carryon:${account.server}:${account.accountId}:${account.libraries?.join(",") ?? "*"}`;
  const [history, playing] = await Promise.all([
    cached(key, TTL_MS, () => (plex ? plexPlays(account) : jellyfinPlays(account)), { stale: false }),
    plex ? plexPlaying(account) : jellyfinPlaying(account),
  ]);
  return [...playing, ...history];
}
