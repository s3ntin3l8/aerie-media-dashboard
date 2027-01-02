import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { viewerFor } from "@/lib/auth/previewViewer";
import { getSessionUser } from "@/lib/session";
import { atLeast } from "@/lib/auth/sections";
import { resolveOverseerrUserId } from "@/lib/auth/overseerrAccount";
import { overseerrWatchlist } from "@/lib/integrations/clients";
import { getServiceSecret } from "@/lib/integrations/registry";
import { discoverForMember } from "@/lib/data/discover";
import { withEpisodeCounts } from "@/lib/data/episodes";
import { discoverSeries, withSeriesIds } from "@/lib/media/seriesIds";
import type { DiscoverItem } from "@/lib/types";

export const dynamic = "force-dynamic";

const reply = (items: DiscoverItem[]) => NextResponse.json(items, { headers: { "Cache-Control": "private, no-store" } });

/** The signed-in person's own watchlist. Empty without a linked account or when a read fails. */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const user = await viewerFor(req, await getSessionUser());
  if (!atLeast(user.levels, "requests", "read")) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  try {
    if ((await getServiceSecret("overseerr")) == null) return reply([]);
    // A failed lookup could leave an e-mail match standing in for a link to someone else.
    const account = await resolveOverseerrUserId(user);
    if (account.failed || !account.id) return reply([]);
    const counted = await withEpisodeCounts(await overseerrWatchlist(account.id));
    // Only someone who may open a title's page needs its address.
    const items = atLeast(user.levels, "library", "read") ? await withSeriesIds(counted, discoverSeries) : counted;
    return reply(user.role === "admin" ? items : await discoverForMember(items, user));
  } catch {
    return reply([]);
  }
}
