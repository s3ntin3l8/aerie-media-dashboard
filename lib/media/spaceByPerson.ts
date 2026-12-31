// ============================================================
// AERIE — who uses how much space (server-only)
// Radarr's and Sonarr's sizes, counted for whoever asked first.
// Names and totals only, never an e-mail address. Callers check
// `library` write and `approvals` read.
// ============================================================
import "server-only";
import { resolveOverseerrUserId } from "@/lib/auth/overseerrAccount";
import { neutralArtwork } from "@/lib/data/redact";
import { arrGet, arrPoster } from "@/lib/integrations/clients/arr";
import { cached } from "@/lib/integrations/clients/cache";
import { overseerrAllRequests, type RawRequest } from "@/lib/integrations/clients/overseerr-requests";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { logText } from "@/lib/logText";
import { libraryKey } from "@/lib/media/libraryCache";
import type { LibraryKind } from "@/lib/media/libraryTypes";
import {
  NOT_REQUESTED,
  personKey,
  type SpacePeople,
  type SpacePerson,
  type SpaceTitle,
} from "@/lib/media/spaceTypes";
import { readWatchHistory, type WatchHistory } from "@/lib/media/watchHistory";
import { notWatchedForAYear } from "@/lib/media/watchTypes";
import type { AppUser } from "@/lib/types";

const TTL_MS = 60_000;
const TIMEOUT_MS = 30_000;

// ── The library ─────────────────────────────────────────────

interface ArrTitle {
  tmdbId?: number;
  tvdbId?: number;
  title?: string;
  year?: number;
  added?: string;
  images?: { coverType: string; remoteUrl?: string; url?: string }[];
  sizeOnDisk?: number;
  movieFile?: { dateAdded?: string };
  statistics?: { sizeOnDisk?: number };
  seasons?: { seasonNumber: number; statistics?: { sizeOnDisk?: number } }[];
}

const SERVICE_OF = { movie: "radarr", series: "sonarr" } as const;

const readArr = (kind: LibraryKind) =>
  cached(`${libraryKey(SERVICE_OF[kind])}space`, TTL_MS, () =>
    arrGet<ArrTitle[]>(SERVICE_OF[kind], kind === "movie" ? "/api/v3/movie" : "/api/v3/series", TIMEOUT_MS),
  );

function posterOf(kind: LibraryKind, r: ArrTitle) {
  const art = arrPoster(SERVICE_OF[kind], { images: (r.images ?? []).filter((i) => i.coverType === "poster") });
  return art?.startsWith("/api/artwork?") ? `${art}&size=small` : undefined;
}

/** The later of the two: a movie can sit in Radarr long before its file arrives. */
function addedOf(r: ArrTitle) {
  const file = r.movieFile?.dateAdded;
  return file && (!r.added || Date.parse(file) > Date.parse(r.added)) ? file : r.added;
}

// ── Who asked first ─────────────────────────────────────────

/** Approved or completed: a waiting, declined or failed request led to nothing. */
const LED_TO_SOMETHING = new Set([2, 5]);

export interface Asker {
  key: string;
  name: string;
  id?: number;
}

/** As the Requests page names people, cut before an "@": Overseerr falls back to the address. */
export function askerOf(by: RawRequest["requestedBy"]): Asker {
  if (!by) return { key: "gone", name: "Someone who has left" };
  const name = (by.displayName || by.plexUsername || by.email || "").split("@")[0];
  return { key: personKey(by.id), name: name || "Someone", id: by.id };
}

/** `movie:<tmdb>`, `tvdb:<id>:<season>` and `tmdb:<id>:<season>` to the first who asked. */
function firstAskers(requests: RawRequest[]): Map<string, Asker> {
  const first = new Map<string, Asker>();
  const byAge = requests
    .filter((r) => LED_TO_SOMETHING.has(r.status))
    .sort((a, b) => (Date.parse(a.createdAt ?? "") || 0) - (Date.parse(b.createdAt ?? "") || 0) || a.id - b.id);
  for (const r of byAge) {
    const { tmdbId, tvdbId } = r.media ?? {};
    const keys =
      r.type === "movie"
        ? tmdbId ? [`movie:${tmdbId}`] : []
        : (r.seasons ?? []).flatMap((s) => [
            ...(tvdbId ? [`tvdb:${tvdbId}:${s.seasonNumber}`] : []),
            ...(tmdbId ? [`tmdb:${tmdbId}:${s.seasonNumber}`] : []),
          ]);
    for (const key of keys) if (!first.has(key)) first.set(key, askerOf(r.requestedBy));
  }
  return first;
}

// ── Counting ────────────────────────────────────────────────

const NOBODY: Asker = { key: NOT_REQUESTED, name: "Not requested" };

interface Share {
  asker: Asker;
  title: SpaceTitle;
}

