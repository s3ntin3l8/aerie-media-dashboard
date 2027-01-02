import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/auth";
import { viewerFor } from "@/lib/auth/previewViewer";
import { atLeast } from "@/lib/auth/sections";
import { getLibraryNumbers } from "@/lib/media/libraryNumbers";
import { getSessionUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/** The library's counts, for people with `library` read. No sizes: those are …/numbers/space. */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return reply({ error: "unauthorized" }, 401);
  const user = await viewerFor(req, await getSessionUser());
  if (!atLeast(user.levels, "library", "read")) return reply({ error: "forbidden" }, 403);
  return reply(await getLibraryNumbers());
}
