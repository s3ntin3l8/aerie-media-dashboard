// ============================================================
// AERIE — Radarr's and Sonarr's whole lists, as "Not watched for
// long" and "Leaving soon" read them (server-only)
// ============================================================
import "server-only";
import { arrGet, arrPoster } from "@/lib/integrations/clients/arr";
import { cached } from "@/lib/integrations/clients/cache";
import { libraryKey } from "@/lib/media/libraryCache";
import type { LibraryKind } from "@/lib/media/libraryTypes";

const TTL_MS = 60_000;
const TIMEOUT_MS = 30_000;
export const SERVICE_OF = { movie: "radarr", series: "sonarr" } as const;

export interface ArrTitle {
  id?: number;
  tmdbId?: number;
  tvdbId?: number;
  title?: string;
  year?: number;
  added?: string;
  /** Sonarr's: "continuing", "ended", "upcoming", "deleted". */
  status?: string;
  images?: { coverType: string; remoteUrl?: string; url?: string }[];
  sizeOnDisk?: number;
  movieFile?: { dateAdded?: string };
  statistics?: { sizeOnDisk?: number };
}

export const externalId = (kind: LibraryKind, r: ArrTitle) => (kind === "movie" ? r.tmdbId : r.tvdbId);
export const sizeOf = (kind: LibraryKind, r: ArrTitle) => (kind === "movie" ? r.sizeOnDisk : r.statistics?.sizeOnDisk) ?? 0;

export function posterOf(kind: LibraryKind, r: ArrTitle) {
  const art = arrPoster(SERVICE_OF[kind], { images: (r.images ?? []).filter((i) => i.coverType === "poster") });
  return art?.startsWith("/api/artwork?") ? `${art}&size=small` : undefined;
}

export async function readList(kind: LibraryKind, fresh?: boolean): Promise<ArrTitle[]> {
  const read = async () => {
    // Radarr's default, spelled out: the demo knows this read by it (scripts/demo/unwatched.mjs).
    const path = kind === "movie" ? "/api/v3/movie?excludeLocalCovers=false" : "/api/v3/series";
    const list = await arrGet<ArrTitle[]>(SERVICE_OF[kind], path, TIMEOUT_MS);
    if (!Array.isArray(list)) throw new Error("no list");
    return list;
  };
  return fresh ? read() : cached(`${libraryKey(SERVICE_OF[kind])}unwatched`, TTL_MS, read);
}

/** One title as it is now, by its external id; empty when it isn't in the library. */
export async function readOne(kind: LibraryKind, id: number): Promise<ArrTitle[]> {
  // With the list's parameter: the demo knows this tab's reads by it.
  const path = kind === "movie" ? `/api/v3/movie?tmdbId=${id}&excludeLocalCovers=false` : `/api/v3/series?tvdbId=${id}`;
  const list = await arrGet<ArrTitle[]>(SERVICE_OF[kind], path, TIMEOUT_MS);
  if (!Array.isArray(list)) throw new Error("no list");
  return list.filter((r) => externalId(kind, r) === id);
}
