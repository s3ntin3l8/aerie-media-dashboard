import "server-only";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { viewerFor } from "@/lib/auth/previewViewer";
import { getSessionUser } from "@/lib/session";
import { atLeast } from "@/lib/auth/sections";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { hiddenServices } from "@/lib/data/redact";
import { getServiceConfigs } from "@/lib/integrations/registry";
import { searchesFor } from "@/lib/media/subtitleSearches";
import { readSubtitles } from "@/lib/media/subtitles";
import type { SubtitleData } from "@/lib/media/subtitleTypes";

export const dynamic = "force-dynamic";

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** The subtitles of a movie (TMDB id) or one season (TVDB id), for people with `library` read. */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return reply({ error: "unauthorized" }, 401);
  const user = await viewerFor(req, await getSessionUser());
  if (!atLeast(user.levels, "library", "read")) return reply({ error: "forbidden" }, 403);

  const q = req.nextUrl.searchParams;
  const kind = q.get("kind");
  const id = q.get("id") ?? "";
  const season = q.get("season");
  if ((kind !== "movie" && kind !== "series") || !/^[1-9]\d{0,9}$/.test(id)) return reply({ error: "bad request" }, 400);
  if (kind === "series" && !/^(0|[1-9]\d{0,3})$/.test(season ?? "")) return reply({ error: "bad request" }, 400);
  const number = kind === "series" ? Number(season) : undefined;

  const read = await readSubtitles(kind, Number(id), number);
  const data: SubtitleData = { configured: read.state !== "off", ok: read.state !== "down", items: [], searches: [] };
  if (read.state === "down") {
    const hidden = hiddenServices(await getServiceConfigs(), await getServiceAccess(user));
    if (read.service === "bazarr" && !hidden.has("bazarr")) data.down = "Bazarr";
  }
  if (read.state === "ok") {
    data.items = read.items.map((i) => ({
      episode: i.episode,
      has: i.has,
      missing: i.missing.map(({ key, name }) => ({ key, name })),
    }));
  }
  if (data.configured && atLeast(user.levels, "library", "write")) {
    data.searches = searchesFor(kind, Number(id), number)
      .filter((s) => s.name)
      .map(({ episode, key, name, state, reason }) => ({
        episode,
        key,
        name,
        state,
        ...(user.role === "admin" && reason ? { reason } : {}),
      }));
  }
  return reply(data);
}