/** A title cut into one share per person; together they are the size Radarr or Sonarr reports. */
function sharesOf(kind: LibraryKind, r: ArrTitle, askers: Map<string, Asker>, history: WatchHistory, now: number): Share[] {
  const total = (kind === "movie" ? r.sizeOnDisk : r.statistics?.sizeOnDisk) ?? 0;
  if (total <= 0) return [];
  const lastPlayed = history.lastPlayed({ kind, title: r.title ?? "", year: r.year });
  const added = addedOf(r);
  const base = {
    kind,
    title: r.title ?? "Untitled",
    year: r.year || undefined,
    poster: posterOf(kind, r),
    tmdbId: r.tmdbId,
    tvdbId: r.tvdbId,
    added,
    lastPlayed,
    quiet: notWatchedForAYear(lastPlayed, added, history.state, now),
  };
  if (kind === "movie") {
    const asker = askers.get(`movie:${r.tmdbId}`) ?? NOBODY;
    return [{ asker, title: { ...base, sizeBytes: total } }];
  }

  const shares = new Map<string, { asker: Asker; seasons: { n: number; size: number }[]; rest: number }>();
  const shareOf = (asker: Asker) => {
    let share = shares.get(asker.key);
    if (!share) shares.set(asker.key, (share = { asker, seasons: [], rest: 0 }));
    return share;
  };
  let counted = 0;
  for (const s of r.seasons ?? []) {
    const size = s.statistics?.sizeOnDisk ?? 0;
    if (size <= 0) continue;
    counted += size;
    const asker = askers.get(`tvdb:${r.tvdbId}:${s.seasonNumber}`) ?? askers.get(`tmdb:${r.tmdbId}:${s.seasonNumber}`) ?? NOBODY;
    shareOf(asker).seasons.push({ n: s.seasonNumber, size });
  }
  // What no season accounts for is nobody's.
  if (total > counted) shareOf(NOBODY).rest = total - counted;

  return [...shares.values()].map(({ asker, seasons, rest }) => ({
    asker,
    title: {
      ...base,
      sizeBytes: seasons.reduce((n, s) => n + s.size, rest),
      seasons: seasons.map((s) => s.n).sort((a, b) => a - b),
      largestSeason: [...seasons].sort((a, b) => b.size - a.size || a.n - b.n)[0]?.n,
    },
  }));
}

function rowsOf(shares: Share[], youKey: string | undefined, known: boolean): SpacePerson[] {
  const rows = new Map<string, SpacePerson>();
  for (const { asker, title } of shares) {
    let row = rows.get(asker.key);
    if (!row) {
      const you = asker.key === youKey;
      row = { key: asker.key, name: you ? "You" : asker.name, you, titles: 0, sizeBytes: 0, ...(known ? { quietBytes: 0 } : {}) };
      rows.set(asker.key, row);
    }
    row.titles++;
    row.sizeBytes += title.sizeBytes;
    if (known && title.quiet) row.quietBytes! += title.sizeBytes;
  }
  // "Not requested" is last, whatever its size.
  return [...rows.values()].sort(
    (a, b) => Number(a.key === NOT_REQUESTED) - Number(b.key === NOT_REQUESTED) || b.sizeBytes - a.sizeBytes || a.name.localeCompare(b.name),
  );
}

// ── The answer ──────────────────────────────────────────────

export async function getSpaceByPerson(
  user: Pick<AppUser, "id" | "email" | "role">,
  person?: string,
  now: number = Date.now(),
): Promise<SpacePeople> {
  const empty: SpacePeople = { people: [], unread: [], history: { known: false, why: "none" } };
  const configs = await getServiceConfigs();
  const on = async (id: string) => configs.some((c) => c.id === id && c.active) && (await getServiceSecret(id)) != null;
  if (!(await on("overseerr"))) return { ...empty, problem: "no-requests" };

  let requests: Awaited<ReturnType<typeof overseerrAllRequests>>;
  try {
    requests = await cached("overseerr:requests:all", TTL_MS, overseerrAllRequests);
  } catch (e) {
    console.warn(`[space] requests: ${logText(e)}`);
    return { ...empty, problem: "requests-unread" };
  }
  if (!requests.complete) return { ...empty, problem: "requests-incomplete" };

  const unread: LibraryKind[] = [];
  const read = async (kind: LibraryKind) => {
    if (!(await on(SERVICE_OF[kind]))) return [];
    return readArr(kind).catch((e: unknown) => {
      console.warn(`[space] ${kind}: ${logText(e)}`);
      unread.push(kind);
      return [];
    });
  };
  const [movies, series, me] = await Promise.all([read("movie"), read("series"), resolveOverseerrUserId(user)]);

  const library = [
    ...movies.map((r) => ({ kind: "movie" as const, title: r.title ?? "", year: r.year })),
    ...series.map((r) => ({ kind: "series" as const, title: r.title ?? "", year: r.year })),
  ];
  // With nothing to match, Tautulli isn't asked.
  const history: WatchHistory = library.length > 0 ? await readWatchHistory(library) : { state: empty.history, lastPlayed: () => ({ known: false }) };
  const askers = firstAskers(requests.requests);
  const shares = [
    ...movies.flatMap((r) => sharesOf("movie", r, askers, history, now)),
    ...series.flatMap((r) => sharesOf("series", r, askers, history, now)),
  ];
  // After a failed read an e-mail match may stand in for a link: then nobody is "You".
  const youKey = me.id && !me.failed ? personKey(me.id) : undefined;

  const result: SpacePeople = {
    people: rowsOf(shares, youKey, history.state.known),
    unread: unread.sort(),
    history: history.state,
    ...(person
      ? {
          titles: shares
            .filter((s) => s.asker.key === person)
            .map((s) => s.title)
            .sort((a, b) => b.sizeBytes - a.sizeBytes || a.title.localeCompare(b.title)),
        }
      : {}),
  };
  // Covers are addressed by their service's id, which not everyone may see.
  return user.role === "admin" ? result : neutralArtwork(result);
}
