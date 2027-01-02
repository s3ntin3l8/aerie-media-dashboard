import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/auth";
import { viewerFor } from "@/lib/auth/previewViewer";
import { getSessionUser } from "@/lib/session";
import { atLeast } from "@/lib/auth/sections";
import { listReplacements } from "@/lib/media/replacements/view";

export const dynamic = "force-dynamic";

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Running and recent replacements, for people with `library` write; `?kind=&id=` for one title. */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return reply({ error: "unauthorized" }, 401);
  const user = await viewerFor(req, await getSessionUser());
  if (!atLeast(user.levels, "library", "write")) return reply({ error: "forbidden" }, 403);

  const kind = req.nextUrl.searchParams.get("kind");
  const id = req.nextUrl.searchParams.get("id");
  if (kind === null && id === null) return reply(await listReplacements(user));
  if ((kind !== "movie" && kind !== "series") || !id || !/^[1-9]\d{0,9}$/.test(id)) return reply({ error: "invalid query" }, 400);
  return reply(await listReplacements(user, { kind, externalId: Number(id) }));
}
