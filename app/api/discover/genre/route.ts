import { NextRequest } from "next/server";
import { answer, browse, pageParam, titlesFor } from "@/lib/data/browse";
import { MAX_PAGE } from "@/lib/discoverBrowse";
import { overseerrByGenre, overseerrGenres } from "@/lib/integrations/clients";

export const dynamic = "force-dynamic";

/** One page of a genre's titles (`requests` read). Only a genre Overseerr lists is asked for. */
export async function GET(req: NextRequest) {
  return browse(req, async (viewer) => {
    const query = req.nextUrl.searchParams;
    const kind = query.get("kind");
    const id = query.get("id") ?? "";
    const page = pageParam(query.get("page"), MAX_PAGE);
    if ((kind !== "movie" && kind !== "series") || !/^\d{1,7}$/.test(id) || page === null) return answer({ error: "bad_request" }, 400);
    const genre = (await overseerrGenres(kind)).find((g) => g.id === Number(id));
    if (!genre) return answer({ error: "not_found" }, 404);
    const found = await overseerrByGenre(kind, genre.id, page);
    return answer({ ...found, results: await titlesFor(found.results, viewer) });
  });
}
