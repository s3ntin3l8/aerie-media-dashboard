import "server-only";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { viewerFor } from "@/lib/auth/previewViewer";
import { getSessionUser } from "@/lib/session";
import { atLeast } from "@/lib/auth/sections";
import { checkedSearch } from "@/lib/media/checkedReleases";
import { NotThere, parseTarget } from "@/lib/media/monitoring";
import type { MonitorTarget } from "@/lib/media/monitorTypes";
import { readReleaseSearch, searchReleases } from "@/lib/media/releases";
import type { ReleaseSearch } from "@/lib/media/releaseTypes";

export const dynamic = "force-dynamic";

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

const STATUS: Record<ReleaseSearch["status"], number> = { done: 200, searching: 202, failed: 502, expired: 404 };

const ID = /^[1-9]\d{0,9}$/;
const NUMBER = /^(0|[1-9]\d{0,3})$/;

/** A movie, a season or an episode; null for anything else. */
function targetFrom(q: URLSearchParams): MonitorTarget | null {
  const kind = q.get("kind");
  const id = q.get("id") ?? "";
  const season = q.get("season");
  const episode = q.get("episode");
  if (!ID.test(id)) return null;
  if (kind === "movie") return season === null && episode === null ? parseTarget({ kind, tmdbId: Number(id) }) : null;
  if (season === null || !NUMBER.test(season) || (episode !== null && !NUMBER.test(episode))) return null;
  return parseTarget({ kind, tvdbId: Number(id), season: Number(season), ...(episode === null ? {} : { episodes: [Number(episode)] }) });
}

/**
 * Releases for a title, for people with `library` write. See ReleaseSearch for how to ask; with
 * `check=1` also what each would do to the current file (CheckedSearch).
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return reply({ error: "unauthorized" }, 401);
  const user = await viewerFor(req, await getSessionUser());
  if (!atLeast(user.levels, "library", "write")) return reply({ error: "forbidden" }, 403);

  const q = req.nextUrl.searchParams;
  const searchId = q.get("searchId");
  const target = searchId === null ? targetFrom(q) : null;
  if (searchId === null && !target) return reply({ error: "bad request" }, 400);
  try {
    const result = searchId === null ? await searchReleases(user, target!) : await readReleaseSearch(user, searchId);
    const answer = q.get("check") === "1" ? await checkedSearch(user, result, target, searchId) : result;
    return reply(answer, STATUS[answer.status]);
  } catch (e) {
    if (e instanceof NotThere) return reply({ status: "failed", message: e.message }, 404);
    throw e;
  }
}
