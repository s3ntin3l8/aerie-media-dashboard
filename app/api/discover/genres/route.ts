import { NextRequest } from "next/server";
import { answer, browse } from "@/lib/data/browse";
import { neutralArtwork } from "@/lib/data/redact";
import { overseerrGenres } from "@/lib/integrations/clients";

export const dynamic = "force-dynamic";

/** The genres of movies, then of series (`requests` read). */
export async function GET(req: NextRequest) {
  return browse(req, async (viewer) => {
    const lists = await Promise.allSettled([overseerrGenres("movie"), overseerrGenres("series")]);
    const genres = lists.flatMap((list) => (list.status === "fulfilled" ? list.value : []));
    if (genres.length === 0) return answer({ error: "unavailable" }, 503);
    return answer(viewer.role === "admin" ? genres : neutralArtwork(genres));
  });
}
