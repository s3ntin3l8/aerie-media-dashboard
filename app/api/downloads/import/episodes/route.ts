import "server-only";
import { NextRequest } from "next/server";
import { importEpisodes } from "@/lib/media/importTitles";
import { NotThere } from "@/lib/media/monitoring";
import { importer, reply, unavailable } from "../guard";

export const dynamic = "force-dynamic";

/** The episodes of one season (series by TVDB id), to correct a match. `downloads` write. */
export async function GET(req: NextRequest) {
  const who = await importer(req);
  if ("refused" in who) return who.refused;
  const tvdbId = req.nextUrl.searchParams.get("tvdbId") ?? "";
  const season = req.nextUrl.searchParams.get("season") ?? "";
  if (!/^[1-9]\d{0,9}$/.test(tvdbId) || !/^(0|[1-9]\d{0,3})$/.test(season)) return reply({ error: "bad request" }, 400);
  try {
    return reply({ episodes: await importEpisodes(Number(tvdbId), Number(season)) });
  } catch (e) {
    if (e instanceof NotThere) return reply({ error: "not found" }, 404);
    return unavailable(who.user, e);
  }
}
