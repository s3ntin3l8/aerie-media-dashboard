// ============================================================
// AERIE — the library in numbers (server-only)
// Counted from the library index, which is kept for five minutes.
// Routes check the levels; nothing here that isn't asked for by a
// route may leave the server.
// ============================================================
import "server-only";
import { resolveOverseerrUserId } from "@/lib/auth/overseerrAccount";
import { atLeast } from "@/lib/auth/sections";
import { countGenres } from "@/lib/media/genres";
import { libraryStock, type StockTitle } from "@/lib/media/library";
import type { Bar, KindSpace, LibraryNumbers, NumbersSpace, OwnSpace, PeopleSpaceBars, WholeSpace } from "@/lib/media/libraryNumbersTypes";
import type { LibraryKind } from "@/lib/media/libraryTypes";
import { getSpaceByPerson } from "@/lib/media/spaceByPerson";
import { personKey, type SpacePeople } from "@/lib/media/spaceTypes";
import type { AppUser } from "@/lib/types";

const TOP_GENRES = 6;
/** The first decade with a column of its own; what is older shares one. */
const FIRST_DECADE = 1970;

type Stock = Awaited<ReturnType<typeof libraryStock>>;

const QUALITY: { label: string; from: number }[] = [
  { label: "4K", from: 2000 },
  { label: "1080p", from: 1000 },
  { label: "720p", from: 700 },
  { label: "Lower", from: 1 },
];

function qualityOf(movies: StockTitle[]): { bars: Bar[]; unknown: number } {
  const bars = QUALITY.map(({ label }) => ({ label, count: 0 }));
  let unknown = 0;
  for (const movie of movies) {
    if (!movie.hasFiles) continue;
    const lines = Number.parseInt(movie.resolution ?? "", 10);
    const at = QUALITY.findIndex((q) => lines >= q.from);
    if (at < 0) unknown++;
    else bars[at].count++;
  }
  return { bars, unknown };
}

/** "Older", then every decade up to the present one, so that a gap shows as one. */
function decadesOf(titles: StockTitle[], now: number): Bar[] {
  const years = titles.flatMap((t) => (t.year ? [t.year] : []));
  if (years.length === 0) return [];
  const last = Math.floor(Math.max(new Date(now).getUTCFullYear(), ...years) / 10) * 10;
  const bars: Bar[] = [{ label: "Older", count: years.filter((y) => y < FIRST_DECADE).length }];
  for (let decade = FIRST_DECADE; decade <= last; decade += 10) {
    bars.push({ label: `${decade}s`, count: years.filter((y) => y >= decade && y < decade + 10).length });
  }
  return bars;
}

/** The last twelve months, this one last, by UTC. */
function addedOf(titles: StockTitle[], now: number): LibraryNumbers["added"] {
  const today = new Date(now);
  const months = Array.from({ length: 12 }, (_, i) =>
    new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 11 + i, 1)).toISOString().slice(0, 7),
  );
  const counts = new Map(months.map((m) => [m, 0]));
  for (const { added } of titles) {
    const at = added ? Date.parse(added) : NaN;
    if (Number.isNaN(at)) continue;
    const month = new Date(at).toISOString().slice(0, 7);
    if (counts.has(month)) counts.set(month, counts.get(month)! + 1);
  }
  return months.map((month) => ({ month, count: counts.get(month)! }));
}

export function countNumbers(stock: Stock, now: number): LibraryNumbers {
  const read = (kind: LibraryKind) => stock.find((s) => s.kind === kind)?.titles ?? undefined;
  const movies = read("movie");
  const series = read("series");
  const unread = stock.filter((s) => s.titles === null).map((s) => s.kind);
  const all = [...(movies ?? []), ...(series ?? [])];
  const here = (titles: StockTitle[]) => titles.filter((t) => t.hasFiles).length;
  return {
    configured: stock.map((s) => s.kind),
    unread,
    ...(movies ? { movies: here(movies) } : {}),
    ...(series ? { series: here(series), episodes: series.reduce((n, s) => n + s.files, 0) } : {}),
    // A total without one of the two would pass for the whole.
    ...(unread.length === 0 ? { minutes: all.reduce((n, t) => n + t.minutes, 0) } : {}),
    genres: countGenres(all).slice(0, TOP_GENRES),
    ...(movies ? { quality: qualityOf(movies) } : {}),
    decades: decadesOf(all, now),
    added: all.length > 0 ? addedOf(all, now) : [],
  };
}

export async function getLibraryNumbers(now: number = Date.now()): Promise<LibraryNumbers> {
  return countNumbers(await libraryStock(), now);
}

// ── Space ───────────────────────────────────────────────────

function wholeOf(stock: Stock): WholeSpace {
  const whole: WholeSpace = { unread: stock.filter((s) => s.titles === null).map((s) => s.kind) };
  for (const { kind, titles } of stock) {
    if (!titles) continue;
    const files = titles.reduce((n, t) => n + t.files, 0);
    const sizeBytes = titles.reduce((n, t) => n + (t.sizeBytes ?? 0), 0);
    const part: KindSpace = { sizeBytes, ...(files > 0 ? { averageBytes: sizeBytes / files } : {}) };
    whole[kind] = part;
  }
  return whole;
}

/**
 * The person's own row and nothing else: no name, title or sum of another may pass through here.
 * Undefined when it can't be told truthfully.
 */
function ownOf(counted: SpacePeople, key: string, stock: Stock): OwnSpace | undefined {
  if (counted.problem || stock.length === 0) return undefined;
  const row = counted.people.find((p) => p.key === key);
  // With a library that can't be read, nothing found is not nothing there.
  if (!row && counted.unread.length > 0) return undefined;
  return {
    sizeBytes: row?.sizeBytes ?? 0,
    titles: row?.titles ?? 0,
    ...(row?.quietBytes ? { quietBytes: row.quietBytes } : {}),
    unread: counted.unread,
  };
}

const peopleOf = ({ people, problem, unread }: SpacePeople): PeopleSpaceBars => ({
  people: people.map(({ key, name, you, sizeBytes }) => ({ key, name, you, sizeBytes })),
  ...(problem ? { problem } : {}),
  unread,
});

/** What of "Space" this person may see, by their own levels. The caller has checked `library` read. */
export async function getNumbersSpace(user: AppUser): Promise<NumbersSpace> {
  const write = atLeast(user.levels, "library", "write");
  const byPerson = write && atLeast(user.levels, "approvals", "read");
  const requests = atLeast(user.levels, "requests", "read");

  const [stock, me] = await Promise.all([
    write || requests ? libraryStock() : [],
    requests ? resolveOverseerrUserId(user) : undefined,
  ]);
  // After a failed read an e-mail match may stand in for a link: then it is nobody's.
  const mine = me?.id && !me.failed ? personKey(me.id) : undefined;
  const counted = byPerson || mine ? await getSpaceByPerson(user) : undefined;
  const own = counted && mine ? ownOf(counted, mine, stock) : undefined;

  return {
    ...(own ? { own } : {}),
    ...(write && stock.length > 0 ? { whole: wholeOf(stock) } : {}),
    ...(byPerson && counted && stock.length > 0 ? { people: peopleOf(counted) } : {}),
  };
}
