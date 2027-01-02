import "server-only";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { viewerFor } from "@/lib/auth/previewViewer";
import { getSessionUser } from "@/lib/session";
import { atLeast } from "@/lib/auth/sections";
import { tautulliHomeStats } from "@/lib/integrations/clients";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { libraryTitles } from "@/lib/media/library";
import { neutralArtwork } from "@/lib/data/redact";
import { sharedTitles, watchedItems, type WatchedItem } from "@/lib/data/watchedHere";

export const dynamic = "force-dynamic";

const reply = (items: WatchedItem[]) => NextResponse.json(items, { headers: { "Cache-Control": "private, no-store" } });

/** Only Tautulli counts who watched what; without it there is nothing to show. */
async function week(): Promise<WatchedItem[]> {
  const configs = await getServiceConfigs();
  if (!configs.some((c) => c.id === "tautulli" && c.active) || (await getServiceSecret("tautulli")) == null) return [];
  const { popular } = await tautulliHomeStats();
  // Only a kind with something to show has its library read.
  const kinds = [...new Set(sharedTitles(popular).map((r) => r.kind))];
  const library = await Promise.all(kinds.map(async (kind) => [kind, await libraryTitles(kind).catch(() => ({ titles: [], ok: false }))] as const));
  return watchedItems(popular, Object.fromEntries(library));
}

/** What at least two people watched in the last 7 days (`library` read). */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const user = await viewerFor(req, await getSessionUser());
  if (!atLeast(user.levels, "library", "read")) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  try {
    const items = await week();
    return reply(user.role === "admin" ? items : neutralArtwork(items));
  } catch {
    return reply([]);
  }
}
