// ============================================================
// AERIE — one title as Overseerr knows it now (server-only)
// Its seasons, what is in the library and what is asked for.
// Never cached: a request is checked against it.
// ============================================================
import "server-only";
import { serviceClient } from "../serviceClient";
import type { MediaKind } from "@/lib/types";

export interface OverseerrTitle {
  title: string;
  year?: number;
  seasons: { seasonNumber: number; episodeCount?: number }[];
  /** MediaStatus: 2 pending, 3 processing, 4 partly, 5 available */
  mediaStatus?: number;
  seasonStatus: Map<number, number>;
  /** requests still open, 4K ones aside */
  requests: { id: number; seasons: number[] }[];
}

interface Raw {
  title?: string;
  name?: string;
  releaseDate?: string;
  firstAirDate?: string;
  seasons?: { seasonNumber: number; episodeCount?: number }[];
  mediaInfo?: {
    status?: number;
    seasons?: { seasonNumber: number; status?: number }[];
    requests?: { id: number; status?: number; is4k?: boolean; seasons?: { seasonNumber: number }[] }[];
  };
}

const DECLINED = 3;
const COMPLETED = 5;

export async function overseerrTitle(tmdbId: number, kind: MediaKind): Promise<OverseerrTitle> {
  const { baseUrl, apiKey, json } = await serviceClient("overseerr");
  const r = await json<Raw>(`${baseUrl}/api/v1/${kind === "series" ? "tv" : "movie"}/${tmdbId}`, {
    service: "overseerr",
    headers: { "X-Api-Key": apiKey },
    timeoutMs: 8000,
  });
  const title = r.title || r.name;
  if (!title) throw new Error(`overseerr: no title for ${kind} ${tmdbId}`);
  const date = r.releaseDate || r.firstAirDate;
  const info = r.mediaInfo;
  return {
    title,
    year: date ? Number(date.slice(0, 4)) : undefined,
    seasons: r.seasons ?? [],
    mediaStatus: info?.status,
    seasonStatus: new Map((info?.seasons ?? []).map((s) => [s.seasonNumber, s.status ?? 1])),
    requests: (info?.requests ?? [])
      .filter((q) => !q.is4k && q.status !== DECLINED && q.status !== COMPLETED)
      .map((q) => ({ id: q.id, seasons: (q.seasons ?? []).map((s) => s.seasonNumber) })),
  };
}
