import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { viewerFor } from "@/lib/auth/previewViewer";
import { getSessionUser } from "@/lib/session";
import { atLeast } from "@/lib/auth/sections";
import { jellyfinAddedSince, tautulliAddedSince } from "@/lib/integrations/clients";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { neutralArtwork } from "@/lib/data/redact";
import { groupNewHere, NEW_DAYS, type NewHereItem } from "@/lib/data/newHere";
import { namedSeries, withSeriesIds } from "@/lib/media/seriesIds";
import type { RecentItem } from "@/lib/types";

export const dynamic = "force-dynamic";

const reply = (items: NewHereItem[]) => NextResponse.json(items, { headers: { "Cache-Control": "private, no-store" } });

/** The library server's additions, or none. Plex (through Tautulli) wins over Jellyfin, as elsewhere. */
async function additions(since: number): Promise<RecentItem[]> {
  const configs = await getServiceConfigs();
  for (const [id, read] of [["tautulli", tautulliAddedSince], ["jellyfin", jellyfinAddedSince]] as const) {
    if (!configs.some((c) => c.id === id && c.active) || (await getServiceSecret(id)) == null) continue;
    const items = await read(since).catch(() => []);
    if (items.length > 0) return items;
  }
  return [];
}

/** Movies and series added in the last 30 days (`library` read). */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const user = await viewerFor(req, await getSessionUser());
  if (!atLeast(user.levels, "library", "read")) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  try {
    const items = await withSeriesIds(groupNewHere(await additions(Date.now() - NEW_DAYS * 86_400_000)), namedSeries);
    // Entries carry no service id of their own; only the artwork link would name one.
    const plain = items.map((item, i) => ({ ...item, id: `new-${i}` }));
    return reply(user.role === "admin" ? plain : neutralArtwork(plain));
  } catch {
    return reply([]);
  }
}
