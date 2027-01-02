import "server-only";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { viewerFor } from "@/lib/auth/previewViewer";
import { getSessionUser } from "@/lib/session";
import { atLeast } from "@/lib/auth/sections";
import { getMovieTitle, getSeriesTitle } from "@/lib/media/title";
import { titleForViewer } from "@/lib/media/titleViewer";

export const dynamic = "force-dynamic";

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** One movie (by TMDB id) or series (by TVDB id), for people with `library` read. */
export async function GET(req: Request, { params }: { params: Promise<{ kind: string; id: string }> }) {
  const session = await auth();
  if (!session?.user) return reply({ error: "unauthorized" }, 401);
  const user = await viewerFor(req, await getSessionUser());
  if (!atLeast(user.levels, "library", "read")) return reply({ error: "forbidden" }, 403);

  const { kind, id } = await params;
  if ((kind !== "movie" && kind !== "series") || !/^[1-9]\d{0,9}$/.test(id)) return reply({ error: "bad request" }, 400);

  const title = await (kind === "movie" ? getMovieTitle : getSeriesTitle)(Number(id));
  if (!title) return reply({ error: "not found" }, 404);
  return reply(await titleForViewer(title, user));
}
