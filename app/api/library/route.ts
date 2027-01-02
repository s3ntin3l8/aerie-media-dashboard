import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/auth";
import { viewerFor } from "@/lib/auth/previewViewer";
import { getSessionUser } from "@/lib/session";
import { atLeast } from "@/lib/auth/sections";
import { getLibrary, needsWrite, parseLibraryQuery } from "@/lib/media/library";

export const dynamic = "force-dynamic";

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** One page of the library, for people with `library` read. */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return reply({ error: "unauthorized" }, 401);
  const user = await viewerFor(req, await getSessionUser());
  if (!atLeast(user.levels, "library", "read")) return reply({ error: "forbidden" }, 403);

  const query = parseLibraryQuery(req.nextUrl.searchParams);
  if (!query) return reply({ error: "invalid query" }, 400);
  const write = atLeast(user.levels, "library", "write");
  if (!write && needsWrite(query)) return reply({ error: "forbidden" }, 403);
  return reply(await getLibrary(query, user, write));
}
