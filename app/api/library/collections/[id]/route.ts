import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/auth";
import { viewerFor } from "@/lib/auth/previewViewer";
import { atLeast } from "@/lib/auth/sections";
import { getCollection } from "@/lib/media/collections";
import { pageId } from "@/lib/media/titlePageId";
import { getSessionUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** One film series with all its movies, for people with `library` read. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return reply({ error: "unauthorized" }, 401);
  const user = await viewerFor(req, await getSessionUser());
  if (!atLeast(user.levels, "library", "read")) return reply({ error: "forbidden" }, 403);

  const id = pageId((await params).id);
  if (!id) return reply({ error: "not found" }, 404);
  try {
    const found = await getCollection(id, user);
    return found ? reply(found) : reply({ error: "not found" }, 404);
  } catch {
    return reply({ error: "unavailable" }, 503);
  }
}
