// ============================================================
// AERIE — trailer, cast and makers, from Overseerr's answer for a title
// (server-only). Public facts: everyone who may read the library gets them.
// ============================================================
import "server-only";
import type { TitleCastMember, TitleDetail } from "@/lib/media/titleTypes";

export interface OverseerrExtras {
  relatedVideos?: { site?: string; type?: string; key?: string }[];
  credits?: {
    cast?: { name?: string; character?: string; order?: number; profilePath?: string | null }[];
    crew?: { name?: string; job?: string }[];
  };
  /** Series only. */
  createdBy?: { name?: string }[];
}

export type TitleExtras = Pick<TitleDetail, "trailer" | "cast" | "by">;

const CAST_MAX = 8;
const BY_MAX = 3;
const VIDEO_KEY = /^[\w-]{6,20}$/;

/** Built here from the video's key; the address Overseerr sends along is not used. */
function trailerOf(videos: OverseerrExtras["relatedVideos"]): string | undefined {
  const usable = (videos ?? []).filter((v) => v.site === "YouTube" && typeof v.key === "string" && VIDEO_KEY.test(v.key));
  const video = usable.find((v) => v.type === "Trailer") ?? usable.find((v) => v.type === "Teaser");
  return video ? `https://www.youtube.com/watch?v=${video.key}` : undefined;
}

function castOf(cast: NonNullable<OverseerrExtras["credits"]>["cast"]): TitleCastMember[] {
  const place = (order: number | undefined) => order ?? Number.MAX_SAFE_INTEGER;
  return (cast ?? [])
    .flatMap((c) => (c.name ? [{ ...c, name: c.name }] : []))
    .sort((a, b) => place(a.order) - place(b.order))
    .slice(0, CAST_MAX)
    .map((c) => ({
      name: c.name,
      ...(c.character ? { role: c.character } : {}),
      ...(c.profilePath ? { art: `/api/artwork?svc=overseerr&kind=profile&ref=${encodeURIComponent(c.profilePath)}` } : {}),
    }));
}

/** A movie's directors, a series' creators. */
function makersOf(kind: TitleDetail["kind"], media: OverseerrExtras): string[] {
  const people = kind === "movie" ? media.credits?.crew?.filter((c) => c.job === "Director") : media.createdBy;
  return [...new Set((people ?? []).flatMap((p) => (p.name ? [p.name] : [])))].slice(0, BY_MAX);
}

/** Only what there is: nothing is set for what is missing. */
export function extrasOf(kind: TitleDetail["kind"], media: OverseerrExtras): TitleExtras {
  const trailer = trailerOf(media.relatedVideos);
  const cast = castOf(media.credits?.cast);
  const by = makersOf(kind, media);
  return { ...(trailer ? { trailer } : {}), ...(cast.length ? { cast } : {}), ...(by.length ? { by } : {}) };
}
