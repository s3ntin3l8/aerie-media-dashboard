import { auth } from "@/auth";
import { viewerFor } from "@/lib/auth/previewViewer";
import { atLeast } from "@/lib/auth/sections";
import { answer, titlesFor } from "@/lib/data/browse";
import { searchAnswers } from "@/lib/data/search";
import { getServiceSecret } from "@/lib/integrations/registry";
import { libraryTitles } from "@/lib/media/library";
import { SIMILAR_MAX, similarTitles } from "@/lib/media/similar";
import { getSeriesTitle } from "@/lib/media/title";
import { getSessionUser } from "@/lib/session";

export const dynamic = "force-dynamic";

/** From the library's index; the whole title is read only for a series it doesn't have. */
async function seriesTmdbId(tvdbId: number): Promise<number | undefined> {
  const { titles } = await libraryTitles("series");
  return titles.find((t) => t.tvdbId === tvdbId)?.seriesTmdbId ?? (await getSeriesTitle(tvdbId))?.tmdbId;
}

/**
 * "More like this" for a movie (by TMDB id) or series (by TVDB id), for people with `library` read.
 * Empty without Overseerr, and for a title nothing is known about.
 */
export async function GET(request: Request, { params }: { params: Promise<{ kind: string; id: string }> }) {
  const session = await auth();
  if (!session?.user) return answer({ error: "unauthorized" }, 401);
  const viewer = await viewerFor(request, await getSessionUser());
  if (!atLeast(viewer.levels, "library", "read")) return answer({ error: "forbidden" }, 403);

  const { kind, id } = await params;
  if ((kind !== "movie" && kind !== "series") || !/^[1-9]\d{0,9}$/.test(id)) return answer({ error: "bad request" }, 400);

  try {
    if ((await getServiceSecret("overseerr")) == null) return answer([]);
    const tmdbId = kind === "movie" ? Number(id) : await seriesTmdbId(Number(id));
    if (!tmdbId) return answer([]);
    const found = (await similarTitles(kind, tmdbId)).slice(0, SIMILAR_MAX);
    const items = await searchAnswers(found, { requests: atLeast(viewer.levels, "requests", "read"), library: true });
    return answer(await titlesFor(items, viewer));
  } catch {
    return answer({ error: "unavailable" }, 503);
  }
}
