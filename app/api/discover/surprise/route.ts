import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { viewerFor } from "@/lib/auth/previewViewer";
import { getSessionUser } from "@/lib/session";
import { atLeast } from "@/lib/auth/sections";
import { surprise } from "@/lib/media/surprise";
import { SKIP_MAX } from "@/lib/media/surpriseTypes";

export const dynamic = "force-dynamic";

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/** The shape of the ids this route hands out. */
const ID = /^[ab]-[A-Za-z0-9-]{1,64}$/;

/** One title to watch, for people with `library` read. Who is asking comes from the session only. */
export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user) return reply({ error: "unauthorized" }, 401);
  const user = await viewerFor(request, await getSessionUser());
  if (!atLeast(user.levels, "library", "read")) return reply({ error: "forbidden" }, 403);

  const params = new URL(request.url).searchParams;
  const kind = params.get("kind");
  if (kind !== "movie" && kind !== "series") return reply({ error: "kind must be movie or series" }, 400);
  const skip = (params.get("skip") ?? "").split(",").slice(-SKIP_MAX).filter((id) => ID.test(id));

  try {
    return reply(await surprise(user, kind, skip));
  } catch {
    return reply({ status: "unavailable" });
  }
}
