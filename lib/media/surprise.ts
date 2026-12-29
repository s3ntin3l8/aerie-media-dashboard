// ============================================================
// AERIE — "Surprise me": which title (server-only)
// Ready to watch, not watched by this person, and of a genre
// they watched lately where one is found. Reading the libraries
// is in ./surpriseSources.ts.
// ============================================================
import "server-only";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { neutralArtwork } from "@/lib/data/redact";
import { withSeriesIds } from "@/lib/media/seriesIds";
import { jellyfinSurprise, tautulliSurprise, type Candidate, type SurpriseLibrary } from "@/lib/media/surpriseSources";
import type { Surprise, SurpriseKind, SurpriseTitle } from "@/lib/media/surpriseTypes";
import type { AppUser } from "@/lib/types";

/** Bounds one tap: pages of the library read, and titles looked up one by one. */
const MAX_PAGES = 3;
const MAX_LOOKUPS = 12;
/** After this long no further title is looked up, however slow the server is. */
const LOOKUP_BUDGET_MS = 8000;

type Random = () => number;

function shuffled<T>(items: T[], random: Random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** One of `candidates`: the first that shares a genre, else the first that can be read. */
async function pickFrom(lib: SurpriseLibrary, candidates: Candidate[], genres: Set<string>, random: Random): Promise<SurpriseTitle | null> {
  const shares = (of: string[] | undefined) => of?.some((g) => genres.has(g.toLowerCase())) ?? false;
  const order = shuffled(candidates, random);
  // Where the list itself says the genres, the whole of it can be sorted by them.
  order.sort((a, b) => Number(shares(b.genres)) - Number(shares(a.genres)));
  let fallback: SurpriseTitle | null = null;
  let failed = 0;
  const started = Date.now();
  for (const candidate of order.slice(0, MAX_LOOKUPS)) {
    if (Date.now() - started > LOOKUP_BUDGET_MS) break;
    const found = await lib.details(candidate.key).catch(() => {
      failed++;
      return null;
    });
    if (!found) continue;
    const { genres: own, ...title } = found;
    if (genres.size === 0 || shares(own)) return title;
    fallback ??= title;
    // The list was sorted by genre, so after the first match there is none further down.
    if (candidate.genres) break;
  }
  if (!fallback && failed > 0) throw new Error("titles not readable");
  return fallback;
}

async function chooseFrom(lib: SurpriseLibrary, skip: string[], random: Random): Promise<Surprise> {
  const history = lib.history;
  const genres = new Set(history ? (await history.genres().catch(() => [])).map((g) => g.toLowerCase()) : []);
  const skipped = new Set(skip);
  const unwatched: Candidate[] = [];
  const answer = (title: SurpriseTitle, restarted: boolean): Surprise => ({ status: "ok", title, unwatched: history?.complete ?? false, restarted });

  for (const page of shuffled(await lib.pages(), random).slice(0, MAX_PAGES)) {
    const rows = (await page()).filter((c) => !history?.watched.has(c.key));
    unwatched.push(...rows);
    const fresh = rows.filter((c) => !skipped.has(lib.publicId(c.key)));
    if (fresh.length === 0) continue;
    const title = await pickFrom(lib, fresh, genres, random);
    if (title) return answer(title, false);
  }
  // All of them have been shown: start over, but not with the one on the screen.
  const last = skip.at(-1);
  const again = unwatched.filter((c) => lib.publicId(c.key) !== last);
  const title = await pickFrom(lib, again.length > 0 ? again : unwatched, genres, random);
  return title ? answer(title, true) : { status: "none" };
}

/** The media servers this person may watch on, Plex first as elsewhere. */
async function libraries(user: AppUser, kind: SurpriseKind): Promise<(() => Promise<SurpriseLibrary>)[]> {
  const [sees, configs] = await Promise.all([getServiceAccess(user), getServiceConfigs()]);
  const config = (id: string) => configs.find((c) => c.id === id);
  const reads = async (id: string) => !!config(id)?.active && (await getServiceSecret(id)) != null;
  const out: (() => Promise<SurpriseLibrary>)[] = [];
  const plex = config("plex");
  // Plex's watch link stands on its own, so only a `plex` entry that is off or hidden rules it out.
  if ((!plex || (plex.active && sees(plex))) && (await reads("tautulli"))) out.push(() => tautulliSurprise(user.id, kind));
  const jellyfin = config("jellyfin");
  if (jellyfin && sees(jellyfin) && (await reads("jellyfin"))) out.push(() => jellyfinSurprise(user.id, kind));
  return out;
}

/** A series' page goes by its TVDB id, which neither library gives. */
async function linked(title: SurpriseTitle): Promise<SurpriseTitle> {
  const key = title.kind !== "series" ? null : title.tmdbId ? { tmdbId: title.tmdbId } : { title: title.title };
  return (await withSeriesIds([title], () => key))[0];
}

export async function surprise(user: AppUser, kind: SurpriseKind, skip: string[], random: Random = Math.random): Promise<Surprise> {
  let failed = false;
  for (const open of await libraries(user, kind)) {
    try {
      const result = await chooseFrom(await open(), skip, random);
      if (result.status !== "ok") continue;
      const found = { ...result, title: await linked(result.title) };
      return user.role === "admin" ? found : neutralArtwork(found);
    } catch (e) {
      failed = true;
      // Tautulli takes its key in the address, which the error repeats.
      console.warn(`[surprise] library not readable: ${(e instanceof Error ? e.message : String(e)).replace(/(apikey=)[^&\s]+/g, "$1…")}`);
    }
  }
  return { status: failed ? "unavailable" : "none" };
}
