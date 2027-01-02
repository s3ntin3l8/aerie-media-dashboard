import "server-only";
import { NextRequest } from "next/server";
import { searchImportTitles } from "@/lib/media/importTitles";
import { arrService, importer, reply, unavailable } from "../guard";

export const dynamic = "force-dynamic";

/** Movies in Radarr or series in Sonarr by title, to correct a match. `downloads` write. */
export async function GET(req: NextRequest) {
  const who = await importer(req);
  if ("refused" in who) return who.refused;
  const service = arrService(req.nextUrl.searchParams.get("service"));
  const query = req.nextUrl.searchParams.get("q") ?? "";
  if (!service || query.length > 100) return reply({ error: "bad request" }, 400);
  try {
    return reply({ titles: await searchImportTitles(service, query) });
  } catch (e) {
    return unavailable(who.user, e);
  }
}
