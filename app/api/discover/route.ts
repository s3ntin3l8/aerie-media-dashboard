import { NextRequest, NextResponse } from "next/server";
import { overseerrSearch } from "@/lib/integrations/clients";
import { getServiceSecret } from "@/lib/integrations/registry";
import { auth } from "@/auth";
import { viewerFor } from "@/lib/auth/previewViewer";
import { getSessionUser } from "@/lib/session";
import { atLeast } from "@/lib/auth/sections";
import { discoverForMember } from "@/lib/data/discover";
import { searchAnswers } from "@/lib/data/search";
import { discoverSeries, withSeriesIds } from "@/lib/media/seriesIds";
import { rankByTitle } from "@/lib/searchView";

const NO_STORE = { "Cache-Control": "no-store" };

/** The titles found (an empty list: nothing matches), or 503 when searching doesn't work right now. */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const user = await viewerFor(req, await getSessionUser());
  const requests = atLeast(user.levels, "requests", "read");
  const library = atLeast(user.levels, "library", "read");
  if (!requests && !library) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const q = (req.nextUrl.searchParams.get("q") || "").trim();

  try {
    if ((await getServiceSecret("overseerr")) == null) throw new Error("not configured");
    const answers = await searchAnswers(rankByTitle(await overseerrSearch(q), q), { requests, library });
    const found = library ? await withSeriesIds(answers, discoverSeries) : answers;
    return NextResponse.json(user.role === "admin" ? found : await discoverForMember(found, user), { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "search_unavailable" }, { status: 503, headers: NO_STORE });
  }
}
