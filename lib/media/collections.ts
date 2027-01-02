// ============================================================
// AERIE — film series (server-only)
// Radarr's collections, set against what is here. A collection
// counts when it has at least two movies and at least one of
// them is here. Sonarr has none, so this is about movies only.
// Callers check `library` read.
// ============================================================
import "server-only";
import { atLeast } from "@/lib/auth/sections";
import { neutralArtwork } from "@/lib/data/redact";
import { arrGet, arrPoster } from "@/lib/integrations/clients/arr";
import { cached } from "@/lib/integrations/clients/cache";
import { overseerrCollection } from "@/lib/integrations/clients/overseerr-discover";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import type { CollectionDetail, CollectionList, CollectionMovie } from "@/lib/media/collectionTypes";
import { libraryMovies } from "@/lib/media/library";
import { libraryKey } from "@/lib/media/libraryCache";
import { plain } from "@/lib/searchView";
import type { AppUser } from "@/lib/types";

const TTL_MS = 5 * 60_000;
const TIMEOUT_MS = 30_000;
/** How long a collection's page waits for Seerr. */
export const SEERR_WAIT_MS = 2_500;
/** How long a movie's page waits to learn whether its collection counts. */
const LINK_WAIT_MS = 1_500;
const POSTERS = 3;

type Image = { coverType: string; remoteUrl?: string; url?: string };

interface RadarrCollection {
  tmdbId?: number;
  title?: string;
  overview?: string;
  movies?: { tmdbId?: number; title?: string; year?: number; images?: Image[] }[];
}

interface Collection {
  id: number;
  name: string;
  overview?: string;
  here: number;
  movies: CollectionMovie[];
}

/** `promise`, or `undefined` when it fails or takes longer than `ms`. */
async function within<T>(promise: Promise<T>, ms: number): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<undefined>((done) => {
    timer = setTimeout(() => done(undefined), ms);
  });
  try {
    return await Promise.race([promise.catch(() => undefined), late]);
  } finally {
    clearTimeout(timer);
  }
}

const poster = (images: Image[] | undefined) => {
  const art = arrPoster("radarr", { images: (images ?? []).filter((i) => i.coverType === "poster") });
  return art?.startsWith("/api/artwork?") ? `${art}&size=small` : art;
};

/** By year, those without one last. */
const byYear = (a: CollectionMovie, b: CollectionMovie) => (a.year ?? Infinity) - (b.year ?? Infinity) || a.title.localeCompare(b.title);

/** The collections that count. Null without Radarr; throws when it can't be read. */
async function read(): Promise<Collection[] | null> {
  const { movies, configured, ok } = await libraryMovies();
  if (!configured) return null;
  if (!movies) throw new Error("the movies couldn’t be read");
  if (!ok) console.warn("[collections] using what was read before");
  // Under the library's key, so that a change made to a title clears it too.
  const collections = await cached(`${libraryKey("radarr")}collections`, TTL_MS, () =>
    arrGet<RadarrCollection[]>("radarr", "/api/v3/collection", TIMEOUT_MS),
  );
  const held = new Map(movies.map((m) => [m.tmdbId, m]));

  return collections.flatMap((c) => {
    if (!c.tmdbId || !c.title) return [];
    const parts = new Map<number, CollectionMovie>();
    for (const m of c.movies ?? []) {
      if (!m.tmdbId) continue;
      const mine = held.get(m.tmdbId);
      const here = mine?.hasFile === true;
      parts.set(m.tmdbId, {
        tmdbId: m.tmdbId,
        title: mine?.title ?? m.title ?? "Untitled",
        year: mine?.year ?? (m.year || undefined),
        art: mine?.poster ?? poster(m.images),
        here,
        ...(here && mine.resolution ? { resolution: mine.resolution } : {}),
      });
    }
    const list = [...parts.values()].sort(byYear);
    const here = list.filter((m) => m.here).length;
    return list.length >= 2 && here >= 1 ? [{ id: c.tmdbId, name: c.title, overview: c.overview || undefined, here, movies: list }] : [];
  });
}

const forViewer = <T>(value: T, user: Pick<AppUser, "role">): T => (user.role === "admin" ? value : neutralArtwork(value));

/** Those with something missing first, then by name. */
export async function getCollections(q: string, user: Pick<AppUser, "role">): Promise<CollectionList> {
  const collections = await read();
  if (!collections) return { configured: false, total: 0, items: [] };
  const needle = q ? plain(q) || q.toLowerCase() : "";
  const items = collections
    .filter((c) => !needle || plain(c.name).includes(needle) || c.name.toLowerCase().includes(needle))
    .sort((a, b) => Number(a.here === a.movies.length) - Number(b.here === b.movies.length) || a.name.localeCompare(b.name))
    .map((c) => ({
      id: c.id,
      name: c.name,
      total: c.movies.length,
      here: c.here,
      posters: [...c.movies.filter((m) => m.here), ...c.movies.filter((m) => !m.here)].slice(0, POSTERS).map(({ art, here }) => ({ art, here })),
    }));
  return forViewer({ configured: true, total: collections.length, items }, user);
}

/** What Seerr says of the movies, for someone who may look at requests. Nothing when it can't say. */
async function requestStates(id: number) {
  const configs = await getServiceConfigs();
  if (!configs.some((c) => c.id === "overseerr" && c.active) || (await getServiceSecret("overseerr")) == null) return undefined;
  const parts = await within(overseerrCollection(id), SEERR_WAIT_MS);
  return parts && new Map(parts.map((p) => [Number(p.id), p.state]));
}

/** Null when there is no such collection, or it doesn't count. */
export async function getCollection(id: number, user: Pick<AppUser, "role" | "levels">): Promise<CollectionDetail | null> {
  const found = (await read())?.find((c) => c.id === id);
  if (!found) return null;
  const missing = found.here < found.movies.length;
  const states = missing && atLeast(user.levels, "requests", "read") ? await requestStates(id).catch(() => undefined) : undefined;
  const movies = found.movies.map((m) => {
    const state = m.here ? undefined : states?.get(m.tmdbId);
    return state === undefined ? m : { ...m, state };
  });
  return forViewer({ id: found.id, name: found.name, overview: found.overview, total: movies.length, here: found.here, movies }, user);
}

/** Whether a movie's collection has a page, so that a link to it leads somewhere. Never throws. */
export async function hasCollectionPage(id: number): Promise<boolean> {
  const found = await within(read(), LINK_WAIT_MS);
  return Boolean(found?.some((c) => c.id === id));
}
