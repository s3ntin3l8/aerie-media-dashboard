import "server-only";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { viewerFor } from "@/lib/auth/previewViewer";
import { getSessionUser } from "@/lib/session";
import { atLeast } from "@/lib/auth/sections";
import { getMyRequests } from "@/lib/media/myRequests";

export const dynamic = "force-dynamic";

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/** The signed-in person's own requests and where each stands, for people with `requests` read. */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) return reply({ error: "unauthorized" }, 401);
  const user = await viewerFor(req, await getSessionUser());
  if (!atLeast(user.levels, "requests", "read")) return reply({ error: "forbidden" }, 403);
  return reply(await getMyRequests(user));
}
