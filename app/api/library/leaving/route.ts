import "server-only";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { resolveOverseerrUserId } from "@/lib/auth/overseerrAccount";
import { atLeast } from "@/lib/auth/sections";
import { neutralArtwork } from "@/lib/data/redact";
import { getServiceConfigs } from "@/lib/integrations/registry";
import { logText } from "@/lib/logText";
import { keepLeft, readLeaving } from "@/lib/media/leaving";
import type { LeavingItem, LeavingList } from "@/lib/media/leavingTypes";
import { forTitle, readRequests } from "@/lib/media/unwatched";
import { viewerFor } from "@/lib/auth/previewViewer";
import { getSessionUser } from "@/lib/session";
import type { AppUser } from "@/lib/types";

export const dynamic = "force-dynamic";

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/** The person's own: those they asked for, with when they first did. None without a known account. */
async function own(user: AppUser, items: LeavingItem[]): Promise<LeavingItem[]> {
  const account = await resolveOverseerrUserId(user);
  // A failed lookup could leave an e-mail match standing in for a link to someone else.
  if (account.failed || !account.id) return [];
  const requests = (await readRequests(await getServiceConfigs())).filter((r) => r.requestedBy?.id === account.id && (r.status === 2 || r.status === 5));
  return items.flatMap((item) => {
    const asked = requests
      .filter((r) => forTitle(item.kind, r, { tmdbId: item.tmdbId, tvdbId: item.externalId }))
      .map((r) => r.createdAt ?? "")
      .sort();
    return asked.length ? [{ ...item, askedAt: asked[0] || undefined }] : [];
  });
}

/**
 * What is leaving soon, for people with `library` read: titles and dates, nothing else.
 * `?mine=1` (also `requests` read) keeps only what the person asked for.
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return reply({ error: "unauthorized" }, 401);
  const user = await viewerFor(req, await getSessionUser());
  const mine = req.nextUrl.searchParams.get("mine") === "1";
  if (!atLeast(user.levels, "library", "read") || (mine && !atLeast(user.levels, "requests", "read"))) return reply({ error: "forbidden" }, 403);

  try {
    let items: LeavingItem[] = (await readLeaving()).map(({ markedBy: _by, markedAt: _at, ...item }) => item);
    if (mine && items.length) items = await own(user, items);
    const list: LeavingList = { items };
    if (items.length && atLeast(user.levels, "requests", "write")) list.keepLeft = await keepLeft(user.id);
    return reply(user.role === "admin" ? list : neutralArtwork(list));
  } catch (e) {
    console.warn(`[leaving] list: ${logText(e)}`);
    return reply({ error: "unavailable" }, 502);
  }
}
