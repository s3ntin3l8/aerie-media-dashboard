import "server-only";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { viewerFor } from "@/lib/auth/previewViewer";
import { getSessionUser } from "@/lib/session";
import { atLeast } from "@/lib/auth/sections";
import { getSeasonEpisodes } from "@/lib/media/episodes";

export const dynamic = "force-dynamic";

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** One season of a series (by TVDB id), for people with `library` read. */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return reply({ error: "unauthorized" }, 401);
  const user = await viewerFor(req, await getSessionUser());
  if (!atLeast(user.levels, "library", "read")) return reply({ error: "forbidden" }, 403);

  const seriesId = req.nextUrl.searchParams.get("seriesId") ?? "";
  const season = req.nextUrl.searchParams.get("season") ?? "";
  if (!/^[1-9]\d{0,9}$/.test(seriesId) || !/^(0|[1-9]\d{0,3})$/.test(season)) return reply({ error: "bad request" }, 400);
  return reply(await getSeasonEpisodes(Number(seriesId), Number(season), atLeast(user.levels, "library", "write")));
}
