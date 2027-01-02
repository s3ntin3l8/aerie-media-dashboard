import { NextRequest } from "next/server";
import { answer, browse, pageParam, titlesFor } from "@/lib/data/browse";
import { DAY_MS, localToday } from "@/lib/days";
import { MAX_PAGE, outSoon } from "@/lib/discoverBrowse";
import { overseerrUpcoming } from "@/lib/integrations/clients";

export const dynamic = "force-dynamic";

/**
 * What comes out soon (`requests` read). Without `kind`: movies and series together, by date.
 * With `kind=movie|series`: one `page` of that kind.
 */
export async function GET(req: NextRequest) {
  return browse(req, async (viewer) => {
    const kind = req.nextUrl.searchParams.get("kind");
    const page = pageParam(req.nextUrl.searchParams.get("page"), MAX_PAGE);
    if ((kind !== null && kind !== "movie" && kind !== "series") || page === null) return answer({ error: "bad_request" }, 400);
    // The viewer's day is theirs to judge; a day of slack covers every timezone.
    const from = localToday() - DAY_MS;

    if (kind) {
      const found = await overseerrUpcoming(kind, page);
      return answer({ ...found, results: await titlesFor(outSoon(found.results, from), viewer) });
    }
    const lists = await Promise.allSettled([overseerrUpcoming("movie"), overseerrUpcoming("series")]);
    const found = lists.flatMap((list) => (list.status === "fulfilled" ? [list.value] : []));
    if (found.length === 0) return answer({ error: "unavailable" }, 503);
    return answer(await titlesFor(outSoon(found.flatMap((f) => f.results), from), viewer));
  });
}
