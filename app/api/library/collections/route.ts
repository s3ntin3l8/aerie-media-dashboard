import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/auth";
import { viewerFor } from "@/lib/auth/previewViewer";
import { atLeast } from "@/lib/auth/sections";
import { getCollections } from "@/lib/media/collections";
import { getSessionUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** The film series, for people with `library` read; `q` searches their names. */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return reply({ error: "unauthorized" }, 401);
  const user = await viewerFor(req, await getSessionUser());
  if (!atLeast(user.levels, "library", "read")) return reply({ error: "forbidden" }, 403);

  const q = req.nextUrl.searchParams.get("q")?.trim() ?? "";
  if (q.length > 200) return reply({ error: "invalid query" }, 400);
  try {
    return reply(await getCollections(q, user));
  } catch {
    return reply({ error: "unavailable" }, 503);
  }
}
