// ============================================================
// AERIE — who may browse, and what they get (server-only)
// The same for every route under /api/discover that lists titles
// to ask for.
// ============================================================
import "server-only";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { atLeast } from "@/lib/auth/sections";
import { viewerFor } from "@/lib/auth/previewViewer";
import { discoverForMember } from "@/lib/data/discover";
import { getServiceSecret } from "@/lib/integrations/registry";
import { discoverSeries, withSeriesIds } from "@/lib/media/seriesIds";
import { getSessionUser } from "@/lib/session";
import type { AppUser, DiscoverItem } from "@/lib/types";

const NO_STORE = { "Cache-Control": "private, no-store" };

export const answer = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });

/**
 * For someone with `requests` read: what `read` answers. 503 without Overseerr or when it fails.
 */
export async function browse(request: Request, read: (viewer: AppUser) => Promise<NextResponse>): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user) return answer({ error: "unauthorized" }, 401);
  const viewer = await viewerFor(request, await getSessionUser());
  if (!atLeast(viewer.levels, "requests", "read")) return answer({ error: "forbidden" }, 403);
  try {
    if ((await getServiceSecret("overseerr")) == null) return answer({ error: "unavailable" }, 503);
    return await read(viewer);
  } catch {
    return answer({ error: "unavailable" }, 503);
  }
}

/** Series with their TVDB id, and for a non-admin nothing that names a hidden service. */
export async function titlesFor(items: DiscoverItem[], viewer: AppUser): Promise<DiscoverItem[]> {
  const found = atLeast(viewer.levels, "library", "read") ? await withSeriesIds(items, discoverSeries) : items;
  return viewer.role === "admin" ? found : discoverForMember(found, viewer);
}

/** A page number from an address: 1 when absent, null when it isn't one. */
export function pageParam(value: string | null, max: number): number | null {
  if (value === null) return 1;
  const page = /^[1-9]\d{0,3}$/.test(value) ? Number(value) : 0;
  return page >= 1 && page <= max ? page : null;
}
