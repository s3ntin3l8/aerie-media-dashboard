import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/auth";
import { viewerFor } from "@/lib/auth/previewViewer";
import { getSessionUser } from "@/lib/session";
import { atLeast } from "@/lib/auth/sections";
import { getUnwatched } from "@/lib/media/unwatched";

export const dynamic = "force-dynamic";

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/** Titles nobody has watched for 12 months, for people with `library` write. */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return reply({ error: "unauthorized" }, 401);
  const user = await viewerFor(req, await getSessionUser());
  if (!atLeast(user.levels, "library", "write")) return reply({ error: "forbidden" }, 403);

  const page = req.nextUrl.searchParams.get("page") ?? "1";
  if (!/^[1-9]\d{0,5}$/.test(page)) return reply({ error: "invalid query" }, 400);
  return reply(await getUnwatched(user, Number(page), atLeast(user.levels, "approvals", "read")));
}
