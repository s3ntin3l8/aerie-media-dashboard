import "server-only";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { viewerFor } from "@/lib/auth/previewViewer";
import { getSessionUser } from "@/lib/session";
import { atLeast } from "@/lib/auth/sections";
import { getInboxReports } from "@/lib/issues/inbox";

export const dynamic = "force-dynamic";

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/** Everyone's problem reports, for people with `approvals` read. `?report=n` adds that one. */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return reply({ error: "unauthorized" }, 401);
  const user = await viewerFor(req, await getSessionUser());
  if (!atLeast(user.levels, "approvals", "read")) return reply({ error: "forbidden" }, 403);
  const wanted = req.nextUrl.searchParams.get("report") ?? "";
  return reply(await getInboxReports(user, /^[1-9]\d{0,9}$/.test(wanted) ? Number(wanted) : undefined));
}
